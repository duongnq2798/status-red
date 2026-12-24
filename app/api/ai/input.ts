import { isRecord } from '@/lib/claims/reading';
import type { TurnAi } from '@/lib/engine/types';
import { modelForPlayers } from '@/lib/server/model';
import { clientAddress, createLimiter } from '@/lib/server/rate-limit';

const MAX_TEXT = 400;
const MAX_HISTORY = 12;
const MAX_BODY_BYTES = 20_000;

const isText = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0 && value.length <= MAX_TEXT;

const isCount = (value: unknown, max: number): value is number =>
  Number.isInteger(value) && (value as number) >= 0 && (value as number) <= max;

export function parseReadInput(body: unknown): Parameters<TurnAi['read']>[0] | null {
  if (!isRecord(body) || !isText(body.text) || typeof body.asking !== 'boolean') return null;
  return { text: body.text, asking: body.asking };
}

export function parseChatInput(body: unknown): Parameters<TurnAi['chat']>[0] | null {
  if (!isRecord(body) || !isText(body.text) || !Array.isArray(body.history)) return null;
  const { text, trust, failedPayments } = body;
  if (body.history.length > MAX_HISTORY || !isCount(trust, 5) || !isCount(failedPayments, 100_000)) return null;
  const history: Parameters<TurnAi['chat']>[0]['history'] = [];
  for (const line of body.history) {
    if (!isRecord(line) || (line.who !== 'player' && line.who !== 'client') || !isText(line.text)) return null;
    history.push({ who: line.who, text: line.text });
  }
  return { text, history, trust, failedPayments };
}

const allow = createLimiter({ limit: 30, windowMs: 60_000 });

const answer = (result: unknown, status = 200) => Response.json({ result }, { status });

/** Stops reading at the limit, so a huge body is never held in memory. Null when too long. */
async function readBody(request: Request): Promise<string | null> {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder();
  let text = '';
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel();
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
}

/** The shared POST flow of both routes. */
export async function handle<T>(
  request: Request,
  parse: (body: unknown) => T | null,
  run: (ai: TurnAi, input: T) => Promise<unknown>,
): Promise<Response> {
  // Another website may not spend our tokens through its visitors. Browsers always send this; a script need not.
  if (request.headers.get('sec-fetch-site') === 'cross-site') return answer(null, 403);
  if (!allow(clientAddress(request))) return answer(null, 429);
  let input: T | null = null;
  try {
    const raw = await readBody(request);
    if (raw !== null) input = parse(JSON.parse(raw));
  } catch {
    // Unreadable body: answered below as bad input.
  }
  if (input === null) return answer(null, 400);
  const ai = modelForPlayers();
  return answer(ai && (await run(ai, input)));
}
