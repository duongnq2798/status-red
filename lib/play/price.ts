import { derive } from '@/lib/engine';
import { quoteFrom } from '@/lib/engine/debrief';
import { simulate } from '@/lib/engine/simulate';
import type { Call, CheckedClaim } from '@/lib/engine/types';

export interface FalseFixed {
  /** When it was said. */
  t: number;
  quote: string;
  /** Sales lost from that second to the end of the call. */
  lostAfterUsd: number;
}

/** The first "fixed" that Dana was given and that was not true. */
export function firstFalseFixed(call: Call, end: number): FalseFixed | null {
  const state = derive(call, end);
  const claim = state.claims.find((c) => c.claim.kind === 'resolved' && c.verdict === 'false');
  if (!claim) return null;
  const turn = call.events.find((e) => e.type === 'player_said' && e.turnId === claim.turnId);
  return {
    t: claim.t,
    quote: turn?.type === 'player_said' ? quoteFrom(turn.text, claim.claim.quote) : claim.claim.quote,
    lostAfterUsd: state.lostSalesUsd - derive(call, claim.t).lostSalesUsd,
  };
}

/** Did Dana try to pay because of what was said at `t`, and fail? */
export function wasActedOn(call: Call, end: number, t: number): boolean {
  const sim = simulate(call, end);
  return sim.state.claims.some((c: CheckedClaim) => c.t === t && c.claim.kind === 'resolved' && sim.actedOn.has(c.turnId));
}
