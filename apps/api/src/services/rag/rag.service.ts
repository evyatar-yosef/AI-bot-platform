import crypto from 'node:crypto';
import type { DocumentDTO, DocumentStatus, RetrievedChunkDTO } from '@ai-bot/shared';
import { prisma } from '../../db/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { logger } from '../../utils/logger.js';
import { getAiProvider } from '../ai/ai.factory.js';
import {
  buildTenantDocumentKey,
  deleteObject,
  uploadObject,
} from '../storage.service.js';
import { chunkText, extractTextFromFile } from './chunker.js';

function toVectorLiteral(values: number[]): string {
  return `[${values.join(',')}]`;
}

export async function ingestDocument(params: {
  tenantId: string;
  title: string;
  file: Express.Multer.File;
  aiProvider?: string;
}): Promise<DocumentDTO> {
  const documentId = crypto.randomUUID();
  const s3Key = buildTenantDocumentKey(
    params.tenantId,
    documentId,
    params.file.originalname,
  );

  // 1. Create Document record in PROCESSING state
  const doc = await prisma.document.create({
    data: {
      id: documentId,
      tenantId: params.tenantId,
      title: params.title,
      fileName: params.file.originalname,
      mimeType: params.file.mimetype,
      sizeBytes: params.file.size,
      s3Key,
      status: 'PROCESSING',
    },
  });

  try {
    // 2. Upload original file to AWS S3 (or MinIO locally)
    await uploadObject({
      key: s3Key,
      body: params.file.buffer,
      contentType: params.file.mimetype,
    });

    // 3. Extract text & split into overlapping chunks
    const rawText = await extractTextFromFile({
      buffer: params.file.buffer,
      mimeType: params.file.mimetype,
      fileName: params.file.originalname,
    });

    const chunks = chunkText(rawText);
    if (chunks.length === 0) {
      throw new AppError(
        'No readable text could be extracted from this file',
        400,
        'EMPTY_DOCUMENT',
      );
    }

    // 4. Generate 768-dim embeddings via configured AI provider (Gemini / OpenAI)
    const provider = getAiProvider(params.aiProvider);
    const embeddings = await provider.embedBatch(chunks);

    // 5. Store chunks + pgvector embeddings in a single atomic transaction
    await prisma.$transaction(async (tx) => {
      for (let i = 0; i < chunks.length; i++) {
        const chunkId = crypto.randomUUID();
        const vectorLiteral = toVectorLiteral(embeddings[i]);

        await tx.$executeRaw`
          INSERT INTO document_chunks (id, tenant_id, document_id, content, chunk_index, embedding, created_at)
          VALUES (${chunkId}, ${params.tenantId}, ${doc.id}, ${chunks[i]}, ${i}, ${vectorLiteral}::vector, NOW())
        `;
      }

      await tx.document.update({
        where: { id: doc.id },
        data: { status: 'READY', errorMessage: null },
      });
    });

    logger.info(
      { tenantId: params.tenantId, documentId: doc.id, chunks: chunks.length },
      'Document ingested into S3 and pgvector',
    );

    return {
      id: doc.id,
      title: doc.title,
      fileName: doc.fileName,
      mimeType: doc.mimeType,
      sizeBytes: doc.sizeBytes,
      status: 'READY',
      chunkCount: chunks.length,
      errorMessage: null,
      createdAt: doc.createdAt.toISOString(),
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Ingestion failed';
    await prisma.document.update({
      where: { id: doc.id },
      data: { status: 'FAILED', errorMessage: message },
    });
    logger.error(
      { err, tenantId: params.tenantId, documentId: doc.id },
      'Document ingestion failed',
    );
    throw err;
  }
}

export async function listTenantDocuments(
  tenantId: string,
): Promise<DocumentDTO[]> {
  const docs = await prisma.document.findMany({
    where: { tenantId },
    orderBy: { createdAt: 'desc' },
    include: {
      _count: { select: { chunks: true } },
    },
  });

  return docs.map((d) => ({
    id: d.id,
    title: d.title,
    fileName: d.fileName,
    mimeType: d.mimeType,
    sizeBytes: d.sizeBytes,
    status: d.status as DocumentStatus,
    chunkCount: d._count.chunks,
    errorMessage: d.errorMessage,
    createdAt: d.createdAt.toISOString(),
  }));
}

export async function deleteTenantDocument(
  tenantId: string,
  documentId: string,
): Promise<void> {
  const doc = await prisma.document.findFirst({
    where: { id: documentId, tenantId },
  });

  if (!doc) {
    throw new AppError('Document not found', 404, 'DOCUMENT_NOT_FOUND');
  }

  // Delete from S3 first (ignore if object already removed), then cascade delete in DB
  try {
    await deleteObject(doc.s3Key);
  } catch (err) {
    logger.warn(
      { err, s3Key: doc.s3Key },
      'Could not delete S3 object (continuing DB cleanup)',
    );
  }

  await prisma.document.delete({ where: { id: doc.id } });
}

interface RawChunkMatch {
  id: string;
  document_id: string;
  document_title: string;
  content: string;
  similarity: number;
}

export async function searchKnowledgeBase(params: {
  tenantId: string;
  query: string;
  aiProvider?: string;
  topK?: number;
  minSimilarity?: number;
}): Promise<RetrievedChunkDTO[]> {
  const provider = getAiProvider(params.aiProvider);
  const queryVector = await provider.embedText(params.query);
  const vectorLiteral = toVectorLiteral(queryVector);
  const limit = Math.min(Math.max(params.topK ?? 5, 1), 15);
  const minSimilarity = params.minSimilarity ?? 0.35;

  // Strictly scoped to params.tenantId + uses HNSW vector index (<=>)
  const rows = await prisma.$queryRaw<RawChunkMatch[]>`
    SELECT
      dc.id,
      dc.document_id,
      d.title AS document_title,
      dc.content,
      1 - (dc.embedding <=> ${vectorLiteral}::vector) AS similarity
    FROM document_chunks dc
    INNER JOIN documents d ON d.id = dc.document_id
    WHERE dc.tenant_id = ${params.tenantId}
      AND d.status = 'READY'
      AND dc.embedding IS NOT NULL
    ORDER BY dc.embedding <=> ${vectorLiteral}::vector ASC
    LIMIT ${limit}
  `;

  return rows
    .map((row) => ({
      id: row.id,
      documentId: row.document_id,
      documentTitle: row.document_title,
      content: row.content,
      similarity: Number(Number(row.similarity).toFixed(4)),
    }))
    .filter((chunk) => chunk.similarity >= minSimilarity);
}
