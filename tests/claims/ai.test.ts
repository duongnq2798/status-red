import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseChatInput, parseReadInput } from '@/app/api/ai/input';
import { POST as chatRoute } from '@/app/api/ai/chat/route';
import { POST as readRoute } from '@/app/api/ai/read/route';
import { createClaudeAi } from '@/lib/claims/claude';
import { parseReading } from '@/lib/claims/reading';
import { remoteAi } from '@/lib/claims/remote';
import { DAILY_MODEL_CALLS } from '@/lib/server/model';
import { clientAddress, createLimiter } from '@/lib/server/rate-limit';
import { getStore } from '@/lib/server/store';

const create = vi.hoisted(() => vi.fn());
vi.mock('@anthropic-ai/sdk', () => {
  class APIError extends Error {
    status = 500;
  }
  return {
    default: class {
      static APIError = APIError;
      messages = { create };
    },
  };
});

const reply = (text: string, stop_reason = 'end_turn') => ({ stop_reason, content: [{ type: 'text', text }] });
const post = (body: unknown, address = 'a') =>
  new Request('http://localhost/api/ai', {
    method: 'POST',
    headers: { 'x-real-ip': address },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
const chatInput = { text: 'hello', history: [], trust: 3, failedPayments: 2 };

beforeEach(() => {
  vi.stubEnv('ANTHROPIC_API_KEY', '');
  create.mockReset();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('parseReading', () => {
  const input = { text: 'the test failed', asking: false };

  it('accepts a good reading, drops a stray answer and result', () => {
    const raw = {
      claims: [{ kind: 'action', action: 'test_payment', tense: 'done', result: 'failed', quote: 'invented' }],
      answer: 'yes',
    };
    expect(parseReading(raw, input)).toEqual({
      claims: [{ kind: 'action', action: 'test_payment', tense: 'done', result: 'failed', quote: input.text }],
      answer: null,
      maybeFixed: false,
      sure: true,
      source: 'claude',
    });
  });

  it('drops "resolved" when the answer is no', () => {
    const raw = { claims: [{ kind: 'resolved', quote: 'it is fixed' }], answer: 'no' };
    expect(parseReading(raw, { text: 'no it is fixed', asking: true })).toMatchObject({ claims: [], answer: 'no' });
  });

  it('takes a plan as "not yet", whatever the model answered, and drops its result', () => {
    const plan = { kind: 'action', action: 'test_payment', tense: 'plan', result: 'passed', quote: 'I will test it' };
    const raw = { claims: [{ kind: 'resolved', quote: 'it is fixed' }, plan], answer: 'yes' };
    const text = 'it is fixed, I will test it';
    const read = { kind: 'action', action: 'test_payment', tense: 'plan', quote: 'I will test it' };
    expect(parseReading(raw, { text, asking: true })).toMatchObject({ claims: [read], answer: 'no' });
    expect(parseReading(raw, { text, asking: false })).toMatchObject({ claims: [{ kind: 'resolved' }, read], answer: null });
    expect(parseReading({ claims: [plan], answer: null }, { text, asking: false })?.claims).toEqual([read]);
  });

  it.each([
    null,
    'text',
    { claims: {}, answer: null },
    { claims: [], answer: 'maybe' },
    { claims: [{ kind: 'win', quote: '' }], answer: null },
    { claims: [{ kind: 'cause', cause: 'dns', quote: '' }], answer: null },
    { claims: [{ kind: 'action', action: 'roll_back', tense: 'will', quote: '' }], answer: null },
    { claims: [{ kind: 'resolved' }], answer: null },
  ])('rejects %j', (raw) => {
    expect(parseReading(raw, input)).toBeNull();
  });
});

describe('input checks', () => {
  it('limits text length and history size', () => {
    expect(parseReadInput({ text: 'a'.repeat(400), asking: true })).not.toBeNull();
    expect(parseReadInput({ text: 'a'.repeat(401), asking: true })).toBeNull();
    expect(parseReadInput({ text: ' ', asking: true })).toBeNull();
    expect(parseReadInput({ text: 'hi', asking: 'yes' })).toBeNull();
    const line = { who: 'player', text: 'hi' };
    expect(parseChatInput({ ...chatInput, history: Array(12).fill(line) })).not.toBeNull();
    expect(parseChatInput({ ...chatInput, history: Array(13).fill(line) })).toBeNull();
    expect(parseChatInput({ ...chatInput, history: [{ who: 'system', text: 'hi' }] })).toBeNull();
    expect(parseChatInput({ ...chatInput, trust: 6 })).toBeNull();
    expect(parseChatInput({ ...chatInput, failedPayments: -1 })).toBeNull();
  });
});

describe('rate limit', () => {
  it('counts per key and resets after the window', () => {
    const allow = createLimiter({ limit: 2, windowMs: 1000 });
    expect([allow('a', 0), allow('a', 1), allow('a', 2), allow('b', 2)]).toEqual([true, true, false, true]);
    expect(allow('a', 1000)).toBe(true);
  });

  it('forgets the oldest key when full', () => {
    const allow = createLimiter({ limit: 1, windowMs: 1000, maxKeys: 2 });
    allow('a', 0);
    allow('b', 1);
    allow('c', 2);
    expect(allow('c', 3)).toBe(false);
    expect(allow('a', 3)).toBe(true);
  });

  it('takes the first forwarded address', () => {
    const request = new Request('http://localhost', { headers: { 'x-forwarded-for': '1.2.3.4, 5.6.7.8' } });
    expect(clientAddress(request)).toBe('1.2.3.4');
  });
});

describe('routes', () => {
  it('answer null with 200 when there is no key', async () => {
    for (const response of [
      await readRoute(post({ text: 'it works', asking: false })),
      await chatRoute(post(chatInput)),
    ]) {
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ result: null });
    }
    expect(create).not.toHaveBeenCalled();
  });

  it('stop reading a body that is too long', async () => {
    let sent = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        sent += 1;
        controller.enqueue(new Uint8Array(10_000).fill(32));
        if (sent === 1000) controller.close();
      },
    });
    const init = { method: 'POST', headers: { 'x-real-ip': 'long' }, body, duplex: 'half' };
    const response = await readRoute(new Request('http://localhost/api/ai', init));
    expect(response.status).toBe(400);
    expect(sent).toBeLessThan(10);
  });

  it('refuse another website, and ask no model after the daily total', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'test-key');
    create.mockResolvedValue(reply('{"claims":[],"answer":null}'));
    const input = { text: 'it go', asking: false };
    const elsewhere = post(input, 'd');
    elsewhere.headers.set('sec-fetch-site', 'cross-site');
    expect((await readRoute(elsewhere)).status).toBe(403);
    expect(create).not.toHaveBeenCalled();

    const count = vi.spyOn(getStore(), 'countModelCall');
    count.mockResolvedValueOnce(DAILY_MODEL_CALLS);
    expect(await (await readRoute(post(input, 'd'))).json()).toMatchObject({ result: { source: 'claude' } });
    count.mockResolvedValueOnce(DAILY_MODEL_CALLS + 1);
    expect(await (await readRoute(post(input, 'd'))).json()).toEqual({ result: null });
    count.mockRejectedValueOnce(new Error('storage is down'));
    expect(await (await readRoute(post(input, 'd'))).json()).toEqual({ result: null });
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('refuse bad input and too many calls', async () => {
    expect((await readRoute(post('not json', 'b'))).status).toBe(400);
    const statuses: number[] = [];
    for (let i = 0; i < 31; i++) statuses.push((await readRoute(post({}, 'c'))).status);
    expect(statuses.at(-1)).toBe(429);
  });
});

describe('createClaudeAi', () => {
  beforeEach(() => vi.stubEnv('ANTHROPIC_API_KEY', 'test-key'));

  it('is null without a key', () => {
    vi.stubEnv('ANTHROPIC_API_KEY', '');
    expect(createClaudeAi()).toBeNull();
  });

  it('reads with a deadline and no retries', async () => {
    create.mockResolvedValue(reply('{"claims":[{"kind":"resolved","quote":"it go"}],"answer":null}'));
    const reading = await createClaudeAi()!.read({ text: 'it go', asking: false });
    expect(reading?.claims).toEqual([{ kind: 'resolved', quote: 'it go' }]);
    const [params, options] = create.mock.calls[0]!;
    expect(params.model).toBe('claude-haiku-5-5');
    expect(JSON.stringify(params)).toContain('"enum":["doing","done","plan"]');
    expect(options).toMatchObject({ timeout: 1500, maxRetries: 0 });
  });

  it('returns null and logs no sentence on errors, cut-off and bad replies', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const ai = createClaudeAi()!;
    create.mockRejectedValueOnce(new Error('secret sentence'));
    expect(await ai.read({ text: 'secret sentence', asking: false })).toBeNull();
    create.mockResolvedValueOnce(reply('{"claims":', 'max_tokens'));
    expect(await ai.read({ text: 'secret sentence', asking: false })).toBeNull();
    create.mockResolvedValueOnce(reply('secret sentence'));
    expect(await ai.read({ text: 'secret sentence', asking: false })).toBeNull();
    expect(JSON.stringify(warn.mock.calls)).not.toContain('secret');
  });

  it('returns Dana’s line', async () => {
    create.mockResolvedValue(reply(' "My boss is still waiting." '));
    expect(await createClaudeAi()!.chat(chatInput)).toBe('My boss is still waiting.');
    expect(create.mock.calls[0]![1]).toMatchObject({ timeout: 2500, maxRetries: 0 });
  });
});

describe('remoteAi', () => {
  const stub = (result: () => Promise<Response>) => vi.stubGlobal('fetch', vi.fn(result));

  it('passes on a good result', async () => {
    stub(async () => Response.json({ result: { claims: [], answer: 'no' } }));
    expect(await remoteAi.read({ text: 'no', asking: true })).toMatchObject({ answer: 'no', source: 'claude' });
  });

  it('is null on any failure', async () => {
    for (const failing of [
      async () => Response.json({ result: null }),
      async () => new Response('oops', { status: 500 }),
      async () => new Response('not json'),
      async () => Promise.reject(new Error('offline')),
    ]) {
      stub(failing);
      expect(await remoteAi.read({ text: 'x', asking: false })).toBeNull();
      expect(await remoteAi.chat(chatInput)).toBeNull();
    }
  });
});
