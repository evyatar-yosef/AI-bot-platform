import { extractText } from 'unpdf';
import { AppError } from '../../middleware/errorHandler.js';

export interface ChunkOptions {
  chunkSize?: number;
  overlap?: number;
}

export async function extractTextFromFile(params: {
  buffer: Buffer;
  mimeType: string;
  fileName: string;
}): Promise<string> {
  const lowerName = params.fileName.toLowerCase();

  if (
    params.mimeType === 'application/pdf' ||
    lowerName.endsWith('.pdf')
  ) {
    const result = await extractText(new Uint8Array(params.buffer), {
      mergePages: true,
    });
    const text = Array.isArray(result.text)
      ? result.text.join('\n')
      : String(result.text ?? '');
    return normalizeWhitespace(text);
  }

  if (
    params.mimeType.startsWith('text/') ||
    lowerName.endsWith('.txt') ||
    lowerName.endsWith('.md') ||
    lowerName.endsWith('.csv')
  ) {
    return normalizeWhitespace(params.buffer.toString('utf-8'));
  }

  throw new AppError(
    `Unsupported file type: ${params.mimeType}. Allowed: PDF, TXT, Markdown.`,
    400,
    'UNSUPPORTED_FILE_TYPE',
  );
}

function normalizeWhitespace(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Splits text into overlapping chunks while respecting paragraph & sentence boundaries
 * so semantic context is preserved for vector search (RAG).
 */
export function chunkText(text: string, options: ChunkOptions = {}): string[] {
  const chunkSize = options.chunkSize ?? 800;
  const overlap = options.overlap ?? 150;

  if (!text) return [];
  if (text.length <= chunkSize) return [text];

  const chunks: string[] = [];
  let start = 0;

  while (start < text.length) {
    let end = Math.min(start + chunkSize, text.length);

    // Try to break cleanly at a paragraph or sentence boundary
    if (end < text.length) {
      const slice = text.slice(start, end);
      const lastBreak = Math.max(
        slice.lastIndexOf('\n\n'),
        slice.lastIndexOf('. '),
        slice.lastIndexOf('? '),
        slice.lastIndexOf('! '),
        slice.lastIndexOf('\n'),
      );

      if (lastBreak > chunkSize * 0.5) {
        end = start + lastBreak + 1;
      }
    }

    const chunk = text.slice(start, end).trim();
    if (chunk.length > 0) {
      chunks.push(chunk);
    }

    if (end >= text.length) break;
    start = Math.max(end - overlap, start + 1);
  }

  return chunks;
}
