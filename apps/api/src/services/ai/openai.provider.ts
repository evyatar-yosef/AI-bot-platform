import OpenAI from 'openai';
import type { ChatCompletionMessageParam } from 'openai/resources/chat/completions';
import { env } from '../../config/env.js';
import { AppError } from '../../middleware/errorHandler.js';
import {
  EMBEDDING_DIMENSIONS,
  type AiProvider,
  type AiStreamEvent,
  type GenerateReplyParams,
  type StreamReplyWithToolsParams,
} from './ai.types.js';

const OPENAI_CHAT_MODEL = 'gpt-4o-mini';
const OPENAI_EMBEDDING_MODEL = 'text-embedding-3-small';

export class OpenAiProvider implements AiProvider {
  public readonly name = 'openai' as const;
  private readonly client: OpenAI;

  constructor() {
    if (!env.OPENAI_API_KEY) {
      throw new AppError(
        'OPENAI_API_KEY is not configured on the server',
        500,
        'AI_PROVIDER_NOT_CONFIGURED',
      );
    }
    this.client = new OpenAI({ apiKey: env.OPENAI_API_KEY });
  }

  async embedText(text: string): Promise<number[]> {
    const [vector] = await this.embedBatch([text]);
    return vector;
  }

  async embedBatch(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) return [];

    const response = await this.client.embeddings.create({
      model: OPENAI_EMBEDDING_MODEL,
      input: texts,
      dimensions: EMBEDDING_DIMENSIONS,
    });

    return response.data.map((item) => item.embedding);
  }

  async generateReply(params: GenerateReplyParams): Promise<string> {
    const response = await this.client.chat.completions.create({
      model: OPENAI_CHAT_MODEL,
      temperature: params.temperature ?? 0.3,
      messages: [
        { role: 'system', content: params.systemPrompt },
        ...params.messages.map((m) => ({
          role: m.role,
          content: m.content,
        })),
      ],
    });

    return response.choices[0]?.message?.content?.trim() ?? '';
  }

  async *streamReplyWithTools(
    params: StreamReplyWithToolsParams,
  ): AsyncGenerator<AiStreamEvent> {
    const messages: ChatCompletionMessageParam[] = [
      { role: 'system', content: params.systemPrompt },
      ...params.messages.map((m) => ({
        role: m.role,
        content: m.content,
      })),
    ];

    const tools =
      params.tools && params.tools.length > 0
        ? params.tools.map((t) => ({
            type: 'function' as const,
            function: {
              name: t.name,
              description: t.description,
              parameters: t.parameters as unknown as Record<string, unknown>,
            },
          }))
        : undefined;

    const maxRounds = params.maxToolRounds ?? 4;

    for (let round = 0; round < maxRounds; round++) {
      const stream = await this.client.chat.completions.create({
        model: OPENAI_CHAT_MODEL,
        temperature: params.temperature ?? 0.3,
        messages,
        tools,
        stream: true,
      });

      const toolCallAcc = new Map<
        number,
        { id: string; name: string; arguments: string }
      >();

      for await (const chunk of stream) {
        const delta = chunk.choices[0]?.delta;
        if (!delta) continue;

        if (delta.content) {
          yield { type: 'delta', text: delta.content };
        }

        if (delta.tool_calls) {
          for (const tc of delta.tool_calls) {
            const existing = toolCallAcc.get(tc.index) ?? {
              id: tc.id ?? '',
              name: tc.function?.name ?? '',
              arguments: '',
            };
            if (tc.id) existing.id = tc.id;
            if (tc.function?.name) existing.name = tc.function.name;
            if (tc.function?.arguments) {
              existing.arguments += tc.function.arguments;
            }
            toolCallAcc.set(tc.index, existing);
          }
        }
      }

      if (toolCallAcc.size === 0 || !params.executeTool) {
        return;
      }

      const calls = Array.from(toolCallAcc.values());
      messages.push({
        role: 'assistant',
        content: null,
        tool_calls: calls.map((c) => ({
          id: c.id,
          type: 'function',
          function: { name: c.name, arguments: c.arguments },
        })),
      });

      for (const call of calls) {
        let parsedArgs: Record<string, unknown> = {};
        try {
          parsedArgs = JSON.parse(call.arguments || '{}') as Record<
            string,
            unknown
          >;
        } catch {
          parsedArgs = {};
        }

        yield { type: 'tool_call', name: call.name, args: parsedArgs };
        const result = await params.executeTool(call.name, parsedArgs);
        yield { type: 'tool_result', name: call.name, result };

        messages.push({
          role: 'tool',
          tool_call_id: call.id,
          content: JSON.stringify(result),
        });
      }
    }
  }
}
