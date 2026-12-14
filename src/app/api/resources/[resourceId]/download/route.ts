import { NextResponse } from "next/server";
import { getResource } from "@/lib/actions/resource-actions";
import { verifyDownloadToken } from "@/lib/auth-utils";
import { detectMimeType, getMimeType, getFileExtension } from "@/lib/utils/file-utils";

async function handleDownload(
  request: Request,
  resourceId: string
) {
  try {
    if (!resourceId) {
      return NextResponse.json(
        { error: "Resource ID is required" },
        { status: 400 }
      );
    }
    
    // Get resource to check if it's paid and get fileUrl
    const { success, resource } = await getResource(resourceId);
    
    if (!success || !resource) {
      return NextResponse.json(
        { error: "Resource not found" },
        { status: 404 }
      );
    }
    
    // Check if resource is paid and verify token if it is
    if (resource.isPaid) {
      const url = new URL(request.url);
      const token = url.searchParams.get('token') || '';
      
      const { valid, resourceId: tokenResourceId } = await verifyDownloadToken(token);
      
      if (!valid || tokenResourceId !== resourceId) {
        return NextResponse.json(
          { error: "Valid download token required for paid resources" },
          { status: 403 }
        );
      }
    }
    
    // The stored secure_url is already the correct delivery URL
    const fileResponse = await fetch(resource.fileUrl);

    if (!fileResponse.ok) {
      console.error("Cloudinary fetch failed:", fileResponse.status, fileResponse.statusText);
      return NextResponse.json(
        { error: `Failed to fetch file from storage (${fileResponse.status})` },
        { status: 502 }
      );
    }

    const fileBuffer = await fileResponse.arrayBuffer();
    const detectedMimeType = detectMimeType(fileBuffer);
    const mimeType =
      detectedMimeType !== 'application/octet-stream'
        ? detectedMimeType
        : getMimeType(resource.fileType);

    let fileExtension = getFileExtension(resource.fileType);
    if (detectedMimeType === 'application/pdf') fileExtension = '.pdf';
    else if (detectedMimeType.includes('wordprocessingml')) fileExtension = '.docx';
    else if (detectedMimeType.includes('presentationml')) fileExtension = '.pptx';
    else if (detectedMimeType.includes('spreadsheetml')) fileExtension = '.xlsx';

    const fileName = `${resource.title.replace(/[^a-zA-Z0-9]/g, '_')}${fileExtension}`;

    return new NextResponse(fileBuffer, {
      status: 200,
      headers: {
        'Content-Type': mimeType,
        'Content-Disposition': `attachment; filename="${fileName}"`,
        'Content-Length': fileBuffer.byteLength.toString(),
        // paid files must not be cached by shared caches/CDNs
        'Cache-Control': resource.isPaid ? 'private, no-store' : 'public, max-age=3600',
      },
    });
  } catch (error) {
    console.error("Download error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Download failed" },
      { status: 500 }
    );
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ resourceId: string }> }
) {
  const { resourceId } = await params;
  return handleDownload(request, resourceId);
}

// GET enables native browser downloads (Content-Disposition) so files land
// in the user's Downloads folder predictably, including on mobile.
export async function GET(
  request: Request,
  { params }: { params: Promise<{ resourceId: string }> }
) {
  const { resourceId } = await params;
  return handleDownload(request, resourceId);
}
