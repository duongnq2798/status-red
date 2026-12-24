/** After a "fixed" that was not: back to the second before it, to answer again. */
import { TIME_LIMIT_MS } from './constants';
import { simulate } from './simulate';
import type { Call, CallEvent } from './types';

/** Marks the turns of the earlier attempt, so that the caller may count its own turns from 1 again. */
const EARLIER = 'earlier-';
const earlier = (turnId: string) => EARLIER + turnId;
export const isEarlier = (turnId: string) => turnId.startsWith(EARLIER);

function renamed(e: CallEvent): CallEvent {
  if ('turnId' in e) return { ...e, turnId: earlier(e.turnId) };
  return e.type === 'client_said' && e.replyTo !== null ? { ...e, replyTo: earlier(e.replyTo) } : e;
}

/**
 * For a finished call that was typed or watched: the second `t` of the first false "fixed" that
 * Dana acted on, and the same call as it stood just before. Null when there was none.
 * The new call goes on at `t`; a tool that was running then is still running.
 */
export function goBack(call: Call): { t: number; call: Call } | null {
  if (call.mode === 'talk') return null;
  const { state, actedOn } = simulate(call, TIME_LIMIT_MS);
  const wrong = state.claims.find((c) => c.claim.kind === 'resolved' && actedOn.has(c.turnId));
  if (!wrong || !state.outcome) return null;
  const inOrder = [...call.events].sort((a, b) => a.t - b.t);
  const from = inOrder.findIndex((e) => e.type === 'player_said' && e.turnId === wrong.turnId);
  return {
    t: wrong.t,
    call: {
      ...call,
      mode: 'type',
      events: inOrder.slice(0, from).map(renamed),
      firstTime: call.firstTime ?? { outcome: state.outcome.kind, trust: state.trust },
    },
  };
}
