import { NextResponse } from "next/server";
import { queryTransactionStatus } from "@/lib/mpesa";
import { getCheckoutMetadataRecord, updateCheckoutMetadataByCheckoutId } from "@/lib/checkout-metadata-db";
import { processSuccessfulPayment, type PaymentCheckoutMetadata } from "@/lib/payment-fulfillment";
import { prisma } from "@/lib/db";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ checkoutRequestID: string }> }
) {
  const { checkoutRequestID } = await params;

  if (!checkoutRequestID) {
    return NextResponse.json({ error: "checkoutRequestID is required" }, { status: 400 });
  }

  try {
    const [payment, checkout] = await Promise.all([
      prisma.payment.findUnique({ where: { reference: checkoutRequestID } }),
      getCheckoutMetadataRecord(checkoutRequestID),
    ]);

    let currentPayment = payment;

    const metadata = (checkout?.metadata as PaymentCheckoutMetadata | null) ?? null;

    // Terminal state already recorded by the webhook: no need to hit Daraja
    if (payment && (payment.status === "COMPLETED" || payment.status === "FAILED")) {
      return NextResponse.json({ mpesaStatus: null, paymentRecord: payment, metadata });
    }

    // Best-effort Daraja query. Failure here means "still pending", not an error.
    let mpesaStatus: { ResultCode?: number | string; ResultDesc?: string; MerchantRequestID?: string } | null = null;
    try {
      mpesaStatus = await queryTransactionStatus(checkoutRequestID);
    } catch (err) {
      console.warn("Daraja status query unavailable (treating as pending):", err instanceof Error ? err.message : err);
    }

    // Webhook-independent fulfillment: when Daraja confirms success but the
    // Payment row is missing (lost/delayed webhook), record it ourselves.
    // Amount comes from the server-side checkout record, not client input.
    const darajaSucceeded = mpesaStatus?.ResultCode === 0 || mpesaStatus?.ResultCode === "0";
    if (darajaSucceeded && currentPayment?.status !== "COMPLETED") {
      const amount = Number(checkout?.amount) || Number(metadata?.amount) || 0;
      if (metadata?.type && amount > 0) {
        try {
          await processSuccessfulPayment({
            provider: "mpesa",
            reference: checkoutRequestID,
            amount,
            currency: checkout?.currency || "KES",
            metadata,
            transactionDetails: {
              merchantRequestID: mpesaStatus?.MerchantRequestID,
              checkoutRequestID,
              resultDesc: mpesaStatus?.ResultDesc,
              transactionType: "CustomerBuyGoodsOnline",
              source: "status-query",
            },
          });
          if (checkout?.checkoutId) {
            await updateCheckoutMetadataByCheckoutId(checkout.checkoutId, checkoutRequestID, "COMPLETED").catch((err) =>
              console.warn("Failed to mark checkout metadata COMPLETED:", err instanceof Error ? err.message : err)
            );
          }
          currentPayment = await prisma.payment.findUnique({ where: { reference: checkoutRequestID } });
          console.log(`✅ Payment fulfilled via status query for ${checkoutRequestID}`);
        } catch (err) {
          // Amount mismatch or other validation failure — leave pending; the
          // webhook may still deliver authoritative details.
          console.error("Status-route payment fulfillment failed:", err instanceof Error ? err.message : err);
        }
      }
    }

    return NextResponse.json({ mpesaStatus, paymentRecord: currentPayment, metadata });
  } catch (error) {
    // Only genuine DB failures reach here
    console.error("❌ Mpesa status route error:", error);
    return NextResponse.json({ error: "Failed to load payment status" }, { status: 500 });
  }
}
