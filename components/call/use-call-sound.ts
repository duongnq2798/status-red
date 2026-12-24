'use client';

import { useEffect, useRef } from 'react';
import type { Call, Mode } from '@/lib/engine/types';
import { linesAt, type Moment } from '@/lib/play/moment';
import { playSound, soundIsOn } from '@/lib/play/sound';
import { speak, stopSpeaking } from '@/lib/play/speech';
import { derive } from '@/lib/engine';

/** The match meets the wick a little after she says yes to herself. */
const MATCH_AFTER_MS = 350;

/** Rings, keys, the match and its result, and Dana's voice. A voice call has its own sound. */
export function useCallSound({
  call,
  now,
  ringing,
  over,
  moment,
  mode,
}: {
  call: Call;
  now: number;
  ringing: boolean;
  /** The debrief is showing. */
  over: boolean;
  moment: Moment | null;
  mode: Mode;
}): void {
  const quiet = mode === 'talk';
  const beat = moment?.beat;
  const goneBack = call.firstTime !== undefined;
  const said = linesAt(call, now);
  const presses = derive(call, now).runs.length + said.filter((line) => line.who === 'you').length;
  // After going back some are there from the start: they were heard the first time.
  const heard = useRef(presses);
  const latest = said.findLast((line) => line.who === 'dana');
  const herLine = ringing || over ? null : (latest?.text ?? null);
  const herTime = latest?.t;

  useEffect(() => {
    if (ringing && !goneBack && !quiet) playSound('ring');
  }, [ringing, goneBack, quiet]);

  useEffect(() => {
    if (presses > heard.current && !quiet) playSound('key');
    heard.current = presses;
  }, [presses, quiet]);

  useEffect(() => {
    if (quiet) return;
    if (beat === 'paying') {
      const strike = setTimeout(() => playSound('match'), MATCH_AFTER_MS);
      return () => clearTimeout(strike);
    }
    if (beat === 'won') playSound('success');
    else if (beat) playSound('decline');
  }, [beat, quiet]);

  useEffect(() => {
    if (herLine && !quiet && soundIsOn()) speak(herLine);
  }, [herLine, herTime, quiet]);

  useEffect(() => {
    if (over && !quiet) stopSpeaking();
  }, [over, quiet]);

  useEffect(() => stopSpeaking, []);
}
