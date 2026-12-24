import type { Ref } from 'react';
import { DANA_CANDLE } from './drawings';
import { Flame } from './flame';
import css from './scene.module.css';
import type { DanaCandle } from './types';

function Label({ state }: { state: DanaCandle }) {
  if (state === 'trying') {
    return (
      <>
        Paying
        <br />
        $38
      </>
    );
  }
  if (state === 'failed') {
    return (
      <>
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <path d="M3 3L17 17M17 3L3 17" />
        </svg>
        Payment
        <br />
        failed
      </>
    );
  }
  if (state === 'paid') {
    return (
      <>
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <path d="M2 11l5.500 5.500L18 4" />
        </svg>
        Paid
      </>
    );
  }
  return (
    <>
      Dana&rsquo;s
      <br />
      order
      <br />
      $38
    </>
  );
}

export function Dana({ state, ref }: { state: DanaCandle; ref: Ref<HTMLDivElement> }) {
  return (
    <div ref={ref} className={css.dana} data-state={state}>
      <svg className={css.wax} viewBox="0 0 200 480" aria-hidden="true">
        <g className={css.rim} dangerouslySetInnerHTML={{ __html: DANA_CANDLE }} />
        <g dangerouslySetInnerHTML={{ __html: DANA_CANDLE }} />
        <path className={css.wick} d="M100 97q-3-14 2-29" />
        <circle className={css.ember} cx="102" cy="68" r="5" />
      </svg>
      <Flame className={css.flame} />
      <svg className={css.match} viewBox="0 0 120 130" aria-hidden="true">
        <path d="M10 124L112 78" stroke="#E9C58B" strokeWidth="7" strokeLinecap="round" />
        <path d="M10 124L23 118" stroke="#7D1B1B" strokeWidth="10" strokeLinecap="round" />
        <path d="M12 126C-3 120-4 98 7 80 10 72 12 66 13 56 18 70 28 86 27 104 26 118 20 126 12 126Z" fill="#FFC93C" />
        <path d="M12 124C4 121 4 108 10 98 12 94 13 90 13 86 16 94 21 102 20 112 19 120 16 124 12 124Z" fill="#FFF7DC" />
      </svg>
      <p key={state} className={css.label}>
        <span>
          <Label state={state} />
        </span>
      </p>
    </div>
  );
}
