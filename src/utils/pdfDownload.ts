import { getKnowledgeBlob } from '../services/firestoreService';
import type { KnowledgeSource } from '../types';

export function isDownloadableBrochure(source: KnowledgeSource): boolean {
  return source.type === 'pdf' || Boolean(source.brochureUrl) || Boolean(source.hasPdfBlob);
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

export async function fileToBase64(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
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

function sanitizePdfText(input: string): string {
  return input
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\u20B9/g, 'Rs. ')
    .replace(/[\u2018\u2019\u2032]/g, "'")
    .replace(/[\u201C\u201D\u2033]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2022/g, '* ')
    .replace(/\u2026/g, '...')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x0A\x20-\x7E\xA1-\xFF]/g, ' ');
}

function escapePdfString(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

interface PdfLine {
  text: string;
  font: 'F1' | 'F2';
  size: number;
  leading: number;
  color: string;
}

function wrapText(text: string, maxChars: number): string[] {
  const clean = text.trimEnd();
  if (!clean) return [''];
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if (!current) {
      if (word.length <= maxChars) {
        current = word;
      } else {
        for (let i = 0; i < word.length; i += maxChars) {
          lines.push(word.slice(i, i + maxChars));
        }
      }
      continue;
    }

    if (current.length + 1 + word.length <= maxChars) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      if (word.length <= maxChars) {
        current = word;
      } else {
        for (let i = 0; i < word.length; i += maxChars) {
          const slice = word.slice(i, i + maxChars);
          if (i + maxChars >= word.length) {
            current = slice;
          } else {
            lines.push(slice);
            current = '';
          }
        }
      }
    }
  }
  if (current) {
    lines.push(current);
  }
  return lines;
}

function buildStyledDossierPdf(source: KnowledgeSource): Uint8Array {
  const cleanTitle = sanitizePdfText(source.title).trim() || 'Project Brochure';
  const cleanContent = sanitizePdfText(source.content).trim();
  const rawParagraphs = cleanContent.split('\n');

  const lines: PdfLine[] = [];

  lines.push({
    text: 'AURAESTATE  |  OFFICIAL PROJECT BROCHURE',
    font: 'F2',
    size: 8.5,
    leading: 14,
    color: '0.55 0.43 0.25',
  });

  for (const titleLine of wrapText(cleanTitle, 52)) {
    lines.push({
      text: titleLine,
      font: 'F2',
      size: 17,
      leading: 22,
      color: '0.06 0.09 0.16',
    });
  }

  const metaParts: string[] = [];
  if (source.pageCount) {
    metaParts.push(`${source.pageCount} ${source.pageCount === 1 ? 'Page' : 'Pages'}`);
  }
  if (source.fileName) {
    metaParts.push(sanitizePdfText(source.fileName));
  }
  metaParts.push(`Generated ${new Date().toLocaleDateString()}`);

  lines.push({
    text: metaParts.join('  ·  '),
    font: 'F1',
    size: 9,
    leading: 18,
    color: '0.35 0.33 0.31',
  });
  lines.push({
    text: '________________________________________________________________________________________',
    font: 'F1',
    size: 9,
    leading: 16,
    color: '0.82 0.79 0.75',
  });

  for (const rawLine of rawParagraphs) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      lines.push({ text: '', font: 'F1', size: 10, leading: 7, color: '0.11 0.10 0.09' });
      continue;
    }

    const pageMatch = trimmed.match(/^\[Page\s+(\d+)\]$/i);
    if (pageMatch) {
      lines.push({ text: '', font: 'F1', size: 10, leading: 8, color: '0.11 0.10 0.09' });
      lines.push({
        text: `SECTION — PAGE ${pageMatch[1]}`,
        font: 'F2',
        size: 9.5,
        leading: 15,
        color: '0.55 0.43 0.25',
      });
      continue;
    }

    const stripped = trimmed
      .replace(/^#{1,6}\s+/, '')
      .replace(/\*\*(.*?)\*\*/g, '$1');

    const isHeading =
      /^#{1,6}\s+/.test(trimmed) ||
      (stripped.length <= 64 && stripped.endsWith(':')) ||
      (stripped.length <= 52 && stripped === stripped.toUpperCase() && /[A-Z]/.test(stripped));

    const maxChars = isHeading ? 76 : 88;
    const wrapped = wrapText(stripped, maxChars);

    for (const wLine of wrapped) {
      lines.push({
        text: wLine,
        font: isHeading ? 'F2' : 'F1',
        size: isHeading ? 10.5 : 10,
        leading: isHeading ? 15 : 14,
        color: isHeading ? '0.06 0.09 0.16' : '0.16 0.15 0.14',
      });
    }
  }

  // Paginate lines across US Letter pages (612 x 792)
  const topY = 740;
  const bottomY = 62;
  const pages: Array<{ ops: string[] }> = [];
  let currentOps: string[] = [];
  let cursorY = topY;

  for (const line of lines) {
    if (cursorY - line.leading < bottomY) {
      pages.push({ ops: currentOps });
      currentOps = [];
      cursorY = topY;
    }
    if (line.text) {
      currentOps.push(
        `BT /${line.font} ${line.size} Tf ${line.color} rg 54 ${cursorY.toFixed(1)} Td (${escapePdfString(line.text)}) Tj ET`
      );
    }
    cursorY -= line.leading;
  }
  if (currentOps.length > 0 || pages.length === 0) {
    pages.push({ ops: currentOps });
  }

  const totalPages = pages.length;
  const objects: string[] = [];
  // 1: Catalog, 2: Pages, 3: F1 Helvetica, 4: F2 Helvetica-Bold
  const pageObjIds: number[] = [];
  let nextObjId = 5;

  const pageEntries = pages.map((page, index) => {
    const pageId = nextObjId++;
    const contentId = nextObjId++;
    pageObjIds.push(pageId);

    const footerOp = `BT /F1 8.5 Tf 0.45 0.43 0.40 rg 54 36 Td (${escapePdfString(
      `Page ${index + 1} of ${totalPages}  |  AuraEstate Private Residence Advisory`
    )}) Tj ET`;
    const streamData = [...page.ops, footerOp].join('\n');
    return { pageId, contentId, streamData };
  });

  objects[1] = '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n';
  objects[2] = `2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${totalPages} >>\nendobj\n`;
  objects[3] = '3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n';
  objects[4] = '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n';

  for (const entry of pageEntries) {
    objects[entry.pageId] =
      `${entry.pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] ` +
      `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${entry.contentId} 0 R >>\nendobj\n`;
    objects[entry.contentId] =
      `${entry.contentId} 0 obj\n<< /Length ${entry.streamData.length} >>\nstream\n${entry.streamData}\nendstream\nendobj\n`;
  }

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];

  for (let i = 1; i < objects.length; i++) {
    offsets[i] = pdf.length;
    pdf += objects[i];
  }

  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  const bytes = new Uint8Array(pdf.length);
  for (let i = 0; i < pdf.length; i++) {
    bytes[i] = pdf.charCodeAt(i) & 0xff;
  }
  return bytes;
}

export async function downloadKnowledgeBrochure(
  source: KnowledgeSource
): Promise<'url' | 'blob' | 'generated'> {
  const fileName = getBrochureDownloadFilename(source);

  if (source.brochureUrl) {
    triggerExternalUrl(source.brochureUrl, fileName);
    return 'url';
  }

  if (source.hasPdfBlob) {
    const blobRecord = await getKnowledgeBlob(source.id);
    if (blobRecord?.base64Data) {
      const bytes = base64ToUint8Array(blobRecord.base64Data);
      const pdfBytes = new Uint8Array(bytes);
      const pdfBlob = new Blob([pdfBytes], { type: 'application/pdf' });
      triggerBlobDownload(pdfBlob, blobRecord.fileName || fileName);
      return 'blob';
    }
  }

  const generatedBytes = buildStyledDossierPdf(source);
  const generatedCopy = new Uint8Array(generatedBytes);
  const pdfBlob = new Blob([generatedCopy], { type: 'application/pdf' });
  triggerBlobDownload(pdfBlob, fileName);
  return 'generated';
}
