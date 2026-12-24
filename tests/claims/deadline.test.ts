import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { createClaudeAi } from '@/lib/claims/claude';

// The real SDK against a local stand-in for the API that never finishes its reply.

const stalls = {
  'no reply at all': () => {},
  'headers, then half a body': (response: import('node:http').ServerResponse) => {
    response.writeHead(200, { 'content-type': 'application/json' });
    response.write('{"id":"msg_1","type":"message",');
  },
};

let server: Server;
let requests = 0;
let stall: (response: import('node:http').ServerResponse) => void = () => {};

// One server for the whole file: on Windows, requests to a second one in the same process sometimes never arrived.
beforeAll(async () => {
  server = createServer((_request, response) => {
    requests += 1;
    stall(response);
  });
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
});

// Only here, never between tests: Node 22 can send the next request down a connection that the server has just closed.
afterAll(async () => {
  const closed = new Promise((done) => server.close(done));
  server.closeAllConnections();
  await closed;
});

beforeEach(() => {
  requests = 0;
  vi.stubEnv('ANTHROPIC_API_KEY', 'test-key');
  // A shell variable must not move the key, so this address has to be ignored.
  vi.stubEnv('ANTHROPIC_BASE_URL', 'http://elsewhere.invalid');
  const local = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const send = fetch;
  vi.stubGlobal('fetch', (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    // Anything else fails here, so the test can never reach a real server.
    if (!url.startsWith('https://api.anthropic.com/')) throw new Error('unexpected address');
    return send(url.replace('https://api.anthropic.com', local), init);
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it.each(Object.entries(stalls))('gives up in time on: %s', async (_name, reply) => {
  stall = reply;
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const ai = createClaudeAi()!;
  const timed = async (call: Promise<unknown>) => {
    const start = performance.now();
    expect(await call).toBeNull();
    return performance.now() - start;
  };
  const [read, chat] = await Promise.all([
    timed(ai.read({ text: 'hello', asking: false })),
    timed(ai.chat({ text: 'hello', history: [], trust: 3, failedPayments: 0 })),
  ]);
  // The slack above each deadline is for a busy machine.
  expect(read).toBeGreaterThan(1400);
  expect(read).toBeLessThan(2400);
  expect(chat).toBeGreaterThan(2400);
  expect(chat).toBeLessThan(3500);
  expect(requests).toBe(2);
});

it('logs no player text, even with SDK debug logging switched on', async () => {
  vi.stubEnv('ANTHROPIC_LOG', 'debug');
  const lines: unknown[] = [];
  for (const level of ['debug', 'info', 'log', 'warn', 'error'] as const) {
    vi.spyOn(console, level).mockImplementation((...args) => void lines.push(...args));
  }
  // Answered at once and without the network: this test is about the log, so a busy machine must not turn it into a timeout.
  vi.stubGlobal('fetch', async () => Response.json(
    { type: 'error', error: { type: 'invalid_request_error', message: 'bad: my secret sentence' } },
    { status: 400 },
  ));
  expect(await createClaudeAi()!.read({ text: 'my secret sentence', asking: false })).toBeNull();
  const { inspect } = await import('node:util');
  expect(inspect(lines, { depth: null })).not.toContain('secret');
  expect(lines).toEqual(['claude read failed: 400']);
});
