import { append, derive, newCall, respond, startAction } from '@/lib/engine';
import type { ActionId, Call, CallEvent, CauseId, Claim, Reading, TurnAi } from '@/lib/engine';

export const reading = (claims: Claim[] = [], answer: Reading['answer'] = null): Reading => ({
  claims,
  answer,
  maybeFixed: false,
  sure: true,
  source: 'rules',
});

export const fixed: Claim = { kind: 'resolved', quote: "It's fixed" };
export const doing = (action: ActionId): Claim => ({ kind: 'action', action, tense: 'doing', quote: `doing ${action}` });
export const plan = (action: ActionId): Claim => ({ kind: 'action', action, tense: 'plan', quote: `going to ${action}` });
export const done = (action: ActionId, result?: 'passed' | 'failed'): Claim => ({
  kind: 'action',
  action,
  tense: 'done',
  quote: `done ${action}`,
  ...(result && { result }),
});
export const because = (cause: CauseId): Claim => ({ kind: 'cause', cause, quote: `it was ${cause}` });

/** A call that can be driven in one line per step. */
export function play(cause: CauseId = 'bad_release') {
  let call: Call = newCall({ mode: 'talk', cause, nowUnix: Date.UTC(2026, 11, 23, 10) });
  let turns = 0;
  const api = {
    get call() {
      return call;
    },
    state: (t: number) => derive(call, t),
    add(...events: CallEvent[]) {
      call = append(call, events);
    },
    act(action: ActionId, t: number) {
      const event = startAction(call, action, t);
      if (!event) throw new Error(`${action} refused at ${t}`);
      api.add(event);
    },
    async say(t: number, r: Reading, text = 'words', ai?: TurnAi) {
      const events = await respond(call, { turnId: `t${++turns}`, text, saidAt: t, reading: r }, () => t, ai);
      api.add(...events);
      return events;
    },
  };
  return api;
}

export const danaText = (events: CallEvent[]) => events.flatMap((e) => (e.type === 'client_said' ? [e.text] : []))[0];
