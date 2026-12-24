/**
 * Agora calls this as its language model (OpenAI chat completions, streamed).
 * No model decides here: the game does, and its lines are streamed back.
 */
import { voiceConfig } from '@/lib/server/config';
import { fail, readJson } from '@/lib/server/http';
import { modelForPlayers } from '@/lib/server/model';
import { getStore } from '@/lib/server/store';
import { readToken } from '@/lib/server/tokens';
import { parseHeard, playTurn, shapeOf, type Reply } from '@/lib/server/turns';
import { viewCall } from '@/lib/server/voice';

const MAX_BODY_BYTES = 100_000;

function stream({ text, interruptable }: Reply): Response {
  const base = { id: `chatcmpl-${crypto.randomUUID()}`, created: Math.floor(Date.now() / 1000), model: 'status-red' };
  const chunk = (delta: object, finish: 'stop' | null = null) => ({
    ...base,
    object: 'chat.completion.chunk',
    choices: [{ index: 0, delta, finish_reason: finish }],
  });
  const chunks: object[] = [
    // Agora's extension, read only in the first chunk: may the player talk over this line?
    ...(text && interruptable !== undefined
      ? [{ ...base, object: 'chat.completion.custom_metadata', choices: [], metadata: { interruptable } }]
      : []),
    chunk({ role: 'assistant', content: '' }),
    ...(text ? [chunk({ content: text })] : []),
    chunk({}, 'stop'),
  ];
  const body = chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join('') + 'data: [DONE]\n\n';
  return new Response(body, {
    headers: { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform' },
  });
}

export async function POST(request: Request): Promise<Response> {
  const config = voiceConfig();
  if (!config) return fail('not_configured', 503);
  const bearer = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  const callId = readToken('llm', bearer, config.signingSecret);
  // Off by default. Never logs words, keys or the cause.
  const log = (line: string) => process.env.VOICE_DEBUG === '1' && console.info(`voice llm: ${line}`);
  if (!callId) {
    log(`refused, no valid key; headers=${[...request.headers.keys()]}`);
    return fail('unauthorized', 401);
  }
  const startedAt = Date.now();
  const body = await readJson(request, MAX_BODY_BYTES);
  const heard = parseHeard(body);
  if (!heard) {
    // Nothing new from the player, so Dana stays quiet.
    log(`${shapeOf(body)} -> not a new sentence`);
    return stream({ text: '' });
  }
  const store = getStore();
  const reply = await playTurn(store, callId, heard, {
    ai: modelForPlayers() ?? undefined,
    signal: request.signal,
  });
  log(`${shapeOf(body)} -> ${reply?.text ? 'spoke' : 'silent'} after ${Date.now() - startedAt} ms, dropped=${request.signal.aborted}`);
  if (!reply) return fail('no_such_call', 404);
  // Someone still talking after the end, with no browser polling, must not keep the agent here.
  if (!reply.text) await viewCall(store, config, callId);
  return stream(reply);
}