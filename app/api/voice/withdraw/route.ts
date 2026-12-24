import { fail, json, playerPost } from '@/lib/server/http';
import { viewCall, withdrawTurn } from '@/lib/server/voice';

export function POST(request: Request): Promise<Response> {
  return playerPost(request, async ({ config, store, callId, body }) => {
    const result = await withdrawTurn(store, callId, typeof body.turnId === 'string' ? body.turnId : undefined);
    if (result !== 'done') return fail(result, 409);
    const view = await viewCall(store, config, callId);
    return view ? json(view) : fail('no_such_call', 404);
  });
}
