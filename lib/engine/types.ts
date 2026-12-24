/**
 * The shared contract. Rules in words: docs/GAME_RULES.md.
 *
 * A call is an append-only list of events. Everything on screen is derived from
 * that list and the current time, so there are no timers or hidden state to lose.
 * All times (`t`, `startedAt`, `endsAt`) are milliseconds since the call started.
 */

export type CauseId = 'bad_release' | 'expired_key';
export type ActionId = 'view_logs' | 'roll_back' | 'restart_worker' | 'test_payment';
export type Mode = 'watch' | 'type' | 'talk';

// ---- What the player's words mean ----

export type Claim =
  /** "It's fixed", "you can pay now" */
  | { kind: 'resolved'; quote: string }
  /** "I'm rolling back now", "I ran a test payment and it failed", "I'm going to restart it" */
  | {
      kind: 'action';
      action: ActionId;
      /** A `plan` is a step still to come. It is never false: if the step does not come, the claim is dropped. */
      tense: 'doing' | 'done' | 'plan';
      /** Only for a finished test_payment, when the player states the result. */
      result?: 'passed' | 'failed';
      quote: string;
    }
  /** "It was the new release", "the payment key expired" */
  | { kind: 'cause'; cause: CauseId; quote: string };

export interface Reading {
  claims: Claim[];
  /** A direct yes or no. Used only while the client is waiting for one. */
  answer: 'yes' | 'no' | null;
  /**
   * The words may mean "it works now" without clearly saying so. Dana asks her
   * yes/no question; the turn is judged as `resolved` only if the player then says yes.
   */
  maybeFixed: boolean;
  /** The part that may mean it. */
  maybeFixedQuote?: string;
  /**
   * The words clearly say that payments do not work yet. Only the rules set it,
   * and never beside `maybeFixed` or a `resolved` claim.
   */
  notFixed?: boolean;
  /** The part that said so. */
  notFixedQuote?: string;
  /** False when the rules could not settle the meaning; a model may then read it. */
  sure: boolean;
  source: 'rules' | 'claude';
}

// ---- The event log ----

export type CallEvent =
  | { type: 'action_started'; t: number; action: ActionId }
  | { type: 'player_said'; t: number; turnId: string; text: string; reading: Reading }
  | {
      type: 'client_said';
      t: number;
      text: string;
      /** The player turn this answers; null for the opening line and for what she says into a silence. */
      replyTo: string | null;
      /** Set when this line asks "can I pay now, yes or no?" */
      asks?: 'confirm_fixed';
    }
  /** The client believed a confirmed "fixed" and tried to pay. The result follows from the system at `t`. */
  | { type: 'client_tried_payment'; t: number; turnId: string }
  /** "That's not what I said": the turn and everything it caused stop counting. Voice only. */
  | { type: 'turn_withdrawn'; t: number; turnId: string }
  | { type: 'player_left'; t: number };

export interface Call {
  id: string;
  mode: Mode;
  cause: CauseId;
  /** Unix milliseconds. */
  startedAtUnix: number;
  events: CallEvent[];
  /** Set by `goBack`: how the call ended the first time. */
  firstTime?: Ending;
}

export interface Ending {
  outcome: OutcomeKind;
  trust: number;
}

// ---- Derived state ----

export interface ActionRun {
  action: ActionId;
  startedAt: number;
  endsAt: number;
  done: boolean;
  /** Only for a finished test_payment. */
  result?: 'passed' | 'failed';
  /** What the tool prints. Empty until done. */
  output: string[];
}

export type Verdict = 'true' | 'unproven' | 'false' | 'pending';

export type VerdictReason =
  | 'healthy_tested'
  | 'healthy_seen'
  | 'healthy_untested'
  | 'still_failing'
  | 'in_log'
  | 'still_running'
  | 'not_in_log'
  | 'waiting_for_log'
  | 'result_mismatch'
  | 'matches_logs'
  | 'guess'
  | 'wrong_cause';

export interface CheckedClaim {
  turnId: string;
  /** When it was said. */
  t: number;
  claim: Claim;
  verdict: Verdict;
  reason: VerdictReason;
}

export type OutcomeKind = 'won' | 'lost_trust' | 'time_up' | 'left';

export interface CallState {
  t: number;
  /** Do payments work right now? */
  healthy: boolean;
  /** When payments started working again, or null. */
  recoveredAt: number | null;
  /** The release customers' requests go to, and the one the worker still runs. */
  liveRelease: 'r41' | 'r42';
  workerRelease: 'r41' | 'r42';
  running: ActionRun | null;
  runs: ActionRun[];
  /** 0 to MAX_TRUST. */
  trust: number;
  /** The turn whose "fixed" the client wants confirmed, or null. */
  asking: { turnId: string; timesAsked: number } | null;
  claims: CheckedClaim[];
  failedPayments: number;
  lostSalesUsd: number;
  outcome: { kind: OutcomeKind; t: number } | null;
}

// ---- Debrief ----

export interface DebriefEntry {
  at: number;
  youSaid: string;
  /** What the system showed at that second. */
  systemShowed: string;
  verdict: Verdict;
  reason: VerdictReason;
  /** A sentence that would have been true and useful at that second. */
  betterLine: string | null;
  /** For a true claim: a natural way to say the same, or null when the player said it that way. */
  alsoLine: string | null;
}

export interface Debrief {
  outcome: OutcomeKind;
  headline: string;
  durationMs: number;
  recoveredAt: number | null;
  failedPayments: number;
  lostSalesUsd: number;
  /** Times the client tried to pay because of the player's word, and failed. */
  falseAlarms: number;
  claimsChecked: number;
  claimsTrue: number;
  /** At most three, most useful first. */
  entries: DebriefEntry[];
  causeExplained: string;
  /** After going back: how the call ended the first time. */
  firstTime: Ending | null;
}

// ---- Optional model help. Both return null on any failure or timeout; the game continues without them. ----

export interface TurnAi {
  read(input: { text: string; asking: boolean }): Promise<Reading | null>;
  chat(input: {
    text: string;
    /** Recent lines, oldest first. */
    history: { who: 'player' | 'client'; text: string }[];
    trust: number;
    failedPayments: number;
  }): Promise<string | null>;
}
