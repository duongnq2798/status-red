import { afterEach, describe, expect, it, vi } from 'vitest';
import { network } from '@/lib/server/rate-limit';
import { createMemoryStore, createRedisStore, type Limits } from '@/lib/server/store';
import { callerId } from '@/lib/server/tokens';
import { parseHeard, playTurn } from '@/lib/server/turns';

afterEach(() => vi.unstubAllGlobals());

const limits: Limits = { day: '2026-12-23', minutes: 8, dailyMinutes: 16, maxLive: 2 };
const record = (id: string) => ({ id, cause: 'bad_release' as const, startedAtUnix: 0, day: limits.day });

describe('memory store', () => {
  it('a call that someone joined and nobody ended frees its line after 9 minutes, but keeps its minutes spent', async () => {
    let now = 0;
    const store = createMemoryStore(() => now);
    expect(await store.reserve('a', limits)).toBe('ok');
    expect(await store.reserve('b', limits)).toBe('ok');
    await store.join(record('a'));
    await store.join(record('b'));
    now = 100_000;
    expect(await store.reserve('c', limits)).toBe('busy');
    now = 9 * 60_000;
    expect(await store.reserve('c', limits)).toBe('daily_limit');
    expect(await store.release('a', limits.day, 8)).toBe(false);
  });

  it('a start that nobody joined frees its line after 90 seconds, but keeps its minutes: its agent may still be there', async () => {
    let now = 0;
    const store = createMemoryStore(() => now);
    await store.reserve('a', limits);
    await store.reserve('b', limits);
    now = 90_000;
    expect(await store.reserve('c', { ...limits, dailyMinutes: 23 })).toBe('daily_limit');
    expect(await store.reserve('c', { ...limits, dailyMinutes: 24 })).toBe('ok');
    // Too late to join: another call may have the line by now.
    await store.create(record('a'));
    await store.join(record('a'));
    expect((await store.read('a'))?.record.joined).toBeUndefined();
    expect(await store.reserve('d', { ...limits, dailyMinutes: 32 })).toBe('ok');
  });

  it('forty minutes are five starts, also when nobody ever joins one', async () => {
    let now = 0;
    const store = createMemoryStore(() => now);
    const answers = [];
    for (let i = 0; i < 10; i++) {
      now = i * 91_000;
      answers.push(await store.reserve(`call-${i}`, { ...limits, dailyMinutes: 40 }));
    }
    expect(answers).toEqual([...Array(5).fill('ok'), ...Array(5).fill('daily_limit')]);
  });

  it('counts the questions to the model by day', async () => {
    const store = createMemoryStore();
    expect([await store.countModelCall('1'), await store.countModelCall('1'), await store.countModelCall('2')]).toEqual([1, 2, 1]);
  });

  it('forgets calls after an hour and lets a dead lock go', async () => {
    let now = 0;
    const store = createMemoryStore(() => now);
    await store.create({ id: 'a', cause: 'bad_release', startedAtUnix: 0, day: limits.day });
    expect(await store.tryLock('a')).not.toBeNull();
    expect(await store.tryLock('a')).toBeNull();
    now = 20_000;
    expect(await store.tryLock('a')).not.toBeNull();
    now = 3_600_001;
    expect(await store.read('a')).toBeNull();
  });
});

describe('one caller', () => {
  it('is one IPv4 address, or one IPv6 home network', () => {
    expect(network('203.0.113.7')).toBe('203.0.113.7');
    expect(network('::ffff:203.0.113.7')).toBe('203.0.113.7');
    expect(network('2001:db8:1:2:aaaa:bbbb:cccc:dddd')).toBe('2001:db8:1:2');
    expect(network('2001:0db8:0001:0002::1')).toBe('2001:db8:1:2');
    expect(network('2001:db8::1')).toBe('2001:db8:0:0');
    expect(network('unknown')).toBe('unknown');
  });

  it('is stored as a keyed hash', () => {
    expect(callerId('203.0.113.7', 'secret')).toMatch(/^[\w-]{22}$/);
    expect(callerId('203.0.113.7', 'secret')).not.toBe(callerId('203.0.113.7', 'other'));
  });
});

describe('Redis store', () => {
  it('appends a turn with one command', async () => {
    const sent: unknown[] = [];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      sent.push([url, JSON.parse(String(init.body))]);
      return Response.json([{ result: 2 }, { result: 1 }]);
    });
    await createRedisStore('https://kv.example/', 't').append('a', [
      { type: 'action_started', t: 1, action: 'view_logs' },
      { type: 'player_left', t: 2 },
    ]);
    expect(sent).toEqual([
      [
        'https://kv.example/pipeline',
        [
          ['RPUSH', 'sr:events:a', '{"type":"action_started","t":1,"action":"view_logs"}', '{"type":"player_left","t":2}'],
          ['EXPIRE', 'sr:events:a', 3600],
        ],
      ],
    ]);
  });

  it('a call that is joined changes its name among the live ones, and both names are released', async () => {
    const sent: any[] = [];
    vi.stubGlobal('fetch', async (_: string, init: RequestInit) => {
      sent.push(JSON.parse(String(init.body)));
      return Response.json({ result: 1 });
    });
    const store = createRedisStore('https://kv.example', 't', () => 0);
    await store.reserve('a', limits);
    await store.join(record('a'));
    await store.release('a', limits.day, 5);
    const args = sent.filter(([command]) => command === 'EVAL').map(([, , ...rest]) => rest);
    expect(args).toEqual([
      [2, 'sr:live', 'sr:minutes:2026-12-23', 0, 90_000, 2, 8, 16, 'new:2026-12-23:a'],
      [1, 'sr:live', 'new:2026-12-23:a', 540_000, 'a'],
      [2, 'sr:live', 'sr:minutes:2026-12-23', 'a', 5, 'new:2026-12-23:a'],
    ]);
    expect(sent[2]).toEqual(['SET', 'sr:call:a', JSON.stringify({ ...record('a'), joined: true }), 'KEEPTTL']);
  });

  it('counts a caller without the code a second time, under a name of their own', async () => {
    const sent: any[] = [];
    vi.stubGlobal('fetch', async (_: string, init: RequestInit) => {
      sent.push(JSON.parse(String(init.body)));
      return Response.json({ result: 'caller_limit' });
    });
    const store = createRedisStore('https://kv.example', 't', () => 0);
    expect(await store.reserve('a', { ...limits, caller: { id: 'who', minutes: 24 } })).toBe('caller_limit');
    await store.release('a', limits.day, 5, 'who');
    expect(sent.map(([, , ...rest]) => rest)).toEqual([
      [3, 'sr:live', 'sr:minutes:2026-12-23', 'sr:minutes:2026-12-23:who', 0, 90_000, 2, 8, 16, 'new:2026-12-23:a', 24],
      [3, 'sr:live', 'sr:minutes:2026-12-23', 'sr:minutes:2026-12-23:who', 'a', 5, 'new:2026-12-23:a'],
    ]);
  });

  it('reads a call back and reports errors', async () => {
    vi.stubGlobal('fetch', async () =>
      Response.json([{ result: '{"id":"a"}' }, { result: ['{"type":"player_left","t":2}'] }, { result: 0 }]),
    );
    const store = createRedisStore('https://kv.example', 't');
    expect(await store.read('a')).toEqual({ record: { id: 'a' }, entries: [{ type: 'player_left', t: 2 }], busy: false });
    vi.stubGlobal('fetch', async () => Response.json({ error: 'WRONGTYPE' }));
    await expect(store.reserve('a', limits)).rejects.toThrow('WRONGTYPE');
  });

  it('counts a turn once when two servers get the same request together', async () => {
    const values = new Map<string, string>();
    const lists = new Map<string, string[]>();
    // Only the commands a turn uses. The scripts themselves run on a real Redis alone.
    const run = ([command, key = '', ...rest]: string[]): unknown => {
      if (command === 'SET') {
        if (rest.includes('NX') && values.has(key)) return null;
        values.set(key, rest[0]!);
        return 'OK';
      }
      if (command === 'GET') return values.get(key) ?? null;
      if (command === 'EXISTS') return values.has(key) ? 1 : 0;
      if (command === 'LRANGE') return [...(lists.get(key) ?? [])];
      if (command === 'RPUSH') return lists.set(key, [...(lists.get(key) ?? []), ...rest]).size;
      if (command === 'EVAL') return values.get(rest[1]!) === rest[2] && values.delete(rest[1]!) ? 1 : 0;
      return 1;
    };
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      await new Promise((resolve) => setTimeout(resolve, 5));
      return Response.json(
        url.endsWith('/pipeline') ? body.map((c: string[]) => ({ result: run(c) })) : { result: run(body) },
      );
    });
    const [one, two] = [createRedisStore('https://kv.example', 't'), createRedisStore('https://kv.example', 't')];
    await one.create({ id: 'a', cause: 'bad_release', startedAtUnix: Date.now() - 5000, day: limits.day });
    const heard = parseHeard({ turn_id: 1, messages: [{ role: 'user', content: 'It is fixed' }] })!;
    const [first, second] = await Promise.all([playTurn(one, 'a', heard), playTurn(two, 'a', heard)]);
    expect(first!.text).toMatch(/yes or no/i);
    expect(second).toEqual(first);
    const stored = (await two.read('a'))!;
    expect(stored.entries.map((e) => e.type)).toEqual(['player_said', 'client_said']);
    expect(stored.busy).toBe(false);
  });
});
