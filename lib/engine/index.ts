/** The outage simulator and dialogue policy. Pure functions over an event log. */
import { OUTAGE_STARTED_MS, hash } from './constants';
import { LINES, pick } from './lines';
import { canWithdraw, derive, simulate } from './simulate';
import type { ActionId, Call, CallEvent, CauseId, Mode } from './types';

export type * from './types';
export { ACTIONS, CLIENT, MAX_TRUST, START_TRUST, TIME_LIMIT_MS } from './constants';
export { derive } from './simulate';
export { nudge, respond } from './dialogue';
export { buildDebrief } from './debrief';
export { goBack } from './go-back';
export { WALKTHROUGH } from './walkthrough';

const RAMP_MS = 3000;

export function newCall(input: { mode: Mode; cause?: CauseId; nowUnix: number; random?: () => number }): Call {
  const random = input.random ?? Math.random;
  const cause = input.cause ?? (random() < 0.5 ? 'bad_release' : 'expired_key');
  const id = `call-${input.nowUnix.toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  return {
    id,
    mode: input.mode,
    cause,
    startedAtUnix: input.nowUnix,
    events: [{ type: 'client_said', t: 0, text: pick(LINES.opening, id, []), replyTo: null }],
  };
}

export function append(call: Call, events: CallEvent[]): Call {
  return { ...call, events: [...call.events, ...events] };
}

/** Share of payments that succeed, for the live graph. */
export function successRateAt(call: Call, t: number): number {
  const noise = (hash(`${call.id}:${Math.floor(t / 500)}`) % 1000) / 1000;
  const good = 0.97 + 0.02 * noise;
  const bad = 0.02 + 0.06 * noise;
  const mix = (from: number, to: number, part: number) => from + (to - from) * Math.min(1, part);
  if (t < OUTAGE_STARTED_MS) return good;
  const recoveredAt = derive(call, Math.max(0, t)).recoveredAt;
  if (recoveredAt !== null && t >= recoveredAt) return mix(bad, good, (t - recoveredAt) / RAMP_MS);
  return mix(good, bad, (t - OUTAGE_STARTED_MS) / RAMP_MS);
}

export function startAction(call: Call, action: ActionId, t: number): CallEvent | null {
  const state = derive(call, t);
  return state.outcome || state.running ? null : { type: 'action_started', t, action };
}

/** Takes back the latest player turn and everything it caused. Voice only: typed words were not misheard. */
export function withdrawLastTurn(call: Call, t: number): CallEvent | null {
  if (call.mode !== 'talk') return null;
  const sim = simulate(call, t);
  const turn = sim.events.filter((e) => e.type === 'player_said').at(-1);
  if (!turn || !canWithdraw(sim, sim.withdrawals, turn.turnId, t)) return null;
  return { type: 'turn_withdrawn', t, turnId: turn.turnId };
}

export function leave(call: Call, t: number): CallEvent | null {
  return derive(call, t).outcome ? null : { type: 'player_left', t };
}
