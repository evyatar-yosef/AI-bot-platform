import { Router } from 'express';
import { prisma } from '../../db/prisma.js';
import { requireAuth } from '../../middleware/auth.js';
import { AppError } from '../../middleware/errorHandler.js';
import { asyncHandler } from '../../utils/asyncHandler.js';

export const conversationRouter = Router();

conversationRouter.use(requireAuth);

conversationRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const conversations = await prisma.conversation.findMany({
      where: { tenantId: req.auth!.tenantId },
      orderBy: { updatedAt: 'desc' },
      take: 50,
      include: {
        _count: { select: { messages: true } },
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { content: true, role: true, createdAt: true },
        },
      },
    });

    res.status(200).json({
      conversations: conversations.map((c) => ({
        id: c.id,
        visitorId: c.visitorId,
        messageCount: c._count.messages,
        lastMessage: c.messages[0]?.content ?? null,
        updatedAt: c.updatedAt.toISOString(),
        createdAt: c.createdAt.toISOString(),
      })),
    });
  }),
);

conversationRouter.get(
  '/:id/messages',
  asyncHandler(async (req, res) => {
    const conversation = await prisma.conversation.findFirst({
      where: { id: String(req.params.id), tenantId: req.auth!.tenantId },
    });

    if (!conversation) {
      throw new AppError('Conversation not found', 404, 'CONVERSATION_NOT_FOUND');
    }

    const messages = await prisma.message.findMany({
      where: { conversationId: conversation.id, tenantId: req.auth!.tenantId },
      orderBy: { createdAt: 'asc' },
    });

    res.status(200).json({
      conversationId: conversation.id,
      visitorId: conversation.visitorId,
      messages: messages.map((m) => ({
        id: m.id,
        role: m.role.toLowerCase(),
        content: m.content,
        createdAt: m.createdAt.toISOString(),
      })),
    });
  }),
);
