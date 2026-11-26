import { getOriginalPdfBlob } from '../services/firestoreService';
import type { KnowledgeSource } from '../types';

export function isDownloadableBrochure(source: KnowledgeSource): boolean {
  return Boolean(source.hasPdfBlob) || Boolean(source.brochureUrl);
}

export function getBrochureDownloadFilename(source: KnowledgeSource): string {
  if (source.fileName && source.fileName.toLowerCase().endsWith('.pdf')) {
    return source.fileName;
  }
  const slug = source.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72);
  return `${slug || 'project-brochure'}.pdf`;
}

function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function triggerExternalUrl(url: string, fileName: string): void {
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
  anchor.download = fileName;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}

export async function downloadKnowledgeBrochure(
  source: KnowledgeSource
): Promise<'blob' | 'url'> {
  const fallbackName = getBrochureDownloadFilename(source);

  if (source.hasPdfBlob) {
    const blobRecord = await getOriginalPdfBlob(source.id);
    if (blobRecord?.bytes && blobRecord.bytes.length > 0) {
      const pdfBytes = new Uint8Array(blobRecord.bytes);
      const pdfBlob = new Blob([pdfBytes], { type: 'application/pdf' });
      triggerBlobDownload(pdfBlob, blobRecord.fileName || fallbackName);
      return 'blob';
    }
  }

  if (source.brochureUrl) {
    triggerExternalUrl(source.brochureUrl, fallbackName);
    return 'url';
  }

  throw new Error(
    'The original uploaded PDF is not attached to this project yet. Please attach it in Builder Admin.'
  );
}
