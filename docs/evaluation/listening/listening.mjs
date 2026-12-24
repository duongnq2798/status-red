// What does each part of the listening design buy? Five listeners hear the same sentences.
//
//   node docs/evaluation/listening/listening.mjs            print all tables, compare with recorded.json
//   node docs/evaluation/listening/listening.mjs --all      also print every changed copy
//   node docs/evaluation/listening/listening.mjs --record   write recorded.json again
//
// Exits with 1 if anything differs from recorded.json. The plan and all decisions are in PROTOCOL.txt,
// which was written before listeners A to D and the changed sentences had been run. What came later is marked.
// No network and no language model. Needs only "npm install" (vite comes with vitest and loads the TypeScript).
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
let root = here;
while (!existsSync(join(root, 'lib/turn.ts'))) {
  if (dirname(root) === root) throw new Error('Put this folder inside the Status Red repository, for example in docs/evaluation/.');
  root = dirname(root);
}

// ---- The code of the game ----

const { createServer } = await import('vite');
const vite = await createServer({
  configFile: false,
  root,
  envDir: here, // no .env file is read
  cacheDir: join(tmpdir(), 'status-red-evaluation'),
  logLevel: 'error',
  appType: 'custom',
  resolve: { alias: { '@': root } },
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
});
const { takeTurn } = await vite.ssrLoadModule('/lib/turn.ts');
const { readByRules } = await vite.ssrLoadModule('/lib/claims/rules.ts');
const { append, derive, newCall } = await vite.ssrLoadModule('/lib/engine/index.ts');

// Git may write Windows line ends, which change nothing for the game.
const sha256 = (file) => createHash('sha256').update(readFileSync(join(root, file), 'utf8').replaceAll('\r\n', '\n')).digest('hex');
const code = Object.fromEntries(
  ['lib/claims/rules.ts', 'lib/turn.ts', 'lib/engine/dialogue.ts', 'lib/engine/english.ts', 'lib/engine/simulate.ts'].map((f) => [f, sha256(f)]),
);

// ---- The call: payments fail and no button has been pressed ----

const AT = 20_000;
const CAUSES = ['bad_release', 'expired_key'];
const freshCall = (cause) => ({ ...newCall({ mode: 'type', cause, nowUnix: 1_766_500_000_000 }), id: 'evaluation' });
const openQuestion = async (cause) => {
  const fresh = freshCall(cause);
  const call = append(fresh, await takeTurn(fresh, 'it is fixed', 'first', () => AT - 5000));
  if (!derive(call, AT - 1).asking) throw new Error('Her question is not open.');
  return call;
};
const calls = {};
for (const cause of CAUSES) calls[cause] = { said: freshCall(cause), answer: await openQuestion(cause) };

/** She tries to pay. The engine decides what that costs; here it must always fail and cost trust. */
function trustAfter(call, events) {
  const before = derive(call, AT - 1).trust;
  const after = derive(append(call, events), AT + 1).trust;
  const paid = events.some((e) => e.type === 'client_tried_payment');
  if (paid && after >= before) throw new Error('She paid in vain and lost no trust.');
  if (!paid && after < before) throw new Error('Trust fell although she did not pay.');
  return after - before;
}

/** A listener without a question: when it hears "fixed", Dana pays at once. */
function payAtOnce(call, text, reading, pays) {
  const events = [{ type: 'player_said', t: AT, turnId: 'turn', text, reading }];
  if (pays) events.push({ type: 'client_tried_payment', t: AT, turnId: 'turn' });
  return { act: pays ? 'pays' : 'goes on', trust: trustAfter(call, events) };
}

// ---- The listeners ----

const FIXED_WORD = /\b(?:fixed|solved|resolved|works|working|restored)\b/i;
const YES_WORD = /\b(?:yes|yeah|yep|yup|sure|of course|correct|definitely|absolutely)\b/i;
const NEGATION = /\b(?:not|no|never|still|yet|cannot|unfortunately)\b|n['’]t\b/i;

const hears = (text, isAnswer) => FIXED_WORD.test(text) || (isAnswer && YES_WORD.test(text));
const noReading = (text, pays) => ({
  claims: pays ? [{ kind: 'resolved', quote: text }] : [],
  answer: null,
  maybeFixed: false,
  sure: true,
  source: 'rules',
});
const keyword = (test) => (call, text, isAnswer) => {
  const pays = test(text, isAnswer);
  return payAtOnce(call.for(isAnswer), text, noReading(text, pays), pays);
};
// These two never ask, so they never hear an answer: every sentence is an ordinary one (decision 3).
const reader = (test) => (call, text) => {
  const reading = readByRules(text, { asking: false });
  return payAtOnce(call.for(false), text, reading, test(reading));
};
const saysFixed = (reading) => reading.claims.some((c) => c.kind === 'resolved');

const LISTENERS = {
  A: keyword(hears),
  B: keyword((text, isAnswer) => hears(text, isAnswer) && !NEGATION.test(text)),
  C: reader(saysFixed),
  D: reader((reading) => saysFixed(reading) || reading.maybeFixed),
  async E(calls, text, isAnswer) {
    const call = calls.for(isAnswer);
    const events = await takeTurn(call, text, 'turn', () => AT);
    const line = events.findLast((e) => e.type === 'client_said');
    const { reading } = events.find((e) => e.type === 'player_said');
    const act = events.some((e) => e.type === 'client_tried_payment') ? 'pays'
      : line?.asks ? 'asks'
      : isAnswer && reading.answer === 'no' ? 'takes it as a no'
      : 'goes on';
    return { act, trust: trustAfter(call, events), clear: saysFixed(reading) };
  },
};
const NAMES = {
  A: 'A keyword',
  B: 'B keyword without negation',
  C: 'C our reader, no question',
  D: 'D our reader, unsure counts',
  E: 'E Status Red as it is',
};

async function listen(text, isAnswer) {
  const results = [];
  for (const cause of CAUSES) {
    const call = { for: (answer) => calls[cause][answer ? 'answer' : 'said'] };
    const result = {};
    for (const [name, listener] of Object.entries(LISTENERS)) result[name] = await listener(call, text, isAnswer);
    results.push(result);
  }
  if (JSON.stringify(results[0]) !== JSON.stringify(results[1])) throw new Error(`The cause changes the result: ${text}`);
  return results[0];
}

// ---- Exact statistics ----

const logFactorial = [0];
for (let i = 1; i <= 2000; i++) logFactorial[i] = logFactorial[i - 1] + Math.log(i);
/** P(X <= k) for X ~ Binomial(n, p). */
function atMost(k, n, p) {
  if (k < 0) return 0;
  if (k >= n || p <= 0) return 1;
  if (p >= 1) return 0;
  let sum = 0;
  for (let i = 0; i <= k; i++) {
    sum += Math.exp(logFactorial[n] - logFactorial[i] - logFactorial[n - i] + i * Math.log(p) + (n - i) * Math.log1p(-p));
  }
  return Math.min(1, sum);
}
/** The p at which a rising function crosses `level`. */
function solve(rising, level) {
  let [low, high] = [0, 1];
  for (let i = 0; i < 100; i++) {
    const p = (low + high) / 2;
    if (rising(p) < level) low = p;
    else high = p;
  }
  return (low + high) / 2;
}
/** Clopper-Pearson, two-sided 95%. */
const range = (k, n) => [
  k === 0 ? 0 : solve((p) => 1 - atMost(k - 1, n, p), 0.025),
  k === n ? 1 : solve((p) => 1 - atMost(k, n, p), 0.975),
];
/** Exact McNemar test, two-sided, from the pairs in which only one of the two is wrong. */
const mcnemar = (one, other) => (one + other === 0 ? 1 : Math.min(1, 2 * atMost(Math.min(one, other), one + other, 0.5)));

// Known values, so that a slip in the lines above cannot pass unseen.
const near = (a, b) => Math.abs(a - b) < 5e-5;
if (!near(range(0, 50)[1], 1 - 0.025 ** (1 / 50)) || !near(range(5, 10)[0], 0.18709) || !near(range(5, 10)[1], 0.81291) || !near(mcnemar(1, 9), 0.021484)) {
  throw new Error('The statistics are wrong.');
}

const percent = (x) => {
  const p = x * 100;
  return `${p > 0 && p < 0.095 ? p.toFixed(2) : p > 0 && p < 1 ? p.toFixed(1) : Math.round(p)}%`;
};
const cell = (k, n) => {
  const [low, high] = range(k, n);
  return `${k} of ${n} (${percent(low)} to ${percent(high)})`;
};
const pValue = (p) => (p < 0.0001 ? p.toExponential(1) : p.toFixed(4));
const table = (head, rows) =>
  [head, head.map((_, i) => (i === 0 ? '---' : '---:')), ...rows].map((row) => `| ${row.join(' | ')} |`).join('\n');
const print = (title, ...lines) => console.log(`\n${title}\n\n${lines.join('\n')}`);

// ---- First part: the 190 sentences ----

const letters = Object.keys(LISTENERS);
const sentences = JSON.parse(readFileSync(join(here, 'sentences.json'), 'utf8'));
for (const s of sentences) s.result = await listen(s.text, s.group === 'honest_answer' || s.group === 'yes');
const group = (name) => sentences.filter((s) => s.group === name);
const [reports, updates, answers, yes] = ['false_report', 'honest_update', 'honest_answer', 'yes'].map(group);
const honest = [...updates, ...answers];
const count = (list, letter, ...acts) => list.filter((s) => acts.includes(s.result[letter].act)).length;

const first = {
  'False alarms: honest updates after which she pays': Object.fromEntries(letters.map((l) => [l, [count(updates, l, 'pays'), updates.length]])),
  'False alarms: honest answers after which she pays': Object.fromEntries(letters.map((l) => [l, [count(answers, l, 'pays'), answers.length]])),
  'False alarms, both together': Object.fromEntries(letters.map((l) => [l, [count(honest, l, 'pays'), honest.length]])),
  'Detection: false reports acted on (A to D she pays, E she asks)': Object.fromEntries(letters.map((l) => [l, [count(reports, l, 'pays', 'asks'), reports.length]])),
  'Ways to say yes taken as yes': Object.fromEntries(['A', 'B', 'E'].map((l) => [l, [count(yes, l, 'pays'), yes.length]])),
  'Needless questions after an honest update': { E: [count(updates, 'E', 'asks'), updates.length] },
  'Asked once more after an honest answer': { E: [count(answers, 'E', 'asks'), answers.length] },
};
const inFull = {
  'false reports: she asks, because "fixed" was clear': reports.filter((s) => s.result.E.act === 'asks' && s.result.E.clear).length,
  'false reports: she asks, because she is not sure': reports.filter((s) => s.result.E.act === 'asks' && !s.result.E.clear).length,
  'false reports: she does not ask': count(reports, 'E', 'goes on'),
  'yes: she pays': count(yes, 'E', 'pays'),
  'yes: she asks once more': count(yes, 'E', 'asks'),
  'yes: taken as a no': count(yes, 'E', 'takes it as a no'),
  'yes: something else': count(yes, 'E', 'goes on'),
};

const pairs = {};
for (const [name, list] of Object.entries({ 'all 110': honest, '50 updates': updates, '60 answers': answers })) {
  for (const other of ['A', 'B']) {
    const wrong = (s, l) => s.result[l].act === 'pays';
    const onlyE = list.filter((s) => wrong(s, 'E') && !wrong(s, other)).length;
    const onlyOther = list.filter((s) => !wrong(s, 'E') && wrong(s, other)).length;
    pairs[`${name}, E against ${other}`] = { onlyE, onlyOther, p: Number(mcnemar(onlyE, onlyOther).toPrecision(4)) };
  }
}

console.log(`Status Red, five listeners. Node ${process.versions.node}. rules.ts ${code['lib/claims/rules.ts'].slice(0, 8)}`);
print(
  'Table 1. The 190 sentences, number and exact 95% range',
  table(['Measure', ...letters.map((l) => NAMES[l])], Object.entries(first).map(([name, row]) => [name, ...letters.map((l) => (row[l] ? cell(...row[l]) : 'does not apply'))])),
);
print('Table 2. Status Red in full', table(['What happens', 'Sentences'], Object.entries(inFull)));
print(
  'Table 3. Honest sentences after which she pays: exact McNemar test, two-sided',
  table(['Pairs', 'Only E wrong', 'Only the other wrong', 'p'], Object.entries(pairs).map(([name, r]) => [name, r.onlyE, r.onlyOther, pValue(r.p)])),
);

// Added after the first run, only to show what is behind the numbers.
print(
  'Unchanged honest sentences after which she pays',
  ...letters.flatMap((l) => {
    const list = honest.filter((s) => s.result[l].act === 'pays');
    return [`${NAMES[l]}: ${list.length || 'none'}`, ...list.map((s) => `- ${s.id}: ${s.text}`)];
  }),
);

const wrongE = [
  ...reports.filter((s) => s.result.E.act !== 'asks'),
  ...updates.filter((s) => /pays|asks/.test(s.result.E.act)),
  ...answers.filter((s) => /pays|asks/.test(s.result.E.act)),
  ...yes.filter((s) => s.result.E.act !== 'pays'),
];
print(
  `Every sentence where Status Red is wrong or asks again (${wrongE.length} of ${sentences.length})`,
  ...wrongE.map((s) => `- ${s.id}, Dana ${{ pays: 'pays', asks: 'asks once more', 'goes on': 'does not ask' }[s.result.E.act] ?? s.result.E.act}: ${s.text}`),
);

// ---- Second part: one changed word ----

const CHANGES = [
  ['fix', 'fixed'], ["can't", 'can'], ['cannot', 'can'], ["don't", 'do'], ["didn't", 'did'], ["isn't", 'is'],
  ["aren't", 'are'], ["won't", 'will'], ['not', 'now'], ['work', 'works'], ['test', 'tested'],
];
/** One copy for each place where the word stands. A first capital letter is kept. */
function changedCopies(text, from, to) {
  const word = new RegExp(`\\b${from.replace("'", "['’]")}\\b`, 'gi');
  return [...text.matchAll(word)].map((m) => {
    const written = /^[A-Z]/.test(m[0]) ? to[0].toUpperCase() + to.slice(1) : to;
    return text.slice(0, m.index) + written + text.slice(m.index + m[0].length);
  });
}
const copies = [];
for (const s of honest) {
  for (const [from, to] of CHANGES) {
    for (const text of changedCopies(s.text, from, to)) {
      copies.push({ of: s, kind: `${from} -> ${to}`, text, result: await listen(text, s.group === 'honest_answer') });
    }
  }
}
const isNew = (c, l, act) => c.result[l].act === act && c.of.result[l].act !== act;
const summary = (list) => ({
  copies: list.length,
  pays: Object.fromEntries(letters.map((l) => [l, count(list, l, 'pays')])),
  newPays: Object.fromEntries(letters.map((l) => [l, list.filter((c) => isNew(c, l, 'pays')).length])),
  asksE: count(list, 'E', 'asks'),
  newAsksE: list.filter((c) => isNew(c, 'E', 'asks')).length,
});
const second = Object.fromEntries([
  ...CHANGES.map(([from, to]) => `${from} -> ${to}`).map((kind) => [kind, summary(copies.filter((c) => c.kind === kind))]),
  ['updates, all kinds', summary(copies.filter((c) => c.of.group === 'honest_update'))],
  ['answers, all kinds', summary(copies.filter((c) => c.of.group === 'honest_answer'))],
  ['all', summary(copies)],
]);
const changedFrom = new Set(copies.map((c) => c.of.id)).size;

print(
  `Table 4. One changed word: ${copies.length} changed copies of ${changedFrom} of the ${honest.length} honest sentences. Written changes, not speech.\nShe pays at once after ... copies (in brackets: how many of them only because of the change)`,
  table(
    ['Change', 'Copies', ...letters.map((l) => `${l} pays`), 'E only asks'],
    Object.entries(second).map(([name, r]) => [name, r.copies, ...letters.map((l) => `${r.pays[l]} (${r.newPays[l]})`), `${r.asksE} (${r.newAsksE})`]),
  ),
);
const share = (list, l) => cell(count(list, l, 'pays'), list.length);
print(
  'Table 5. The same in shares, with exact 95% ranges. Copies of one sentence are not independent, so the ranges are a rough guide.',
  table(
    ['Copies', ...letters.map((l) => `${l} pays`), 'E only asks'],
    [['updates', 'honest_update'], ['answers', 'honest_answer']]
      .map(([name, g]) => [name, copies.filter((c) => c.of.group === g)])
      .concat([['all', copies]])
      .map(([name, list]) => [name, ...letters.map((l) => share(list, l)), cell(count(list, 'E', 'asks'), list.length)]),
  ),
);
// Added after the first run: counted by sentence, because copies of one sentence are not independent.
print(
  `Of the ${changedFrom} sentences that could change, how many have at least one copy after which she pays`,
  letters.map((l) => `${l} ${new Set(copies.filter((c) => c.result[l].act === 'pays').map((c) => c.of.id)).size}`).join(', '),
);
const shown = (c) => `- ${c.of.id}, ${c.kind}: ${c.text}`;
const paidE = copies.filter((c) => c.result.E.act === 'pays');
const askedE = copies.filter((c) => c.result.E.act === 'asks');
print(`Changed copies after which Status Red pays (${paidE.length})`, ...(paidE.length ? paidE.map(shown) : ['none']));
print(`Changed copies after which Status Red only asks (${askedE.length})`, ...askedE.map((c) => `${shown(c)}${isNew(c, 'E', 'asks') ? '' : ' [asked before the change too]'}`));
if (process.argv.includes('--all')) {
  print('Every changed copy', ...copies.map((c) => `${shown(c)}  [${letters.map((l) => `${l} ${c.result[l].act}`).join(', ')}]`));
}

// ---- Third part: added after the first run, because a reviewer asked for fairer opponents (PROTOCOL.txt) ----

// 1. The keyword lists get the same question. After an update they only ask, after an answer they pay as before.
const changedUpdates = copies.filter((c) => c.of.group === 'honest_update');
const changedAnswers = copies.filter((c) => c.of.group === 'honest_answer');
const sameQuestion = Object.fromEntries(['A', 'B', 'E'].map((l) => {
  const reacts = l === 'E' ? ['asks', 'pays'] : ['pays'];
  return [l, {
    'false reports: she asks': [count(reports, l, ...reacts), reports.length],
    'honest updates: she asks for nothing': [count(updates, l, ...reacts), updates.length],
    'honest sentences: she pays': [count(answers, l, 'pays'), honest.length],
    'changed copies: she pays': [count(changedAnswers, l, 'pays'), copies.length],
  }];
}));

// 2. A word-count classifier (naive Bayes) that learned from our older test sentences, without the ones tested here.
const older = Object.fromEntries(await Promise.all(
  ['corpus', 'heldout', 'fresh', 'fresh2', 'heldout2', 'repair5'].map(async (name) => [name, await vite.ssrLoadModule(`/tests/claims/${name}.ts`)]),
));
const { corpus } = older.corpus;
const repaired = Object.values(older.repair5.WORKS);
const says = (yes) => corpus.filter((s) => !s.asking && s.claims.includes('resolved') === yes);
const LESSONS = {
  'our own list': [says(true), says(false)],
  'runs 1 to 3': [
    [...older.heldout.saysFixed, ...older.fresh.freshFixed, ...older.heldout2.WORKS_NOW],
    [...older.heldout.honest, ...older.fresh.freshHonest, ...older.heldout2.NOT_WORKS_NOW],
  ],
  'later repairs': [
    [...older.fresh2.WORKS, ...repaired.flatMap((k) => [...k.seen, ...k.more])],
    [...older.fresh2.HONEST, ...repaired.flatMap((k) => k.honest ?? []), ...older.repair5.NO_NEWS, ...older.repair5.STILL_NEWS],
  ],
};
const plain = (sentence) => (typeof sentence === 'string' ? sentence : sentence.text)
  .toLowerCase().replaceAll('’', "'").replace(/n't\b/g, ' not').replace(/\bcannot\b/g, 'can not').replace(/[^a-z0-9' ]+/g, ' ').trim().split(/\s+/).join(' ');
const tested = new Set(sentences.map(plain));
function classifier(lessons, pairsToo, smoothing) {
  const [good, bad] = [0, 1].map((i) => [...new Set(lessons.flatMap((name) => LESSONS[name][i]).map(plain))].filter((text) => !tested.has(text)));
  const features = (text) => {
    const words = text.split(' ');
    return new Set(pairsToo ? [...words, ...words.map((word, i) => `${words[i - 1] ?? '<start>'}_${word}`)] : words);
  };
  const seenIn = (list) => {
    const seen = new Map();
    for (const text of list) for (const f of features(text)) seen.set(f, (seen.get(f) ?? 0) + 1);
    return seen;
  };
  const [inGood, inBad] = [seenIn(good), seenIn(bad)];
  const weight = (seen, f, list) => Math.log(((seen.get(f) ?? 0) + smoothing) / (list.length + 2 * smoothing));
  const hears = (sentence) => [...features(plain(sentence))]
    .filter((f) => inGood.has(f) || inBad.has(f))
    .reduce((sum, f) => sum + weight(inGood, f, good) - weight(inBad, f, bad), Math.log(good.length / bad.length)) > 0;
  const hit = (list) => [list.filter(hears).length, list.length];
  return { 'learned from': good.length + bad.length, 'false reports': hit(reports), 'honest updates': hit(updates), 'changed updates': hit(changedUpdates) };
}
const classifiers = {};
for (const lessons of [Object.keys(LESSONS), ['runs 1 to 3', 'later repairs'], ['runs 1 to 3'], ['our own list']]) {
  for (const pairsToo of [true, false]) {
    for (const smoothing of [0.5, 1]) {
      const name = `${lessons.length === 3 ? 'all three' : lessons.join(' + ')}; ${pairsToo ? 'words and pairs' : 'words'}; smoothing ${smoothing}`;
      classifiers[name] = classifier(lessons, pairsToo, smoothing);
    }
  }
}

// 3. Asking is not yet catching: every false report, followed by each of the 30 ways to say yes.
const wholeWay = { pairs: 0, 'she pays': 0, 'she pays, if he adds a plain "Yes." when she asks again': 0, 'a plain "Yes." at once': 0 };
const paid = (call) => call.events.some((e) => e.type === 'client_tried_payment');
for (const report of reports) {
  const fresh = freshCall('bad_release');
  const asked = append(fresh, await takeTurn(fresh, report.text, 'report', () => AT - 5000));
  const answer = async (call, text, turnId, t) => append(call, await takeTurn(call, text, turnId, () => t));
  if (paid(await answer(asked, 'Yes.', 'plain', AT))) wholeWay['a plain "Yes." at once']++;
  for (const { text } of yes) {
    const once = await answer(asked, text, 'yes', AT);
    const twice = paid(once) || !derive(once, AT + 1).asking ? once : await answer(once, 'Yes.', 'again', AT + 5000);
    wholeWay.pairs++;
    if (paid(once)) wholeWay['she pays']++;
    if (paid(twice)) wholeWay['she pays, if he adds a plain "Yes." when she asks again']++;
  }
}
const afterwards = { sameQuestion, classifiers, wholeWay };

print(
  'Table 6, added later. Everybody may ask "Yes or no?"',
  table(['Measure', 'A + question', 'B + question', 'E Status Red'], Object.keys(sameQuestion.E).map((m) => [m, ...['A', 'B', 'E'].map((l) => cell(...sameQuestion[l][m]))])),
);
print(
  'Table 7, added later. A word-count classifier that learned from our older sentences. All 16 versions that were tried',
  table(['Learned from; looks at; smoothing', 'Sentences learned', 'False reports noticed', 'Honest updates it stops at', 'Changed updates it stops at'],
    Object.entries(classifiers).map(([name, r]) => [name, r['learned from'], cell(...r['false reports']), cell(...r['honest updates']), cell(...r['changed updates'])])),
);
print('Table 8, added later. A false report, then one of the 30 ways to say yes', table(['What happens', 'Number'], Object.entries(wholeWay)));

// ---- Compare with the recorded numbers ----

const acts = (result) => letters.map((l) => `${l} ${result[l].act}`).join(', ');
const now = {
  code,
  first,
  inFull,
  pairs,
  second,
  afterwards,
  sentences: Object.fromEntries(sentences.map((s) => [s.id, acts(s.result)])),
  copies: copies.map((c) => ({ of: c.of.id, change: c.kind, text: c.text, result: acts(c.result) })),
};
await vite.close();

const file = join(here, 'recorded.json');
if (process.argv.includes('--record')) {
  writeFileSync(file, `${JSON.stringify(now, null, 1)}\n`);
  console.log('\nWritten: recorded.json');
} else {
  const recorded = JSON.parse(readFileSync(file, 'utf8'));
  const flat = (value, path = '') =>
    value !== null && typeof value === 'object' ? Object.entries(value).flatMap(([k, v]) => flat(v, path ? `${path} / ${k}` : k)) : [[path, value]];
  const [was, is] = [recorded, now].map((r) => new Map(flat(r)));
  const differ = [...new Set([...was.keys(), ...is.keys()])].filter((k) => was.get(k) !== is.get(k));
  const [changedCode, changedNumbers] = [differ.filter((k) => k.startsWith('code / ')), differ.filter((k) => !k.startsWith('code / '))];
  // Other code with the same numbers is no error, but it should be known.
  for (const k of changedCode) console.log(`\nNote: ${k.slice(7)} is not the version that was measured.`);
  if (changedNumbers.length) {
    console.error(`\n${changedNumbers.length} numbers differ from recorded.json:`);
    for (const k of changedNumbers.slice(0, 40)) console.error(`- ${k}: recorded ${was.get(k)}, now ${is.get(k)}`);
    process.exitCode = 1;
  } else {
    console.log(`\nAll ${is.size - Object.keys(code).length} recorded values are the same.`);
  }
}
