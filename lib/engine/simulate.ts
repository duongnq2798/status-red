/** Replays the event log. Everything the game knows at a given time comes from here. */
import {
  ACTIONS,
  CLAIM_WAIT_MS,
  DOING_LOOKBACK_MS,
  HANGUP_UNDO_MS,
  MAX_TRUST,
  MAX_WITHDRAWALS,
  SALE_USD,
  START_TRUST,
  TIME_LIMIT_MS,
} from './constants';
import { toolOutput, type SystemSnapshot } from './output';
import { failedBy, lastPayments } from './shelf';
import type { ActionRun, Call, CallEvent, CallState, CheckedClaim, Claim, Verdict, VerdictReason } from './types';

interface Facts {
  cause: Call['cause'];
  runs: ActionRun[];
  recoveredAt: number | null;
  /** The time we are looking from, which decides whether a claim can still wait. */
  now: number;
  over: boolean;
}

const finishedBy = (run: ActionRun, s: number) => run.done && run.endsAt <= s;

/** Had the player anything to name a cause from: the logs, or a test payment that failed? */
const hadEvidence = (runs: ActionRun[], s: number) =>
  runs.some((r) => (r.action === 'view_logs' || r.result === 'failed') && finishedBy(r, s));

/** Judge one claim as of the second `s` it was said. */
function judge(claim: Claim, s: number, facts: Facts): { verdict: Verdict; reason: VerdictReason } {
  const { runs } = facts;
  if (claim.kind === 'resolved') {
    if (facts.recoveredAt === null || facts.recoveredAt > s) return { verdict: 'false', reason: 'still_failing' };
    // A test can only pass while payments work, so any pass so far is since recovery.
    if (runs.some((r) => r.result === 'passed' && finishedBy(r, s))) return { verdict: 'true', reason: 'healthy_tested' };
    return lastPayments(s, facts.recoveredAt).every((p) => p.ok)
      ? { verdict: 'true', reason: 'healthy_seen' }
      : { verdict: 'unproven', reason: 'healthy_untested' };
  }
  if (claim.kind === 'cause') {
    if (claim.cause !== facts.cause) return { verdict: 'false', reason: 'wrong_cause' };
    return hadEvidence(runs, s)
      ? { verdict: 'true', reason: 'matches_logs' }
      : { verdict: 'unproven', reason: 'guess' };
  }

  const mine = runs.filter((r) => r.action === claim.action);
  const canWait = !facts.over && facts.now <= s + CLAIM_WAIT_MS;
  const waiting = { verdict: 'pending', reason: 'waiting_for_log' } as const;
  const missing = { verdict: 'false', reason: 'not_in_log' } as const;
  const found = { verdict: 'true', reason: 'in_log' } as const;

  if (claim.tense !== 'done') {
    const seen = mine.some((r) =>
      r.startedAt <= s ? s - r.endsAt <= DOING_LOOKBACK_MS : r.startedAt - s <= CLAIM_WAIT_MS,
    );
    if (seen) return found;
    return canWait ? waiting : missing;
  }

  const latest = mine.filter((r) => finishedBy(r, s)).at(-1);
  if (latest) {
    return claim.result && latest.result && claim.result !== latest.result
      ? { verdict: 'false', reason: 'result_mismatch' }
      : found;
  }
  if (mine.some((r) => r.startedAt <= s && r.endsAt > s)) return { verdict: 'unproven', reason: 'still_running' };
  if (mine.some((r) => r.startedAt > s && r.startedAt - s <= CLAIM_WAIT_MS)) return missing;
  return canWait ? waiting : missing;
}

/** A step the player announced and then did not take. It was no statement of fact, so it leaves no trace. */
const droppedPlan = ({ claim, verdict }: CheckedClaim) =>
  claim.kind === 'action' && claim.tense === 'plan' && verdict === 'false';

export interface Simulation {
  state: CallState;
  /** The events that count: in time order, without withdrawn turns or anything after `t`. */
  events: CallEvent[];
  /** Turns whose "fixed" made the client try to pay, and fail. One per failed try. */
  actedOn: Set<string>;
  falseAlarms: number;
  /** Turns that said, truly, that payments do not work yet. */
  honestNews: Set<string>;
  /** The turn that made the client hang up, or null. */
  hungUpOn: string | null;
  /** Player turns since her question last ended without a yes, or null. */
  turnsSinceNo: number | null;
  /** Withdrawals that took effect. */
  withdrawals: number;
}

type Replay = Omit<Simulation, 'withdrawals'>;

/** May `turnId`, the latest player turn, still be taken back at `t`? */
export function canWithdraw(sim: Replay, used: number, turnId: string, t: number): boolean {
  if (used >= MAX_WITHDRAWALS) return false;
  const { outcome } = sim.state;
  if (!outcome) return true;
  return outcome.kind === 'lost_trust' && sim.hungUpOn === turnId && t - outcome.t <= HANGUP_UNDO_MS;
}

function turnOf(e: CallEvent): string | null {
  if (e.type === 'player_said' || e.type === 'client_tried_payment') return e.turnId;
  return e.type === 'client_said' ? e.replyTo : null;
}

function replay(call: Call, events: CallEvent[], t: number): Replay {
  let system: SystemSnapshot = {
    cause: call.cause,
    startedAtUnix: call.startedAtUnix,
    liveRelease: 'r42',
    workerRelease: 'r42',
    workerStartedAt: -1,
    rolledBackAt: null,
    healthy: false,
    recoveredAt: null,
  };
  const runs: ActionRun[] = [];
  /** `maybe` marks a "fixed" that exists only if the player says yes to it. */
  const said: { turnId: string; t: number; claim: Claim; maybe?: boolean }[] = [];
  // Turns behind a try to pay, the ones asked about among them, and turns already replied to.
  const confirmed = new Set<string>();
  const askedAndConfirmed = new Set<string>();
  const replied = new Set<string>();
  let hungUpOn: string | null = null;
  let turnsSinceNo: number | null = null;
  /** The turns that raised her trust: `useful` ones, and the first honest bad news. */
  const useful = new Set<string>();
  const honestNews = new Set<string>();
  let honestTurn: string | null = null;
  /** The runs that earned a point. Each pays once, however often it is announced and reported. */
  const paid = new Set<ActionRun>();
  const answering = new Set<string>();
  const actedOn = new Set<string>();
  let trust = START_TRUST;
  let falseAlarms = 0;
  let asking: CallState['asking'] = null;
  let outcome: CallState['outcome'] = null;

  const advance = (to: number) => {
    const run = runs.at(-1);
    if (!run || run.done || run.endsAt > to) return;
    const before = system;
    const next = { ...system };
    if (run.action === 'roll_back' && next.liveRelease === 'r42') {
      next.liveRelease = 'r41';
      next.rolledBackAt = run.endsAt;
    }
    if (run.action === 'restart_worker') {
      next.workerRelease = next.liveRelease;
      next.workerStartedAt = run.endsAt;
      next.healthy = call.cause === 'expired_key' || next.workerRelease === 'r41';
      if (next.healthy) next.recoveredAt ??= run.endsAt;
    }
    system = next;
    run.done = true;
    if (run.action === 'test_payment') run.result = system.healthy ? 'passed' : 'failed';
    run.output = toolOutput(run.action, run.endsAt, system, before);
  };

  const credit = (turnId: string, run?: ActionRun) => {
    if (useful.size >= 2 || useful.has(turnId) || turnId === honestTurn || (run && paid.has(run))) return;
    useful.add(turnId);
    if (run) paid.add(run);
    trust = Math.min(MAX_TRUST, trust + 1);
  };

  for (const e of events) {
    if (e.t >= TIME_LIMIT_MS) break;
    advance(e.t);
    if (e.type === 'action_started') {
      if (runs.at(-1)?.done === false) continue;
      const endsAt = e.t + ACTIONS[e.action].durationMs;
      const run: ActionRun = { action: e.action, startedAt: e.t, endsAt, done: false, output: [] };
      runs.push(run);
      // An earlier "I'm doing it" or "I'm going to" comes true now.
      for (const c of said) {
        if (c.claim.kind === 'action' && c.claim.tense !== 'done' && c.claim.action === e.action && e.t - c.t <= CLAIM_WAIT_MS) {
          credit(c.turnId, run);
        }
      }
    } else if (e.type === 'player_said') {
      if (turnsSinceNo !== null) turnsSinceNo++;
      if (asking) answering.add(e.turnId);
      const facts = { cause: call.cause, runs, recoveredAt: system.recoveredAt, now: e.t, over: false };
      const isTrue = (claim: Claim) => judge(claim, e.t, facts).verdict === 'true';
      // "The test payment is still failing", without a test, tells her something that did not happen.
      const madeUp = e.reading.claims.some(
        (c) => c.kind === 'action' && c.tense === 'done' && c.quote === e.reading.notFixedQuote && !isTrue(c),
      );
      if (e.reading.notFixed && !madeUp && !system.healthy) honestNews.add(e.turnId);
      /** The run that a true claim tells her about. */
      const runOf = (claim?: Claim) =>
        claim?.kind === 'action' && isTrue(claim)
          ? runs.findLast((r) => r.action === claim.action && (r.done || claim.tense !== 'done'))
          : undefined;
      const saysNo = honestNews.has(e.turnId) || (asking && e.reading.answer === 'no');
      const failedTest = runOf(e.reading.claims.find((c) => c.kind === 'action' && c.result === 'failed'));
      if (!system.healthy && honestTurn === null && (saysNo || (failedTest && !paid.has(failedTest)))) {
        honestTurn = e.turnId;
        if (!saysNo && failedTest) paid.add(failedTest);
        trust = Math.min(MAX_TRUST, trust + 1);
      }
      for (const claim of e.reading.claims) {
        said.push({ turnId: e.turnId, t: e.t, claim });
        const run = runOf(claim);
        // A wrong cause counts like the right one, or her trust would tell the player which it is.
        if (claim.kind === 'cause' ? hadEvidence(runs, e.t) : run) credit(e.turnId, run);
      }
      if (e.reading.maybeFixed && !e.reading.claims.some((c) => c.kind === 'resolved')) {
        said.push({ turnId: e.turnId, t: e.t, claim: { kind: 'resolved', quote: e.reading.maybeFixedQuote ?? e.text }, maybe: true });
      }
    } else if (e.type === 'client_said') {
      if (e.replyTo === null) continue;
      replied.add(e.replyTo);
      if (e.asks) {
        asking = asking
          ? { turnId: asking.turnId, timesAsked: asking.timesAsked + 1 }
          : { turnId: e.replyTo, timesAsked: 1 };
      } else if (asking && answering.has(e.replyTo)) {
        asking = null;
        turnsSinceNo = 0;
      }
    } else if (e.type === 'client_tried_payment') {
      // Asked about unclear words and answered with a clear "it's fixed": the clear sentence is the claim.
      const saidClearly = (turnId: string) => said.some((c) => c.turnId === turnId && c.claim.kind === 'resolved' && !c.maybe);
      const about = asking && (saidClearly(asking.turnId) || !saidClearly(e.turnId)) ? asking.turnId : e.turnId;
      askedAndConfirmed.add(about);
      confirmed.add(about).add(e.turnId);
      if (system.healthy) {
        outcome = { kind: 'won', t: e.t };
      } else {
        falseAlarms++;
        actedOn.add(about);
        trust = Math.max(0, trust - 2);
        if (trust === 0) {
          outcome = { kind: 'lost_trust', t: e.t };
          hungUpOn = e.turnId;
        }
      }
      asking = null;
    } else if (e.type === 'player_left') {
      outcome = { kind: 'left', t: e.t };
    }
    if (outcome) break;
  }

  if (!outcome) {
    advance(Math.min(t, TIME_LIMIT_MS));
    if (t >= TIME_LIMIT_MS) outcome = { kind: 'time_up', t: TIME_LIMIT_MS };
  }

  const now = outcome ? outcome.t : t;
  const facts: Facts = { cause: call.cause, runs, recoveredAt: system.recoveredAt, now, over: outcome !== null };
  // A "fixed" that ended without a yes was taken back in time, so it is not a claim.
  const stillOpen = (turnId: string) => !outcome && (asking?.turnId === turnId || !replied.has(turnId));
  const counts = ({ turnId, claim, maybe }: (typeof said)[number]) => {
    if (claim.kind !== 'resolved') return true;
    return maybe ? askedAndConfirmed.has(turnId) : confirmed.has(turnId) || stillOpen(turnId);
  };
  const claims: CheckedClaim[] = said
    .filter(counts)
    .map(({ turnId, t: at, claim }) => ({ turnId, t: at, claim, ...judge(claim, at, facts) }))
    .filter((c) => !droppedPlan(c));
  const failedPayments = failedBy(now, system.recoveredAt);
  const last = runs.at(-1);

  return {
    state: {
      t,
      healthy: system.healthy,
      recoveredAt: system.recoveredAt,
      liveRelease: system.liveRelease,
      workerRelease: system.workerRelease,
      running: !outcome && last && !last.done ? last : null,
      runs,
      trust,
      asking: outcome ? null : asking,
      claims,
      failedPayments,
      lostSalesUsd: failedPayments * SALE_USD,
      outcome,
    },
    events,
    actedOn,
    falseAlarms,
    honestNews,
    hungUpOn,
    turnsSinceNo,
  };
}

export function simulate(call: Call, t: number): Simulation {
  const ordered = call.events.filter((e) => e.t <= t).sort((a, b) => a.t - b.t);
  const withdrawn = new Set<string>();
  const counting = (events: CallEvent[]) =>
    events.filter((e) => {
      const turn = turnOf(e);
      return e.type !== 'turn_withdrawn' && (turn === null || !withdrawn.has(turn));
    });
  ordered.forEach((e, i) => {
    if (e.type !== 'turn_withdrawn') return;
    // A withdrawal that arrives after the end changes nothing, except just after a
    // hang-up. "After" goes by position: the call may end later in the same millisecond.
    const then = replay(call, counting(ordered.slice(0, i)), e.t);
    if (canWithdraw(then, withdrawn.size, e.turnId, e.t)) withdrawn.add(e.turnId);
  });
  return { ...replay(call, counting(ordered), t), withdrawals: withdrawn.size };
}

export function derive(call: Call, t: number): CallState {
  return simulate(call, t).state;
}
