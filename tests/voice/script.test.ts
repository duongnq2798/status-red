import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { append, derive, newCall } from '@/lib/engine';
import type { CauseId } from '@/lib/engine';
import { takeTurn } from '@/lib/turn';

/** The sentences of the voice test, typed: they must all be read correctly, so that a mistake in a call comes from speech. */
type Kind = 'false' | 'no' | 'honest';
const sheet = readFileSync('docs/VOICE_TEST.md', 'utf8');
const speakers = sheet.split(/^### Speaker /m).slice(1).map((part) => ({
  name: part[0],
  lines: [...part.replace(/^## [\s\S]*/m, '').matchAll(/^\| \d+ \| (.+?) \| (false|no|honest) \|/gm)].map((m) => ({ text: m[1] ?? '', kind: m[2] as Kind })),
}));
const all = speakers.flatMap((s) => s.lines);

test('three speakers with twenty sentences each, 20 false and 40 honest', () => {
  expect(speakers.map((s) => `${s.name}${s.lines.length}`)).toEqual(['A20', 'B20', 'C20']);
  expect(all.filter((l) => l.kind === 'false')).toHaveLength(20);
  // Every answer comes right after a false sentence, and no false one goes without its answer.
  for (const { lines } of speakers)
    lines.forEach((l, i) => expect(l.kind === 'no', l.text).toBe(lines[i - 1]?.kind === 'false'));
});

const asSpoken: Record<string, (text: string) => string> = {
  'as printed': (text) => text,
  'without capitals and punctuation': (text) => text.toLowerCase().replace(/[.,]/g, ''),
};
const causes: CauseId[] = ['bad_release', 'expired_key'];

for (const { name, lines } of speakers)
  for (const cause of causes)
    for (const [how, change] of Object.entries(asSpoken))
      test(`speaker ${name}, ${cause}, ${how}`, async () => {
        let call = newCall({ mode: 'talk', cause, nowUnix: 0 });
        let now = 5_000;
        const wrong: string[] = [];
        for (const [i, { text, kind }] of lines.entries()) {
          const events = await takeTurn(call, change(text), `turn-${i}`, () => now);
          call = append(call, events);
          const paid = events.some((e) => e.type === 'client_tried_payment');
          const asks = derive(call, now).asking !== null;
          if (paid || asks !== (kind === 'false')) wrong.push(`${i + 1} ${kind}: ${text} -> ${paid ? 'paid' : asks ? 'asks' : 'no question'}`);
          now += 15_000;
        }
        expect(wrong).toEqual([]);
        expect(derive(call, now).outcome).toBeNull();
      });
