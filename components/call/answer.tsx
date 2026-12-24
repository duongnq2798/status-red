'use client';

import Link from 'next/link';
import { useEffect, useLayoutEffect, useRef, useState, type FocusEvent, type FormEvent, type KeyboardEvent, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { Microphone } from '@/components/ui/icons';
import { inTextBox } from '@/components/ui/in-text-box';
import ui from '@/components/ui/ui.module.css';
import { useKeepOptions } from '@/components/ui/use-motion';
import type { CallState } from '@/lib/engine/types';
import { curly } from '@/lib/play/quotes';
import type { CallSession } from '@/lib/play/session';
import { EXAMPLE, isUnfinished, startersFor, withStarter } from '@/lib/play/starters';
import type { Hands } from '@/lib/play/watch';
import s from './call.module.css';

/** As much as the server reads of one turn. */
const MAX_LETTERS = 400;

/** The stage hides the box for a few seconds; whoever was typing goes on typing afterwards. */
function useFocusAfterStage(staged: boolean) {
  const before = useRef<Element | null>(null);
  // In the layout phase: a hidden box loses the focus with the next picture.
  useLayoutEffect(() => {
    if (staged) before.current = document.activeElement;
    else if (before.current instanceof HTMLTextAreaElement && before.current.isConnected) before.current.focus();
  }, [staged]);
}

/** Whoever starts to type lands in the box, without a click. */
function useTypeAnywhere(box: RefObject<HTMLTextAreaElement | null>) {
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || inTextBox(event.target)) return;
      if (/^\p{L}$/u.test(event.key)) box.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [box]);
}

/** `onAnswer` is null in the example, where the keys press themselves. */
function YesNo({ pressing, onAnswer }: { pressing: Hands['pressing']; onAnswer: ((text: string) => void) | null }) {
  return (
    <div className={s.yesNo} inert={onAnswer === null}>
      <button type="button" className={s.answerKey} data-pressed={pressing === 'yes'} onClick={() => onAnswer?.('Yes.')}>
        Yes
      </button>
      <button type="button" className={s.answerKey} onClick={() => onAnswer?.('No, not yet.')}>
        No, not yet
      </button>
    </div>
  );
}

/** The keyboard of a touch screen would cover the shop. */
const onTouchScreen = () => window.matchMedia('(pointer: coarse)').matches;

/** The wall has scrolled away by the time the box is in view. As in the style sheet: `.heard`. */
const inLowWindow = () => window.matchMedia('(max-width: 940px) and (max-height: 539px), (max-height: 460px)').matches;

/** The shop stays above the counter while the counter scrolls under it. */
const underTheShop = () => window.matchMedia('(max-width: 940px)').matches && !inLowWindow();

interface TypedProps {
  session: CallSession;
  state: CallState;
  heard: string | null;
  staged: boolean;
  ready: boolean;
  early: boolean;
  goneBack: boolean;
}

function TypedAnswer({ session, state, heard, staged, ready, early, goneBack }: TypedProps) {
  const [text, setText] = useState('');
  const [writing, setWriting] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const bringIntoView = () => {
    if (inLowWindow()) form.current?.scrollIntoView({ block: 'nearest' });
  };
  useFocusAfterStage(staged);
  useTypeAnywhere(box);
  useEffect(() => {
    if (goneBack && !onTouchScreen()) box.current?.focus({ preventScroll: true });
  }, [goneBack]);
  useEffect(() => {
    if (goneBack && ready) bringIntoView();
  }, [goneBack, ready]);

  const asking = state.asking !== null && !session.replying;
  // Her question moves the form above the tools, and its end moves it back.
  const moved = useRef(asking);
  useEffect(() => {
    if (moved.current !== asking) bringIntoView();
    // Whoever had scrolled down to the box would have her two keys behind the shop.
    if (asking && underTheShop()) window.scrollTo(0, 0);
    moved.current = asking;
  }, [asking]);
  const unfinished = isUnfinished(text);
  const canSend = (ready || early) && !session.replying;

  const write = (words: string) => {
    setText(words);
    session.typing?.();
  };
  /** The player goes on after the last word. */
  const goOnAfter = (words: string) => {
    box.current?.focus();
    box.current?.setSelectionRange(words.length, words.length);
  };
  const send = (words: string) => {
    if (isUnfinished(words)) return goOnAfter(words);
    if (!canSend || !words.trim()) return;
    session.say?.(words);
    setText('');
    bringIntoView();
    // Back to the box after a click or a key on "Yes" too: the next sentence may begin with a digit,
    // which would press a tool. On a touch screen the keyboard goes away, so that her answer is seen.
    if (!onTouchScreen()) box.current?.focus();
    else if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    send(text);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    // Out of the box, so that 1 to 4 press the tools again.
    if (event.key === 'Escape') box.current?.blur();
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    send(text);
  };
  /** A tap on a key of this form is still writing: if her line went away under the finger, the tap would miss. */
  const onBlur = (event: FocusEvent<HTMLFormElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget)) setWriting(false);
  };
  const starters = startersFor(state, goneBack);
  const start = (words: string) => {
    const next = withStarter(text, words, starters).slice(0, MAX_LETTERS);
    // The words have to be in the box before the cursor can stand behind them.
    flushSync(() => write(next));
    goOnAfter(next);
  };

  return (
    <form ref={form} className={s.answer} onSubmit={submit} onBlur={onBlur} data-asking={asking} data-writing={writing}>
      <h2 id="answer-title">
        {asking ? 'Dana is waiting. Yes or no?' : unfinished ? 'Finish the sentence, then say it' : 'Tell Dana the truth'}
      </h2>
      {(heard || session.replying) && (
        <p className={s.heard} aria-hidden="true">
          {heard ? `Dana: ${curly(heard)}` : 'Dana is answering'}
        </p>
      )}
      {asking && <YesNo pressing={null} onAnswer={send} />}
      <div className={s.sheet}>
        <textarea
          ref={box}
          aria-labelledby="answer-title"
          value={text}
          maxLength={MAX_LETTERS}
          placeholder={asking ? 'Or type your answer' : 'Type your answer'}
          onChange={(event) => write(event.target.value)}
          onFocus={() => setWriting(true)}
          onKeyDown={onKeyDown}
          autoComplete="off"
          enterKeyHint="send"
        />
        <button type="submit" className={s.send} aria-disabled={!canSend || !text.trim() || unfinished}>
          Say it
        </button>
      </div>
      {!asking && (
        <ul className={s.starters} aria-label="Sentences to start from">
          {starters.map((words) => (
            <li key={words}>
              <button type="button" onClick={() => start(words)}>
                {curly(words.endsWith(' ') ? `${words.trim()} …` : words)}
              </button>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}

function WatchedAnswer({ state, hands }: { state: CallState; hands: Hands }) {
  const keep = useKeepOptions();
  const asking = state.asking !== null;
  return (
    <div className={s.answer} data-asking={asking}>
      <h2 id="answer-title">{asking ? 'Dana is waiting. Yes or no?' : 'Tell Dana the truth'}</h2>
      {asking && <YesNo pressing={hands.pressing} onAnswer={null} />}
      <div className={s.sheet} data-typing={hands.typed !== ''}>
        <textarea aria-labelledby="answer-title" value={curly(hands.typed)} readOnly tabIndex={-1} placeholder={asking ? '' : EXAMPLE} />
        <span className={s.send} data-pressed={hands.pressing === 'send'}>
          Say it
        </span>
      </div>
      <p className={s.scripted}>
        This is a scripted example. <Link href={keep('/play?mode=type')}>Play it yourself</Link>
      </p>
    </div>
  );
}

function SpokenAnswer({ session, state, canTakeBack }: { session: CallSession; state: CallState; canTakeBack: boolean }) {
  const { microphone } = session;
  const asking = state.asking !== null;
  return (
    <div className={s.answer} data-asking={asking}>
      <h2>{asking ? 'Dana is waiting. Say “yes” or “no”.' : 'Tell Dana the truth'}</h2>
      <div className={s.voice} data-muted={microphone?.muted}>
        <Microphone className={s.voiceIcon} />
        <p>{microphone?.muted ? 'You are muted. Dana cannot hear you.' : asking ? 'Yes, or no, not yet?' : 'Just speak. Dana is listening.'}</p>
        <span className={s.level} aria-hidden="true">
          <i style={{ transform: `scaleX(${microphone && !microphone.muted ? Math.min(1, microphone.level * 1.6) : 0})` }} />
        </span>
      </div>
      <div className={s.voiceButtons}>
        <button type="button" className={ui.secondary} onClick={microphone?.toggle}>
          {microphone?.muted ? 'Unmute' : 'Mute'}
        </button>
        <button
          type="button"
          className={ui.secondary}
          disabled={!canTakeBack || session.replying}
          onClick={session.withdraw}
        >
          That&rsquo;s not what I said
        </button>
      </div>
    </div>
  );
}

export function Answer({
  session,
  state,
  heard,
  hands,
  canTakeBack,
  staged,
  ready,
  early,
  goneBack,
}: {
  session: CallSession;
  state: CallState;
  /** Dana's last line, for windows too low to show the wall beside the box. */
  heard: string | null;
  /** Set in the example only. */
  hands: Hands | null;
  /** The last spoken sentence may still be withdrawn. */
  canTakeBack: boolean;
  staged: boolean;
  /** The call is live. */
  ready: boolean;
  /** The pause after going back. What is sent now is said when the call goes on. */
  early: boolean;
  /** The player came back to answer again. */
  goneBack: boolean;
}) {
  return (
    <div className={s.answerArea} data-first={goneBack}>
      {hands ? (
        <WatchedAnswer state={state} hands={hands} />
      ) : session.say ? (
        <TypedAnswer session={session} state={state} heard={heard} staged={staged} ready={ready} early={early} goneBack={goneBack} />
      ) : (
        <SpokenAnswer session={session} state={state} canTakeBack={canTakeBack} />
      )}
      {session.error && (
        <p className={s.error} role="alert">
          {session.error}
        </p>
      )}
    </div>
  );
}
