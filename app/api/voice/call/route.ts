import { voiceConfig } from '@/lib/server/config';
import { fail, json } from '@/lib/server/http';
import { getStore } from '@/lib/server/store';
import { readToken } from '@/lib/server/tokens';
import { viewCall } from '@/lib/server/voice';

export const dynamic = 'force-dynamic';

export async function GET(request: Request): Promise<Response> {
  const config = voiceConfig();
  if (!config) return fail('not_configured', 503);
  const bearer = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  const callId = readToken('player', bearer, config.signingSecret);
  if (!callId) return fail('unauthorized', 401);
  const view = await viewCall(getStore(), config, callId);
  return view ? json(view) : fail('no_such_call', 404);
}
