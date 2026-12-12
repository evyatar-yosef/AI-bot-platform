import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { prisma } from '../../db/prisma.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { AppError } from '../../middleware/errorHandler.js';
import { getAiProvider } from '../../services/ai/ai.factory.js';
import {
  deleteTenantDocument,
  ingestDocument,
  listTenantDocuments,
  searchKnowledgeBase,
} from '../../services/rag/rag.service.js';
import { asyncHandler } from '../../utils/asyncHandler.js';

export const documentRouter = Router();

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'text/plain',
  'text/markdown',
  'text/csv',
  'application/octet-stream', // some browsers send this for .md files
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE_BYTES },
  fileFilter(_req, file, cb) {
    const ext = file.originalname.toLowerCase();
    const validExt =
      ext.endsWith('.pdf') ||
      ext.endsWith('.txt') ||
      ext.endsWith('.md') ||
      ext.endsWith('.csv');

    if (ALLOWED_MIME_TYPES.has(file.mimetype) && validExt) {
      cb(null, true);
      return;
    }

    cb(
      new AppError(
        'Only PDF, TXT, MD, and CSV files up to 10MB are allowed',
        400,
        'INVALID_FILE_TYPE',
      ),
    );
  },
});

const searchSchema = z.object({
  query: z.string().trim().min(2).max(1000),
  topK: z.coerce.number().int().min(1).max(15).optional(),
  generateAnswer: z.boolean().optional().default(false),
});

documentRouter.use(requireAuth);

documentRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const documents = await listTenantDocuments(req.auth!.tenantId);
    res.status(200).json({ documents });
  }),
);

documentRouter.post(
  '/',
  requireRole('OWNER', 'ADMIN'),
  upload.single('file'),
  asyncHandler(async (req, res) => {
    if (!req.file) {
      throw new AppError('File is required (field name: "file")', 400, 'FILE_REQUIRED');
    }

    const tenant = await prisma.tenant.findUnique({
      where: { id: req.auth!.tenantId },
      select: { aiProvider: true },
    });

    const title =
      typeof req.body?.title === 'string' && req.body.title.trim().length > 0
        ? req.body.title.trim().slice(0, 150)
        : req.file.originalname;

    const document = await ingestDocument({
      tenantId: req.auth!.tenantId,
      title,
      file: req.file,
      aiProvider: tenant?.aiProvider,
    });

    res.status(201).json({ document });
  }),
);

documentRouter.delete(
  '/:id',
  requireRole('OWNER', 'ADMIN'),
  asyncHandler(async (req, res) => {
    await deleteTenantDocument(req.auth!.tenantId, String(req.params.id));
    res.status(204).send();
  }),
);

documentRouter.post(
  '/search',
  asyncHandler(async (req, res) => {
    const { query, topK, generateAnswer } = searchSchema.parse(req.body);

    const tenant = await prisma.tenant.findUnique({
      where: { id: req.auth!.tenantId },
      select: { aiProvider: true, systemPrompt: true, name: true },
    });

    const chunks = await searchKnowledgeBase({
      tenantId: req.auth!.tenantId,
      query,
      aiProvider: tenant?.aiProvider,
      topK,
    });

    let answer: string | undefined;
    if (generateAnswer) {
      const context = chunks
        .map(
          (c, idx) =>
            `[Source ${idx + 1}: ${c.documentTitle}]\n${c.content}`,
        )
        .join('\n\n---\n\n');

      const provider = getAiProvider(tenant?.aiProvider);
      answer = await provider.generateReply({
        systemPrompt: `${tenant?.systemPrompt ?? ''}\n\nUse ONLY the following business knowledge base excerpts to answer the user's question. If the answer is not in the excerpts, say you don't have that information.\n\n${context}`,
        messages: [{ role: 'user', content: query }],
      });
    }

    res.status(200).json({ query, chunks, ...(answer !== undefined ? { answer } : {}) });
  }),
);
