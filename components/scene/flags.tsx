import { useLayoutEffect, useRef } from 'react';
import type { Standing } from './row';
import css from './scene.module.css';
import type { ShelfView } from './types';

const GAP = 6;

/**
 * The flags on the shelf edge. The pole stands between the last payment before
 * the event and the first one after it. The label stays on the shelf and makes
 * room for the flags to its right; the oldest one gives way when there is none.
 * On a phone the tools and the player have a lane each, so both fit. The repair
 * is never too old: its flag stays at the left end.
 */
function place(list: HTMLElement, places: number[]) {
  const css = getComputedStyle(list);
  const slot = parseFloat(css.getPropertyValue('--scene-slot'));
  const skipped = parseFloat(css.getPropertyValue('--skip')) || 0;
  const twoLanes = css.getPropertyValue('--lanes').trim() === '2';
  const flags = [...list.children] as HTMLElement[];
  const widths = flags.map((flag) => flag.offsetWidth);
  const room = { you: list.clientWidth, tool: list.clientWidth };
  const laneOf = (flag: HTMLElement) => (twoLanes && flag.dataset.kind === 'you' ? 'you' : 'tool');
  const repair = flags.findIndex((flag) => flag.dataset.repair === 'true');
  for (let i = flags.length - 1; i >= 0; i--) {
    const flag = flags[i]!;
    const lane = laneOf(flag);
    // A newer flag that has come too close to the left end goes, so that the repair keeps its place there.
    const kept = repair >= 0 && i > repair && lane === laneOf(flags[repair]!) ? widths[repair]! + GAP : 0;
    const at = ((places[i] ?? 0) - skipped) * slot;
    const pole = flag.dataset.repair === 'true' ? Math.max(0, at) : at;
    const left = Math.min(pole, room[lane] - widths[i]!);
    const fits = pole >= 0 && left >= kept - 1;
    flag.style.visibility = fits ? 'visible' : 'hidden';
    if (!fits) continue;
    flag.style.setProperty('--x', `${left}px`);
    flag.style.setProperty('--pole', `${pole - left}px`);
    // Pushed so far that the pole stands over another label: it must not touch that one.
    flag.toggleAttribute('data-away', pole - left > widths[i]!);
    room[lane] = left - GAP;
  }
  // From now on a flag moves with its candle; its first place is not a movement.
  void list.offsetWidth;
  for (const flag of flags) flag.dataset.placed = '';
}

interface FlagsProps {
  markers: ShelfView['markers'];
  standing: Standing[];
  first: number;
  newest: number;
}

export function Flags({ markers, standing, first, newest }: FlagsProps) {
  const list = useRef<HTMLUListElement>(null);
  // A flag whose payment is still on its way waits at the end of the row.
  const places = markers.map((m) => (m.paymentId > newest ? standing.length : (standing.find((s) => s.id === m.paymentId)?.at ?? first) - first));
  const signature = markers.map((m, i) => `${m.paymentId}${m.label}@${places[i]}`).join();

  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    // Widths change when the font arrives, places when the window does.
    const observer = new ResizeObserver(() => place(el, places));
    observer.observe(el);
    for (const flag of el.children) observer.observe(flag);
    place(el, places);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `places` is part of the signature
  }, [signature]);

  return (
    <ul ref={list} className={css.flags}>
      {markers.map((m) => (
        <li
          key={m.kind === 'tool' ? m.label : m.paymentId}
          className={css.flag}
          data-kind={m.kind}
          // A tool followed by a payment that went through is the one that repaired the shop.
          data-repair={m.kind === 'tool' && standing.some((s) => s.id === m.paymentId && s.ok)}
        >
          <span>{m.label}</span>
        </li>
      ))}
    </ul>
  );
}
