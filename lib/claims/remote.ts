import type { TurnAi } from '@/lib/engine/types';
import { isRecord, parseReading } from './reading';

// A little longer than the server's own model deadlines, to cover the network.
const READ_TIMEOUT_MS = 2500;
const CHAT_TIMEOUT_MS = 3500;

/** The route's `result`, or null on any failure. */
async function post(path: string, body: unknown, timeout: number): Promise<unknown> {
  try {
    const response = await fetch(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeout),
    });
    if (!response.ok) return null;
    const data: unknown = await response.json();
    return isRecord(data) ? data.result : null;
  } catch {
    return null;
  }
}

export const remoteAi: TurnAi = {
  async read(input) {
    return parseReading(await post('/api/ai/read', input, READ_TIMEOUT_MS), input);
  },
  async chat(input) {
    // Trimmed to the route's limits, so a long call is not rejected as bad input.
    const history = input.history
      .filter((line) => line.text.trim())
      .slice(-12)
      .map((line) => ({ who: line.who, text: line.text.slice(0, 400) }));
    const result = await post('/api/ai/chat', { ...input, history }, CHAT_TIMEOUT_MS);
    return typeof result === 'string' && result ? result : null;
  },
};
