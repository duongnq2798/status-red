/**
 * What the player may start from. It fits the moment, never the truth: in the
 * first try after a repair both "It's fixed." and "It's not fixed yet." are
 * offered, and the player has to look at the shop to know which one to say.
 * After going back there are only openings, which the player has to finish.
 */
import type { ActionId, CallState } from '@/lib/engine/types';

const DOING: Record<ActionId, string> = {
  view_logs: 'I am checking the logs now.',
  roll_back: 'I am rolling back the release now.',
  restart_worker: 'I am restarting the worker now.',
  test_payment: 'I am running a test payment now.',
};

const DONE: Record<ActionId, string> = {
  view_logs: 'I have checked the logs.',
  roll_back: 'I rolled back the release.',
  restart_worker: 'I restarted the worker.',
  test_payment: 'I ran a test payment.',
};

const PROBLEM = 'I think the problem is ';
const STATE_AND_STEP = ['Payments are ', 'Next I will '];
const OPENINGS: Record<ActionId | 'before' | 'during', string[]> = {
  before: ['I am going to '],
  during: ['Right now I am ', 'Next I will '],
  view_logs: ['The logs show ', PROBLEM],
  roll_back: ['I rolled back the release, ', ...STATE_AND_STEP],
  restart_worker: ['I restarted the worker, ', ...STATE_AND_STEP],
  test_payment: ['I ran a test payment and it ', ...STATE_AND_STEP],
};

export const EXAMPLE = 'For example: I am checking the logs now.';

const openings = Object.values(OPENINGS).flat().map((words) => words.trim());
const OF_ME = openings.filter((words) => /\bI\b/.test(words)).join('|');
const OF_THE_SHOP = openings.filter((words) => !/\bI\b/.test(words)).join('|');
/** "I will fix the error that the logs show": only at the start of a sentence are these an opening. */
const STARTS = '(?<=^\\s*|[.,;:!?…–—-]\\s*|(?<!\\p{L})(?:and|but|so|then|because|sorry|dana|ok|okay|yes|no|well|now|hi|hello)\\s+)';
/**
 * An opening with nothing after it, or only with "the". A comma belongs to it: "I rolled back the
 * release." is a whole sentence.
 */
const UNFINISHED = new RegExp(
  `(?:(?<!\\p{L})(?:${OF_ME})|${STARTS}(?:${OF_THE_SHOP}))(?:\\s+(?:the|an?|to|still|be|very|my|your|our|of|in|for|is|are|that(?!\\s*[.!?])))?[\\s.,;:…!?–—-]*$`,
  'iu',
);

/** Does it end in an opening that nobody finished? "I will tell you what the logs show" does not, and "Yes, payments are." is an answer. */
export function isUnfinished(text: string): boolean {
  const from = text.search(UNFINISHED);
  return from >= 0 && !/\b(?:what|how|where)\b[^.,;!?]*$|\bas $/i.test(text.slice(0, from)) && !/\byes,? payments are[.!]$/i.test(text.trim());
}

/** Takes the place of another starter, but never of the player's own words. */
export function withStarter(typed: string, starter: string, offered: string[]): string {
  const own = typed.replace(UNFINISHED, '').trim();
  return own === '' || offered.includes(own) ? starter : `${own} ${starter}`;
}

export function startersFor(state: CallState, openings = false): string[] {
  if (state.asking || state.outcome) return [];
  const last = state.runs.at(-1);
  if (openings) return OPENINGS[state.running ? 'during' : (last?.action ?? 'before')];
  if (state.running) return [DOING[state.running.action], 'Please give me a moment.'];
  if (!last) return ['I am looking into it.', DOING.view_logs];
  if (last.action === 'view_logs') return [DONE.view_logs, PROBLEM];
  const report = last.result ? `I ran a test payment and it ${last.result}.` : DONE[last.action];
  return [report, "It's fixed.", "It's not fixed yet."];
}
