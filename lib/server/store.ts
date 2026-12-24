/**
 * Server only. Where voice calls live: memory for one local server, or Upstash
 * Redis (REST) when hosted. Events are only ever appended.
 */
import type { CallEvent, CauseId } from '@/lib/engine/types';

export interface CallRecord {
  id: string;
  cause: CauseId;
  startedAtUnix: number;
  /** The day the minutes were reserved from, so they are returned to the same one. */
  day: string;
  agentId?: string;
  /** The browser or the player's voice has reached the call. */
  joined?: boolean;
}

/** `superseded` hides a half-heard turn that a longer version of the same sentence replaced. */
export type Entry = CallEvent | { type: 'superseded'; turnId: string };

export interface StoredCall {
  record: CallRecord;
  entries: Entry[];
  /** Someone holds the call's lock: a reply is being worked out. */
  busy: boolean;
}

export interface Limits {
  day: string;
  minutes: number;
  dailyMinutes: number;
  maxLive: number;
}

export type Reservation = 'ok' | 'busy' | 'daily_limit';

export interface Store {
  create(record: CallRecord): Promise<void>;
  read(id: string): Promise<StoredCall | null>;
  /** All entries land together or not at all. */
  append(id: string, entries: Entry[]): Promise<void>;
  setAgent(record: CallRecord, agentId: string): Promise<void>;
  /** Null when the lock is held by someone else. */
  tryLock(id: string): Promise<(() => Promise<void>) | null>;
  /** Holds a line and the minutes of a whole call, but gives them back when nobody joins in time. */
  reserve(callId: string, limits: Limits): Promise<Reservation>;
  /** Someone is on the call, so it keeps its line for as long as it can last. */
  join(record: CallRecord): Promise<void>;
  /** Frees the live slot and returns minutes. True only for the first caller. */
  release(callId: string, day: string, minutesBack: number): Promise<boolean>;
  /** Counts one question to the model and returns the day's total. */
  countModelCall(day: string): Promise<number>;
}

export const CALL_TTL_MS = 60 * 60 * 1000;
/** Starting the agent and joining take at most 50 s. A hosted server is not told that the browser has left. */
export const JOIN_WITHIN_MS = 90_000;
/** After this long a call no longer counts as live, whatever happened to it. */
export const LIVE_MS = 9 * 60 * 1000;
/** An agent alone in its channel leaves within a minute, so that is what a start nobody joined has cost. */
const LAPSED_MINUTES = 1;
const LOCK_TTL_MS = 15_000;

export function createMemoryStore(now: () => number = Date.now): Store {
  const calls = new Map<string, { record: CallRecord; entries: Entry[]; expires: number }>();
  const locks = new Map<string, { owner: symbol; expires: number }>();
  /** `back`: the minutes to return when it lapses. */
  const live = new Map<string, { expires: number; day: string; back: number }>();
  const minutes = new Map<string, number>();
  const modelCalls = new Map<string, number>();

  const find = (id: string) => {
    const call = calls.get(id);
    return call && call.expires > now() ? call : null;
  };
  const locked = (id: string) => (locks.get(id)?.expires ?? 0) > now();
  const prune = () => {
    for (const [id, { expires, day, back }] of live) {
      if (expires > now()) continue;
      live.delete(id);
      minutes.set(day, (minutes.get(day) ?? 0) - back);
    }
    for (const [id, call] of calls) if (call.expires <= now()) calls.delete(id);
  };

  return {
    async create(record) {
      calls.set(record.id, { record: { ...record }, entries: [], expires: now() + CALL_TTL_MS });
    },
    async read(id) {
      const call = find(id);
      return call && { record: { ...call.record }, entries: [...call.entries], busy: locked(id) };
    },
    async append(id, entries) {
      find(id)?.entries.push(...entries);
    },
    async setAgent(record, agentId) {
      const call = find(record.id);
      if (call) call.record.agentId = agentId;
    },
    async tryLock(id) {
      if (locked(id)) return null;
      const owner = Symbol();
      locks.set(id, { owner, expires: now() + LOCK_TTL_MS });
      return async () => {
        if (locks.get(id)?.owner === owner) locks.delete(id);
      };
    },
    async reserve(callId, limits) {
      prune();
      if (live.size >= limits.maxLive) return 'busy';
      const used = minutes.get(limits.day) ?? 0;
      if (used + limits.minutes > limits.dailyMinutes) return 'daily_limit';
      minutes.set(limits.day, used + limits.minutes);
      live.set(callId, { expires: now() + JOIN_WITHIN_MS, day: limits.day, back: limits.minutes - LAPSED_MINUTES });
      return 'ok';
    },
    async join(record) {
      const line = live.get(record.id);
      if (line) live.set(record.id, { ...line, expires: record.startedAtUnix + LIVE_MS, back: 0 });
      const call = find(record.id);
      if (call) call.record.joined = true;
    },
    async release(callId, day, minutesBack) {
      prune();
      if (!live.delete(callId)) return false;
      minutes.set(day, Math.max(0, (minutes.get(day) ?? 0) - minutesBack));
      return true;
    },
    async countModelCall(day) {
      const count = (modelCalls.get(day) ?? 0) + 1;
      modelCalls.clear();
      modelCalls.set(day, count);
      return count;
    },
  };
}

const KEY = {
  call: (id: string) => `sr:call:${id}`,
  events: (id: string) => `sr:events:${id}`,
  lock: (id: string) => `sr:lock:${id}`,
  live: 'sr:live',
  modelCalls: (day: string) => `sr:model:${day}`,
  minutes: (day: string) => `sr:minutes:${day}`,
};
/** Its name among the live calls until someone joins. The day says where its minutes go back to. */
const unjoined = (day: string, id = '') => `new:${day}:${id}`;

// Scripts, because each check and its change must not be split by another request.
const RESERVE = `for _, name in ipairs(redis.call('ZRANGEBYSCORE', KEYS[1], '-inf', ARGV[1])) do
  if string.sub(name, 1, string.len(ARGV[7])) == ARGV[7] then redis.call('DECRBY', KEYS[2], ARGV[8]) end
  redis.call('ZREM', KEYS[1], name)
end
if redis.call('ZCARD', KEYS[1]) >= tonumber(ARGV[3]) then return 'busy' end
if tonumber(redis.call('GET', KEYS[2]) or '0') + tonumber(ARGV[4]) > tonumber(ARGV[5]) then return 'daily_limit' end
redis.call('INCRBY', KEYS[2], ARGV[4])
redis.call('EXPIRE', KEYS[2], 172800)
redis.call('ZADD', KEYS[1], ARGV[2], ARGV[6])
return 'ok'`;
// Only a call that is still live: one that has just ended must not come back.
const JOIN = `if redis.call('ZREM', KEYS[1], ARGV[1]) == 0 then return 0 end
redis.call('ZADD', KEYS[1], ARGV[2], ARGV[3])
return 1`;
const RELEASE = `if redis.call('ZREM', KEYS[1], ARGV[1], ARGV[3]) == 0 then return 0 end
redis.call('DECRBY', KEYS[2], ARGV[2])
return 1`;
const UNLOCK = `if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end
return 0`;

export function createRedisStore(url: string, token: string, now: () => number = Date.now): Store {
  async function post(path: string, body: unknown): Promise<unknown> {
    const response = await fetch(`${url.replace(/\/+$/, '')}${path}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new Error(`redis: HTTP ${response.status}`);
    return response.json();
  }

  const unwrap = (reply: unknown): unknown => {
    const { result, error } = reply as { result?: unknown; error?: string };
    if (error) throw new Error(`redis: ${error}`);
    return result;
  };
  const run = async (...command: (string | number)[]) => unwrap(await post('', command));
  const pipeline = async (...commands: (string | number)[][]) =>
    ((await post('/pipeline', commands)) as unknown[]).map(unwrap);

  const ttl = Math.round(CALL_TTL_MS / 1000);

  return {
    async create(record) {
      await run('SET', KEY.call(record.id), JSON.stringify(record), 'EX', ttl);
    },
    async read(id) {
      const [record, entries, lock] = await pipeline(
        ['GET', KEY.call(id)],
        ['LRANGE', KEY.events(id), 0, -1],
        ['EXISTS', KEY.lock(id)],
      );
      if (typeof record !== 'string') return null;
      return {
        record: JSON.parse(record) as CallRecord,
        entries: (entries as string[]).map((entry) => JSON.parse(entry) as Entry),
        busy: lock === 1,
      };
    },
    async append(id, entries) {
      if (!entries.length) return;
      // One RPUSH, so a turn can never be stored in part.
      await pipeline(
        ['RPUSH', KEY.events(id), ...entries.map((entry) => JSON.stringify(entry))],
        ['EXPIRE', KEY.events(id), ttl],
      );
    },
    async setAgent(record, agentId) {
      await run('SET', KEY.call(record.id), JSON.stringify({ ...record, agentId }), 'KEEPTTL');
    },
    async tryLock(id) {
      const owner = crypto.randomUUID();
      const reply = await run('SET', KEY.lock(id), owner, 'NX', 'PX', LOCK_TTL_MS);
      if (reply !== 'OK') return null;
      return async () => {
        await run('EVAL', UNLOCK, 1, KEY.lock(id), owner);
      };
    },
    async reserve(callId, limits) {
      return (await run(
        'EVAL', RESERVE, 2, KEY.live, KEY.minutes(limits.day),
        now(), now() + JOIN_WITHIN_MS, limits.maxLive, limits.minutes, limits.dailyMinutes, unjoined(limits.day, callId),
        unjoined(limits.day), limits.minutes - LAPSED_MINUTES,
      )) as Reservation;
    },
    async join(record) {
      await run('EVAL', JOIN, 1, KEY.live, unjoined(record.day, record.id), record.startedAtUnix + LIVE_MS, record.id);
      await run('SET', KEY.call(record.id), JSON.stringify({ ...record, joined: true }), 'KEEPTTL');
    },
    async release(callId, day, minutesBack) {
      return (await run('EVAL', RELEASE, 2, KEY.live, KEY.minutes(day), callId, minutesBack, unjoined(day, callId))) === 1;
    },
    async countModelCall(day) {
      const [count] = await pipeline(['INCR', KEY.modelCalls(day)], ['EXPIRE', KEY.modelCalls(day), 172_800]);
      return Number(count);
    },
  };
}

const holder = globalThis as { statusRedStore?: Store };

export function getStore(): Store {
  const { KV_REST_API_URL: url, KV_REST_API_TOKEN: token } = process.env;
  // On globalThis so that routes and hot reloads share one memory.
  return (holder.statusRedStore ??= url && token ? createRedisStore(url, token) : createMemoryStore());
}
