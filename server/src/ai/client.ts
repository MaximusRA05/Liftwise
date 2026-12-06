import Anthropic from '@anthropic-ai/sdk';
import { CHAT_PROMPT, COACH_PROMPT } from './prompts.js';
import { CHAT_TOOLS } from './tools.js';

export type AiMode = 'chat' | 'coach';
export type AiTurnParams = { mode: AiMode; messages: Anthropic.Beta.BetaMessageParam[] };

export interface AiClient {
  turn(params: AiTurnParams): Promise<Anthropic.Beta.BetaMessage>;
}

export function createAnthropicClient(apiKey: string): AiClient {
  const client = new Anthropic({ apiKey });
  return {
    async turn({ mode, messages }) {
      const stream = client.beta.messages.stream({
        model: 'claude-opus-5-5',
        max_tokens: 16000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: { effort: 'medium' },
        cache_control: { type: 'ephemeral' },
        system: mode === 'chat' ? CHAT_PROMPT : COACH_PROMPT,
        ...(mode === 'chat' ? { tools: CHAT_TOOLS } : {}),
        messages,
      });
      return stream.finalMessage();
    },
  };
}

export { Anthropic };
