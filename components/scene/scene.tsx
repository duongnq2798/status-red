'use client';

import { memo, useLayoutEffect, useRef, type CSSProperties } from 'react';
import { Dana } from './dana';
import { CANDLES, DEFS } from './drawings';
import { Flags } from './flags';
import { Flame } from './flame';
import { useMotion } from './motion';
import { createPainter, type Tone } from './painter';
import { useRow, type Standing } from './row';
import css from './scene.module.css';
import type { SceneProps } from './types';

const join = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ');

/**
 * The colour the wall is changing to. It is also on the scene's element, as
 * `data-wall`. Where the light is by now, `onLight` tells.
 */
function wallTone({ shelf, dana, red }: Pick<SceneProps, 'shelf' | 'dana' | 'red'>): Tone {
  if (red) return 'red';
  // While she tries, the wall waits in the dark for her light alone, whatever the shelf shows.
  if (dana === 'trying') return 'dark';
  return dana === 'paid' || shelf.payments.at(-1)?.ok ? 'rose' : 'dark';
}

const drawingOf = (id: number) => CANDLES[id % CANDLES.length]!;

interface CandleProps extends Standing {
  /** Arrived just now: a match is held to it. */
  fresh: boolean;
  leaving?: boolean;
  /** Among the older half, which a phone has no room for. */
  older: boolean;
}

const Candle = memo(function Candle({ id, at, ok, fresh, leaving, older }: CandleProps) {
  const { svg, wick, color, tip } = drawingOf(id);
  const place = { '--at': at, '--wax': color, '--tip': tip, '--flicker': `${-((id * 0.37) % 1.7)}s` } as CSSProperties;
  return (
    <div className={join(css.candle, ok && css.lit, fresh && css.fresh, leaving && css.leaving, older && css.older)} style={place}>
      <svg className={css.wax} viewBox="0 0 60 200">
        <g className={css.rim} dangerouslySetInnerHTML={{ __html: svg }} />
        <g dangerouslySetInnerHTML={{ __html: svg }} />
        <path className={css.wick} d={wick} />
      </svg>
      {(ok || fresh) && <Flame className={css.flame} />}
      <svg className={css.mark} viewBox="0 0 20 20">
        <path d={ok ? 'M2 11l5.500 5.500L18 4' : 'M3 3L17 17M17 3L3 17'} />
      </svg>
    </div>
  );
});

/** Fills its positioned parent. The words belong above it, in the parent. */
export function Scene({ shelf, dana, layout, red, onLight }: SceneProps) {
  const still = !useMotion();
  const row = useRow(shelf.payments);
  const tone = wallTone({ shelf, dana, red });

  const scene = useRef<HTMLDivElement>(null);
  const shelfBox = useRef<HTMLDivElement>(null);
  const rowBox = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const danaBox = useRef<HTMLDivElement>(null);
  const light = useRef<HTMLCanvasElement>(null);
  const smoke = useRef<HTMLCanvasElement>(null);
  const painter = useRef<ReturnType<typeof createPainter> | null>(null);

  useLayoutEffect(() => {
    const made = createPainter({
      scene: scene.current!,
      shelf: shelfBox.current!,
      row: rowBox.current!,
      track: () => track.current,
      dana: danaBox.current!,
      light: light.current!,
      smoke: smoke.current!,
      onLight,
    });
    painter.current = made;
    return () => made.destroy();
  }, [onLight]);

  useLayoutEffect(() => {
    const candles = row.standing.map((s) => ({ ...s, tip: drawingOf(s.id).tip }));
    painter.current?.show({ candles, first: row.first, epoch: row.epoch, layout, tone, dana, still });
  }, [row, layout, tone, dana, still]);

  const newest = row.standing.length - 1;
  return (
    <div ref={scene} className={css.scene} data-layout={layout} data-wall={tone} data-dana={dana} data-still={still || undefined}>
      <svg className={css.defs} aria-hidden="true">
        <defs dangerouslySetInnerHTML={{ __html: DEFS }} />
      </svg>
      <canvas ref={light} className={css.light} aria-hidden="true" />
      <div ref={shelfBox} className={css.shelf}>
        <div className={css.rail} />
        <div
          ref={rowBox}
          className={css.row}
          role="img"
          aria-label={`A shelf of candles. Each one is a payment. ${shelf.working} of the last ${shelf.payments.length} went through.`}
        >
          <div ref={track} key={row.epoch} className={css.track} style={{ '--first': row.first } as CSSProperties}>
            {row.leaving && <Candle key={row.leaving.id} {...row.leaving} leaving older fresh={false} />}
            {row.standing.map((s, i) => (
              // Payments that went through may arrive many at a time; failed ones come alone.
              <Candle key={s.id} {...s} older={s.at - row.first < 12} fresh={s.id > row.seen && (s.ok || i === newest)} />
            ))}
          </div>
        </div>
        <Flags markers={shelf.markers} standing={row.standing} first={row.first} newest={row.newest} />
      </div>
      <Dana ref={danaBox} state={dana} />
      <canvas ref={smoke} className={css.smoke} aria-hidden="true" />
    </div>
  );
}
