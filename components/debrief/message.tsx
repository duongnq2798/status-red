'use client';

import { Fragment, useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import ui from '@/components/ui/ui.module.css';
import type { Call } from '@/lib/engine/types';
import { sentences } from '@/lib/play/moment';
import { messageForFriend, messageToBoss, theySaid } from '@/lib/play/story';
import { clockText } from '@/lib/play/tool-output';
import s from './debrief.module.css';

const COPIED_MS = 2000;

const never = () => () => {};
/** A phone has its own sheet for sending things. A desktop browser may have one too, but copying is quicker there. */
const hasShareSheet = () => typeof navigator.share === 'function' && window.matchMedia('(pointer: coarse)').matches;

function SendButton({ text }: { text: string }) {
  const share = useSyncExternalStore(never, hasShareSheet, () => false);
  const [result, setResult] = useState<'copied' | 'refused' | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = async () => {
    clearTimeout(timer.current);
    try {
      await navigator.clipboard.writeText(text);
      setResult('copied');
      timer.current = setTimeout(() => setResult(null), COPIED_MS);
    } catch {
      setResult('refused');
    }
  };
  const send = async () => {
    try {
      await navigator.share({ text });
    } catch (error) {
      // Closing the sheet is a choice, not a failure.
      if (!(error instanceof DOMException && error.name === 'AbortError')) await copy();
    }
  };

  return (
    <div className={s.send}>
      <button type="button" className={ui.secondary} onClick={() => void (share ? send() : copy())}>
        {result === 'copied' ? 'Copied' : share ? 'Send this to a friend' : 'Copy this for a friend'}
      </button>
      <span role="status" className={result === 'refused' ? s.refused : 'srOnly'}>
        {result === 'refused' ? 'Could not copy. Select the text above.' : result === 'copied' ? 'Copied' : ''}
      </span>
    </div>
  );
}

/** The call as Dana tells it, for the player to laugh at and to pass on. Nothing is sent to a server. */
export function MessageToBoss({ call, end, canSend }: { call: Call; end: number; canSend: boolean }) {
  const title = useId();
  const message = messageToBoss(call, end);
  return (
    <section aria-labelledby={title}>
      <div className={s.message}>
        <h2 id={title}>What Dana wrote to her boss</h2>
        {message.rows.length > 0 && (
          <ol>
            {message.rows.map((row) => (
              <li key={`${row.at} ${row.then}`}>
                <b>{clockText(row.at)}</b>
                <span>
                  {theySaid(row.said)} <span className={s.piece}>{row.then}</span>
                </span>
              </li>
            ))}
          </ol>
        )}
        <p className={s.lastWords}>
          {sentences(message.last).map((part) => (
            <Fragment key={part}>
              <span className={s.piece}>{part}</span>{' '}
            </Fragment>
          ))}
        </p>
      </div>
      {canSend && <SendButton text={messageForFriend(message)} />}
    </section>
  );
}
