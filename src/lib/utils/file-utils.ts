// Detect MIME type from file content (magic numbers)
export function detectMimeType(buffer: ArrayBuffer): string {
  const view = new Uint8Array(buffer);

  // PDF: %PDF (25 50 44 46)
  if (view[0] === 0x25 && view[1] === 0x50 && view[2] === 0x44 && view[3] === 0x46) {
    return 'application/pdf';
  }

  // DOCX: PK (50 4B) - ZIP archive
  if (view[0] === 0x50 && view[1] === 0x4B) {
    // Could be DOCX, XLSX, PPTX - need to check content
    // For simplicity, default to docx for "Document" type
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  }

  // PNG (89 50 4E 47)
  if (view[0] === 0x89 && view[1] === 0x50 && view[2] === 0x4E && view[3] === 0x47) {
    return 'image/png';
  }

  // JPEG (FF D8 FF)
  if (view[0] === 0xFF && view[1] === 0xD8 && view[2] === 0xFF) {
    return 'image/jpeg';
  }

  // MP4 (ftyp)
  if (view[4] === 0x66 && view[5] === 0x74 && view[6] === 0x79 && view[7] === 0x70) {
    return 'video/mp4';
  }

  return 'application/octet-stream';
}

// Map file types to MIME types (fallback)
export function getMimeType(fileType: string): string {
  const typeMap: { [key: string]: string } = {
    'PDF': 'application/pdf',
    'Document': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'Presentation': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'Spreadsheet': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'Video': 'video/mp4',
    'Audio': 'audio/mpeg',
    'Image': 'image/jpeg'
  };
  return typeMap[fileType] || 'application/octet-stream';
}

// Get file extension from file type
export function getFileExtension(fileType: string): string {
  const extMap: { [key: string]: string } = {
    'PDF': '.pdf',
    'Document': '.docx',
    'Presentation': '.pptx',
    'Spreadsheet': '.xlsx',
    'Video': '.mp4',
    'Audio': '.mp3',
    'Image': '.jpg'
  };
  return extMap[fileType] || '.bin';
}
