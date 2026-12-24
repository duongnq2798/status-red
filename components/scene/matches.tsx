'use client';

import { useState } from 'react';
import { MAX_TRUST } from '@/lib/engine/constants';
import { useMotion } from './motion';
import css from './matches.module.css';

/**
 * Dana's trust as five matches: fresh ones she still has, burnt ones that were
 * lost, and a small mark where there never was one. `justLost` are burning now.
 */
export function Matches({ trust, justLost = 0 }: { trust: number; justLost?: number }) {
  const still = !useMotion();
  const [most, setMost] = useState(trust + justLost);
  if (trust + justLost > most) setMost(trust + justLost);

  return (
    <span className={css.matches} role="img" aria-label={`${trust} of ${MAX_TRUST}${justLost ? `, down ${justLost}` : ''}`} data-still={still || undefined}>
      {Array.from({ length: MAX_TRUST }, (_, i) => {
        if (i < trust) {
          return (
            <svg key={i} viewBox="0 0 14 40">
              <path className={css.stick} d="M7 37V8" />
              <circle className={css.head} cx="7" cy="7" r="5" />
            </svg>
          );
        }
        if (i >= most) {
          return (
            <svg key={i} viewBox="0 0 14 40">
              <circle className={css.none} cx="7" cy="36" r="2.600" />
            </svg>
          );
        }
        const burning = i < trust + justLost;
        return (
          <svg key={`${i}${burning ? '-burning' : ''}`} viewBox="0 0 14 40" className={burning ? css.burning : undefined}>
            <path className={css.ash} d="M7 37V21" />
            <path className={css.char} d="M7 21Q7 14 11 10" />
            <circle className={css.spent} cx="11.500" cy="9" r="3.600" />
            {burning && (
              <g className={css.fire}>
                <path d="M7 14C1 12 1 5 5 0 6-2 7-5 7-8 10-3 14 1 13 7 12 12 10 14 7 14Z" fill="#F2752F" />
                <path d="M7 13C4 12 4 8 6 5 7 3 7 1 7 0 9 3 11 5 10 9 9 12 8 13 7 13Z" fill="#FFD04F" />
              </g>
            )}
          </svg>
        );
      })}
    </span>
  );
}
