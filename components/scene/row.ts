/** Where every candle stands, and what changed since the last picture. */
import { useState } from 'react';
import type { ShelfView } from './types';

type Payment = ShelfView['payments'][number];

export interface Standing extends Payment {
  /** The place in the row. The row moves on by letting `first` grow. */
  at: number;
}

export interface Row {
  key: string;
  standing: Standing[];
  first: number;
  newest: number;
  /** The candle that has just left at the left end; it fades while the row moves. */
  leaving: Standing | null;
  /** Payments after this one arrived while we were watching. */
  seen: number;
  /** Grows when a different call is shown. */
  epoch: number;
}

/**
 * Normally a new payment pushes the row one place to the left. At recovery 24
 * arrive in a second and a half; they relight the row where it stands, from the
 * left, because 24 candles later the same shapes stand in the same places.
 */
export function arrange(payments: Payment[]): Standing[] {
  const lastFailed = payments.findLastIndex((p) => !p.ok);
  const recovered = lastFailed < payments.length - 1;
  return payments.map((p, i) => ({ ...p, at: recovered && i > lastFailed ? p.id - payments.length : p.id }));
}

const keyOf = (payments: Payment[]) => `${payments.at(-1)?.id}/${payments.filter((p) => p.ok).length}`;

export function nextRow(payments: Payment[], before: Row | null): Row {
  const standing = arrange(payments);
  const first = Math.min(...standing.map((s) => s.at));
  const newest = payments.at(-1)?.id ?? 0;
  const same = before !== null && newest >= before.newest;
  return {
    key: keyOf(payments),
    standing,
    first,
    newest,
    leaving: (same && before.standing.find((s) => s.at === first - 1)) || null,
    seen: same ? before.seen : newest,
    epoch: (before?.epoch ?? 0) + (before && !same ? 1 : 0),
  };
}

export function useRow(payments: Payment[]): Row {
  const [row, setRow] = useState(() => nextRow(payments, null));
  if (row.key === keyOf(payments)) return row;
  const next = nextRow(payments, row);
  setRow(next);
  return next;
}
