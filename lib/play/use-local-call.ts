'use client';

/** A typed or watched call. The engine runs here, in the browser. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { remoteAi } from '@/lib/claims/remote';
import { BOSS_LINES } from '@/lib/engine/lines';
import { WALKTHROUGH, append, derive, leave, newCall, nudge, startAction } from '@/lib/engine';
import type { ActionId, Call, CallEvent, CauseId, TurnAi } from '@/lib/engine/types';
import { momentAt } from './moment';
import { nextCause } from './progress';
import type { CallSession } from './session';
import { isUnfinished } from './starters';
import { typedTurn } from './typed-turn';
import { watchCall, watchTurnId } from './watch';

const TICK_MS = 100;
/** In the example call the boss appears between "Rollback complete" and "It's fixed.": he is why it is said. */
const WATCH_BOSS_AT_MS = 13_400;
/** The phone rings before Dana speaks. As long is the pause after going back. */
export const RING_MS = 1800;

export type LocalState = Pick<CallSession, 'call' | 'now' | 'status' | 'replying'>;

/** An earlier call and the second at which it goes on: see `goBack`. */
export interface GoneBack {
  t: number;
  call: Call;
}

const IDLE: LocalState = { call: null, now: 0, status: 'idle', replying: false };

export function createLocalCall(
  mode: 'type' | 'watch',
  onChange: (state: LocalState) => void,
  options: { cause?: CauseId; ai?: TurnAi; from?: GoneBack } = {},
) {
  const start = options.from?.t ?? 0;
  let state = IDLE;
  /** Unix time of the call's second zero. */
  let zero = 0;
  let timer: ReturnType<typeof setInterval> | null = null;
  let thinking = false;
  let turns = 0;
  let step = 0;
  let bossSeen = false;
  /** Said in the pause after going back: it waits there until the call is live. */
  let early: string | null = null;
  /** Her silence counts from here if nothing newer was said. */
  let lastKeyAt = start;

  const now = () => Date.now() - zero;
  const set = (patch: Partial<LocalState>) => {
    state = { ...state, ...patch };
    onChange(state);
  };
  const stop = () => {
    if (timer) clearInterval(timer);
    timer = null;
  };

  function refresh() {
    const { call } = state;
    if (!call || !timer) return;
    const t = now();
    if (t < start) return;
    const { outcome } = derive(call, t);
    if (outcome) {
      stop();
      return set({ now: outcome.t, status: 'ended', replying: false });
    }
    if (mode === 'type') {
      // Nothing may break into the seconds in which she tries to pay and says how it went.
      if (momentAt(call, t)) lastKeyAt = t;
      const unasked = thinking ? null : nudge(call, t, lastKeyAt);
      if (unasked) return add(call, [unasked]);
    }
    set({ now: t, status: 'live', replying: thinking || call.events.some((e) => e.t > t) });
    const words = early;
    early = null;
    if (words !== null) void hear(words, `turn-${++turns}`, now);
  }

  function add(call: Call, events: CallEvent[]) {
    state = { ...state, call: append(call, events) };
    refresh();
  }

  async function hear(text: string, turnId: string, clock: () => number): Promise<void> {
    const base = state.call;
    if (!base) return;
    thinking = true;
    // On the wall at once. The checked version replaces it, together with Dana's reply.
    const shown: CallEvent = {
      type: 'player_said',
      t: clock(),
      turnId,
      text,
      reading: { claims: [], answer: null, maybeFixed: false, sure: false, source: 'rules' },
    };
    add(base, [shown]);
    const events = await typedTurn(base, text, turnId, clock, options.ai);
    thinking = false;
    // The call may have ended, or this screen may be gone.
    if (!timer || !state.call || derive(state.call, now()).outcome) return;
    add({ ...state.call, events: state.call.events.filter((e) => e !== shown) }, events);
  }

  /** Steps happen at their own second even when the browser's timers run late. */
  async function playScript() {
    for (let next = WALKTHROUGH.steps[step]; next && !thinking; next = WALKTHROUGH.steps[step]) {
      const { at } = next;
      if (!bossSeen && state.call && at > WATCH_BOSS_AT_MS && now() >= WATCH_BOSS_AT_MS) {
        bossSeen = true;
        add(state.call, [{ type: 'client_said', t: WATCH_BOSS_AT_MS, text: BOSS_LINES.watched, replyTo: null }]);
      }
      if (at > now()) return;
      step += 1;
      if ('say' in next) {
        await hear(next.say, watchTurnId(step), () => at);
      } else {
        const event = state.call && startAction(state.call, next.do, at);
        if (state.call && event) add(state.call, [event]);
      }
    }
  }

  return {
    start(): void {
      if (timer) return;
      zero = Date.now() + RING_MS - start;
      const fresh = () =>
        mode === 'watch' ? watchCall(zero) : newCall({ mode, cause: options.cause ?? nextCause(), nowUnix: zero });
      const call = options.from?.call ?? fresh();
      timer = setInterval(() => {
        refresh();
        if (mode === 'watch' && state.status === 'live') void playScript();
      }, TICK_MS);
      set({ ...IDLE, call, now: start, status: 'connecting' });
    },

    act(action: ActionId): void {
      const { call } = state;
      if (mode === 'watch' || !call || state.status !== 'live') return;
      const t = now();
      // She is about to pay on what was true when the player said yes.
      if (state.replying && derive(call, t).asking) return;
      const event = startAction(call, action, t);
      if (event) add(call, [event]);
    },

    say(text: string): void {
      const words = text.trim();
      if (mode === 'watch' || state.replying || !words || isUnfinished(words)) return;
      if (state.status === 'live') return void hear(words, `turn-${++turns}`, now);
      if (state.status !== 'connecting' || !options.from) return;
      early = words;
      // One sentence at a time, here too.
      set({ replying: true });
    },

    typing(): void {
      lastKeyAt = Math.max(start, now());
    },

    leave(): void {
      const { call } = state;
      if (!call || !timer) return;
      const event = leave(call, Math.max(start, now()));
      if (!event) return;
      stop();
      set({ call: append(call, [event]), now: event.t, status: 'ended', replying: false });
    },

    dispose: stop,
  };
}

/** For testing one cause: ?cause=bad_release or ?cause=expired_key. */
function causeFromAddress(): CauseId | undefined {
  const cause = new URLSearchParams(window.location.search).get('cause');
  return cause === 'bad_release' || cause === 'expired_key' ? cause : undefined;
}

export function useLocalCall(mode: 'type' | 'watch', from?: GoneBack): CallSession {
  const [state, setState] = useState(IDLE);
  const controller = useRef<ReturnType<typeof createLocalCall> | null>(null);

  useEffect(() => {
    const local = createLocalCall(mode, setState, mode === 'type' ? { cause: causeFromAddress(), ai: remoteAi, from } : {});
    controller.current = local;
    local.start();
    return () => local.dispose();
  }, [mode, from]);

  const act = useCallback((action: ActionId) => controller.current?.act(action), []);
  const say = useCallback((text: string) => controller.current?.say(text), []);
  const typing = useCallback(() => controller.current?.typing(), []);
  const hangUp = useCallback(() => controller.current?.leave(), []);

  return { ...state, error: null, act, leave: hangUp, ...(mode === 'type' && { say, typing }) };
}
