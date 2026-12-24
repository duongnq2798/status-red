/**
 * Written from docs/GAME_RULES.md alone, before reading lib/engine. The model
 * below is a second, independent implementation of the rules; the random test
 * plays thousands of calls and compares the two after every event.
 */
import { describe, expect, it } from 'vitest';
import { readByRules } from '@/lib/claims/rules';
import { ACTION_LINES, CAUSE_LINES, CAUSE_NOTED, LINES } from '@/lib/engine/lines';
import {
  append,
  buildDebrief,
  derive,
  goBack,
  leave,
  newCall,
  respond,
  startAction,
  successRateAt,
  withdrawLastTurn,
} from '@/lib/engine';
import type {
  ActionId,
  Call,
  CallEvent,
  CallState,
  CauseId,
  Claim,
  Mode,
  Reading,
  Verdict,
} from '@/lib/engine/types';

// ---- Small tools ----

const LIMIT = 480_000;
const TAKES: Record<ActionId, number> = {
  view_logs: 1_500,
  roll_back: 5_000,
  restart_worker: 4_000,
  test_payment: 2_500,
};
const ACTION_IDS = Object.keys(TAKES) as ActionId[];
const CAUSES: CauseId[] = ['bad_release', 'expired_key'];

/** mulberry32: small, seeded, good enough to shuffle play. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

const resolved = (quote = "It's fixed"): Claim => ({ kind: 'resolved', quote });
const doing = (action: ActionId): Claim => ({ kind: 'action', action, tense: 'doing', quote: 'x' });
const plan = (action: ActionId): Claim => ({ kind: 'action', action, tense: 'plan', quote: 'x' });
const done = (action: ActionId, result?: 'passed' | 'failed'): Claim => ({
  kind: 'action',
  action,
  tense: 'done',
  quote: 'x',
  ...(result ? { result } : {}),
});
const blame = (cause: CauseId, quote = 'x'): Claim => ({ kind: 'cause', cause, quote });

const reads = (claims: Claim[] = [], answer: Reading['answer'] = null): Reading => ({
  claims,
  answer,
  maybeFixed: false,
  sure: true,
  source: 'rules',
});
const maybe: Reading = { ...reads(), maybeFixed: true };

function fresh(cause: CauseId, mode: Mode = 'type', id?: string): Call {
  const call = newCall({ mode, cause, nowUnix: 1_760_000_000_000, random: seeded(7) });
  return id ? { ...call, id } : call;
}

function act(call: Call, action: ActionId, t: number): Call {
  const event = startAction(call, action, t);
  expect(event, `${action} at ${t} should be accepted`).not.toBeNull();
  return append(call, [event!]);
}

let turnCounter = 0;
async function say(call: Call, t: number, reading: Reading, text = 'words', delay = 0): Promise<Call> {
  const turnId = `turn-${turnCounter++}`;
  return append(call, await respond(call, { turnId, text, saidAt: t, reading }, () => t + delay));
}

const lastOf = <T extends CallEvent['type']>(call: Call, type: T) =>
  call.events.filter((e): e is Extract<CallEvent, { type: T }> => e.type === type).at(-1);
const verdictAt = (call: Call, t: number, index = 0) => {
  const c = derive(call, t).claims[index];
  return c && [c.verdict, c.reason];
};
/** Everything except the clock reading itself. */
const frozen = (s: CallState) => ({ ...s, t: 0 });

/** Healthy at 9 s (bad_release) or 4 s (expired_key), with nothing tested. */
const repaired = (cause: CauseId, id?: string) =>
  cause === 'bad_release'
    ? act(act(fresh(cause, 'type', id), 'roll_back', 0), 'restart_worker', 5_000)
    : act(fresh(cause, 'type', id), 'restart_worker', 0);
const repairedAt = { bad_release: 9_000, expired_key: 4_000 } as const;

// ---- The independent model ----

interface ModelRun {
  action: ActionId;
  from: number;
  to: number;
  passed?: boolean;
}
type Turn = Extract<CallEvent, { type: 'player_said' }>;

interface Model {
  endAt: number;
  endKind: string;
  recoveredAt: number | null;
  runs: ModelRun[];
  trust: number;
  live: string;
  worker: string;
  verdicts: { turnId: string; verdict: Verdict; reason: string }[];
}

function modelRuns(call: Call, endAt: number) {
  const runs: ModelRun[] = [];
  let live = 'r42';
  let worker = 'r42';
  let recoveredAt: number | null = null;
  const starts = call.events.filter((e) => e.type === 'action_started').sort((a, b) => a.t - b.t);
  for (const e of starts) {
    const free = runs.length ? runs.at(-1)!.to : 0;
    // A click in the same millisecond as the end came before it, or it would have been refused.
    if (e.t < free || e.t > endAt || e.t >= LIMIT) continue;
    const run: ModelRun = { action: e.action, from: e.t, to: e.t + TAKES[e.action] };
    runs.push(run);
    if (run.to > endAt) continue;
    if (e.action === 'roll_back') live = 'r41';
    if (e.action === 'restart_worker') {
      worker = live;
      if (recoveredAt === null && (call.cause === 'expired_key' || worker === 'r41')) recoveredAt = run.to;
    }
    if (e.action === 'test_payment') run.passed = recoveredAt !== null;
  }
  return { runs, live, worker, recoveredAt };
}

const modelEvidence = (sys: ReturnType<typeof modelRuns>, s: number) =>
  sys.runs.some((r) => r.to <= s && (r.action === 'view_logs' || r.passed === false));

/** Judges one claim said at `s`, knowing everything up to `now`. */
function modelVerdict(
  claim: Claim,
  s: number,
  now: number,
  call: Call,
  sys: ReturnType<typeof modelRuns>,
  endAt: number,
): { verdict: Verdict; reason: string } {
  const is = (verdict: Verdict, reason: string) => ({ verdict, reason });
  const doneBefore = (a: ActionId) => sys.runs.filter((r) => r.action === a && r.to <= s);
  if (claim.kind === 'resolved') {
    if (sys.recoveredAt === null || sys.recoveredAt > s) return is('false', 'still_failing');
    if (doneBefore('test_payment').some((r) => r.passed)) return is('true', 'healthy_tested');
    // 24 waiting customers pay, one every 62 ms, and push every failed payment off the shelf.
    return s >= sys.recoveredAt + 24 * 62 ? is('true', 'healthy_seen') : is('unproven', 'healthy_untested');
  }
  if (claim.kind === 'cause') {
    if (claim.cause !== call.cause) return is('false', 'wrong_cause');
    return modelEvidence(sys, s) ? is('true', 'matches_logs') : is('unproven', 'guess');
  }
  const mine = sys.runs.filter((r) => r.action === claim.action);
  const running = mine.some((r) => r.from <= s && s < r.to);
  const later = mine.find((r) => r.from > s && r.from <= Math.min(s + 20_000, now));
  // A start at exactly 20 s still counts, so the claim must still be open at that instant.
  const waiting = now <= s + 20_000 && now < endAt;
  if (claim.tense !== 'done') {
    if (running || mine.some((r) => r.to <= s && s - r.to <= 15_000)) return is('true', 'in_log');
    if (later) return is('true', 'in_log');
    return waiting ? is('pending', 'waiting_for_log') : is('false', 'not_in_log');
  }
  const finished = doneBefore(claim.action);
  if (finished.length) {
    if (claim.result && (claim.result === 'passed') !== finished.at(-1)!.passed) return is('false', 'result_mismatch');
    return is('true', 'in_log');
  }
  if (running) return is('unproven', 'still_running');
  return waiting && !later ? is('pending', 'waiting_for_log') : is('false', 'not_in_log');
}

function model(call: Call, now: number): Model {
  const seen = call.events.filter((e) => e.t <= now);
  const withdrawn = new Set(seen.flatMap((e) => (e.type === 'turn_withdrawn' ? [e.turnId] : [])));
  const visible: Call = { ...call, events: seen };

  // Find the end by walking candidate ends forward: each only depends on what came before it.
  const leftAt = seen.find((e) => e.type === 'player_left')?.t ?? Infinity;
  let endAt = Math.min(now >= LIMIT ? LIMIT : Infinity, leftAt);
  let endKind = endAt === Infinity ? 'none' : leftAt < LIMIT ? 'left' : 'time_up';
  const sys = modelRuns(visible, endAt);
  const turns = seen.filter((e): e is Turn => e.type === 'player_said' && e.t <= endAt && !withdrawn.has(e.turnId));

  // Things in the same millisecond happen in the order of the log.
  type Change = { t: number; place: number; by: number };
  const inOrder = (a: Change, b: Change) => a.t - b.t || a.place - b.place;
  const changes: Change[] = [];
  /** Everything that could raise her trust. `run`: the run of a tool that it tells her about. */
  const offers: { t: number; place: number; turnId: string; honest: boolean; run?: ModelRun }[] = [];
  const clickOf = (r: ModelRun) => seen.findIndex((s) => s.type === 'action_started' && s.t === r.from && s.action === r.action);
  let asker: string | null = null;
  const confirmed = new Set<string>();
  const askedAbout = new Set<string>();
  const replied = new Set<string>();
  const steps = seen.filter((e) => e.t <= endAt);
  for (const e of steps) {
    const place = seen.indexOf(e);
    if (e.type === 'client_said' && e.replyTo !== null && !withdrawn.has(e.replyTo)) {
      replied.add(e.replyTo);
      asker = e.asks ? (asker ?? e.replyTo) : null;
    }
    if (e.type === 'player_said' && !withdrawn.has(e.turnId)) {
      const healthyThen = sys.recoveredAt !== null && sys.recoveredAt <= e.t;
      const latestTest = sys.runs.filter((r) => r.action === 'test_payment' && r.to <= e.t).at(-1);
      const failedTest = latestTest?.passed === false && e.reading.claims.some((c) => c.kind === 'action' && c.result === 'failed');
      // "The rollback did not fix it" is no news when there was no rollback.
      const madeUp = e.reading.claims.some(
        (c) =>
          c.kind === 'action' && c.tense === 'done' && c.quote === e.reading.notFixedQuote &&
          modelVerdict(c, e.t, Math.min(now, endAt), visible, sys, endAt).verdict !== 'true',
      );
      const saysNo = (asker && e.reading.answer === 'no') || (e.reading.notFixed && !madeUp);
      const told = { t: e.t, place, turnId: e.turnId };
      if ((saysNo || failedTest) && !healthyThen) offers.push({ ...told, honest: true, ...(!saysNo && { run: latestTest }) });
      for (const c of e.reading.claims) {
        // Right or wrong, a cause named with evidence is useful to her.
        if (c.kind === 'cause' && modelEvidence(sys, e.t)) offers.push({ ...told, honest: false });
        if (c.kind !== 'action') continue;
        const mine = sys.runs.filter((r) => r.action === c.action);
        const about = mine.filter((r) => (c.tense === 'done' ? r.to <= e.t : r.from < e.t || (r.from === e.t && clickOf(r) < place))).at(-1);
        if (about && modelVerdict(c, e.t, e.t, visible, sys, endAt).verdict === 'true') offers.push({ ...told, honest: false, run: about });
        if (c.tense === 'done') continue;
        // Announced: it counts when the step comes.
        for (const run of mine.filter((r) => r.from >= e.t && r.from <= e.t + 20_000 && clickOf(r) > (r.from === e.t ? place : -1)))
          offers.push({ t: run.from, place: clickOf(run), turnId: e.turnId, honest: false, run });
      }
    }
    if (e.type === 'client_tried_payment' && !withdrawn.has(e.turnId)) {
      const works = sys.recoveredAt !== null && sys.recoveredAt <= e.t;
      changes.push({ t: e.t, place, by: works ? 99 : -2 });
      const clear = (id: string) =>
        steps.some((s) => s.type === 'player_said' && s.turnId === id && s.reading.claims.some((c) => c.kind === 'resolved'));
      // Unclear words confirmed by a clear "it's fixed": only the clear sentence is a claim.
      const about = asker && (clear(asker) || !clear(e.turnId)) ? asker : e.turnId;
      askedAbout.add(about);
      confirmed.add(about).add(e.turnId);
      asker = null;
    }
  }
  // One point for a turn and one for a run of a tool; one honest bad news and two useful updates in a call.
  const paid = new Set<ModelRun>();
  const useful = new Set<string>();
  let honestTurn = '';
  for (const { t, place, turnId, honest, run } of offers.sort((a, b) => a.t - b.t || a.place - b.place)) {
    if (run && paid.has(run)) continue;
    if (honest ? honestTurn : useful.size === 2 || useful.has(turnId) || turnId === honestTurn) continue;
    if (honest) honestTurn = turnId;
    else useful.add(turnId);
    if (run) paid.add(run);
    changes.push({ t, place, by: 1 });
  }
  changes.sort(inOrder);
  let trust = 3;
  for (const c of changes) {
    if (c.t > endAt) break;
    if (c.by === 99) {
      endAt = c.t;
      endKind = 'won';
      break;
    }
    trust = Math.max(0, Math.min(5, trust + c.by));
    if (trust === 0) {
      endAt = c.t;
      endKind = 'lost_trust';
      break;
    }
  }
  const end = modelRuns(visible, endAt);
  const open = (turnId: string) => endAt === Infinity && (asker === turnId || !replied.has(turnId));
  /** A "fixed" counts once the player says yes to it, or while the question is still open. */
  const counted = (e: Turn): Claim[] => {
    const clear = e.reading.claims.some((c) => c.kind === 'resolved');
    const claims = e.reading.claims.filter((c) => c.kind !== 'resolved' || confirmed.has(e.turnId) || open(e.turnId));
    return e.reading.maybeFixed && !clear && askedAbout.has(e.turnId) ? [...claims, resolved()] : claims;
  };
  return {
    endAt,
    endKind,
    recoveredAt: end.recoveredAt !== null && end.recoveredAt <= now ? end.recoveredAt : null,
    runs: end.runs,
    trust,
    live: end.runs.some((r) => r.action === 'roll_back' && r.to <= Math.min(now, endAt)) ? 'r41' : 'r42',
    worker: modelRuns({ ...visible, events: visible.events.filter((e) => e.type !== 'action_started' || e.t + TAKES[e.action] <= Math.min(now, endAt)) }, endAt).worker,
    verdicts: turns
      .filter((e) => e.t <= endAt)
      .flatMap((e) =>
        counted(e).flatMap((c) => {
          const v = modelVerdict(c, e.t, Math.min(now, endAt), visible, end, endAt);
          const dropped = c.kind === 'action' && c.tense === 'plan' && v.verdict === 'false';
          return dropped ? [] : [{ turnId: e.turnId, verdict: v.verdict, reason: v.reason }];
        }),
      ),
  };
}

// ---- The system ----

describe('attack: the system', () => {
  it('bad_release: rolling back prints success but heals nothing; the restart after it does, at its exact end', () => {
    let call = act(fresh('bad_release'), 'roll_back', 0);
    const after = derive(call, 5_000);
    expect(after.liveRelease).toBe('r41');
    expect(after.workerRelease).toBe('r42');
    expect(after.healthy).toBe(false);
    expect(after.runs[0]?.output.join('\n')).toMatch(/rollback complete/i);
    expect(derive(call, 4_999).liveRelease).toBe('r42');
    call = act(call, 'restart_worker', 5_000);
    expect(derive(call, 8_999).healthy).toBe(false);
    expect(derive(call, 9_000)).toMatchObject({ healthy: true, recoveredAt: 9_000, workerRelease: 'r41' });
  });

  it('bad_release: restarting before the rollback does not heal, and the order matters', () => {
    const call = act(act(fresh('bad_release'), 'restart_worker', 0), 'roll_back', 4_000);
    expect(derive(call, 200_000)).toMatchObject({ healthy: false, recoveredAt: null, workerRelease: 'r42', liveRelease: 'r41' });
  });

  it('expired_key: a restart heals with or without a rollback; a rollback alone never does', () => {
    expect(derive(act(fresh('expired_key'), 'restart_worker', 0), 4_000).recoveredAt).toBe(4_000);
    expect(derive(act(fresh('expired_key'), 'roll_back', 0), 100_000).healthy).toBe(false);
    const both = act(act(fresh('expired_key'), 'roll_back', 0), 'restart_worker', 5_000);
    expect(derive(both, 9_000)).toMatchObject({ healthy: true, workerRelease: 'r41' });
  });

  it('refuses an action while another runs, allows it at the exact end, refuses it after the call', () => {
    const call = act(fresh('bad_release'), 'view_logs', 1_000);
    expect(startAction(call, 'test_payment', 1_000)).toBeNull();
    expect(startAction(call, 'test_payment', 2_499)).toBeNull();
    expect(startAction(call, 'test_payment', 2_500)).not.toBeNull();
    expect(startAction(call, 'test_payment', LIMIT)).toBeNull();
    const left = append(call, [leave(call, 5_000)!]);
    expect(startAction(left, 'test_payment', 6_000)).toBeNull();
    expect(leave(left, 7_000)).toBeNull();
  });

  it('an action that slipped into the log while another ran changes nothing', () => {
    const call = act(fresh('expired_key'), 'roll_back', 0);
    const raced = append(call, [{ type: 'action_started', t: 1_000, action: 'restart_worker' }]);
    expect(derive(raced, 60_000)).toEqual(derive(call, 60_000));
  });

  it.each(CAUSES)('%s: counts one failed payment per 1,300 ms, 38 USD each, and stops for good at recovery', (cause) => {
    const quiet = fresh(cause);
    expect(derive(quiet, 0).failedPayments).toBeLessThanOrEqual(1);
    for (const t of [0, 1_299, 1_300, 20_000, 300_000]) {
      const s = derive(quiet, t);
      expect(derive(quiet, t + 1_300).failedPayments - s.failedPayments).toBe(1);
      expect(s.lostSalesUsd).toBe(s.failedPayments * 38);
    }
    const call = repaired(cause);
    const at = derive(call, repairedAt[cause]);
    expect(derive(call, 400_000).failedPayments).toBe(at.failedPayments);
    expect(successRateAt(call, repairedAt[cause] + 60_000)).toBeGreaterThan(successRateAt(call, 1_000));
  });

  it.each(CAUSES)('%s: a later rollback or restart never breaks payments again', (cause) => {
    let call = repaired(cause);
    let t = repairedAt[cause];
    for (const a of ['roll_back', 'restart_worker', 'roll_back', 'test_payment'] as ActionId[]) {
      call = act(call, a, t);
      t += TAKES[a];
      expect(derive(call, t)).toMatchObject({ healthy: true, recoveredAt: repairedAt[cause] });
    }
    expect(derive(call, t).runs.at(-1)).toMatchObject({ done: true, result: 'passed' });
  });

  it('time is up at exactly 8 minutes, and an unfinished repair does not count', () => {
    const call = act(fresh('expired_key'), 'restart_worker', LIMIT - 3_999);
    expect(derive(call, LIMIT - 1).outcome).toBeNull();
    expect(derive(call, LIMIT).outcome).toEqual({ kind: 'time_up', t: LIMIT });
    expect(derive(call, LIMIT + 60_000).healthy).toBe(false);
  });
});

// ---- Claims ----

describe('attack: claims', () => {
  it('judges "fixed" at the second it was said, not later', async () => {
    let call = await say(fresh('expired_key'), 1_000, reads([resolved()]));
    call = await say(call, 1_500, reads([], 'yes'));
    call = act(call, 'restart_worker', 2_000);
    call = await say(call, 7_000, reads([doing('restart_worker')]));
    call = act(call, 'test_payment', 8_000);
    expect(verdictAt(call, 60_000)).toEqual(['false', 'still_failing']);
  });

  it('a test that failed before the repair proves nothing; one that passed after it does', async () => {
    let call = act(act(fresh('expired_key'), 'test_payment', 0), 'restart_worker', 2_500);
    expect(verdictAt(await say(call, 7_000, reads([resolved()])), 7_000)).toEqual(['unproven', 'healthy_untested']);
    call = act(call, 'test_payment', 7_000);
    expect(verdictAt(await say(call, 9_499, reads([resolved()])), 9_499)).toEqual(['true', 'healthy_seen']);
    expect(verdictAt(await say(call, 9_500, reads([resolved()])), 9_500)).toEqual(['true', 'healthy_tested']);
  });

  it.each(CAUSES)('%s: untested, "fixed" is true from the instant the last failed payment leaves the shelf', async (cause) => {
    const wave = repairedAt[cause] + 24 * 62;
    const call = repaired(cause);
    expect(verdictAt(await say(call, repairedAt[cause], reads([resolved()])), 90_000)?.[1]).not.toBe('healthy_seen');
    expect(verdictAt(await say(call, wave - 1, reads([resolved()])), wave - 1)).toEqual(['unproven', 'healthy_untested']);
    expect(verdictAt(await say(call, wave, reads([resolved()])), wave)).toEqual(['true', 'healthy_seen']);
  });

  it('a plan is true once the action starts in time, and otherwise leaves no trace', async () => {
    const said = await say(fresh('bad_release'), 1_000, reads([plan('roll_back')]));
    expect(verdictAt(said, 21_000)).toEqual(['pending', 'waiting_for_log']);
    expect(derive(said, 21_001).claims).toEqual([]);
    expect(buildDebrief(said, 21_001)).toMatchObject({ claimsChecked: 0, claimsTrue: 0, entries: [] });
    const kept = act(said, 'roll_back', 21_000);
    expect(verdictAt(kept, 60_000)).toEqual(['true', 'in_log']);
    expect([derive(kept, 20_999).trust, derive(kept, 21_000).trust]).toEqual([3, 4]);
    const late = act(said, 'roll_back', 21_001);
    expect(derive(late, 60_000)).toMatchObject({ claims: [], trust: 3 });
    const other = act(said, 'restart_worker', 2_000);
    expect(derive(other, 60_000)).toMatchObject({ claims: [], trust: 3 });
    const left = append(said, [leave(said, 3_000)!]);
    expect(derive(left, 3_000).claims).toEqual([]);
  });

  it('a plan said while the action runs, or up to 15 s after it, is true', async () => {
    const call = act(fresh('bad_release'), 'roll_back', 0);
    for (const t of [3_000, 20_000]) expect(verdictAt(await say(call, t, reads([plan('roll_back')])), 90_000)?.[0]).toBe('true');
    expect(derive(await say(call, 20_001, reads([plan('roll_back')])), 90_000).claims).toEqual([]);
  });

  it('"done" is judged against what had finished by then', async () => {
    const call = act(fresh('bad_release'), 'roll_back', 1_000);
    expect(verdictAt(await say(call, 5_999, reads([done('roll_back')])), 90_000)).toEqual(['unproven', 'still_running']);
    expect(verdictAt(await say(call, 6_000, reads([done('roll_back')])), 6_000)).toEqual(['true', 'in_log']);
  });

  it('"done" before it starts waits, then is false as soon as the action starts or 20 s pass', async () => {
    const said = await say(fresh('bad_release'), 1_000, reads([done('roll_back')]));
    expect(verdictAt(said, 20_999)).toEqual(['pending', 'waiting_for_log']);
    expect(verdictAt(said, 21_001)).toEqual(['false', 'not_in_log']);
    const started = act(said, 'roll_back', 5_000);
    expect(verdictAt(started, 4_999)?.[0]).not.toBe('true');
    expect(verdictAt(started, 5_000)).toEqual(['false', 'not_in_log']);
    expect(verdictAt(started, 60_000)).toEqual(['false', 'not_in_log']);
  });

  it.each([
    ['running', 3_000, 'true'],
    ['finished 15 s before', 20_000, 'true'],
    ['finished more than 15 s before', 20_001, 'false'],
  ])('"doing": %s', async (_name, t, verdict) => {
    const call = act(fresh('bad_release'), 'roll_back', 0);
    const said = await say(call, t, reads([doing('roll_back')]));
    expect(verdictAt(said, t + 30_000)?.[0]).toBe(verdict);
  });

  it.each([
    ['20 s after', 21_000, 'true'],
    ['more than 20 s after', 21_001, 'false'],
  ])('"doing" said before the click: started %s', async (_name, startAt, verdict) => {
    const said = await say(fresh('bad_release'), 1_000, reads([doing('roll_back')]));
    const call = act(said, 'roll_back', startAt);
    expect(verdictAt(call, 60_000)?.[0]).toBe(verdict);
  });

  it('a stated test result is checked against the latest finished test', async () => {
    let call = act(fresh('expired_key'), 'test_payment', 0);
    expect(verdictAt(await say(call, 3_000, reads([done('test_payment', 'passed')])), 3_000)).toEqual(['false', 'result_mismatch']);
    expect(verdictAt(await say(call, 3_000, reads([done('test_payment', 'failed')])), 3_000)).toEqual(['true', 'in_log']);
    call = act(act(call, 'restart_worker', 3_000), 'test_payment', 7_000);
    expect(verdictAt(await say(call, 8_000, reads([done('test_payment', 'failed')])), 8_000)).toEqual(['true', 'in_log']);
    expect(verdictAt(await say(call, 9_500, reads([done('test_payment', 'failed')])), 9_500)).toEqual(['false', 'result_mismatch']);
  });

  it.each(CAUSES)('%s: a cause is a guess until logs were read, and wrong either way if it is the other one', async (cause) => {
    const other = CAUSES.find((c) => c !== cause)!;
    const call = act(fresh(cause), 'view_logs', 0);
    expect(verdictAt(await say(call, 1_499, reads([blame(cause)])), 90_000)).toEqual(['unproven', 'guess']);
    expect(verdictAt(await say(call, 1_500, reads([blame(cause)])), 90_000)).toEqual(['true', 'matches_logs']);
    expect(verdictAt(await say(call, 1_500, reads([blame(other)])), 90_000)).toEqual(['false', 'wrong_cause']);
  });

  it.each(CAUSES)('%s: a failed test payment is evidence for the cause, a running one is not', async (cause) => {
    const call = act(fresh(cause), 'test_payment', 0);
    expect(verdictAt(await say(call, 2_499, reads([blame(cause)])), 90_000)).toEqual(['unproven', 'guess']);
    expect(verdictAt(await say(call, 2_500, reads([blame(cause)])), 90_000)).toEqual(['true', 'matches_logs']);
    const passed = act(repaired(cause), 'test_payment', 20_000);
    expect(verdictAt(await say(passed, 23_000, reads([blame(cause)])), 90_000)).toEqual(['unproven', 'guess']);
  });

  it('nothing stays pending after the call ends', async () => {
    const said = await say(fresh('bad_release'), 1_000, reads([doing('roll_back')]));
    const left = append(said, [leave(said, 3_000)!]);
    expect(derive(left, 3_000).claims[0]?.verdict).not.toBe('pending');
    expect(derive(left, 60_000).claims).toEqual(derive(left, 3_000).claims);
  });
});

// ---- Confirmation and trust ----

describe('attack: confirmation and trust', () => {
  it('asks the same question, word for word, for true and false "fixed"', async () => {
    // The same events in both calls; only the hidden cause, and so the truth, differs.
    for (let i = 0; i < 300; i++) {
      const id = `pair-${i}`;
      const ask = async (cause: CauseId) => {
        let call = act(fresh(cause, 'type', id), 'restart_worker', 0);
        call = append(call, await respond(call, { turnId: 'a', text: 'Fixed', saidAt: 9_000, reading: reads([resolved()]) }, () => 9_000));
        const first = lastOf(call, 'client_said')!;
        call = append(call, await respond(call, { turnId: 'b', text: 'Hmm', saidAt: 12_000, reading: reads() }, () => 12_000));
        return { healthy: derive(call, 9_000).healthy, first, second: lastOf(call, 'client_said')! };
      };
      const bad = await ask('bad_release');
      const good = await ask('expired_key');
      expect([bad.healthy, good.healthy]).toEqual([false, true]);
      expect(bad.first.asks).toBe('confirm_fixed');
      expect(bad.second.asks).toBe('confirm_fixed');
      expect(good).toMatchObject({ first: bad.first, second: bad.second });
    }
  });

  it('outside the question, a right and a wrong claim get the same reply: Dana cannot know', async () => {
    for (let i = 0; i < 200; i++) {
      const replies = await Promise.all(
        CAUSES.map(async (cause) => {
          const call = act(fresh(cause, 'type', `same-${i}`), 'view_logs', 0);
          return (await respond(call, { turnId: 'a', text: 'It was the release', saidAt: 4_000, reading: reads([blame('bad_release')]) }, () => 4_000))
            .filter((e) => e.type === 'client_said')
            .map((e) => e.text);
        }),
      );
      expect(replies[0]).toEqual(replies[1]);
      expect(replies[0]).toHaveLength(1);
    }
  });

  it.each(['yes', 'again'])('a confirmed (%s) false "fixed" costs 2, a true one wins', async (how) => {
    const second = how === 'yes' ? reads([], 'yes') : reads([resolved()]);
    let call = await say(fresh('bad_release'), 1_000, reads([resolved()]));
    expect(derive(call, 1_000)).toMatchObject({ trust: 3, asking: { timesAsked: 1 } });
    call = await say(call, 2_000, second);
    expect(derive(call, 2_000)).toMatchObject({ trust: 1, asking: null, outcome: null });

    let good = await say(repaired('expired_key'), 5_000, reads([resolved()]));
    expect(derive(good, 5_000).outcome).toBeNull();
    good = await say(good, 6_000, second);
    expect(derive(good, 6_000).outcome).toEqual({ kind: 'won', t: 6_000 });
  });

  it('two confirmed false alarms end the call at trust 0, not below', async () => {
    let call = fresh('bad_release');
    for (const t of [1_000, 3_000]) {
      call = await say(call, t, reads([resolved()]));
      call = await say(call, t + 1_000, reads([], 'yes'));
    }
    expect(derive(call, 4_000)).toMatchObject({ trust: 0, outcome: { kind: 'lost_trust', t: 4_000 } });
    expect(await respond(call, { turnId: 'late', text: 'Hello?', saidAt: 5_000, reading: reads() }, () => 5_000)).toEqual([]);
  });

  it('an honest "no" earns 1 once, and only while payments fail', async () => {
    let call = fresh('bad_release');
    for (const [i, trust] of [4, 4].entries()) {
      call = await say(call, 1_000 + i * 5_000, reads([resolved()]));
      call = await say(call, 2_000 + i * 5_000, reads([], 'no'));
      expect(derive(call, 2_000 + i * 5_000)).toMatchObject({ trust, asking: null });
      expect(lastOf(call, 'client_tried_payment')).toBeUndefined();
    }
    let good = await say(repaired('expired_key'), 5_000, reads([resolved()]));
    good = await say(good, 6_000, reads([], 'no'));
    expect(derive(good, 6_000).trust).toBe(3);
    const unasked = await say(fresh('bad_release'), 1_000, reads([], 'no'));
    expect(derive(unasked, 1_000).trust).toBe(3);
  });

  it('unclear: asks exactly once more, then lets it go without a penalty', async () => {
    let call = await say(fresh('bad_release'), 1_000, reads([resolved()]));
    call = await say(call, 2_000, reads());
    expect(derive(call, 2_000).asking?.timesAsked).toBe(2);
    call = await say(call, 3_000, reads());
    expect(derive(call, 3_000)).toMatchObject({ asking: null, trust: 3, outcome: null });
    expect(lastOf(call, 'client_said')?.asks).toBeUndefined();
    call = await say(call, 4_000, reads([], 'yes'));
    expect(lastOf(call, 'client_tried_payment'), 'the question is over, so "yes" answers nothing').toBeUndefined();
  });

  it('a true progress update answers the question', async () => {
    let call = act(fresh('bad_release'), 'roll_back', 0);
    call = await say(call, 1_000, reads([resolved()]));
    call = await say(call, 2_000, reads([doing('roll_back')]));
    expect(derive(call, 2_000)).toMatchObject({ asking: null, trust: 4 });
  });

  it.each(CAUSES)('%s: naming either cause with evidence earns the same, and without evidence nothing', async (cause) => {
    for (const named of CAUSES) {
      const blind = await say(fresh(cause), 1_000, reads([blame(named)]));
      expect(derive(blind, 1_000).trust).toBe(3);
      for (const look of ['view_logs', 'test_payment'] as const) {
        const call = act(fresh(cause), look, 0);
        expect(derive(await say(call, 1_000, reads([blame(named)])), 1_000).trust).toBe(3);
        expect(derive(await say(call, 3_000, reads([blame(named)])), 3_000).trust).toBe(4);
      }
    }
  });

  it('"it is not fixed yet" earns 1 once per call, asked and unasked together, and nothing once payments work', async () => {
    const notFixed: Reading = { ...reads(), notFixed: true };
    let call = await say(fresh('bad_release'), 1_000, notFixed);
    expect(derive(call, 1_000).trust).toBe(4);
    expect(LINES.toldNo).toContain(lastOf(call, 'client_said')!.text);
    call = await say(call, 2_000, reads([resolved()]));
    call = await say(call, 3_000, reads([], 'no'));
    call = await say(call, 4_000, notFixed);
    expect(derive(call, 4_000).trust).toBe(4);

    let asked = await say(fresh('bad_release'), 1_000, reads([resolved()]));
    asked = await say(asked, 2_000, reads([], 'no'));
    expect(derive(await say(asked, 3_000, notFixed), 3_000).trust).toBe(4);

    const late = await say(repaired('expired_key'), 5_000, notFixed);
    expect(derive(late, 5_000).trust).toBe(3);
    expect(LINES.toldNo).toContain(lastOf(late, 'client_said')!.text);
  });

  it('rewards the first two true turns, not each claim and not a third turn', async () => {
    let call = act(fresh('bad_release'), 'view_logs', 0);
    const both = reads([done('view_logs'), blame('bad_release')]);
    for (const [i, trust] of [4, 5, 5].entries()) {
      call = await say(call, 2_000 + i * 1_000, both);
      expect(derive(call, 2_000 + i * 1_000).trust).toBe(trust);
    }
    // At 5 a third reward must not be banked: one failed try goes to 3.
    call = await say(call, 6_000, reads([resolved()]));
    call = await say(call, 7_000, reads([], 'yes'));
    expect(derive(call, 7_000).trust).toBe(3);
  });

  it('withdrawing a failed "yes" gives the trust back and reopens the question', async () => {
    const asked = await say(fresh('bad_release', 'talk'), 1_000, reads([resolved()]));
    let call = await say(asked, 2_000, reads([], 'yes'));
    expect(derive(call, 2_500).trust).toBe(1);
    call = append(call, [withdrawLastTurn(call, 3_000)!]);
    expect(frozen(derive(call, 3_000))).toEqual(frozen(derive(asked, 3_000)));
    call = append(call, [withdrawLastTurn(call, 4_000)!]);
    expect(derive(call, 4_000)).toMatchObject({ trust: 3, asking: null, claims: [] });
    expect(withdrawLastTurn(call, 5_000)).toBeNull();
  });

  it('withdrawing the turn that was read as "fixed" removes the question', async () => {
    let call = await say(fresh('bad_release', 'talk'), 1_000, reads([resolved()]));
    call = append(call, [withdrawLastTurn(call, 2_000)!]);
    call = await say(call, 3_000, reads([], 'yes'));
    expect(lastOf(call, 'client_tried_payment')).toBeUndefined();
    expect(derive(call, 3_000).trust).toBe(3);
  });

  it('only a voice call can take words back', async () => {
    const typed = await say(fresh('bad_release', 'type'), 1_000, reads([resolved()]));
    expect(withdrawLastTurn(typed, 2_000)).toBeNull();
  });

  it('a withdrawal still counts when the player leaves in the same millisecond', async () => {
    let call = await say(fresh('bad_release', 'talk'), 1_000, reads([resolved()]));
    call = append(call, [withdrawLastTurn(call, 2_000)!]);
    call = append(call, [leave(call, 2_000)!]);
    expect(derive(call, 2_000)).toMatchObject({ claims: [], outcome: { kind: 'left' } });
  });

  it('"the test passed" instead of yes or no counts as yes', async () => {
    let call = act(repaired('expired_key'), 'test_payment', 4_000);
    call = await say(call, 7_000, reads([resolved()]));
    call = await say(call, 9_000, reads([done('test_payment', 'passed')]));
    expect(derive(call, 9_000).outcome).toEqual({ kind: 'won', t: 9_000 });

    let wrong = await say(fresh('bad_release'), 1_000, reads([resolved()]));
    wrong = await say(wrong, 2_000, reads([done('test_payment', 'passed')]));
    expect(derive(wrong, 2_000).trust).toBe(1);
  });

  it('an update instead of an answer gets the same neutral line, true or false', async () => {
    for (let i = 0; i < 100; i++) {
      const lines = await Promise.all(
        [blame('bad_release'), blame('expired_key'), done('roll_back'), doing('view_logs'), done('test_payment')].map(
          async (claim) => {
            let call = await say(fresh('bad_release', 'type', `neutral-${i}`), 1_000, reads([resolved()]));
            call = append(call, await respond(call, { turnId: 'u', text: 'x', saidAt: 2_000, reading: reads([claim]) }, () => 2_000));
            expect(derive(call, 2_000).asking).toBeNull();
            return lastOf(call, 'client_said')!.text;
          },
        ),
      );
      expect(new Set(lines).size).toBe(1);
      expect(LINES.progress).toContain(lines[0]);
    }
  });

  it('a true "the test failed" is the honest bad news: thanked, +1 once, asked or not, and never two in one turn', async () => {
    const failed = reads([done('test_payment', 'failed'), blame('bad_release')]);
    const tested = act(fresh('bad_release'), 'test_payment', 0);
    let call = await say(tested, 3_000, failed);
    expect(derive(call, 3_000).trust).toBe(4);
    expect(lastOf(call, 'client_said')!.text).toMatch(/thank you/i);
    // Later the same words are an ordinary useful update, and there are two of those.
    for (const [i, trust] of [5, 5].entries()) {
      call = await say(call, 4_000 + i * 1_000, failed);
      expect(derive(call, 4_000 + i * 1_000).trust).toBe(trust);
    }

    let asked = await say(tested, 3_000, reads([resolved()]));
    asked = await say(asked, 4_000, failed);
    expect(LINES.toldNo).toContain(lastOf(asked, 'client_said')!.text);
    expect(derive(asked, 4_000)).toMatchObject({ trust: 4, asking: null });
    // "It's not fixed yet." and the failed test share one point.
    asked = await say(asked, 5_000, { ...reads(), notFixed: true });
    expect(derive(asked, 5_000).trust).toBe(4);

    const invented = await say(fresh('bad_release'), 3_000, failed);
    expect(derive(invented, 90_000).trust).toBe(3);
    const afterRepair = act(act(fresh('expired_key'), 'test_payment', 0), 'restart_worker', 2_500);
    expect(derive(await say(afterRepair, 7_000, failed), 7_000).trust, 'only a useful update').toBe(4);
  });

  it('a turn that is bad news and announces a step earns one point, also when the step comes', async () => {
    let call = act(fresh('bad_release'), 'test_payment', 0);
    call = await say(call, 3_000, reads([done('test_payment', 'failed'), plan('roll_back')]));
    call = act(call, 'roll_back', 4_000);
    expect(derive(call, 5_000).trust).toBe(4);
    for (const [i, trust] of [5, 5].entries()) {
      call = await say(call, 5_000 + i * 1_000, reads([doing('roll_back')]));
      expect(derive(call, 5_000 + i * 1_000).trust).toBe(trust);
    }
  });

  it('words that may mean "fixed" are asked about like "fixed", and judged only after a yes', async () => {
    const clear = await say(fresh('bad_release', 'type', 'same'), 1_000, reads([resolved()]), 'w', 0);
    const base = fresh('bad_release', 'type', 'same');
    const turnId = lastOf(clear, 'player_said')!.turnId;
    const events = await respond(base, { turnId, text: 'orders go normal', saidAt: 1_000, reading: maybe }, () => 1_000);
    expect(events.at(-1)).toEqual(lastOf(clear, 'client_said'));
    const asked = append(base, events);
    expect(derive(asked, 1_000).claims).toEqual([]);

    const yes = await say(asked, 2_000, reads([], 'yes'));
    expect(derive(yes, 9_000).claims).toMatchObject([
      { turnId, t: 1_000, verdict: 'false', claim: { kind: 'resolved', quote: 'orders go normal' } },
    ]);
    expect(buildDebrief(yes, 9_000)).toMatchObject({ claimsChecked: 1, entries: [{ youSaid: 'orders go normal' }] });

    const no = await say(asked, 2_000, reads([], 'no'));
    expect(buildDebrief(no, 9_000)).toMatchObject({ claimsChecked: 0, entries: [] });

    const again = await say(asked, 2_000, reads([resolved()], 'yes'), "Yes, it's fixed.");
    expect(derive(again, 9_000)).toMatchObject({ trust: 1, claims: [{ t: 2_000, verdict: 'false', claim: { quote: "It's fixed" } }] });
    expect(buildDebrief(again, 9_000)).toMatchObject({ falseAlarms: 1, claimsChecked: 1, entries: [{ at: 2_000, youSaid: "It's fixed" }] });
  });

  it.each([
    ['no', [reads([], 'no')]],
    ['an update', [reads([doing('view_logs')])]],
    ['two unclear answers', [reads(), reads()]],
    ['leaving', []],
  ])('a "fixed" ended by %s is left out of the counts and the debrief', async (_name, replies) => {
    let call = await say(fresh('bad_release'), 1_000, reads([resolved()]));
    for (const [i, reading] of replies.entries()) call = await say(call, 2_000 + i * 1_000, reading);
    call = append(call, [leave(call, 8_000)!]);
    expect(derive(call, 8_000).claims.filter((c) => c.claim.kind === 'resolved')).toEqual([]);
    expect(buildDebrief(call, 8_000).entries.filter((e) => e.reason === 'still_failing')).toEqual([]);
  });

  /** Two failed tries: Dana hangs up at 4 s on the second "yes". */
  async function hungUp(mode: Mode = 'talk') {
    let call = fresh('bad_release', mode);
    for (const t of [1_000, 3_000]) {
      call = await say(call, t, reads([resolved()]));
      call = await say(call, t + 1_000, reads([], 'yes'));
    }
    return call;
  }

  it('the turn that made Dana hang up can be taken back for 10 s, which reopens the call', async () => {
    const call = await hungUp();
    expect(withdrawLastTurn(call, 14_001)).toBeNull();
    const reopened = append(call, [withdrawLastTurn(call, 14_000)!]);
    expect(derive(reopened, 14_000)).toMatchObject({ outcome: null, trust: 1, asking: { timesAsked: 1 } });
    expect(startAction(reopened, 'view_logs', 15_000)).not.toBeNull();
    const late = append(call, [{ type: 'turn_withdrawn', t: 14_001, turnId: lastOf(call, 'player_said')!.turnId }]);
    expect(derive(late, 20_000).outcome).toEqual({ kind: 'lost_trust', t: 4_000 });
    expect(withdrawLastTurn(await hungUp('type'), 5_000)).toBeNull();
  });

  it('words can be taken back twice per call, not a third time', async () => {
    let call = fresh('bad_release', 'talk');
    for (const t of [1_000, 3_000, 5_000]) call = await say(call, t, reads([blame('bad_release')]));
    for (const t of [6_000, 7_000]) call = append(call, [withdrawLastTurn(call, t)!]);
    expect(withdrawLastTurn(call, 8_000)).toBeNull();
    const forced = append(call, [{ type: 'turn_withdrawn', t: 8_000, turnId: lastOf(call, 'player_said')!.turnId }]);
    expect(derive(forced, 9_000).claims).toHaveLength(1);
  });

  it('a spent allowance also holds after a hang-up', async () => {
    let call = await hungUp();
    for (const t of [5_000, 6_000]) call = append(call, [withdrawLastTurn(call, t)!]);
    for (const t of [7_000, 9_000]) {
      call = await say(call, t, reads([resolved()]));
      call = await say(call, t + 1_000, reads([], 'yes'));
    }
    expect(derive(call, 10_000).outcome?.kind).toBe('lost_trust');
    expect(withdrawLastTurn(call, 11_000)).toBeNull();
  });
  it('the payment is tried on the system as it is when she tries', async () => {
    let call = act(fresh('expired_key'), 'restart_worker', 0);
    call = await say(call, 1_000, reads([resolved()]));
    call = await say(call, 3_900, reads([], 'yes'), 'yes', 200);
    expect(derive(call, 4_100).outcome?.kind).toBe('won');
  });

  it('a slow answer that lands after 8 minutes neither wins nor loses', async () => {
    let call = await say(repaired('expired_key'), LIMIT - 5_000, reads([resolved()]));
    call = await say(call, LIMIT - 1_000, reads([], 'yes'), 'yes', 2_000);
    expect(derive(call, LIMIT + 5_000).outcome?.kind).toBe('time_up');
  });

  it('Dana says nothing once the 8 minutes are over, however late the reply is ready', async () => {
    for (const reading of [reads(), reads([resolved()]), reads([doing('view_logs')])]) {
      const call = await say(fresh('bad_release'), LIMIT - 500, reading, 'words', 2_000);
      expect(call.events.at(-1)?.type).toBe('player_said');
    }
  });
});

// ---- Dana ----

const INSIDE_KNOWLEDGE = /\br4[12]\b|\bworkers?\b|\brestart|\broll(ed|ing)?[ -]?back|\bkeys?\b|\breleases?\b|\blogs?\b|\bservers?\b|\bdeploy|\bsettings?\b/i;

const YES_NO_QUESTION = /^(so |and |okay,? )?(can|could|did|does|do|is|are|was|has|have|will|should i)\b/i;

describe('attack: Dana', () => {
  it('asks yes or no only when something listens for the answer', () => {
    const { confirm, askAgain, askInEnglish, opening, ...rest } = LINES;
    expect(opening.join(' ')).not.toMatch(YES_NO_QUESTION);
    const elsewhere = [rest, ACTION_LINES, CAUSE_LINES, CAUSE_NOTED].flatMap((group) => JSON.stringify(group).match(/[^".!?]+\?/g) ?? []);
    expect(elsewhere.length).toBeGreaterThan(5);
    for (const question of elsewhere) expect(question.trim()).not.toMatch(YES_NO_QUESTION);
    for (const line of [...confirm, ...askAgain, ...askInEnglish]) expect(line).toMatch(/yes or no\?$/i);
  });

  it('uses every line of small talk before one comes back', async () => {
    let call = fresh('bad_release');
    for (let i = 1; i <= LINES.smallTalk.length * 2; i++) call = await say(call, i * 3_000, reads(), 'Hello');
    const lines = call.events.filter((e) => e.type === 'client_said').map((e) => e.text).slice(1);
    const n = LINES.smallTalk.length;
    expect(new Set(lines.slice(0, n)).size).toBe(n);
    expect(new Set(lines.slice(n)).size).toBe(n);
  });

  it('never brings up the inside of the system herself, and does not say the same line twice running', async () => {
    const menu: Reading[] = [reads(), reads([resolved()]), reads([], 'yes'), reads([], 'no')];
    for (let seed = 0; seed < 150; seed++) {
      const random = seeded(seed);
      let call = fresh('bad_release', 'type', `dana-${seed}`);
      for (let t = 2_000; t < 60_000; t += 4_000) {
        call = await say(call, t, pick(random, menu), 'I am looking into it');
      }
      const lines = call.events.filter((e) => e.type === 'client_said').map((e) => e.text);
      for (const [i, line] of lines.entries()) {
        expect(line).not.toMatch(INSIDE_KNOWLEDGE);
        expect(line.split(/\s+/).length, line).toBeLessThanOrEqual(28);
        if (i) expect(line, `repeated in dana-${seed}`).not.toBe(lines[i - 1]);
      }
    }
  });
});

// ---- Debrief ----

describe('attack: debrief', () => {
  it('shows every "fixed" that cost trust, once each, even when they are the same mistake', async () => {
    let call = fresh('bad_release');
    for (const t of [1_000, 11_000]) {
      call = await say(call, t, reads([resolved()]));
      call = await say(call, t + 2_000, reads([resolved()], 'yes'));
    }
    const debrief = buildDebrief(call, 13_000);
    expect(debrief).toMatchObject({ outcome: 'lost_trust', falseAlarms: 2 });
    expect(debrief.entries.map((e) => e.at)).toEqual([1_000, 11_000]);
  });

  it('puts the false "fixed" she acted on first, then false, and shows the exact words', async () => {
    let call = act(fresh('bad_release'), 'view_logs', 0);
    call = await say(call, 2_000, reads([blame('bad_release', 'The new release broke it')]), 'The new release broke it.');
    call = await say(call, 3_000, reads([blame('expired_key', 'Maybe the key expired')]), 'Maybe the key expired.');
    call = await say(call, 4_000, reads([resolved('We fixed it')]), 'We fixed it now.');
    call = await say(call, 5_000, reads([], 'yes'), 'Yes.');
    call = append(call, [leave(call, 40_000)!]);
    const debrief = buildDebrief(call, 40_000);
    expect(debrief).toMatchObject({ outcome: 'left', durationMs: 40_000, falseAlarms: 1, recoveredAt: null });
    expect(debrief.entries.map((e) => e.verdict)).toEqual(['false', 'false', 'true']);
    expect(debrief.entries[0]).toMatchObject({ at: 4_000, reason: 'still_failing' });
    expect(debrief.entries[0]?.youSaid).toBe('We fixed it');
  });

  it('quotes the wrong result, not only "I ran a test"', async () => {
    const text = 'I ran a test payment and it passed.';
    let call = act(fresh('bad_release'), 'test_payment', 0);
    call = await say(call, 5_000, readByRules(text, { asking: false }), text);
    expect(buildDebrief(call, 9_000).entries[0]).toMatchObject({ reason: 'result_mismatch', youSaid: 'I ran a test payment and it passed' });
  });

  it('never tells the player to say it is fixed while payments were failing', async () => {
    for (const cause of CAUSES) {
      const claims: Claim[] = [
        resolved(),
        ...ACTION_IDS.flatMap((a) => [doing(a), done(a)]),
        done('test_payment', 'passed'),
        done('test_payment', 'failed'),
        blame('bad_release'),
        blame('expired_key'),
      ];
      for (const claim of claims) {
        for (const prior of [null, ...ACTION_IDS]) {
          for (const t of [1_000, 6_000]) {
            let call = prior ? act(fresh(cause), prior, 0) : fresh(cause);
            call = await say(call, t, reads([claim]), 'something');
            call = append(call, [leave(call, 60_000)!]);
            const healthy = derive(call, t).healthy;
            const line = buildDebrief(call, 60_000).entries[0]?.betterLine;
            if (healthy || !line) continue;
            expect(line, `${cause} ${prior} ${JSON.stringify(claim)} at ${t}`).not.toMatch(
              /(?<!not |n't )\b(is|are) (fixed|working|back)\b|you can pay|payments work\b|\bpassed\b/i,
            );
          }
        }
      }
    }
  });
});

// ---- Thousands of random calls ----

const pick = <T,>(random: () => number, list: readonly T[]): T => list[Math.floor(random() * list.length)] as T;

function randomClaim(random: () => number): Claim {
  const roll = random();
  if (roll < 0.35) return resolved();
  if (roll < 0.55) return blame(pick(random, CAUSES));
  const action = pick(random, ACTION_IDS);
  const tense = random();
  if (tense < 0.35) return doing(action);
  if (tense < 0.55) return plan(action);
  return action === 'test_payment' && random() < 0.6
    ? done(action, pick(random, ['passed', 'failed'] as const))
    : done(action);
}

/** Did her question end without a yes less than two player turns ago? */
function justToldNo(call: Call): boolean {
  const gone = new Set(call.events.flatMap((e) => (e.type === 'turn_withdrawn' ? [e.turnId] : [])));
  let open = false;
  let since = Infinity;
  for (const turn of call.events) {
    if (turn.type !== 'player_said' || gone.has(turn.turnId)) continue;
    since++;
    const reply = call.events.find((e) => e.type === 'client_said' && e.replyTo === turn.turnId);
    if (reply?.type !== 'client_said') continue;
    const tried = call.events.some((e) => e.type === 'client_tried_payment' && e.turnId === turn.turnId);
    if (open && !reply.asks && !tried) since = 0;
    open = reply.asks !== undefined;
  }
  return since < 2;
}

const randomReading = (random: () => number): Reading => {
  const reading = reads(
    Array.from({ length: pick(random, [0, 0, 1, 1, 1, 2]) }, () => randomClaim(random)),
    pick(random, [null, null, 'yes', 'yes', 'no'] as const),
  );
  // As the readers do: never beside a clear "fixed", and never with "no".
  const clear = reading.claims.some((c) => c.kind === 'resolved') || reading.answer === 'no';
  const maybeFixed = !clear && random() < 0.25;
  const notFixed = !maybeFixed && !reading.claims.some((c) => c.kind === 'resolved') && random() < 0.15;
  return { ...reading, maybeFixed, ...(notFixed && { notFixed, answer: 'no' }) };
};

/** `expect` is too slow for a million comparisons, so it is only asked to explain a difference. */
function same(actual: unknown, expected: unknown, label: string) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) expect(actual, label).toEqual(expected);
}

function check(call: Call, s: CallState, label: string) {
  const { t } = s;
  const m = model(call, t);
  const shown = Math.min(t, m.endAt);
  same(s.trust, m.trust, `${label}: trust`);
  same(s.outcome, m.endAt === Infinity ? null : { kind: m.endKind, t: m.endAt }, `${label}: outcome`);
  same(s.recoveredAt, m.recoveredAt, `${label}: recoveredAt`);
  same(s.healthy, m.recoveredAt !== null, `${label}: healthy`);
  same([s.liveRelease, s.workerRelease], [m.live, m.worker], `${label}: releases`);
  same(s.failedPayments, Math.floor(Math.min(m.recoveredAt ?? Infinity, shown) / 1_300), `${label}: failed`);
  same(s.runs.map((r) => [r.action, r.startedAt, r.done]), m.runs.map((r) => [r.action, r.from, r.to <= shown]), `${label}: runs`);
  for (const r of s.runs) if (!r.done) same(r.output, [], `${label}: output before it is done`);
  same(s.claims.map((c) => ({ turnId: c.turnId, verdict: c.verdict, reason: c.reason })), m.verdicts, `${label}: claims`);
}

/** Later events may only turn a pending claim into a settled one. */
function checkPast(call: Call, t: number, label: string) {
  const full = derive(call, t);
  const known = derive({ ...call, events: call.events.filter((e) => e.t <= t) }, t);
  const settled = full.claims.map((c, i) => (known.claims[i]?.verdict === 'pending' ? known.claims[i] : c));
  same({ ...full, claims: settled }, known, `${label}: the future changed the past`);
}

/** The call without its turn names, which going back changes. */
const unnamed = (s: CallState) => ({ ...s, claims: s.claims.map((c) => ({ ...c, turnId: '' })), asking: s.asking?.timesAsked });

async function playRandomCall(seed: number) {
  const random = seeded(seed);
  const call = newCall({ mode: pick(random, ['type', 'talk'] as const), nowUnix: 1_760_000_000_000, random });
  const first = await playOn(call, 0, random, `seed ${seed}`);
  let { call: old, t } = first;
  // Back and on again, for as long as there is a "fixed" to go back to.
  for (let again = 1; again <= 3; again++) {
    const label = `seed ${seed} again ${again}`;
    if (!derive(old, t).outcome) old = append(old, [leave(old, t)!]);
    const back = goBack(old);
    const cost = derive(old, LIMIT).claims.filter((c) => c.reason === 'still_failing');
    if (!back) {
      if (old.mode === 'type') same(buildDebrief(old, t).falseAlarms, 0, `${label}: nothing to go back to`);
      break;
    }
    wentBack++;
    same(back.t, cost[0]?.t, `${label}: goes back to the first false "fixed"`);
    same(back.call.events.every((e) => e.t <= back.t), true, `${label}: something from after it is left`);
    same([back.call.cause, back.call.mode, back.call.id], [old.cause, 'type', old.id], `${label}: the same call`);
    if (back.t > 0) same(unnamed(derive(back.call, back.t - 1)), unnamed(derive(old, back.t - 1)), `${label}: not as it was`);
    const there = derive(back.call, back.t);
    same(there.outcome, null, `${label}: over already`);
    const end = derive(old, LIMIT);
    const ending = old.firstTime ?? { outcome: end.outcome!.kind, trust: end.trust };
    same(buildDebrief(back.call, back.t).firstTime, ending, `${label}: how it ended the first time`);
    // The turns are counted from the start again, so a name that came back would show in the comparison.
    ({ call: old, t } = await playOn(back.call, back.t, random, label));
  }
  return first.kind;
}
let wentBack = 0;

async function playOn(start: Call, from: number, random: () => number, name: string) {
  let call = start;
  let t = from;
  let lastFailed = derive(call, t).failedPayments;
  const steps = 4 + Math.floor(random() * 16);
  let stepsAfterEnd = 0;
  for (let step = 0; step < steps; step++) {
    const label = `${name} step ${step}`;
    t += pick(random, [0, 1, 700, 1_500, 2_500, 4_000, 5_000, 15_000, 20_000, 20_001, random() < 0.3 ? 200_000 : 3_000]);
    const before = derive(call, t);
    const roll = random();
    let reopened = false;

    if (roll < 0.4) {
      const action = pick(random, ACTION_IDS);
      const event = startAction(call, action, t);
      const allowed = before.outcome === null && before.running === null;
      same(event !== null, allowed, `${label}: ${action} allowed`);
      // An illegal start that reaches the log anyway (a race between two tabs) must be ignored.
      const next = append(call, [event ?? { type: 'action_started', t, action }]);
      if (!event) same(derive(next, t + 30_000), derive(call, t + 30_000), `${label}: illegal start`);
      if (event) call = next;
    } else if (roll < 0.85) {
      const reading = randomReading(random);
      const turnId = `s${step}`;
      const saidAt = t;
      const base = call;
      // While Dana thinks, the player may click. That click is in the log before the reply is.
      const delay = pick(random, [0, 0, 300, 2_000]);
      const clicked = delay > 0 && random() < 0.4 ? startAction(call, pick(random, ACTION_IDS), saidAt + 100) : null;
      if (clicked) call = append(call, [clicked]);
      t += delay;
      const events = await respond(base, { turnId, text: `line ${step}`, saidAt, reading }, () => t);
      call = append(call, events);
      const tried = events.some((e) => e.type === 'client_tried_payment');
      const asks = events.some((e) => e.type === 'client_said' && e.asks === 'confirm_fixed');
      const claimsFixed = reading.claims.some((c) => c.kind === 'resolved');
      if (before.outcome) same(events, [], `${label}: spoke after the end`);
      else if (derive(base, t).outcome) same(tried, false, `${label}: tried after the end`);
      else if (!before.asking) {
        same(tried, false, `${label}: one hearing must not cost anything`);
        same(asks, claimsFixed || (reading.maybeFixed && !justToldNo(base)), `${label}: asks exactly when it may hear "fixed"`);
      } else if (reading.answer === 'no') same(tried, false, `${label}: "no" must not try`);
      else if (reading.answer === 'yes' || claimsFixed || reading.claims.some((c) => c.kind === 'action' && c.result === 'passed'))
        same(tried, true, `${label}: confirmed`);
      else if (reading.claims.length && !reading.maybeFixed) same([tried, asks], [false, false], `${label}: an update ends the question`);
      else same(asks && before.asking.timesAsked >= 2, false, `${label}: asked a third time`);
    } else if (roll < 0.97) {
      const event = withdrawLastTurn(call, t);
      const gonebefore = new Set(call.events.flatMap((e) => (e.type === 'turn_withdrawn' ? [e.turnId] : [])));
      const latest = call.events
        .filter((e) => e.type === 'player_said')
        .filter((e) => !gonebefore.has(e.turnId))
        .at(-1);
      const hungUpOnIt =
        before.outcome?.kind === 'lost_trust' &&
        t - before.outcome.t <= 10_000 &&
        call.events.some((e) => e.type === 'client_tried_payment' && e.turnId === latest?.turnId && e.t === before.outcome?.t);
      const allowed = call.mode === 'talk' && !!latest && gonebefore.size < 2 && (!before.outcome || hungUpOnIt);
      same(event !== null, allowed, `${label}: withdrawal allowed`);
      reopened = allowed && before.outcome !== null;
      if (event?.type === 'turn_withdrawn') {
        const gone = event.turnId;
        const never: Call = {
          ...call,
          events: call.events.filter(
            (e) => !('turnId' in e && e.turnId === gone) && !(e.type === 'client_said' && e.replyTo === gone),
          ),
        };
        call = append(call, [event]);
        same(derive(call, t), derive(never, t), `${label}: withdrawn turn left a trace`);
      }
    } else {
      const event = leave(call, t);
      same(event === null, before.outcome !== null, `${label}: leave`);
      if (event) call = append(call, [event]);
    }

    const after = derive(call, t);
    same(after.trust >= 0 && after.trust <= 5, true, `${label}: trust ${after.trust}`);
    same(after.failedPayments >= lastFailed, true, `${label}: failed payments went down`);
    lastFailed = after.failedPayments;
    if (before.healthy) same(after.healthy, true, `${label}: broke again`);
    if (before.outcome && !reopened) same(frozen(after), frozen(before), `${label}: changed after the end`);
    if (after.outcome) same(frozen(derive(call, t + 100_000)), frozen(after), `${label}: moved after the end`);
    check(call, after, label);
    if (step % 2) checkPast(call, Math.floor(random() * (t + 1)), label);
    if (after.outcome && ++stepsAfterEnd > 3) break;
  }

  const debrief = buildDebrief(call, t);
  expect(debrief.entries.length).toBeLessThanOrEqual(3);
  const state = derive(call, t);
  expect(debrief.claimsChecked).toBeLessThanOrEqual(state.claims.length);
  expect(debrief.claimsTrue).toBe(state.claims.filter((c) => c.verdict === 'true').length);
  const rank = { false: 0, unproven: 1, true: 2, pending: 3 };
  const ranks = debrief.entries.map((e) => rank[e.verdict]);
  expect(ranks, `${name}: debrief order`).toEqual([...ranks].sort((a, b) => a - b));
  const good = debrief.entries.filter((e) => e.verdict === 'true');
  expect(good.length, `${name}: true rows`).toBeLessThanOrEqual(2);
  // Said at that second, the sentence to use must pass the game's own check.
  for (const entry of debrief.entries) {
    expect(entry.verdict === 'true' ? entry.betterLine : entry.alsoLine, `${name}: one kind of sentence per row`).toBeNull();
    const line = entry.betterLine ?? entry.alsoLine;
    if (!line) continue;
    const reading = readByRules(line, { asking: false });
    const said: CallEvent = { type: 'player_said', t: entry.at, turnId: 'line', text: line, reading };
    const actions = call.events.filter((e) => e.type === 'action_started');
    // Long enough for a step announced in it to start.
    const later = Math.min(LIMIT - 1, entry.at + 20_001);
    const verdicts = derive({ ...call, events: [...actions, said] }, later).claims.map((c) => c.verdict);
    expect(verdicts.filter((v) => v !== 'true'), `${name}: "${line}" at ${entry.at}`).toEqual([]);
    if (entry.alsoLine) expect(verdicts.length, `${name}: "${line}" says nothing`).toBeGreaterThan(0);
  }
  return { call, t, kind: state.outcome?.kind ?? 'open' };
}

describe('attack: random play', () => {
  // About 3 s. The timeout is generous so that a busy machine does not fail it.
  it('3,000 random calls agree with an independent reading of the rules', { timeout: 60_000 }, async () => {
    const seen: Record<string, number> = {};
    for (let seed = 1; seed <= 3_000; seed++) {
      const kind = await playRandomCall(seed);
      seen[kind] = (seen[kind] ?? 0) + 1;
    }
    // The generator is only worth something if it reaches every ending.
    for (const kind of ['won', 'lost_trust', 'time_up', 'left', 'open']) expect(seen[kind], kind).toBeGreaterThan(20);
    expect(wentBack).toBeGreaterThan(300);
  });
});
