import { voiceConfig } from '@/lib/server/config';
import { fail, json, readJson } from '@/lib/server/http';
import { clientAddress, createLimiter, network } from '@/lib/server/rate-limit';
import { getStore } from '@/lib/server/store';
import { callerId, sameSecret } from '@/lib/server/tokens';
import { startCall } from '@/lib/server/voice';

const STATUS = { daily_limit: 429, caller_limit: 429, busy: 429, agent_failed: 502 } as const;

// Also slows down guessing of the access code.
const allow = createLimiter({ limit: 8, windowMs: 10 * 60_000 });

export async function POST(request: Request): Promise<Response> {
  const config = voiceConfig();
  if (!config) return fail('not_configured', 503);
  if (request.headers.get('sec-fetch-site') === 'cross-site') return fail('forbidden', 403);
  if (!allow(clientAddress(request))) return fail('rate_limited', 429);
  const body = await readJson(request);
  const given = typeof body?.accessCode === 'string' ? body.accessCode.trim() : '';
  const known = config.accessCode !== '' && sameSecret(given, config.accessCode);
  if (!known && (given || !config.open)) return fail('wrong_code', 401);
  // With the code, only the day's minutes for everybody count.
  const caller = known ? undefined : callerId(network(clientAddress(request)), config.signingSecret);
  const started = await startCall(getStore(), config, request.signal, caller);
  return typeof started === 'string' ? fail(started, STATUS[started]) : json(started);
}
