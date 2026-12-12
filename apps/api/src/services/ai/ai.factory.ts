import type { AiProviderName } from '@ai-bot/shared';
import { env } from '../../config/env.js';
import type { AiProvider } from './ai.types.js';
import { GeminiProvider } from './gemini.provider.js';
import { OpenAiProvider } from './openai.provider.js';

const providerCache = new Map<AiProviderName, AiProvider>();

export function getAiProvider(preferred?: string): AiProvider {
  const name: AiProviderName =
    preferred === 'openai' || preferred === 'gemini'
      ? preferred
      : env.AI_PROVIDER;

  const cached = providerCache.get(name);
  if (cached) return cached;

  const instance: AiProvider =
    name === 'openai' ? new OpenAiProvider() : new GeminiProvider();

  providerCache.set(name, instance);
  return instance;
}
