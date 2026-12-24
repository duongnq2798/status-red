'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { SoundSwitch } from '@/components/ui/sound-switch';
import ui from '@/components/ui/ui.module.css';
import { useKeepOptions } from '@/components/ui/use-motion';
import { CLIENT } from '@/lib/engine';
import type { Mode } from '@/lib/engine/types';
import type { Line } from '@/lib/play/moment';
import { curly } from '@/lib/play/quotes';
import { clockText } from '@/lib/play/tool-output';
import s from './call.module.css';

function Transcript({ lines }: { lines: Line[] }) {
  const box = useRef<HTMLDivElement>(null);
  const showLatest = () => box.current && (box.current.scrollTop = box.current.scrollHeight);
  useEffect(() => void showLatest(), [lines.length]);
  return (
    <div id="transcript" popover="auto" className={s.transcript} ref={box} onToggle={showLatest} tabIndex={0}>
      <h2>This call so far</h2>
      {lines.map((line) => (
        <p key={`${line.who}${line.t}`}>
          <b>
            {clockText(line.t)} {line.who === 'you' ? 'You' : 'Dana'}
          </b>
          {curly(line.text)}
        </p>
      ))}
    </div>
  );
}

/**
 * Read out once per line, separately from the wall, whose words move and repeat. Only a
 * change is read out, so the first words come a moment after the empty paragraph.
 */
function ReadOut({ words }: { words: string }) {
  const [said, setSaid] = useState('');
  useEffect(() => setSaid(words), [words]);
  return (
    <p className="srOnly" aria-live="polite">
      {said}
    </p>
  );
}

/** The time and who is on the line, at the left end of the bar. */
export function Who({ now, mode }: { now: number; mode: Mode }) {
  return (
    <div className={s.bar}>
      <p className={s.who} data-mode={mode}>
        <time>{clockText(now)}</time>
        <b>{CLIENT.name}</b>
        <span className={s.role}>
          {mode === 'watch' ? (
            <>
              Scripted example<span className={ui.wideOnly}>, played by the computer</span>
            </>
          ) : (
            `${CLIENT.role}, ${CLIENT.company}`
          )}
        </span>
      </p>
    </div>
  );
}

export function CallBar({
  mode,
  lines,
  again,
  hidden,
  onLeave,
}: {
  mode: Mode;
  lines: Line[];
  /** Instead of her last line, in the pause after going back. */
  again: string | null;
  /** The big moment and the end: only the clock and her name stay. */
  hidden: boolean;
  onLeave: () => void;
}) {
  const keep = useKeepOptions();
  const latest = lines.findLast((line) => line.who === 'dana');
  return (
    <header className={s.bar}>
      <nav className={s.barButtons} data-hidden={hidden} aria-label="Call">
        {mode !== 'talk' && <SoundSwitch />}
        <button type="button" className={ui.ghost} popoverTarget="transcript">
          Transcript
        </button>
        {mode === 'watch' ? (
          <Link className={ui.ghost} href={keep('/')}>
            <span>
              Stop<span className={ui.wideOnly}> watching</span>
            </span>
          </Link>
        ) : (
          <button type="button" className={ui.ghost} onClick={onLeave}>
            End call
          </button>
        )}
      </nav>
      <Transcript lines={lines} />
      <ReadOut words={again ?? (latest ? `Dana: ${latest.text}` : '')} />
    </header>
  );
}
