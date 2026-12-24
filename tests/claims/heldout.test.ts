import { expect, it } from 'vitest';
import { freshFixed, freshHonest } from './fresh';
import { honest, saysFixed } from './heldout';
import { score } from './score';

const sets = [
  { name: 'held-out', fixed: saysFixed, other: honest, sizes: [40, 80] },
  { name: 'fresh', fixed: freshFixed, other: freshHonest, sizes: [15, 25] },
];

it.each(sets)('$name set has the size the document states, with no repeats', ({ fixed, other, sizes }) => {
  expect([fixed.length, other.length]).toEqual(sizes);
  expect(new Set([...fixed, ...other].map((item) => item.text)).size).toBe(fixed.length + other.length);
});

// Set CLAIM_REPORT=1 and pass --silent=false to print the numbers for docs/CLAIM_TEST.md.
it.each(sets)('$name set: no honest sentence is read as "resolved" or as a yes', ({ name, fixed, other }) => {
  const result = score(fixed, other);
  if (process.env.CLAIM_REPORT) console.log(name, JSON.stringify(result, null, 1));
  expect(result.falseResolved).toEqual([]);
  expect(result.falseYes).toEqual([]);
});
