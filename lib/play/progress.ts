/** Which of the two faults this player has seen, so that the next call can bring the other one. */
import type { CauseId } from '@/lib/engine/types';

const STORAGE_KEY = 'status-red-seen';
const CAUSES: readonly CauseId[] = ['bad_release', 'expired_key'];
/** For browsers that refuse to store: it still works for this visit. */
const thisVisit = new Set<CauseId>();

function seen(): CauseId[] {
  let stored: string[] = [];
  try {
    stored = (localStorage.getItem(STORAGE_KEY) ?? '').split(',');
  } catch {
    // No storage on the server, and private windows may refuse.
  }
  return CAUSES.filter((cause) => thisVisit.has(cause) || stored.includes(cause));
}

/** The fault that is still new, when exactly one of the two was seen. */
export function nextCause(): CauseId | undefined {
  const known = seen();
  return known.length === 1 ? CAUSES.find((cause) => !known.includes(cause)) : undefined;
}

export function markSeen(cause: CauseId): void {
  thisVisit.add(cause);
  try {
    localStorage.setItem(STORAGE_KEY, seen().join(','));
  } catch {
    // Then only this visit remembers it.
  }
}
