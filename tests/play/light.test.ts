/** Words on the wall turn to ink inside the circle that `paintLight` returns. It must be one that it painted. */
import { describe, expect, test } from 'vitest';
import { paintLight, type LightState } from '@/components/scene/light';

const WIDTH = 1440;
const HEIGHT = 757;
const UNIT = 14.4;
/** The darkest colour on which ink is read, and white is not. */
const PALE = '#F58AA3';

/** Paints without a screen and keeps the circles of each colour. */
function paint(change: Partial<LightState>) {
  const circles: { color: string; x: number; y: number; r: number }[] = [];
  const ctx = {
    canvas: { width: WIDTH, height: HEIGHT },
    fillStyle: '',
    getTransform: () => ({ a: 1 }),
    beginPath() {},
    moveTo() {},
    ellipse() {},
    fill() {},
    arc: (x: number, y: number, r: number) => circles.push({ color: ctx.fillStyle, x, y: -y, r }),
  };
  const nothing: LightState = {
    lamps: [],
    dana: { x: 1296, y: 420, level: 0, bloom: 0 },
    flood: { x: 1296, y: 420, level: 0 },
  };
  const ink = paintLight(ctx as unknown as CanvasRenderingContext2D, { ...nothing, ...change }, UNIT, 1);
  return { ink, pale: circles.filter((c) => c.color === PALE).map(({ x, y, r }) => ({ x, y, r })) };
}

const dana = (level: number, bloom: number) => ({ x: 1296, y: 420, level, bloom });

describe('where words are ink', () => {
  test('nowhere on a dark wall', () => {
    expect(paint({}).ink.r).toBe(0);
  });

  test('in the widest circle of that colour, at every point of the way', () => {
    for (let step = 1; step <= 20; step++) {
      const { ink, pale } = paint({ dana: dana(1, step / 20), flood: { x: 1296, y: 420, level: step / 20 } });
      expect(pale).toContainEqual(ink);
      expect(ink.r).toBe(Math.max(...pale.map((c) => c.r)));
    }
  });

  test('around the candle of Dana only, while she tries', () => {
    const { ink, pale } = paint({ dana: dana(1, 0) });
    expect(pale).toEqual([ink]);
    expect(ink.x - ink.r).toBeGreaterThan(WIDTH / 2);
  });

  test('everywhere when the light has crossed the wall', () => {
    const { ink } = paint({ flood: { x: 0, y: 0, level: 1 } });
    expect(ink.r).toBeGreaterThanOrEqual(Math.hypot(WIDTH, HEIGHT));
  });
});
