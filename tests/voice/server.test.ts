import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as act } from '@/app/api/voice/act/route';
import { GET as getCall } from '@/app/api/voice/call/route';
import { POST as end } from '@/app/api/voice/end/route';
import { POST as llm } from '@/app/api/voice/llm/chat/completions/route';
import { POST as start } from '@/app/api/voice/start/route';
import { GET as status } from '@/app/api/voice/status/route';
import { POST as withdraw } from '@/app/api/voice/withdraw/route';
import { derive } from '@/lib/engine';
import type { CauseId } from '@/lib/engine/types';
import { DAILY_MODEL_CALLS } from '@/lib/server/model';
import { getStore } from '@/lib/server/store';
import { createToken, readToken } from '@/lib/server/tokens';
import type { CallView, StartedCall } from '@/lib/server/voice';

const START = Date.parse('2026-12-23T08:00:00Z');
const SECRET = 'test-signing-secret';
const holder = globalThis as { statusRedStore?: unknown };

let agora: { url: string; body: any }[] = [];
let failAgent = false;
let address = 0;

/** Seconds since the first call started. */
const at = (seconds: number) => vi.setSystemTime(START + seconds * 1000);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  at(0);
  delete holder.statusRedStore;
  agora = [];
  failAgent = false;
  vi.stubEnv('AGORA_APP_ID', 'a'.repeat(32));
  vi.stubEnv('AGORA_APP_CERTIFICATE', 'b'.repeat(32));
  vi.stubEnv('PUBLIC_BASE_URL', 'https://status-red.example/');
  vi.stubEnv('CALL_SIGNING_SECRET', SECRET);
  vi.stubEnv('VOICE_ACCESS_CODE', 'harbor-candles');
  vi.stubEnv('VOICE_DAILY_MINUTES', '40');
  vi.stubEnv('ANTHROPIC_API_KEY', '');
  vi.stubEnv('KV_REST_API_URL', '');
  vi.stubEnv('VERCEL', '');
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    const raw = init?.body ?? (input instanceof Request ? await input.text() : undefined);
    agora.push({ url, body: raw ? JSON.parse(String(raw)) : null });
    if (failAgent) return new Response('{"detail":"no"}', { status: 400 });
    return Response.json({ agent_id: 'agent-1', create_ts: 0, status: 'RUNNING' });
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const post = (body: unknown, headers: Record<string, string> = {}, signal?: AbortSignal) =>
  new Request('https://status-red.example/api', { method: 'POST', body: JSON.stringify(body), headers, signal });

const startRequest = (accessCode = 'harbor-candles', ip = `10.0.0.${++address}`) =>
  start(post({ accessCode }, { 'x-real-ip': ip }));

const stops = () => agora.filter((r) => r.url.endsWith('/leave'));
const joins = () => agora.filter((r) => r.url.endsWith('/join'));

async function begin() {
  const response = await startRequest();
  expect(response.status).toBe(200);
  const started = (await response.json()) as StartedCall;
  const llmToken: string = joins().at(-1)!.body.properties.llm.api_key;

  const history: { role: string; content: string }[] = [{ role: 'assistant', content: 'Hi, Dana here.' }];
  let turn = 0;

  const ask = (messages: unknown[], turnId: number, signal?: AbortSignal, token = llmToken) =>
    llm(post({ messages, turn_id: turnId, stream: true }, { authorization: `Bearer ${token}` }, signal));

  /** A new sentence, answered in full, as Agora would send it. */
  const say = async (text: string) => {
    history.push({ role: 'user', content: text });
    const line = spoken(await (await ask(history, ++turn)).text());
    if (line) history.push({ role: 'assistant', content: line });
    return line;
  };

  const look = async () =>
    (await (
      await getCall(new Request('https://x/api', { headers: { authorization: `Bearer ${started.playerToken}` } }))
    ).json()) as CallView;

  const player = (route: (r: Request) => Promise<Response>, extra: object = {}) =>
    route(post({ token: started.playerToken, ...extra }));

  return { ...started, llmToken, ask, say, look, player, history };
}

const chunks = (sse: string) =>
  sse
    .split('\n\n')
    .filter((part) => part && part !== 'data: [DONE]')
    .map((part) => JSON.parse(part.replace(/^data: /, '')));

const spoken = (sse: string) => chunks(sse).map((c) => c.choices[0]?.delta.content ?? '').join('');

const said = (v: CallView) => v.call.events.flatMap((e) => (e.type === 'player_said' ? [e.text] : []));

it('a spoken call asks the model within the daily total of all players, and goes on without it above that', async () => {
  vi.stubEnv('ANTHROPIC_API_KEY', 'test-key');
  const call = await begin();
  const asked = () => agora.filter((r) => r.url.startsWith('https://api.anthropic.com/')).length;
  const count = vi.spyOn(getStore(), 'countModelCall');
  at(5);
  expect(await call.say('It is raining here today.')).toMatch(/\w/);
  expect(asked()).toBeGreaterThan(0);
  expect(count).toHaveBeenCalledTimes(asked());

  const before = asked();
  count.mockResolvedValue(DAILY_MODEL_CALLS + 1);
  at(10);
  expect(await call.say('It rains a lot tonight.')).toMatch(/\w/);
  expect(count.mock.calls.length).toBeGreaterThan(before);
  expect(asked()).toBe(before);
});

describe('configuration and start', () => {
  it('says only whether voice is set up', async () => {
    expect(await status().json()).toEqual({ configured: true, open: false });
    vi.stubEnv('CALL_SIGNING_SECRET', '');
    expect(await status().json()).toEqual({ configured: false });
    expect((await startRequest()).status).toBe(503);
  });

  it('is off on serverless without shared storage', async () => {
    vi.stubEnv('VERCEL', '1');
    expect(await status().json()).toEqual({ configured: false });
  });

  it('refuses a wrong code without starting anything, and slows down guessing', async () => {
    const tries = [];
    for (let i = 0; i < 9; i++) tries.push((await startRequest('nope', '1.2.3.4')).status);
    expect(tries).toEqual([401, 401, 401, 401, 401, 401, 401, 401, 429]);
    expect(agora).toEqual([]);
  });

  it('starts an agent that uses our endpoint and needs no vendor key', async () => {
    const call = await begin();
    const { properties } = joins()[0]!.body;
    expect(properties.llm.url).toBe('https://status-red.example/api/voice/llm/chat/completions');
    expect(properties.llm.vendor).toBe('custom');
    // Speech in and out use Agora's own vendor accounts.
    expect(joins()[0]!.body.preset).toBe('deepgram_nova_3,minimax_speech_2_6_turbo');
    expect(properties.channel).toBe(call.channel);
    expect(properties.remote_rtc_uids).toEqual([String(call.uid)]);
    expect(properties.idle_timeout).toBe(45);
    expect(properties.turn_detection.config.end_of_speech.mode).toBe('semantic');
    expect(properties.llm.greeting_message).toContain('Dana');
    expect(JSON.stringify(joins()[0]!.body)).not.toContain('b'.repeat(32));
    expect(call.rtcToken).toMatch(/^007/);
  });

  it('keeps the two kinds of token apart and lets them expire', async () => {
    const call = await begin();
    expect(readToken('player', call.playerToken, SECRET)).toBe(call.callId);
    expect(readToken('llm', call.playerToken, SECRET)).toBeNull();
    expect((await call.ask([{ role: 'user', content: 'yes' }], 1, undefined, call.playerToken)).status).toBe(401);
    expect((await end(post({ token: call.llmToken }))).status).toBe(401);
    expect(readToken('player', `${call.playerToken}x`, SECRET)).toBeNull();
    expect(readToken('player', createToken('player', 'c', START - 1, SECRET), SECRET)).toBeNull();
    expect(readToken('player', createToken('player', 'c', START + 1, 'other'), SECRET)).toBeNull();
  });

  it('allows three live calls and returns the minutes not used', async () => {
    const calls = [await begin(), await begin(), await begin()];
    expect(await (await startRequest()).json()).toEqual({ error: 'busy' });
    at(61);
    for (const call of calls) await call.player(end);
    // 40 a day, 2 used by each of the three: 34 left is four more reservations of 8.
    for (let i = 0; i < 4; i++) {
      const call = await begin();
      await call.look();
      at(61 + 481 * (i + 1));
      await call.player(end);
    }
    expect(await (await startRequest()).json()).toEqual({ error: 'daily_limit' });
    expect(stops()).toHaveLength(7);
  });

  it('a start that no browser joined gives its line back after 90 seconds, a call that goes on does not', async () => {
    const abandoned = [await begin(), await begin()];
    const used = await begin();
    await used.look();
    at(89);
    expect(await (await startRequest()).json()).toEqual({ error: 'busy' });
    at(91);
    await begin();
    await begin();
    expect(await (await startRequest()).json()).toEqual({ error: 'busy' });
    // Its line is gone, but its agent may still be there.
    await abandoned[0]!.player(end);
    expect(stops()).toHaveLength(1);
    await abandoned[0]!.player(end);
    expect(stops()).toHaveLength(1);
  });

  it('speech alone also joins the call', async () => {
    const call = await begin();
    at(5);
    await call.say('I am checking the logs');
    expect((await getStore().read(call.callId))?.record.joined).toBe(true);
  });

  it.each([
    ['VOICE_DAILY_MINUTES', '120 minutes'],
    ['VOICE_DAILY_MINUTES', '0'],
    ['VOICE_DAILY_MINUTES', '7'],
    ['VOICE_ACCESS_CODE', 'a'],
    ['VOICE_ACCESS_CODE', 'elevenchars'],
  ])('is off, and says why, with %s=%s', async (name, value) => {
    vi.stubEnv(name, value);
    expect(await status().json()).toEqual({ configured: false });
    const said = vi.mocked(console.warn).mock.calls.join(' ');
    expect(said).toContain(name);
    expect(said).not.toContain(`=${value}`);
  });

  describe('open to everybody', () => {
    const from = (ip: string, accessCode?: string) => start(post({ accessCode }, { 'x-real-ip': ip }));
    let seconds = 0;
    /** Joins, stays on the line that long, hangs up. */
    const talk = async (response: Response, length: number) => {
      expect(response.status).toBe(200);
      const { playerToken } = (await response.json()) as StartedCall;
      await getCall(new Request('https://x/api', { headers: { authorization: `Bearer ${playerToken}` } }));
      at((seconds += length));
      await end(post({ token: playerToken }));
    };

    beforeEach(() => {
      vi.stubEnv('VOICE_OPEN', '1');
      vi.stubEnv('VOICE_ACCESS_CODE', '');
      seconds = 0;
    });

    it('needs no code, and says so', async () => {
      expect(await status().json()).toEqual({ configured: true, open: true });
      expect((await from('10.9.0.1', '')).status).toBe(200);
      expect((await from('10.9.0.2')).status).toBe(200);
    });

    it('no other web site can start calls through its visitors', async () => {
      const response = await start(post({}, { 'x-real-ip': '10.9.0.4', 'sec-fetch-site': 'cross-site' }));
      expect(response.status).toBe(403);
      expect(joins()).toHaveLength(0);
    });

    it('keeps the last line and the last minutes for somebody with the code', async () => {
      vi.stubEnv('VOICE_ACCESS_CODE', 'harbor-candles');
      vi.stubEnv('VOICE_DAILY_MINUTES', '40');
      vi.stubEnv('VOICE_OPEN_MINUTES', '16');
      expect((await from('10.9.4.1')).status).toBe(200);
      expect((await from('10.9.4.2')).status).toBe(200);
      expect(await (await from('10.9.4.3')).json()).toEqual({ error: 'busy' });
      await talk(await from('10.9.4.4', 'harbor-candles'), 479);
      at((seconds += 100));
      expect(await (await from('10.9.4.3')).json()).toEqual({ error: 'daily_limit' });
      expect((await from('10.9.4.4', 'harbor-candles')).status).toBe(200);
    });

    it('still refuses a wrong code, and an empty one is not the code', async () => {
      expect((await from('10.9.0.3', 'harbor-candle')).status).toBe(401);
      vi.stubEnv('VOICE_OPEN', '');
      vi.stubEnv('VOICE_ACCESS_CODE', 'harbor-candles');
      expect((await from('10.9.0.3', '')).status).toBe(401);
      expect((await from('10.9.0.3')).status).toBe(401);
    });

    it('one address cannot use up the minutes of the day', async () => {
      vi.stubEnv('VOICE_DAILY_MINUTES', '40');
      for (let i = 0; i < 3; i++) await talk(await from('10.9.1.1'), 479);
      const refused = await from('10.9.1.1');
      expect([refused.status, await refused.json()]).toEqual([429, { error: 'caller_limit' }]);
      expect((await from('10.9.1.2')).status).toBe(200);
    });

    it('short calls give their minutes back to the address', async () => {
      for (let i = 0; i < 8; i++) await talk(await from('10.9.2.1'), 30);
    });

    it('somebody with the code is not held to the minutes of one address', async () => {
      vi.stubEnv('VOICE_ACCESS_CODE', 'harbor-candles');
      vi.stubEnv('VOICE_DAILY_MINUTES', '120');
      for (let i = 0; i < 4; i++) await talk(await from('10.9.3.1', 'harbor-candles'), 479);
    });
  });

  it('gives everything back when the agent cannot start', async () => {
    vi.stubEnv('VOICE_DAILY_MINUTES', '8');
    failAgent = true;
    expect(await (await startRequest()).json()).toEqual({ error: 'agent_failed' });
    failAgent = false;
    expect((await startRequest()).status).toBe(200);
  });
});

describe('the language model endpoint', () => {
  it('streams OpenAI chunks', async () => {
    const call = await begin();
    at(5);
    const response = await call.ask([{ role: 'user', content: 'I am checking the logs' }], 1);
    expect(response.headers.get('content-type')).toContain('text/event-stream');
    const text = await response.text();
    expect(text.endsWith('data: [DONE]\n\n')).toBe(true);
    const [first, content, last] = chunks(text);
    expect(first).toMatchObject({ object: 'chat.completion.chunk', choices: [{ delta: { role: 'assistant' } }] });
    expect(content.choices[0].delta.content.length).toBeGreaterThan(0);
    expect(last.choices[0]).toEqual({ index: 0, delta: {}, finish_reason: 'stop' });
  });

  it('counts a repeated request once and answers it the same way', async () => {
    const call = await begin();
    at(5);
    const messages = [{ role: 'user', content: 'It is fixed' }];
    const [a, b] = await Promise.all([call.ask(messages, 1), call.ask(messages, 1)]);
    const first = spoken(await a.text());
    expect(first).toMatch(/yes or no/i);
    expect(spoken(await b.text())).toBe(first);
    at(12);
    expect(spoken(await (await call.ask(messages, 1)).text())).toBe(first);
    expect(said(await call.look())).toEqual(['It is fixed']);
  });

  it('counts the same words again when they are a new turn', async () => {
    const call = await begin();
    at(5);
    await call.say('I am checking the logs');
    at(20);
    await call.say('I am checking the logs');
    expect(said(await call.look())).toHaveLength(2);
  });

  it('stores nothing for a request that was cancelled', async () => {
    const call = await begin();
    at(5);
    const cancelled = new AbortController();
    const store = getStore();
    const read = store.read.bind(store);
    // The player goes on talking while the reply is being worked out.
    vi.spyOn(store, 'read').mockImplementationOnce(async (id) => {
      const result = await read(id);
      cancelled.abort();
      return result;
    });
    const response = await call.ask([{ role: 'user', content: 'It is' }], 1, cancelled.signal);
    expect(spoken(await response.text())).toBe('');
    expect((await call.look()).call.events).toHaveLength(1);

    // The next request still carries the unanswered words.
    at(7);
    await call.ask([{ role: 'user', content: 'It is' }, { role: 'user', content: 'fixed now' }], 2);
    expect(said(await call.look())).toEqual(['It is fixed now']);
  });

  it('replaces a half sentence with the longer version, without using a withdrawal', async () => {
    const call = await begin();
    at(5);
    await call.ask([{ role: 'user', content: 'It is fixed.' }], 1);
    at(7);
    await call.ask([{ role: 'user', content: 'It is fixed, no, not yet' }], 2);
    const view = await call.look();
    expect(said(view)).toEqual(['It is fixed, no, not yet']);
    expect(view.call.events.filter((e) => e.type === 'client_said')).toHaveLength(2);
    expect(view.call.events.some((e) => e.type === 'turn_withdrawn')).toBe(false);
    expect(derive(view.call, view.now).asking).toBeNull();
  });

  it('keeps two sentences apart when Dana spoke between them', async () => {
    const call = await begin();
    at(5);
    const line = spoken(await (await call.ask([{ role: 'user', content: 'I am checking the logs' }], 1)).text());
    at(8);
    await call.ask(
      [
        { role: 'user', content: 'I am checking the logs' },
        { role: 'assistant', content: line },
        { role: 'user', content: 'I am checking the logs and rolling back' },
      ],
      2,
    );
    expect(said(await call.look())).toEqual(['I am checking the logs', 'I am checking the logs and rolling back']);
  });
  it('reads content given in parts and stays quiet for anything else', async () => {
    const call = await begin();
    at(5);
    const silent = await call.ask([{ role: 'system', content: 'x' }], 1);
    expect(spoken(await silent.text())).toBe('');
    await call.ask([{ role: 'user', content: [{ type: 'text', text: 'I am checking the logs' }] }], 2);
    expect(said(await call.look())).toEqual(['I am checking the logs']);
  });
});

describe('the browser', () => {
  it('learns the cause only when something on screen depends on it', async () => {
    const causes = new Set<CauseId>();
    for (const random of [0.1, 0.9]) {
      vi.spyOn(Math, 'random').mockReturnValue(random);
      at(0);
      const call = await begin();
      expect(call.view.call.cause).toBe('bad_release');
      at(3);
      await call.say('The payment key expired');
      await call.player(act, { action: 'roll_back' });
      expect((await call.look()).call.cause).toBe('bad_release');
      at(10);
      const shown = (await (await call.player(act, { action: 'view_logs' })).json()) as CallView;
      causes.add(shown.call.cause);
      await call.player(end);
    }
    expect(causes).toEqual(new Set(['bad_release', 'expired_key']));
  });

  it('refuses an unknown action', async () => {
    const call = await begin();
    expect((await call.player(act, { action: 'toString' })).status).toBe(400);
  });

  it('takes back two sentences and no more', async () => {
    const call = await begin();
    for (const [i, text] of ['I am checking the logs', 'I am rolling back', 'I am restarting the worker'].entries()) {
      at(5 + i * 5);
      await call.say(text);
    }
    expect((await call.player(withdraw)).status).toBe(200);
    expect((await call.player(withdraw)).status).toBe(200);
    expect(await (await call.player(withdraw)).json()).toEqual({ error: 'limit' });
  });

  it('lets a hang-up be taken back before the agent leaves', async () => {
    const call = await begin();
    for (const [i, text] of ['It is fixed', 'yes', 'It is fixed', 'yes'].entries()) {
      at(5 + i * 5);
      await call.say(text);
    }
    let view = await call.look();
    expect(derive(view.call, view.now).outcome?.kind).toBe('lost_trust');
    expect(stops()).toEqual([]);
    at(28);
    view = (await (await call.player(withdraw)).json()) as CallView;
    expect(derive(view.call, view.now).outcome).toBeNull();
    at(60);
    await call.look();
    expect(stops()).toEqual([]);
  });

  it('stops the agent once, after the last line had time to be heard', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.9);
    const call = await begin();
    at(2);
    await call.player(act, { action: 'restart_worker' });
    at(10);
    await call.say('It is fixed');
    at(14);
    call.history.push({ role: 'user', content: 'yes' });
    const last = await (await call.ask(call.history, 9)).text();
    expect(chunks(last)[0].metadata).toEqual({ interruptable: false });
    at(16);
    const view = await call.look();
    expect(derive(view.call, view.now).outcome?.kind).toBe('won');
    expect(stops()).toEqual([]);
    at(23);
    await call.look();
    await call.look();
    await call.player(end);
    expect(stops()).toHaveLength(1);
    expect(stops()[0]!.url).toContain('agent-1');
  });

  it('ends the call and the agent when the player leaves', async () => {
    const call = await begin();
    at(30);
    const view = (await (await call.player(end)).json()) as CallView;
    expect(derive(view.call, view.now).outcome?.kind).toBe('left');
    expect(stops()).toHaveLength(1);
    expect(spoken(await (await call.ask([{ role: 'user', content: 'hello' }], 1)).text())).toBe('');
  });

  it('stops the agent at eight minutes', async () => {
    const call = await begin();
    at(481);
    const view = await call.look();
    expect(derive(view.call, view.now).outcome?.kind).toBe('time_up');
    expect(stops()).toHaveLength(1);
  });
});
