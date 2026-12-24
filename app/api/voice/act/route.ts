import { ACTIONS } from '@/lib/engine';
import type { ActionId } from '@/lib/engine/types';
import { fail, json, playerPost } from '@/lib/server/http';
import { actOnCall } from '@/lib/server/voice';

const isAction = (value: unknown): value is ActionId => typeof value === 'string' && Object.hasOwn(ACTIONS, value);

export function POST(request: Request): Promise<Response> {
  return playerPost(request, async ({ config, store, callId, body }) => {
    if (!isAction(body.action)) return fail('bad_request', 400);
    const view = await actOnCall(store, config, callId, body.action);
    return view ? json(view) : fail('no_such_call', 404);
  });
}
