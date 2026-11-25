import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface PdfExtractionResult {
  text: string;
  pageCount: number;
}

export async function extractTextFromPdf(
  file: File,
  onProgress?: (currentPage: number, totalPages: number) => void
): Promise<PdfExtractionResult> {
  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(arrayBuffer),
  });

  const pdfDocument = await loadingTask.promise;
  const totalPages = pdfDocument.numPages;
  const pageTexts: string[] = [];

  for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
    onProgress?.(pageNum, totalPages);
    const page = await pdfDocument.getPage(pageNum);
    const textContent = await page.getTextContent();

    let lastY: number | null = null;
    const lines: string[] = [];
    let currentLine: string[] = [];

    for (const item of textContent.items) {
      if (!('str' in item)) continue;
      const textItem = item as { str: string; transform?: number[]; hasEOL?: boolean };
      const str = textItem.str;
      const y = Array.isArray(textItem.transform) ? Math.round(textItem.transform[5]) : null;

      if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
        if (currentLine.length > 0) {
          lines.push(currentLine.join(' ').replace(/\s+/g, ' ').trim());
          currentLine = [];
        }
      }

      if (str.trim().length > 0) {
        currentLine.push(str);
      }

      if (textItem.hasEOL && currentLine.length > 0) {
        lines.push(currentLine.join(' ').replace(/\s+/g, ' ').trim());
        currentLine = [];
      }

      if (y !== null) {
        lastY = y;
      }
    }

    if (currentLine.length > 0) {
      lines.push(currentLine.join(' ').replace(/\s+/g, ' ').trim());
    }

    const pageBody = lines.filter(Boolean).join('\n');
    if (pageBody.length > 0) {
      pageTexts.push(`[Page ${pageNum}]\n${pageBody}`);
    }
  }

  const combinedText = pageTexts.join('\n\n').trim();
  if (!combinedText) {
    throw new Error(
      'No selectable text was found in this PDF. It may be a scanned image-only brochure. Please upload a text-based PDF or paste the project details in the text form.'
    );
  }

  return {
    text: combinedText,
    pageCount: totalPages,
  };
}
