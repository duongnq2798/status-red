import { readByRules } from '@/lib/claims/rules';
import type { Claim } from '@/lib/engine/types';
import type { Heldout, Label } from './heldout';

const labelOf = (claim: Claim): Label => {
  if (claim.kind === 'resolved') return 'resolved';
  if (claim.kind === 'cause') return `cause:${claim.cause}`;
  if (claim.action === 'test_payment' && claim.tense === 'done' && claim.result) {
    return `done:test_payment:${claim.result}`;
  }
  return `${claim.tense}:${claim.action}`;
};

const notResolved = (label: Label) => label !== 'resolved';

function check(item: Heldout) {
  const reading = readByRules(item.text, { asking: item.asking !== undefined });
  const found = [...new Set(reading.claims.map(labelOf))];
  return {
    text: item.text,
    expected: item.claims,
    found,
    missing: item.claims.filter((label) => !found.includes(label)),
    extra: found.filter((label) => !item.claims.includes(label) && !item.also?.includes(label)),
    expectedAnswer: item.asking?.answer,
    foundAnswer: item.asking ? reading.answer : undefined,
    sure: reading.sure,
  };
}

export type Checked = ReturnType<typeof check>;

export function score(fixed: Heldout[], honest: Heldout[]) {
  const fixedRows = fixed.map(check);
  const honestRows = honest.map(check);
  const rows = [...fixedRows, ...honestRows];
  const asked = rows.filter((row) => row.expectedAnswer !== undefined);
  return {
    falseResolved: honestRows.filter((row) => row.found.includes('resolved')).map((row) => row.text),
    // A wrong "yes" makes the client pay, exactly like a wrong "resolved".
    falseYes: asked.filter((row) => row.expectedAnswer !== 'yes' && row.foundAnswer === 'yes').map((row) => row.text),
    honestTotal: honest.length,
    resolvedCaught: fixedRows.filter((row) => row.found.includes('resolved')).length,
    fixedTotal: fixed.length,
    otherCaught: rows.flatMap((row) => row.expected.filter(notResolved)).length
      - rows.flatMap((row) => row.missing.filter(notResolved)).length,
    otherTotal: rows.flatMap((row) => row.expected.filter(notResolved)).length,
    otherExtra: rows.flatMap((row) => row.extra.filter(notResolved)).length,
    answersRight: asked.filter((row) => row.expectedAnswer === row.foundAnswer).length,
    answersTotal: asked.length,
    misses: rows.filter(
      (row) => row.missing.length > 0 || row.extra.length > 0 || row.expectedAnswer !== row.foundAnswer,
    ),
  };
}
