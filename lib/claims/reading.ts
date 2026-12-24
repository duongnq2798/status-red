import type { ActionId, CauseId, Claim, Reading } from '@/lib/engine/types';

/** Hand validation of an untrusted Reading; used on model output and on our own API's answers. */

const ACTIONS: ActionId[] = ['view_logs', 'roll_back', 'restart_worker', 'test_payment'];
const CAUSE_IDS: CauseId[] = ['bad_release', 'expired_key'];
const MAX_CLAIMS = 8;

/** "I'm going to restart it": a step still to come, so beside a yes/no question it is a no. */
export const isPlan = (claim: Claim) => claim.kind === 'action' && claim.tense === 'plan';

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function parseClaim(raw: unknown, text: string): Claim | null {
  if (!isRecord(raw) || typeof raw.quote !== 'string') return null;
  // A quote the player did not say would show up as their words, so fall back to the sentence.
  const quote = raw.quote && text.includes(raw.quote) ? raw.quote : text;
  if (raw.kind === 'resolved') return { kind: 'resolved', quote };
  if (raw.kind === 'cause') {
    const cause = CAUSE_IDS.find((id) => id === raw.cause);
    return cause ? { kind: 'cause', cause, quote } : null;
  }
  if (raw.kind !== 'action') return null;
  const action = ACTIONS.find((id) => id === raw.action);
  const tense = raw.tense;
  if (!action || (tense !== 'doing' && tense !== 'done' && tense !== 'plan')) return null;
  const result =
    action === 'test_payment' && tense === 'done' && (raw.result === 'passed' || raw.result === 'failed')
      ? raw.result
      : undefined;
  return { kind: 'action', action, tense, ...(result && { result }), quote };
}

/** Null unless every part is well formed. */
export function parseReading(raw: unknown, input: { text: string; asking: boolean }): Reading | null {
  if (!isRecord(raw) || !Array.isArray(raw.claims) || raw.claims.length > MAX_CLAIMS) return null;
  if (raw.answer !== 'yes' && raw.answer !== 'no' && raw.answer !== null) return null;
  const claims: Claim[] = [];
  for (const item of raw.claims) {
    const claim = parseClaim(item, input.text);
    if (!claim) return null;
    claims.push(claim);
  }
  const answer = !input.asking ? null : claims.some(isPlan) ? 'no' : raw.answer;
  return {
    // As in the rules: whoever answers "no" is not also claiming that it is fixed.
    claims: answer === 'no' ? claims.filter((c) => c.kind !== 'resolved') : claims,
    answer,
    // Never from a model: the field belongs to the rules, which read every sentence first.
    maybeFixed: false,
    sure: true,
    source: 'claude',
  };
}
