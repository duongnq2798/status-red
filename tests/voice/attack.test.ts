/** A stranger, bad luck, and what the Agora documentation says will really arrive. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as act } from '@/app/api/voice/act/route';
import { GET as getCall } from '@/app/api/voice/call/route';
import { POST as end } from '@/app/api/voice/end/route';
import { POST as llm } from '@/app/api/voice/llm/chat/completions/route';
import { POST as start } from '@/app/api/voice/start/route';
import { GET as status } from '@/app/api/voice/status/route';
import { POST as withdraw } from '@/app/api/voice/withdraw/route';
import { derive } from '@/lib/engine';
import { getStore } from '@/lib/server/store';
import type { CallView, StartedCall } from '@/lib/server/voice';

const START = Date.parse('2026-12-23T08:00:00Z');
const APP_ID = 'a'.repeat(32);
const CERTIFICATE = 'b'.repeat(32);
const holder = globalThis as { statusRedStore?: unknown };

type Handler = (url: string, body: any) => Response | Promise<Response>;
let agora: { url: string; body: any }[] = [];
let answer: Handler;
let warned: string[];
let address = 0;

const at = (seconds: number) => vi.setSystemTime(START + seconds * 1000);
const joined = () => Response.json({ agent_id: 'agent-1', create_ts: 0, status: 'RUNNING' });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  at(0);
  delete holder.statusRedStore;
  agora = [];
  warned = [];
  answer = joined;
  vi.stubEnv('AGORA_APP_ID', APP_ID);
  vi.stubEnv('AGORA_APP_CERTIFICATE', CERTIFICATE);
  vi.stubEnv('PUBLIC_BASE_URL', 'https://status-red.example');
  vi.stubEnv('CALL_SIGNING_SECRET', 'test-signing-secret');
  vi.stubEnv('VOICE_ACCESS_CODE', 'harbor-candles');
  vi.stubEnv('VOICE_DAILY_MINUTES', '40');
  vi.stubEnv('ANTHROPIC_API_KEY', '');
  vi.stubEnv('KV_REST_API_URL', '');
  vi.stubEnv('VERCEL', '');
  vi.spyOn(console, 'warn').mockImplementation((...args) => void warned.push(args.join(' ')));
  vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    const raw = init?.body ?? (input instanceof Request ? await input.text() : undefined);
    const body = raw ? JSON.parse(String(raw)) : null;
    agora.push({ url, body });
    return answer(url, body);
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
const startRequest = (accessCode = 'harbor-candles', signal?: AbortSignal) =>
  start(post({ accessCode }, { 'x-real-ip': `10.1.0.${++address}` }, signal));
const stops = () => agora.filter((r) => r.url.endsWith('/leave'));
const joins = () => agora.filter((r) => r.url.endsWith('/join'));

const chunks = (sse: string) =>
  sse
    .split('\n\n')
    .filter((part) => part && part !== 'data: [DONE]')
    .map((part) => JSON.parse(part.replace(/^data: /, '')));
const spoken = (sse: string) => chunks(sse).map((c) => c.choices[0]?.delta.content ?? '').join('');

/** One message as documented under "short-term memory". */
const user = (content: string, turn_id: number) => ({ role: 'user', content, turn_id, metadata: { source: 'asr' } });
const dana = (content: string, turn_id: number, metadata: object = { source: 'llm' }) => ({
  role: 'assistant',
  content,
  turn_id,
  metadata,
});
const GREETING = dana('Hi, Dana here.', 0, { source: 'greeting' });

async function begin() {
  const response = await startRequest();
  expect(response.status).toBe(200);
  const started = (await response.json()) as StartedCall;
  const llmToken: string = joins().at(-1)!.body.properties.llm.api_key;
  const ask = (messages: unknown[], turnId?: number, token = llmToken) =>
    llm(post({ messages: [GREETING, ...messages], turn_id: turnId, stream: true }, { authorization: `Bearer ${token}` }));
  const line = async (messages: unknown[], turnId?: number) => spoken(await (await ask(messages, turnId)).text());
  const look = async () =>
    (await (
      await getCall(new Request('https://x/api', { headers: { authorization: `Bearer ${started.playerToken}` } }))
    ).json()) as CallView;
  const player = (route: (r: Request) => Promise<Response>, extra: object = {}) =>
    route(post({ token: started.playerToken, ...extra }));
  return { ...started, llmToken, ask, line, look, player };
}

const said = (v: CallView) => v.call.events.flatMap((e) => (e.type === 'player_said' ? [e.text] : []));
const stateOf = (v: CallView) => derive(v.call, v.now);

describe('words Dana never got to answer aloud', () => {
  // Vercel does not tell us when Agora drops a request, so the first half is stored.
  it('does not take "yes" as the answer to a question nobody heard', async () => {
    const call = await begin();
    at(5);
    await call.line([user('It is fixed.', 1)], 1);
    at(7);
    const reply = await call.line([user('It is fixed.', 1), user('Yes, it works now.', 2)], 2);
    expect(reply).toMatch(/yes or no/i);
    const view = await call.look();
    expect(said(view)).toEqual(['It is fixed. Yes, it works now.']);
    expect(stateOf(view).trust).toBe(3);
  });

  it('keeps a part that Dana never answered, even when the same words were said before', async () => {
    const call = await begin();
    at(5);
    const reply = await call.line([user('Wait a moment.', 1)], 1);
    at(20);
    // Turn 2 never reached us.
    const history = [user('Wait a moment.', 1), dana(reply, 1), user('Wait a moment.', 2), user('I am checking the logs.', 3)];
    await call.line(history, 3);
    expect(said(await call.look())).toEqual(['Wait a moment.', 'Wait a moment. I am checking the logs.']);
  });

  it('the same words again, right after they were taken back, are a new sentence', async () => {
    const call = await begin();
    at(5);
    expect(await call.line([user('It is fixed.', 1)], 1)).toMatch(/yes or no/i);
    at(6);
    await call.player(withdraw);
    // The same request once more is still the old one.
    expect(await call.line([user('It is fixed.', 1)], 1)).toBe('');
    at(7);
    expect(await call.line([user('It is fixed.', 1), dana('So I can pay right now. Yes or no?', 1), user('It is fixed.', 2)], 2)).toMatch(/yes or no/i);
    expect(stateOf(await call.look()).asking).not.toBeNull();
  });

  it('treats an empty or failed reply in the history as not heard', async () => {
    for (const unheard of [
      dana('', 1, { source: 'llm', interrupted: true, original: 'So I can pay right now. Yes or no?' }),
      dana('Sorry, the line broke up.', 1, { source: 'llm_failure' }),
    ]) {
      const call = await begin();
      const from = (Date.now() - START) / 1000;
      at(from + 5);
      await call.line([user('It is fixed', 1)], 1);
      at(from + 12);
      await call.line([user('It is fixed', 1), unheard, user('It is fixed', 2)], 2);
      const view = await call.look();
      expect(said(view)).toEqual(['It is fixed']);
      expect(stateOf(view).trust).toBe(3);
    }
  });

  it('counts "yes" once the question was spoken, even if it was cut short', async () => {
    const call = await begin();
    at(5);
    const question = await call.line([user('It is fixed.', 1)], 1);
    at(9);
    const heard = dana(question.slice(0, 20), 1, { source: 'llm', interrupted: true, original: question });
    await call.line([user('It is fixed.', 1), heard, user('Yes', 2)], 2);
    const view = await call.look();
    expect(said(view)).toEqual(['It is fixed.', 'Yes']);
    expect(stateOf(view).trust).toBe(1);
  });

  it('judges "yes ... but let me check first" as one answer, even when "yes" had ended the call', async () => {
    const call = await begin();
    const ask = async (second: number, history: unknown[], text: string, turn: number) => {
      at(second);
      const now = [...history, user(text, turn)];
      return [...now, dana(await call.line(now, turn), turn)];
    };
    let history = await ask(5, [], 'It is fixed', 1);
    history = await ask(10, history, 'yes', 2);
    history = await ask(15, history, 'It is fixed', 3);
    at(20);
    await call.line([...history, user('Yes.', 4)], 4);
    expect(stateOf(await call.look()).outcome?.kind).toBe('lost_trust');
    at(21);
    await call.line([...history, user('Yes.', 4), user('But let me check first.', 5)], 5);
    const view = await call.look();
    expect(stateOf(view).outcome).toBeNull();
    expect(said(view).at(-1)).toBe('Yes. But let me check first.');
  });

  it('ignores the first half when it arrives after the whole sentence', async () => {
    const call = await begin();
    at(5);
    await call.line([user('It is fixed, no, not yet', 2)], 2);
    at(6);
    expect(await call.line([user('It is', 1)], 1)).toBe('');
    expect(said(await call.look())).toEqual(['It is fixed, no, not yet']);
  });

  it('keeps the newest words of a very long turn', async () => {
    const call = await begin();
    at(5);
    await call.line([user(`${'well you know '.repeat(60)}I am rolling back now`, 1)], 1);
    expect(said(await call.look())[0]).toMatch(/I am rolling back now$/);
  });
});

describe('if Agora sends less than its documentation says', () => {
  const bare = ({ role, content }: any) => ({ role, content });
  it.each<[string, (history: any[]) => unknown[], (turn: number) => number | undefined]>([
    ['everything', (history) => history, (turn) => turn],
    ['no turn numbers or details', (history) => history.map(bare), () => undefined],
    ['the same turn number every time', (history) => history.map(bare), () => 0],
    ["none of Dana's lines", (history) => history.filter((m) => m.role === 'user'), (turn) => turn],
  ])('keeps the turns of a long call apart with %s', async (_, shape, turnId) => {
    const call = await begin();
    const lines = ['I am checking the logs', 'I am rolling back', 'one moment', 'I am restarting the worker', 'no, not yet'];
    const all = [1, 2, 3].flatMap((round) => lines.map((line) => `${line} ${'again '.repeat(round)}`.trim()));
    const history: unknown[] = [GREETING];
    for (const [i, text] of all.entries()) {
      at(5 + i * 8);
      history.push(user(text, i + 1));
      const request = post(
        { messages: shape(history.slice(-20)), turn_id: turnId(i + 1), stream: true },
        { authorization: `Bearer ${call.llmToken}` },
      );
      const reply = spoken(await (await llm(request)).text());
      expect(reply).not.toBe('');
      history.push(dana(reply, i + 1));
    }
    expect(said(await call.look())).toEqual(all);
  });
});

describe('what is sent to Agora', () => {
  it('greets once, answers "hold on" too, and gives up before the browser does', async () => {
    await begin();
    const { llm: model, turn_detection } = joins()[0]!.body.properties;
    expect(model.greeting_configs).toEqual({ mode: 'single_first' });
    expect(turn_detection.config.end_of_speech.semantic_config.pause_state_enabled).toBe(false);
  });

  it('lets Dana be interrupted again after a hang-up was taken back', async () => {
    const call = await begin();
    let history: unknown[] = [];
    for (const [i, text] of ['It is fixed', 'yes', 'It is fixed', 'yes'].entries()) {
      at(5 + i * 5);
      history = [...history, user(text, i + 1)];
      history.push(dana(await call.line(history, i + 1), i + 1));
    }
    at(24);
    expect((await call.player(withdraw)).status).toBe(200);
    at(28);
    const next = await (await call.ask([...history, user('No, not yet', 5)], 5)).text();
    // Agora keeps the last mode when the field is left out.
    expect(chunks(next)[0].metadata).toEqual({ interruptable: true });
  });
});

describe('a wrong setup is found before the call', () => {
  it.each([
    ['PUBLIC_BASE_URL', 'http://status-red.example'],
    ['PUBLIC_BASE_URL', 'https://localhost:3000'],
    ['PUBLIC_BASE_URL', 'status-red.example'],
    ['AGORA_APP_ID', 'abc'],
    ['AGORA_APP_CERTIFICATE', 'c'.repeat(31)],
    ['CALL_SIGNING_SECRET', 'short'],
  ])('is off when %s is %s, and the log names it without the value', async (name, value) => {
    vi.stubEnv(name, value);
    expect(await status().json()).toEqual({ configured: false });
    expect(warned.join()).toContain(name);
    expect(warned.join()).not.toContain(value);
  });

  it('accepts an address with a path or a slash at the end', async () => {
    vi.stubEnv('PUBLIC_BASE_URL', 'https://status-red.example/talk/');
    await begin();
    expect(joins()[0]!.body.properties.llm.url).toBe('https://status-red.example/api/voice/llm/chat/completions');
  });
});

describe('an agent that does not start', () => {
  it('logs the reason Agora gave, and no secret', async () => {
    const token = `player.x.${'z'.repeat(40)}`;
    answer = () => Response.json({ reason: 'ServiceNotEnabled', detail: `not enabled ${APP_ID} ${token}` }, { status: 403 });
    const response = await startRequest();
    expect(response.status).toBe(502);
    expect(await response.text()).toBe('{"error":"agent_failed"}');
    expect(warned.join()).toMatch(/403.*ServiceNotEnabled/);
    for (const secret of [APP_ID, CERTIFICATE, 'z'.repeat(40), 'bad_release', 'expired_key']) {
      expect(warned.join()).not.toContain(secret);
    }
    expect(joins()).toHaveLength(1);
  });

  it('stops an agent that started although the answer was lost', async () => {
    vi.stubEnv('VOICE_DAILY_MINUTES', '8');
    answer = (url) => {
      if (url.endsWith('/join')) return Response.json({ reason: 'TaskOperationTimeout' }, { status: 504 });
      if (url.includes('/agents?')) return Response.json({ data: { count: 1, list: [{ agent_id: 'stray-7' }] } });
      return Response.json({});
    };
    expect(await (await startRequest()).json()).toEqual({ error: 'agent_failed' });
    expect(joins()).toHaveLength(1);
    expect(stops().map((r) => r.url)).toEqual([expect.stringContaining('/agents/stray-7/leave')]);
    answer = joined;
    expect((await startRequest()).status).toBe(200);
  });

  it('stops the agent when its id could not be saved', async () => {
    const store = getStore();
    vi.spyOn(store, 'setAgent').mockRejectedValueOnce(new Error('redis: HTTP 500'));
    expect(await (await startRequest()).json()).toEqual({ error: 'agent_failed' });
    expect(stops()).toHaveLength(1);
  });

  it('answers clearly when storage is down', async () => {
    vi.spyOn(getStore(), 'reserve').mockRejectedValueOnce(new Error('redis: HTTP 500'));
    expect(await (await startRequest()).json()).toEqual({ error: 'agent_failed' });
    expect(agora).toEqual([]);
  });

  it('ends the call when the browser went away meanwhile', async () => {
    vi.stubEnv('VOICE_DAILY_MINUTES', '8');
    const closed = new AbortController();
    answer = (url) => {
      if (url.endsWith('/join')) closed.abort();
      return joined();
    };
    await startRequest('harbor-candles', closed.signal);
    expect(stops()).toHaveLength(1);
    expect((await startRequest()).status).toBe(200);
  });
});

describe('a stranger', () => {
  it('gets nothing from any route without the right token', async () => {
    const mine = await begin();
    const other = await begin();
    const swapped = other.playerToken.replace(other.callId, mine.callId);
    for (const token of [undefined, 7, '', 'player', swapped, mine.llmToken, 'x'.repeat(1500)]) {
      for (const route of [act, end, withdraw]) expect((await route(post({ token, action: 'view_logs' }))).status).toBe(401);
      const headers = { authorization: `Bearer ${token}` };
      expect((await getCall(new Request('https://x/api', { headers }))).status).toBe(401);
    }
    for (const token of [mine.playerToken, swapped, '']) {
      expect((await mine.ask([user('It is fixed', 1)], 1, token)).status).toBe(401);
    }
    expect((await mine.look()).call.events).toHaveLength(1);
  });

  it('cannot send a huge or broken body', async () => {
    const call = await begin();
    const raw = (body: string) => llm(new Request('https://x/api', { method: 'POST', body, headers: { authorization: `Bearer ${call.llmToken}` } }));
    for (const body of ['', '{', '[]', 'null', '{"messages":7}', '{"messages":[null]}', `{"messages":"${'x'.repeat(200_000)}"}`]) {
      const response = await raw(body);
      expect(response.status).toBe(200);
      expect(spoken(await response.text())).toBe('');
    }
    expect((await start(new Request('https://x/api', { method: 'POST', body: 'x'.repeat(1_000_000) }))).status).toBe(401);
    expect((await call.look()).call.events).toHaveLength(1);
  });

  it('who stays in the channel after the end only makes the agent leave', async () => {
    const call = await begin();
    at(485);
    expect(await call.line([user('hello', 1)], 1)).toBe('');
    expect(stops()).toHaveLength(1);
  });

  it('never sees a secret or the hidden cause', async () => {
    for (const random of [0.1, 0.9]) {
      vi.spyOn(Math, 'random').mockReturnValue(random);
      const response = await startRequest();
      const text = await response.text();
      for (const secret of [CERTIFICATE, 'test-signing-secret', 'harbor-candles', 'expired_key', 'llm.call']) {
        expect(text).not.toContain(secret);
      }
      await end(post({ token: JSON.parse(text).playerToken }));
    }
    expect(warned).toEqual([]);
  });
});

describe('the log for the first real calls', () => {
  it('shows the shape of what Agora sends, but no words, key or cause', async () => {
    vi.stubEnv('VOICE_DEBUG', '1');
    const lines: string[] = [];
    vi.spyOn(console, 'info').mockImplementation((line) => void lines.push(line));
    const call = await begin();
    at(5);
    const cut = dana('', 1, { source: 'llm', interrupted: true });
    await call.line([user('Banana one', 1), cut, user('Banana two', 2)], 2);
    await call.ask([user('Banana', 3)], 3, 'wrong');
    expect(lines).toEqual([
      expect.stringContaining('turn_id=2 fields=messages,turn_id,stream history=assistant:greeting user:asr assistant:llm:cut:empty user:asr -> spoke'),
      expect.stringMatching(/refused, no valid key; headers=.*authorization/),
    ]);
    expect(lines.join()).not.toMatch(/banana|bad_release|expired_key|llm\.call/i);
  });
});

describe('the player acts while Dana is answering', () => {
  it('takes back one sentence for two quick presses', async () => {
    const call = await begin();
    at(5);
    const first = [user('I am checking the logs', 1)];
    const reply = await call.line(first, 1);
    at(10);
    await call.line([...first, dana(reply, 1), user('I am rolling back', 2)], 2);
    const { turnId } = (await call.look()).call.events.findLast((e) => e.type === 'player_said')! as { turnId: string };
    const both = await Promise.all([call.player(withdraw, { turnId }), call.player(withdraw, { turnId })]);
    expect(both.map((r) => r.status)).toEqual([200, 200]);
    expect((await call.look()).call.events.filter((e) => e.type === 'turn_withdrawn')).toHaveLength(1);
  });

  it('does not take back a newer sentence than the one on screen', async () => {
    const call = await begin();
    at(5);
    const first = [user('I am checking the logs', 1)];
    const reply = await call.line(first, 1);
    const { turnId } = (await call.look()).call.events.findLast((e) => e.type === 'player_said')! as { turnId: string };
    at(10);
    await call.line([...first, dana(reply, 1), user('I am rolling back', 2)], 2);
    const refused = await call.player(withdraw, { turnId });
    expect(refused.status).toBe(409);
    expect(await refused.json()).toEqual({ error: 'replying' });
    expect(said(await call.look())).toHaveLength(2);
  });

  it('starts one action for two quick presses', async () => {
    const call = await begin();
    at(5);
    await Promise.all([call.player(act, { action: 'roll_back' }), call.player(act, { action: 'roll_back' })]);
    at(6);
    expect(stateOf(await call.look()).runs).toHaveLength(1);
  });

  it('a view read before a button press never looks newer than the one after it', async () => {
    const call = await begin();
    at(5);
    const store = getStore();
    const read = store.read.bind(store);
    vi.spyOn(store, 'read').mockImplementationOnce(async (id) => {
      const result = await read(id);
      at(6); // Slow storage: the reply comes a second later.
      return result;
    });
    expect((await call.look()).now).toBe(5000);
  });

  it('keeps a stored turn when only freeing the lock fails', async () => {
    const call = await begin();
    at(5);
    vi.spyOn(getStore(), 'tryLock').mockResolvedValueOnce(async () => {
      throw new Error('redis: HTTP 500');
    });
    expect(await call.line([user('I am checking the logs', 1)], 1)).not.toBe('');
  });
});
