import type { AiProviderName } from '@ai-bot/shared';

export interface AiChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface ToolParameterSchema {
  type: 'object';
  properties: Record<
    string,
    {
      type: 'string' | 'number' | 'boolean';
      description: string;
    }
  >;
  required?: string[];
}

export interface AiToolDefinition {
  name: string;
  description: string;
  parameters: ToolParameterSchema;
}

export type ToolExecutor = (
  name: string,
  args: Record<string, unknown>,
) => Promise<unknown>;

export type AiStreamEvent =
  | { type: 'delta'; text: string }
  | { type: 'tool_call'; name: string; args: Record<string, unknown> }
  | { type: 'tool_result'; name: string; result: unknown };

export interface GenerateReplyParams {
  systemPrompt: string;
  messages: AiChatMessage[];
  temperature?: number;
}

export interface StreamReplyWithToolsParams extends GenerateReplyParams {
  tools?: AiToolDefinition[];
  executeTool?: ToolExecutor;
  maxToolRounds?: number;
}

export interface AiProvider {
  readonly name: AiProviderName;
  embedText(text: string): Promise<number[]>;
  embedBatch(texts: string[]): Promise<number[][]>;
  generateReply(params: GenerateReplyParams): Promise<string>;
  streamReplyWithTools(
    params: StreamReplyWithToolsParams,
  ): AsyncGenerator<AiStreamEvent>;
}

export const EMBEDDING_DIMENSIONS = 768;
