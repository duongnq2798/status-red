'use client';

import { useEffect, useRef, useState } from 'react';
import type { CallSession } from './session';

const FRAME_MS = 60;

/**
 * The call's time in small even steps. The session ticks slowly and stops at the
 * end of the call; the picture needs finer steps, and has to finish its last scene.
 */
export function useCallClock(session: CallSession, running: boolean): number {
  const [clock, setClock] = useState(0);
  const anchor = useRef({ callId: '', now: 0, at: 0, ticking: false });
  // While the phone rings the call's time stands still, or the picture would run ahead of the game.
  const ticking = session.status !== 'connecting';

  // A new tick from the session sets the clock right.
  useEffect(() => {
    anchor.current = { callId: session.call?.id ?? '', now: session.now, at: performance.now(), ticking };
  }, [session.call?.id, session.now, ticking]);

  useEffect(() => {
    if (!running) return;
    let shown = { callId: '', time: 0 };
    const timer = setInterval(() => {
      const { callId, now, at, ticking } = anchor.current;
      const time = ticking ? now + performance.now() - at : now;
      // Never backwards within one call: a line that has appeared must not vanish again.
      shown = { callId, time: shown.callId === callId ? Math.max(shown.time, time) : time };
      setClock(shown.time);
    }, FRAME_MS);
    return () => clearInterval(timer);
  }, [running]);

  return running ? clock : Math.max(clock, session.now);
}
