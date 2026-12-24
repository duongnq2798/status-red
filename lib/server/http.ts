/** Server only. What the voice routes share. */
import { isRecord } from '@/lib/claims/reading';
import { voiceConfig, type VoiceConfig } from './config';
import { getStore, type Store } from './store';
import { readToken } from './tokens';

export const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

export const fail = (error: string, status: number) => json({ error }, status);

/** A small JSON object, or null. Stops reading at the limit, so a huge body is never held. */
export async function readJson(request: Request, maxBytes = 2000): Promise<Record<string, unknown> | null> {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder();
  let text = '';
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        return null;
      }
      text += decoder.decode(value, { stream: true });
    }
    const body: unknown = JSON.parse(text + decoder.decode());
    return isRecord(body) ? body : null;
  } catch {
    return null;
  }
}

interface Player {
  config: VoiceConfig;
  store: Store;
  callId: string;
  body: Record<string, unknown>;
}

/**
 * The browser's POST routes. The token is in the body, because a beacon sent
 * while the page closes cannot set headers.
 */
export async function playerPost(request: Request, run: (player: Player) => Promise<Response>): Promise<Response> {
  const config = voiceConfig();
  if (!config) return fail('not_configured', 503);
  const body = await readJson(request);
  const callId = readToken('player', body?.token, config.signingSecret);
  if (!body || !callId) return fail('unauthorized', 401);
  return run({ config, store: getStore(), callId, body });
}
