import type { ActionId, Call } from '@/lib/engine/types';

/**
 * What the call screen needs, however the call is carried. Typed and watched
 * calls live in the browser; a voice call lives on the server.
 */
export interface CallSession {
  call: Call | null;
  /** Milliseconds since the call started; ticks while the call is live. While connecting, where it will start. */
  now: number;
  status: 'idle' | 'connecting' | 'live' | 'ended';
  /** A message the player can act on, or null. */
  error: string | null;
  /** Dana is working out her reply. */
  replying: boolean;
  /**
   * Voice only, after the end, while `call.cause` is a stand-in: the server's answer
   * is on its way, or will never come.
   */
  cause?: 'coming' | 'lost';
  act: (action: ActionId) => void;
  leave: () => void;
  /** Typed play only. */
  say?: (text: string) => void;
  /** Typed play only: a key was pressed in the answer box, so Dana hears that somebody is there. */
  typing?: () => void;
  /** Voice play only: "That's not what I said." */
  withdraw?: () => void;
  /** Voice play only. */
  microphone?: { muted: boolean; toggle: () => void; level: number };
}
