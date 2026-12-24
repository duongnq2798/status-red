import { useLayoutEffect, useRef } from 'react';
import { CLIENT } from '@/lib/engine';
import { newsIn, sentences, type Exchange, type Line, type Moment } from '@/lib/play/moment';
import { curly } from '@/lib/play/quotes';
import { clockText } from '@/lib/play/tool-output';
import s from './call.module.css';

type Size = 'large' | 'full' | 'medium' | 'line' | 'small' | 'tiny';

/**
 * The most letters for each size. More would run down into the light, where white words are hard to read.
 * `full` is as large as `large`, but not on a phone, where it would need a second line.
 */
const YOU: [Size, number][] = [['large', 14], ['full', 22], ['medium', 50], ['small', Infinity]];
const DANA: [Size, number][] = [['large', 35], ['medium', 84], ['small', 130], ['tiny', Infinity]];
/** Under a very large sentence of the player's, or a long one, hers stays on one line while it can. */
const DANA_BELOW: [Size, number][] = [['large', 35], ['line', 44], ['small', 130], ['tiny', Infinity]];
/** More than this, and the player's sentence gives way. */
const MUCH = 84;

const sizeOf = (text: string, sizes: [Size, number][]) => sizes.find(([, most]) => text.length <= most)?.[0];

const Bars = () => (
  <span className={s.bars} aria-hidden="true">
    <i />
    <i />
    <i />
    <i />
  </span>
);

function You({ line, spent }: { line: Line; spent: boolean }) {
  return (
    <div className={s.you} data-spent={spent}>
      <p className={s.speaker}>You, {clockText(line.t)}</p>
      <p className={s.youSay} data-size={sizeOf(line.text, YOU)}>
        {curly(line.text)}
      </p>
    </div>
  );
}

/** In ems. */
const LONGEST_LINE = 12.5;

/**
 * The news one sentence per line, as large as the longest one allows, and what
 * she adds to it below, smaller. Everything has its place before it is said.
 */
function BigWords({ parts, said }: { parts: string[]; said: number }) {
  const box = useRef<HTMLParagraphElement>(null);
  const news = parts.slice(0, newsIn(parts));
  const rest = parts.slice(news.length);
  const text = news.join('');
  useLayoutEffect(() => {
    const el = box.current!;
    el.style.whiteSpace = 'nowrap';
    const size = parseFloat(getComputedStyle(el).fontSize);
    const widths = [...el.children].map((line) => (line as HTMLElement).offsetWidth / size);
    el.style.whiteSpace = '';
    // A long sentence is larger on two lines than on one. They are never quite equal, hence a little more than half.
    const folded = widths.map((ems) => (ems > LONGEST_LINE ? ems * 0.58 : ems));
    el.style.setProperty('--ems', String(Math.max(...folded)));
    const rows = widths.length + widths.filter((ems) => ems > LONGEST_LINE).length;
    el.style.setProperty('--rows', String(rows));
    // From three lines on, a "y" would touch the "f" below it.
    el.style.setProperty('--leading', rows > 2 ? '1.08' : '0.96');
  }, [text]);
  return (
    <>
      <p ref={box} className={s.bigSay}>
        {news.map((part, i) => (
          <span key={part} data-said={i < said}>
            {part}
          </span>
        ))}
      </p>
      {rest.length > 0 && (
        <p className={s.alsoSay}>
          {rest.map((part, i) => (
            <span key={part} data-said={news.length + i < said}>
              {part}{' '}
            </span>
          ))}
        </p>
      )}
    </>
  );
}

/** The words of the last exchange. In the big moment they fill the wall. */
export function Wall({
  ringing,
  again,
  exchange,
  moment,
  answering,
  timeUp,
}: {
  ringing: boolean;
  /** The only words in the pause after going back. */
  again: string | null;
  exchange: Exchange;
  moment: Moment | null;
  answering: boolean;
  timeUp: boolean;
}) {
  if (again !== null || timeUp) {
    return (
      <div className={s.words}>
        <p className={s.danaSay} data-size="large" data-alone>
          {again ?? 'Time is up. The call has lasted 8 minutes.'}
        </p>
      </div>
    );
  }

  if (ringing) {
    return (
      <div className={s.words}>
        <p className={s.speaker}>Your phone is ringing</p>
        <p className={s.danaSay} data-size="large" data-alone>
          {CLIENT.name}, {CLIENT.company}
        </p>
      </div>
    );
  }


  if (moment) {
    return (
      <div className={s.words}>
        {moment.claim && <You key={moment.claim.turnId} line={moment.claim} spent={moment.said.length > 0 && moment.beat !== 'won'} />}
        {moment.beat === 'paying' ? (
          <p key="paying" className={s.paying}>
            Dana is paying now
            <Bars />
          </p>
        ) : (
          <div key="result" className={s.dana}>
            <p className={s.speaker}>Dana</p>
            <BigWords parts={sentences(curly(moment.reply))} said={moment.said.length} />
          </div>
        )}
      </div>
    );
  }

  const { you, dana, spent } = exchange;
  const crowded = you !== null && sizeOf(you.text, YOU) !== 'medium';
  return (
    <div className={s.words} data-much={dana !== null && dana.text.length > MUCH}>
      {you && <You key={you.turnId} line={you} spent={spent} />}
      {(dana || answering) && (
        <div key={dana ? `${dana.t}` : 'answering'} className={s.dana}>
          <p className={s.speaker}>
            {dana ? 'Dana' : 'Dana is answering'}
            {!dana && <Bars />}
          </p>
          {dana && (
            <p className={s.danaSay} data-size={sizeOf(dana.text, crowded ? DANA_BELOW : DANA)} data-alone={you ? undefined : true}>
              {curly(dana.text)}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
