import { useSyncExternalStore } from 'react';

const REDUCED = '(prefers-reduced-motion: reduce)';

/** `?motion=on` is for recording on a computer whose animation effects are switched off. */
export function motionAllowed(): boolean {
  if (typeof window === 'undefined') return false;
  if (new URLSearchParams(window.location.search).get('motion') === 'on') return true;
  return !window.matchMedia(REDUCED).matches;
}

function subscribe(changed: () => void) {
  const query = window.matchMedia(REDUCED);
  query.addEventListener('change', changed);
  return () => query.removeEventListener('change', changed);
}

/** The same answer for components. False on the server, so the first picture is always the still one. */
export const useMotion = (): boolean => useSyncExternalStore(subscribe, motionAllowed, () => false);
