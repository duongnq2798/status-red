/** What the picture needs to know. It never reads the call itself. */
export interface ShelfView {
  /** Oldest first, at most 24. `id` grows by one per payment, so a candle keeps its identity as the row moves. */
  payments: { id: number; ok: boolean }[];
  /** Flags on the shelf edge, each tied to the payment that came just after the event. */
  markers: { paymentId: number; label: string; kind: 'tool' | 'you' }[];
  /** How many of `payments` went through. */
  working: number;
}

/** Dana's own candle. */
export type DanaCandle = 'hidden' | 'waiting' | 'trying' | 'failed' | 'paid';

export interface SceneProps {
  shelf: ShelfView;
  dana: DanaCandle;
  /** `stage` is the big moment: Dana's candle grows and the tools are away. */
  layout: 'landing' | 'call' | 'stage' | 'strip';
  /** The red wall of the failure beat. */
  red?: boolean;
  /**
   * With every picture of the light: the circle, in pixels from the top left, in which
   * words must be ink. Outside it they are white or yellow. Must stay the same function.
   */
  onLight?: (ink: { x: number; y: number; r: number }) => void;
}
