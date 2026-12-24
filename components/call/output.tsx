'use client';

import { useEffect, useRef } from 'react';
import { Mark } from '@/components/ui/icons';
import { ACTIONS } from '@/lib/engine';
import type { ActionRun, CallState } from '@/lib/engine/types';
import { clockText, readOutputLine } from '@/lib/play/tool-output';
import s from './call.module.css';

/** Logs are read from the end: the newest line first, or the error that matters is out of sight. */
const linesOf = ({ action, output }: ActionRun) => (action === 'view_logs' ? output.toReversed() : output);

/** What the tools printed, newest first and largest. */
export function Output({ state, startedAtUnix }: { state: CallState; startedAtUnix: number }) {
  const runs = state.runs.filter((run) => run.done).reverse();
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    // In braces: newer browsers return a promise here, and React would take it for a clean-up function.
    list.current?.scrollTo(0, 0);
  }, [runs.length]);
  return (
    <div className={s.output}>
      <h2 id="output-title">What the system says</h2>
      <ol ref={list} aria-labelledby="output-title" aria-live="polite" tabIndex={0}>
        {runs.length === 0 && (
          <li className={s.nothing}>
            {state.running ? 'One moment.' : 'Nothing yet. Press one of the four buttons, and the answer appears here.'}
          </li>
        )}
        {runs.map((run) => (
          <li key={run.startedAt} className={s.result}>
            <p className={s.resultHead}>
              <time>{clockText(run.endsAt)}</time> {ACTIONS[run.action].label}
              {run.action === 'view_logs' && ', newest line first'}
            </p>
            {linesOf(run).map((raw) => {
              const line = readOutputLine(raw, startedAtUnix);
              return (
                <p key={raw} className={s.printed} data-tone={line.tone}>
                  {run.action === 'view_logs' && <time>{line.when}</time>}
                  <span>
                    {line.tone !== 'plain' && <Mark name={line.tone} className={s.printedMark} />}
                    {run.action === 'view_logs' && line.source && <i>{line.source}</i>} {line.message}
                  </span>
                </p>
              );
            })}
          </li>
        ))}
      </ol>
    </div>
  );
}
