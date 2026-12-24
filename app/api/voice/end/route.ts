import { fail, json, playerPost } from '@/lib/server/http';
import { endCall } from '@/lib/server/voice';

export function POST(request: Request): Promise<Response> {
  return playerPost(request, async ({ config, store, callId }) => {
    const view = await endCall(store, config, callId);
    return view ? json(view) : fail('no_such_call', 404);
  });
}
