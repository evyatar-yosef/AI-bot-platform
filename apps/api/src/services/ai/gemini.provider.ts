import {
  GoogleGenAI,
  Type,
  type Content,
  type FunctionDeclaration,
  type Part,
} from '@google/genai';
import { env } from '../../config/env.js';
import { AppError } from '../../middleware/errorHandler.js';
import {
  EMBEDDING_DIMENSIONS,
  type AiProvider,
  type AiStreamEvent,
  type AiToolDefinition,
  type GenerateReplyParams,
  type StreamReplyWithToolsParams,
} from './ai.types.js';

const GEMINI_CHAT_MODEL = 'gemini-3.5-flash-lite';
const GEMINI_EMBEDDING_MODEL = 'gemini-embedding-001';

function toGeminiFunctionDeclarations(
  tools: AiToolDefinition[],
): FunctionDeclaration[] {
  return tools.map((tool) => ({
    name: tool.name,
    description: tool.description,
    parameters: {
      type: Type.OBJECT,
      properties: Object.fromEntries(
        Object.entries(tool.parameters.properties).map(([key, prop]) => [
          key,
          {
            type:
              prop.type === 'number'
                ? Type.NUMBER
                : prop.type === 'boolean'
                  ? Type.BOOLEAN
                  : Type.STRING,
            description: prop.description,
          },
        ]),
      ),
      required: tool.parameters.required ?? [],
    },
  }));
}

export class GeminiProvider implements AiProvider {
  public readonly name = 'gemini' as const;
  private readonly client: GoogleGenAI;

  constructor() {
    if (!env.GEMINI_API_KEY) {
      throw new AppError(
        'GEMINI_API_KEY is not configured on the server',
        500,
        'AI_PROVIDER_NOT_CONFIGURED',
      );
    }
    this.client = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
  }

  async embedText(text: string): Promise<number[]> {
    const response = await this.client.models.embedContent({
      model: GEMINI_EMBEDDING_MODEL,
      contents: text,
      config: {
        outputDimensionality: EMBEDDING_DIMENSIONS,
      },
    });

    const values = response.embeddings?.[0]?.values;
    if (!values || values.length !== EMBEDDING_DIMENSIONS) {
      throw new AppError(
        'Failed to generate valid embedding from Gemini',
        502,
        'AI_EMBEDDING_FAILED',
      );
    }

    return values;
  }

  async embedBatch(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) return [];

    const BATCH_SIZE = 20;
    const allVectors: number[][] = [];

    for (let i = 0; i < texts.length; i += BATCH_SIZE) {
      const batch = texts.slice(i, i + BATCH_SIZE);
      const response = await this.client.models.embedContent({
        model: GEMINI_EMBEDDING_MODEL,
        contents: batch,
        config: {
          outputDimensionality: EMBEDDING_DIMENSIONS,
        },
      });

      const embeddings = response.embeddings ?? [];
      if (embeddings.length !== batch.length) {
        throw new AppError(
          'Gemini batch embedding count mismatch',
          502,
          'AI_EMBEDDING_FAILED',
        );
      }

      for (const emb of embeddings) {
        if (!emb.values || emb.values.length !== EMBEDDING_DIMENSIONS) {
          throw new AppError(
            'Invalid embedding dimensions returned from Gemini',
            502,
            'AI_EMBEDDING_FAILED',
          );
        }
        allVectors.push(emb.values);
      }
    }

    return allVectors;
  }

  async generateReply(params: GenerateReplyParams): Promise<string> {
    const response = await this.client.models.generateContent({
      model: GEMINI_CHAT_MODEL,
      contents: params.messages.map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      })),
      config: {
        systemInstruction: params.systemPrompt,
        temperature: params.temperature ?? 0.3,
      },
    });

    return response.text?.trim() ?? '';
  }

  async *streamReplyWithTools(
    params: StreamReplyWithToolsParams,
  ): AsyncGenerator<AiStreamEvent> {
    const contents: Content[] = params.messages.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    }));

    const functionDeclarations =
      params.tools && params.tools.length > 0
        ? toGeminiFunctionDeclarations(params.tools)
        : undefined;

    const maxRounds = params.maxToolRounds ?? 4;

    for (let round = 0; round < maxRounds; round++) {
      const stream = await this.client.models.generateContentStream({
        model: GEMINI_CHAT_MODEL,
        contents,
        config: {
          systemInstruction: params.systemPrompt,
          temperature: params.temperature ?? 0.3,
          ...(functionDeclarations
            ? { tools: [{ functionDeclarations }] }
            : {}),
        },
      });

      const pendingCalls: Array<{
        name: string;
        args: Record<string, unknown>;
      }> = [];
      const modelParts: Part[] = [];

      for await (const chunk of stream) {
        const candidateParts = chunk.candidates?.[0]?.content?.parts;
        if (candidateParts && candidateParts.length > 0) {
          modelParts.push(...candidateParts);
        }

        if (chunk.text) {
          yield { type: 'delta', text: chunk.text };
        }
        if (chunk.functionCalls && chunk.functionCalls.length > 0) {
          for (const fc of chunk.functionCalls) {
            if (fc.name) {
              pendingCalls.push({
                name: fc.name,
                args: (fc.args as Record<string, unknown>) ?? {},
              });
            }
          }
        }
      }

      if (pendingCalls.length === 0 || !params.executeTool) {
        return;
      }

      // Preserve raw model parts (including thoughtSignature required by Gemini 3.x)
      contents.push({
        role: 'model',
        parts: modelParts,
      });

      const responseParts = [];
      for (const call of pendingCalls) {
        yield { type: 'tool_call', name: call.name, args: call.args };
        const result = await params.executeTool(call.name, call.args);
        yield { type: 'tool_result', name: call.name, result };

        responseParts.push({
          functionResponse: {
            name: call.name,
            response:
              typeof result === 'object' && result !== null
                ? (result as Record<string, unknown>)
                : { result },
          },
        });
      }

      contents.push({
        role: 'user',
        parts: responseParts,
      });
    }
  }
}
