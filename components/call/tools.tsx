'use client';

import { useEffect, useRef } from 'react';
import { ToolIcon } from '@/components/ui/icons';
import { inTextBox } from '@/components/ui/in-text-box';
import { ACTIONS } from '@/lib/engine';
import type { ActionId, CallState } from '@/lib/engine/types';
import type { Hands } from '@/lib/play/watch';
import s from './call.module.css';

/** What each key does, in one line, without a word about when to use it. */
const TOOLS: [ActionId, string][] = [
  ['view_logs', 'Read what happened'],
  ['roll_back', 'Use the old release'],
  ['restart_worker', 'Stop and start the payment program'],
  ['test_payment', 'Try a small payment'],
];

export function Tools({
  state,
  disabled,
  pressing,
  away,
  onAct,
}: {
  state: CallState;
  disabled: boolean;
  pressing: Hands['pressing'];
  /** The big moment: the keys are out of sight. */
  away: boolean;
  /** Null in the example, where the keys press themselves. */
  onAct: ((action: ActionId) => void) | null;
}) {
  const { running } = state;
  const ready = !disabled && !running && !away;
  const press = (action: ActionId) => {
    if (ready) onAct?.(action);
  };

  const latest = useRef(press);
  useEffect(() => {
    latest.current = press;
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || inTextBox(event.target)) return;
      const tool = TOOLS[Number(event.key) - 1];
      if (tool) latest.current(tool[0]);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className={s.tools} role="group" aria-labelledby="tools-title">
      <div className={s.toolsHead}>
        <h2 id="tools-title">Repair the system</h2>
        {/* Shown while the text box has the focus and digits are part of a sentence. */}
        <p className={s.shortcut} aria-hidden="true">
          Esc, then 1 to 4
        </p>
      </div>
      <div className={s.keys} inert={onAct === null}>
        {TOOLS.map(([action, line], i) => {
          const run = running?.action === action ? running : null;
          const left = run ? Math.max(1, Math.ceil((run.endsAt - state.t) / 1000)) : 0;
          return (
            <button
              key={action}
              type="button"
              className={s.key}
              data-running={run !== null}
              data-pressed={pressing === action}
              aria-disabled={!ready}
              aria-keyshortcuts={String(i + 1)}
              onClick={() => press(action)}
            >
              {run && (
                <i
                  className={s.fill}
                  style={{ transform: `scaleX(${Math.min(1, (state.t - run.startedAt) / (run.endsAt - run.startedAt))})` }}
                />
              )}
              <ToolIcon action={action} className={s.keyIcon} />
              <b>{ACTIONS[action].label}</b>
              <span>{run ? `Running, ${left} s left` : line}</span>
              <kbd className={s.digit} aria-hidden="true">
                {i + 1}
              </kbd>
            </button>
          );
        })}
      </div>
    </div>
  );
}
