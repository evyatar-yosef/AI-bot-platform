import { describe, expect, it } from 'vitest';
import { chunkText, extractTextFromFile } from '../services/rag/chunker.js';

describe('RAG text extraction and chunker', () => {
  it('returns empty array for empty text', () => {
    expect(chunkText('')).toEqual([]);
  });

  it('returns single chunk when text fits within chunkSize', () => {
    const text = 'Short business FAQ about opening hours.';
    expect(chunkText(text, { chunkSize: 800 })).toEqual([text]);
  });

  it('splits long text into overlapping chunks without losing content', () => {
    const sentences = Array.from(
      { length: 30 },
      (_, i) => `Sentence number ${i + 1} describes a key clinic service.`,
    ).join(' ');

    const chunks = chunkText(sentences, { chunkSize: 250, overlap: 50 });

    expect(chunks.length).toBeGreaterThan(3);
    expect(chunks[0]).toContain('Sentence number 1');
    expect(chunks[chunks.length - 1]).toContain('Sentence number 30');
  });

  it('extracts plain text files and rejects unsupported binary types', async () => {
    const extracted = await extractTextFromFile({
      buffer: Buffer.from('Hello   World\r\n\r\n\r\nLine 2'),
      mimeType: 'text/plain',
      fileName: 'faq.txt',
    });
    expect(extracted).toBe('Hello World\n\nLine 2');

    await expect(
      extractTextFromFile({
        buffer: Buffer.from([0x00, 0x01]),
        mimeType: 'application/x-msdownload',
        fileName: 'malware.exe',
      }),
    ).rejects.toThrow(/Unsupported file type/);
  });
});
