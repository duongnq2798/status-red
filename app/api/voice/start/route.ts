import { voiceConfig } from '@/lib/server/config';
import { fail, json, readJson } from '@/lib/server/http';
import { clientAddress, createLimiter } from '@/lib/server/rate-limit';
import { getStore } from '@/lib/server/store';
import { sameSecret } from '@/lib/server/tokens';
import { startCall } from '@/lib/server/voice';

const STATUS = { daily_limit: 429, busy: 429, agent_failed: 502 } as const;

// Also slows down guessing of the access code.
const allow = createLimiter({ limit: 8, windowMs: 10 * 60_000 });

export async function POST(request: Request): Promise<Response> {
  const config = voiceConfig();
  if (!config) return fail('not_configured', 503);
  if (!allow(clientAddress(request))) return fail('rate_limited', 429);
  const body = await readJson(request);
  if (typeof body?.accessCode !== 'string' || !sameSecret(body.accessCode.trim(), config.accessCode)) {
    return fail('wrong_code', 401);
  }
  const started = await startCall(getStore(), config, request.signal);
  return typeof started === 'string' ? fail(started, STATUS[started]) : json(started);
}
