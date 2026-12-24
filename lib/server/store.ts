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
  /** Whose own minutes the call also counts against, when no code was needed. Never the address itself. */
  caller?: string;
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
  /** One address may use this many of the day's minutes. */
  caller?: { id: string; minutes: number };
}

export type Reservation = 'ok' | 'busy' | 'daily_limit' | 'caller_limit';

export interface Store {
  create(record: CallRecord): Promise<void>;
  read(id: string): Promise<StoredCall | null>;
  /** All entries land together or not at all. */
  append(id: string, entries: Entry[]): Promise<void>;
  setAgent(record: CallRecord, agentId: string): Promise<void>;
  /** Null when the lock is held by someone else. */
  tryLock(id: string): Promise<(() => Promise<void>) | null>;
  /** Holds a line and the minutes of a whole call. The line is free again when nobody joins in time. */
  reserve(callId: string, limits: Limits): Promise<Reservation>;
  /**
   * Someone is on the call, so it keeps its line for as long as it can last.
   * Too late for the line, it is marked only when it is `ending`, or its agent would never be stopped.
   */
  join(record: CallRecord, ending?: boolean): Promise<void>;
  /** Frees the live slot and returns minutes. True only for the first caller. */
  release(callId: string, day: string, minutesBack: number, caller?: string): Promise<boolean>;
  /** Counts one question to the model and returns the day's total. */
  countModelCall(day: string): Promise<number>;
}

export const CALL_TTL_MS = 60 * 60 * 1000;
/** Starting the agent and joining take at most 50 s. A hosted server is not told that the browser has left. */
export const JOIN_WITHIN_MS = 90_000;
/** After this long a call no longer counts as live, whatever happened to it. */
export const LIVE_MS = 9 * 60 * 1000;
const LOCK_TTL_MS = 15_000;

export function createMemoryStore(now: () => number = Date.now): Store {
  const calls = new Map<string, { record: CallRecord; entries: Entry[]; expires: number }>();
  const locks = new Map<string, { owner: symbol; expires: number }>();
  /** When each line is free again. */
  const live = new Map<string, number>();
  const minutes = new Map<string, number>();
  const modelCalls = new Map<string, number>();

  const find = (id: string) => {
    const call = calls.get(id);
    return call && call.expires > now() ? call : null;
  };
  const locked = (id: string) => (locks.get(id)?.expires ?? 0) > now();
  const prune = () => {
    for (const [id, expires] of live) if (expires <= now()) live.delete(id);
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
      if (limits.caller) {
        const key = `${limits.day}:${limits.caller.id}`;
        const own = (minutes.get(key) ?? 0) + limits.minutes;
        if (own > limits.caller.minutes) return 'caller_limit';
        minutes.set(key, own);
      }
      minutes.set(limits.day, used + limits.minutes);
      live.set(callId, now() + JOIN_WITHIN_MS);
      return 'ok';
    },
    async join(record, ending) {
      if (live.has(record.id)) live.set(record.id, record.startedAtUnix + LIVE_MS);
      else if (!ending) return;
      const call = find(record.id);
      if (call) call.record.joined = true;
    },
    async release(callId, day, minutesBack, caller) {
      prune();
      if (!live.delete(callId)) return false;
      for (const key of caller ? [day, `${day}:${caller}`] : [day]) {
        minutes.set(key, Math.max(0, (minutes.get(key) ?? 0) - minutesBack));
      }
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
  minutes: (day: string, caller?: string) => `sr:minutes:${day}${caller ? `:${caller}` : ''}`,
};
/** Its name among the live calls until someone joins. The day says where its minutes go back to. */
const unjoined = (day: string, id = '') => `new:${day}:${id}`;

// Scripts, because each check and its change must not be split by another request.
const RESERVE = `redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', ARGV[1])
if redis.call('ZCARD', KEYS[1]) >= tonumber(ARGV[3]) then return 'busy' end
if tonumber(redis.call('GET', KEYS[2]) or '0') + tonumber(ARGV[4]) > tonumber(ARGV[5]) then return 'daily_limit' end
if KEYS[3] then
  if tonumber(redis.call('GET', KEYS[3]) or '0') + tonumber(ARGV[4]) > tonumber(ARGV[7]) then return 'caller_limit' end
  redis.call('INCRBY', KEYS[3], ARGV[4])
  redis.call('EXPIRE', KEYS[3], 172800)
end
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
if KEYS[3] then redis.call('DECRBY', KEYS[3], ARGV[2]) end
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
      const { caller } = limits;
      const keys = [KEY.live, KEY.minutes(limits.day), ...(caller ? [KEY.minutes(limits.day, caller.id)] : [])];
      return (await run(
        'EVAL', RESERVE, keys.length, ...keys,
        now(), now() + JOIN_WITHIN_MS, limits.maxLive, limits.minutes, limits.dailyMinutes, unjoined(limits.day, callId),
        ...(caller ? [caller.minutes] : []),
      )) as Reservation;
    },
    async join(record, ending) {
      const joined = await run('EVAL', JOIN, 1, KEY.live, unjoined(record.day, record.id), record.startedAtUnix + LIVE_MS, record.id);
      if (joined !== 1 && !ending) return;
      await run('SET', KEY.call(record.id), JSON.stringify({ ...record, joined: true }), 'KEEPTTL');
    },
    async release(callId, day, minutesBack, caller) {
      const keys = [KEY.live, KEY.minutes(day), ...(caller ? [KEY.minutes(day, caller)] : [])];
      return (await run('EVAL', RELEASE, keys.length, ...keys, callId, minutesBack, unjoined(day, callId))) === 1;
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
