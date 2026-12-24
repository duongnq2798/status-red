/**
 * The picture. It reads nothing but its props; the shelf comes from lib/play/shelf.
 *
 * What the words around it need to know:
 * - Words are white or flame on dark and red, ink on rose. `onLight` tells where
 *   the rose light is, in every picture while it moves.
 * - `trying` needs about two seconds: 0.4 s for the match, 0.6 s for the light
 *   to open, and about a second to believe it.
 * - Shelf and flags take the bottom of the parent. Smoke stays in the last 26
 *   units of width (one unit is min(1vw, 1.6vh)), at the right.
 */
export { Matches } from './matches';
export { motionAllowed, useMotion } from './motion';
export { Scene } from './scene';
export type { DanaCandle, SceneProps, ShelfView } from './types';
