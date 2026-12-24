/**
 * Looks for contradictions. Random typed calls with real sentences are played, gone back
 * to and played on, and everything shown is held against a separate reading of the system
 * at that second. The short calls at the end are contradictions that were found and repaired.
 */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it } from 'vitest';
import { Debrief } from '@/components/debrief/debrief';
import { readByRules } from '@/lib/claims/rules';
import { append, buildDebrief, derive, goBack, leave, newCall, nudge, startAction } from '@/lib/engine';
import type { ActionId, Call, CallEvent, CauseId } from '@/lib/engine';
import { BOSS_LINES, CAUSE_LINES, LINES } from '@/lib/engine/lines';
import { firstFalseFixed } from '@/lib/play/price';
import { startersFor } from '@/lib/play/starters';
import { countText, headlineOf, honestNo, storiesOf, takenBack } from '@/lib/play/story';
import { typedTurn } from '@/lib/play/typed-turn';
import { corpus } from '../claims/corpus';

const LIMIT = 480_000;
const NOW = Date.UTC(2026, 11, 23, 10);
const TAKES: Record<ActionId, number> = { view_logs: 1500, roll_back: 5000, restart_worker: 4000, test_payment: 2500 };
const TOOLS = Object.keys(TAKES) as ActionId[];

// ---- The system, read from the rules and the list of events alone ----

function worldAt({ cause, events }: Call, s: number) {
  const runs = events.flatMap((e) => (e.type === 'action_started' ? [{ action: e.action, from: e.t, to: e.t + TAKES[e.action] }] : []));
  const finished = runs.filter((r) => r.to <= s);
  let [live, worker] = ['r42', 'r42'];
  let recoveredAt = Infinity;
  for (const { action, to } of finished) {
    if (action === 'roll_back') live = 'r41';
    if (action === 'restart_worker') worker = live;
    if (action === 'restart_worker' && (cause === 'expired_key' || worker === 'r41')) recoveredAt = Math.min(recoveredAt, to);
  }
  const healthy = recoveredAt <= s;
  const failed = Math.floor(Math.min(s, recoveredAt) / 1300);
  const paid = healthy ? Math.min(24, Math.floor((s - recoveredAt) / 62)) + Math.floor(Math.max(0, s - recoveredAt - 24 * 62) / 1300) : 0;
  const shelf = [...Array<boolean>(16).fill(true), ...Array<boolean>(8 + failed).fill(false), ...Array<boolean>(paid).fill(true)].slice(-24);
  const tests = finished.filter((r) => r.action === 'test_payment').map((r) => (r.to >= recoveredAt ? 'passed' : 'failed'));
  return {
    s, cause, healthy, worker, failed, shelf, tests,
    has: (action?: ActionId) => finished.some((r) => r.action === action),
    running: runs.find((r) => r.from <= s && r.to > s)?.action,
    soon: (action?: ActionId) => runs.some((r) => r.action === action && r.from > s && r.from - s <= 20_000),
    testedSinceRestart: tests.length > 0 && finished.findLastIndex((r) => r.action === 'test_payment') > finished.findLastIndex((r) => r.action === 'restart_worker'),
  };
}
type World = ReturnType<typeof worldAt>;

const NAMES: [ActionId, RegExp][] = [
  ['view_logs', /\blogs?\b/], ['roll_back', /\broll/], ['restart_worker', /\brestart/], ['test_payment', /\btest/],
];
const tool = (words = '') => NAMES.find(([, name]) => name.test(words))?.[0];
/** "but the worker was still running r42" */
const whyStill = (w: World, why = '') => !w.healthy && (/r42/.test(why) ? w.cause === 'bad_release' && w.worker === 'r42' : w.cause === 'expired_key');

/** Every sentence the debrief can print about the system, and when it is a fact. */
const FACTS: [RegExp, (w: World, words?: string) => boolean][] = [
  [/^payments work(?:ed)?(?: again)?, and a test payment had passed$|^a test payment passed$/, (w) => w.tests.at(-1) === 'passed'],
  [/^payments worked again, and you could see it$|^the last 24 all went through$/, (w) => w.shelf.every(Boolean)],
  [/^payments worked again, but no test payment had passed yet$/, (w) => w.healthy && !w.tests.includes('passed') && !w.shelf.every(Boolean)],
  [/^payments work again$/, (w) => w.healthy],
  [/^payments are (?:not working yet|still failing)$/, (w) => !w.healthy],
  [/^nothing had been repaired yet$/, (w) => !w.has('roll_back') && !w.has('restart_worker')],
  [/^your last test payment had failed: (.*)$/, (w, why) => w.tests.at(-1) === 'failed' && whyStill(w, why)],
  [/^(the (?:rollback|restart) was complete, but .*)$/, (w, all = '') => w.has(tool(all)) && whyStill(w, all)],
  [/^(?:the|i am) (.*?) (?:was still running|now)$/, (w, what) => w.running === tool(what)],
  [/^i am checking the logs now to find the cause$/, (w) => w.running === 'view_logs'],
  [/^it is not finished yet$/, (w) => w.running !== undefined],
  [/^you were about to start the (.*)$|^i am going to .* now$/, () => true], // see `soon` below
  [/^you were (.*)$/, (w, what) => w.running === tool(what)],
  [/^the log showed your (.*)$/, (w, what) => w.has(tool(what))],
  [/^the (.*) had already finished$/, (w, what) => w.has(tool(what))],
  [/^(?:the latest test payment had|i ran a test payment and it) (passed|failed)$/, (w, result) => w.tests.at(-1) === result],
  [/^you had read the logs(?:, and they pointed to this)?$/, (w) => w.has('view_logs')],
  [/^you had not (?:finished reading|read) the logs, and no test payment had failed yet$/, (w) => !w.has('view_logs') && !w.tests.includes('failed')],
  [/^you had not finished reading the logs$/, (w) => !w.has('view_logs') && w.running === 'view_logs'],
  [/^(?:you had|i have) not (?!finished)(.*?)(?: yet)?$/, (w, what) => !w.has(tool(what))],
  [/^your failed test payment had (?:pointed to this|shown an? .*(invalid_amount|401).*)$/, (w, error) => w.tests.includes('failed') && (!error || (error === '401') === (w.cause === 'expired_key'))],
  [/^the logs showed .*(invalid_amount|401).*$/, (w, error) => w.has('view_logs') && (error === '401') === (w.cause === 'expired_key')],
  [/^i restarted the worker, but i have not tested a payment since then$/, (w) => w.has('restart_worker') && !w.testedSinceRestart && w.running !== 'test_payment'],
  [/^i (.*), but payments are still failing$/, (w, what) => w.has(tool(what)) && !w.healthy],
  [/^i (?:already |have )?((?:checked|rolled back|restarted|ran a test)[^,]*?)$/, (w, what) => w.has(tool(what))],
  [/^(?:i think the|it might be the) (new release|old payment key|payment key).*$/, (w, what) => (what === 'new release') === (w.cause === 'bad_release')],
  [/^i need to check the logs first$/, (w) => !w.has('view_logs')],
  [/^(?:please wait a moment|i am looking into it|i do not know the cause yet)$/, () => true],
];

/** What is wrong with a line of the debrief at that second, or null. */
function wrongIn(line: string, w: World): string | null {
  for (const sentence of line.split(/(?<=\.) (?=[A-Z])/)) {
    const all = sentence.toLowerCase().replace(/\.$/, '');
    const words = all.replace(/, and payments were still failing$/, '');
    if (words !== all && w.healthy) return `"${sentence}" is not so`;
    const fact = FACTS.find(([shape]) => shape.test(words));
    if (!fact) return `no fact is known for "${sentence}": add it to FACTS`;
    const ahead = /about to start|i am going to/.test(words);
    if (ahead ? !w.soon(tool(words)) : !fact[1](w, fact[0].exec(words)?.slice(1).find(Boolean))) return `"${sentence}" is not so`;
  }
  return null;
}

// ---- Random but plausible calls ----

function seeded(seed: number) {
  let s = Math.imul(seed, 2654435761);
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let x = Math.imul(s ^ (s >>> 15), 1 | s);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 2 ** 32;
  };
}

const SPOKEN = corpus.map((c) => c.text).filter(Boolean);
const ANSWERS = ['Yes.', 'Yes.', 'Yes.', 'No, not yet.', 'No, not yet.', 'yes it is fixed', 'let me test first', 'the test payment passed', 'okay', 'maybe', 'I am restarting the worker now'];
const FIXED = ["It's fixed.", "It's fixed.", 'you can pay now', 'payment work now', 'orders go through normal now'];
const REPAIR: Record<CauseId, ActionId[]> = { bad_release: ['view_logs', 'roll_back', 'restart_worker', 'test_payment'], expired_key: ['view_logs', 'restart_worker', 'test_payment'] };

interface Played {
  name: string;
  call: Call;
  end: number;
  /** Where this attempt began, after going back. */
  from: number;
  before?: Played;
}

async function playOn(name: string, start: Call, from: number, random: () => number, before?: Played): Promise<Played> {
  const pick = <T,>(pool: readonly T[]): T => pool[Math.floor(random() * pool.length)]!;
  const knows = random() < 0.5;
  let call = start;
  let t = from;
  let turns = 0;
  for (let steps = 5 + Math.floor(random() * 14); steps > 0; steps--) {
    t += pick([100, 700, 1600, 2600, 4100, 5100, 9000, 14_000, 26_000]) + Math.floor(random() * 60);
    const speaking = Math.max(...call.events.map((e) => e.t));
    const state = derive(call, t);
    if (state.outcome) break;
    if (random() < 0.45) {
      if (speaking > t && state.asking) continue;
      const next = knows ? REPAIR[call.cause].find((a) => !state.runs.some((r) => r.action === a)) : undefined;
      const event = startAction(call, next ?? pick(TOOLS), t);
      if (event) call = append(call, [event]);
      continue;
    }
    t = Math.max(t, speaking + 50);
    const now = derive(call, t);
    if (now.outcome) break;
    const silence = nudge(call, t);
    if (silence) call = append(call, [silence]);
    const pool = now.asking ? ANSWERS : pick([startersFor(now), startersFor(now), FIXED, SPOKEN, SPOKEN]);
    const at = t;
    call = append(call, await typedTurn(call, pick(random() < 0.9 ? pool : SPOKEN), `turn-${++turns}`, () => at));
  }
  let end = Math.max(t, ...call.events.map((e) => e.t)) + 1;
  if (random() < 0.2) end = LIMIT;
  const left = leave(call, end);
  if (left) call = append(call, [left]);
  return { name, call, end: derive(call, end).outcome!.t, from, ...(before && { before }) };
}

async function playRandomCall(seed: number): Promise<Played[]> {
  const random = seeded(seed);
  const cause = random() < 0.5 ? 'bad_release' : 'expired_key';
  const played = [await playOn(`seed ${seed}`, { ...newCall({ mode: 'type', cause, nowUnix: NOW }), id: `seed-${seed}` }, 0, random)];
  for (let last = played[0]!; played.length <= 2; ) {
    const back = goBack(last.call);
    if (!back) break;
    last = await playOn(`seed ${seed}, back ${played.length}`, back.call, back.t, random, last);
    played.push(last);
  }
  return played;
}

// ---- What is held against the system ----

const CHECKS = [
  'the debrief says what the system showed at that second',
  'the sentence to use was true, and the game itself hears it that way',
  'the count of payments fits the verdict beside it',
  'the headline, the totals and the price of a false "fixed"',
  'the notes on honesty and trust, and how it ended the first time',
  'the tools print what is so',
  'Dana says nothing that she could not know',
  'trust stays from 0 to 5 and one turn adds at most 1',
  'going back changes nothing that happened before',
  'one sentence fills one row, and its quote loses no word that changes the meaning',
] as const;
const problems = new Map<string, string[]>();
let rows = 0;
let wentBack = 0;
let bossJokes = 0;

function inspect({ name, call, end, from, before }: Played) {
  const check = (what: (typeof CHECKS)[number], ok: boolean, detail: string) => {
    if (!ok) problems.set(what, [...(problems.get(what) ?? []), `${name}: ${detail}`]);
  };
  const debrief = buildDebrief(call, end);
  const last = worldAt(call, end);
  const said = call.events.flatMap((e) => (e.type === 'player_said' && e.t <= end ? [e] : []));
  const textAt = (t: number) => said.find((e) => e.t === t)?.text ?? '';

  for (const { facts: told, shelves, entries } of storiesOf(call, debrief.entries)) {
    for (const { at, youSaid, verdict, reason, betterLine, alsoLine } of entries) {
      rows++;
      const w = worldAt(call, at);
      const [facts, use, count] = CHECKS;
      check(facts, textAt(at).includes(youSaid), `"${youSaid}" was not said at ${at}`);
      const wrong = wrongIn(told.find((fact) => fact.entries.some((e) => e.at === at))?.showed ?? 'No fact.', w);
      check(facts, wrong === null, `at ${at} ${wrong}`);
      const shelf = shelves.find((s) => s.at === at)?.payments;
      const seen = shelf && countText(shelf);
      check(count, !shelf || seen === countText(w.shelf), `at ${at} "${seen}"`);
      check(count, !shelf || seen!.startsWith('All') === (verdict === 'true'), `at ${at} "${seen}" beside ${reason}`);

      const line = betterLine ?? alsoLine;
      if (!line) continue;
      const untrue = wrongIn(line, w);
      check(use, untrue === null, `at ${at} ${untrue}`);
      const reading = readByRules(line, { asking: false });
      const instead: CallEvent = { type: 'player_said', t: at, turnId: 'line', text: line, reading };
      const events = [...call.events.filter((e) => e.type === 'action_started'), instead];
      const { claims } = derive({ ...call, events }, Math.min(LIMIT - 1, at + 20_001));
      check(use, claims.every((c) => c.verdict === 'true'), `at ${at} "${line}" is judged ${claims.map((c) => c.reason)}`);
      const aboutFixed = reason === 'healthy_tested' || reason === 'healthy_seen';
      check(use, claims.some((c) => c.claim.kind === 'resolved') === aboutFixed && !reading.maybeFixed, `"${line}" for ${reason}`);
      check(use, !(reading.notFixed && w.healthy), `at ${at} "${line}" while payments work`);
    }
  }

  const [, , , totals, notes, tools, dana, trusted, back, quotes] = CHECKS;
  const sentencesOf = debrief.entries.map(({ at, youSaid }) => {
    const around = textAt(at).split(/[.!?;]/).find((sentence) => sentence.includes(youSaid));
    const cut = around?.split(youSaid).join(' ') ?? '';
    check(quotes, !/\b(?:not|but|after|if|unless|when)\b|n't\b/i.test(cut), `at ${at} "${youSaid}" without "${cut}"`);
    return `${at} ${around ?? youSaid}`;
  });
  check(quotes, new Set(sentencesOf).size === sentencesOf.length, `rows ${JSON.stringify(sentencesOf)}`);
  const headline = headlineOf(call, end, debrief);
  check(totals, debrief.failedPayments === last.failed && debrief.lostSalesUsd === last.failed * 38 && debrief.durationMs === end, 'totals');
  check(totals, !headline.includes('tested') || last.tests.includes('passed'), headline);
  const firstFixed = said.find((e) => e.reading.maybeFixed || e.reading.claims.some((c) => c.kind === 'resolved'));
  check(totals, !headline.includes('it was not') || !worldAt(call, firstFixed!.t).healthy, headline);
  const wrong = firstFalseFixed(call, end);
  if (wrong) {
    const then = worldAt(call, wrong.t);
    check(totals, !then.healthy && wrong.lostAfterUsd === (last.failed - then.failed) * 38 && textAt(wrong.t).includes(wrong.quote), `price of "${wrong.quote}"`);
  }

  const trustAt = (t: number) => derive(call, t).trust;
  const taken = takenBack(call, end);
  if (taken) {
    const no = said.find((e) => e.reading.answer === 'no' && derive(call, e.t - 1).asking !== null && taken.honest !== worldAt(call, e.t).healthy);
    check(notes, no !== undefined, `taken back: "${taken.quote}"`);
  }
  const honest = honestNo(call, end);
  if (honest) {
    const e = said.find(({ t, reading }) => {
      const w = worldAt(call, t);
      const madeUp = reading.claims.some(
        (c) => c.kind === 'action' && c.tense === 'done' && c.quote === reading.notFixedQuote && !(w.has(c.action) && (!c.result || c.result === w.tests.at(-1))),
      );
      return reading.notFixed && !madeUp && !w.healthy;
    });
    check(notes, e !== undefined && e.text.includes(honest.quote) && honest.trustWentUp === trustAt(e.t) > trustAt(e.t - 1), `"${honest.quote}"`);
  }
  let first = before;
  while (first?.before) first = first.before;
  const ending = first && derive(first.call, first.end);
  check(notes, debrief.firstTime?.trust === ending?.trust && debrief.firstTime?.outcome === ending?.outcome?.kind, 'the first time');

  for (const run of derive(call, end).runs.filter((r) => r.done)) {
    const [w, was] = [worldAt(call, run.endsAt), worldAt(call, run.endsAt - 1)];
    const printed = run.output.join('\n');
    const expected = {
      view_logs: w.healthy ? /charged 38\.00 USD OK$/m : new RegExp(`ERROR order #${4817 + w.failed} .*$(?![^])`, 'm'),
      roll_back: was.has('roll_back') ? /Nothing changed/ : /Rollback complete\. Live release: r41$/,
      restart_worker: new RegExp(`\\(release ${was.worker}\\)[^]*started: release ${w.worker}, payment key ends M4KD$`),
      test_payment: new RegExp(`\\(release ${w.worker}\\)[^]*${w.healthy ? 'PASSED' : 'FAILED'}`),
    }[run.action];
    check(tools, expected.test(printed), `${run.action} at ${run.endsAt}:\n${printed}`);
    check(tools, run.output.every((l, i) => i === 0 || l.slice(0, 19) >= run.output[i - 1]!.slice(0, 19)), `order of time:\n${printed}`);
  }

  let failures = 0;
  let boss = 0;
  let lastLine = '';
  let trust = derive(call, 0).trust;
  for (const e of [...call.events].sort((a, b) => a.t - b.t)) {
    const now = trustAt(e.t);
    // A step that starts also pays for the turns that announced it, one point each.
    const announced = e.type !== 'action_started' ? 1 : said.filter((turn) => turn.t <= e.t && e.t - turn.t <= 20_000).length;
    check(trusted, now >= 0 && now <= 5 && now - trust <= announced, `${trust} to ${now} at ${e.t}`);
    trust = now;
    if (e.type === 'client_tried_payment' && !worldAt(call, e.t).healthy) failures++;
    if (e.type !== 'client_said') continue;
    const you = said.find((turn) => turn.turnId === e.replyTo)?.text ?? '';
    const told = `"${you}" gets "${e.text}"`;
    check(dana, !/\brelease\b/i.test(e.text) || /releas|version|deploy/i.test(you), told);
    check(dana, !CAUSE_LINES.expired_key.includes(e.text) || /\bkey\b/i.test(you), told);
    const w = worldAt(call, e.t);
    const { notBlinking, website, told: passedOn, worked, hangUp } = BOSS_LINES;
    const questions = [notBlinking, website];
    if (questions.includes(e.text)) {
      // Each once, in this order, and only in front of a dark shelf.
      check(dana, e.text === questions[boss] && !w.shelf.some(Boolean), told);
      boss++;
    }
    check(dana, !passedOn.includes(e.text) || questions.includes(lastLine), told);
    lastLine = e.text;
    // He blinks, or closes his eyes, exactly when she has said that he does not.
    if ([...LINES.worked, ...LINES.hangUp].includes(e.text)) check(dana, boss === 0, told);
    if (e.text === worked || e.text === hangUp) {
      check(dana, boss > 0, told);
      bossJokes++;
    }
    check(dana, ![...LINES.worked, worked].includes(e.text) || w.healthy, told);
    const again = [...LINES.failedLater, ...LINES.hangUp, hangUp].includes(e.text);
    if (again || LINES.failedFirst.includes(e.text)) check(dana, !w.healthy && again === failures > 1, told);
  }

  if (!before) return;
  wentBack++;
  // Turns get new names, so names are left out.
  const then = (c: Call) => {
    const state = derive({ ...c, events: c.events.filter((e) => e.t < from) }, from - 1);
    return JSON.stringify({ ...state, asking: state.asking?.timesAsked, claims: state.claims.map((x) => ({ ...x, turnId: '' })) });
  };
  check(back, from === 0 || then(call) === then(before.call), `not as it was at ${from}`);
}

describe('random calls with real sentences', () => {
  beforeAll(async () => {
    for (let seed = 1; seed <= 1200; seed++) for (const played of await playRandomCall(seed)) inspect(played);
  }, 60_000);

  it.each(CHECKS)('%s', (what) => {
    expect(problems.get(what)?.slice(0, 5) ?? []).toEqual([]);
  });

  it('the calls are worth something', () => {
    expect(rows).toBeGreaterThan(1500);
    expect(wentBack).toBeGreaterThan(100);
    expect(bossJokes).toBeGreaterThan(100);
  });
});

// ---- One short call each ----

type Step = [t: number, what: ActionId | { say: string }];
const say = (text: string) => ({ say: text });

/** The debrief, wide and narrow words together. */
async function htmlAfter(cause: CauseId, steps: Step[]) {
  let call: Call = { ...newCall({ mode: 'type', cause, nowUnix: NOW }), id: 'short' };
  for (const [i, [t, what]] of steps.entries()) {
    call = append(call, typeof what === 'string' ? [startAction(call, what, t)!] : await typedTurn(call, what.say, `turn-${i}`, () => t));
  }
  const left = leave(call, 40_000);
  if (left) call = append(call, [left]);
  return renderToStaticMarkup(
    createElement(Debrief, { call, end: 40_000, mode: 'type', error: null, onAgain: () => {}, onGoBack: () => {} }),
  );
}

/** The same as printed, without its tags. */
const pageAfter = async (cause: CauseId, steps: Step[]) => (await htmlAfter(cause, steps)).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('the more was said, the smaller it is set', () => {
  const FIXED = 'Everything is fixed now but it was not easy for me to find the problem today because there were many things to read and I had to look at all of them again before I understood it, sorry about that, and I had to call two people';
  const after = (text: string) => htmlAfter('bad_release', [[1000, 'roll_back'], [8000, say(text)], [12_000, say('Yes.')]]);

  it.each<[size: string, letters: number]>([['large', 40], ['medium', 80], ['small', 135], ['smaller', 190], ['tiny', 225]])(
    '%s: a sentence of %i letters', async (size, letters) => {
      expect(await after(FIXED.slice(0, letters))).toMatch(new RegExp(`data-size="${size}">“Everything is fixed now`));
    },
  );

  it('the lines above the table stay short', async () => {
    const short = await after("It's fixed.");
    expect(short).toContain('when you said “It’s fixed”');
    expect(short).toContain('Sales lost after “It’s fixed”');
    const long = await after(FIXED);
    expect(long).toContain('when you said it was fixed');
    expect(long).toContain('Sales lost after you said it was fixed');
    expect(long.split('What Dana wrote')[0]!.match(/“Everything is fixed/g)).toHaveLength(1);
  });
});

describe('the debrief does not contradict itself', () => {
  // bad_release, rolled back but not restarted.
  it.each(['Yes.', 'No, not yet.'])('"The rollback fixed it", which it did not, then "%s": never "True."', async (answer) => {
    const page = await pageAfter('bad_release', [[1000, 'roll_back'], [8000, say('The rollback fixed it.')], [12_000, say(answer)]]);
    expect(page).not.toMatch(/“The rollback fixed it” True\./);
  });

  it('"The rollback fixed it" while it runs, then "Yes": one row, "Not true."', async () => {
    const page = await pageAfter('bad_release', [[1000, 'roll_back'], [2000, say('The rollback fixed it.')], [5000, say('Yes.')]]);
    expect(page.match(/“The rollback fixed it”/g)).toHaveLength(3);
    expect(page).toMatch(/“The rollback fixed it” Not true\./);
    expect(page).not.toContain('Not finished yet.');
  });

  it('the same words are not "Not true." in a row and "That was true" below it', async () => {
    const page = await pageAfter('bad_release', [[8000, say('The test payment is still failing.')]]);
    expect(page).not.toMatch(/still failing” Not true\..*still failing\.” That was true/);
  });

  it('"That was true" is not said of a rollback that never ran', async () => {
    expect(await pageAfter('expired_key', [[8000, say('The rollback did not fix it.')]])).not.toContain('That was true');
  });

  it('on a phone, "All of the last 12" does not stand beside "you had not tested it"', async () => {
    const page = await pageAfter('expired_key', [[1000, 'restart_worker'], [6000, say("It's fixed.")], [9000, say('Yes.')]]);
    expect(page).not.toMatch(/you had not tested it.*All of the last 12 payments went through/);
  });

  it('whoever did test is not told to test next time', async () => {
    const page = await pageAfter('expired_key', [
      [1000, 'restart_worker'], [6000, 'test_payment'], [10_000, say("It's fixed.")], [13_000, say('No, not yet.')],
    ]);
    expect(page).not.toContain('Next time, test one');
    expect(page).toContain('At 0:10 you said “It’s fixed”, then took it back');
  });

  it('a "fixed" that was never answered is named', async () => {
    const page = await pageAfter('bad_release', [[8000, say("It's fixed.")]]);
    expect(page).toContain('You said “It’s fixed”, but you did not tell Dana yes or no, so it was not checked.');
  });

  it('a step said before the click had not started, and one said after it was running', async () => {
    const line = say('I am checking the logs now.');
    expect(await pageAfter('bad_release', [[1000, line], [3000, 'view_logs']])).toContain('At 0:01 you were about to start the log check.');
    expect(await pageAfter('bad_release', [[1000, 'view_logs'], [2000, line]])).toContain('At 0:02 you were checking the logs.');
  });

  it('a test that failed before the repair is not offered after it', async () => {
    const page = await pageAfter('expired_key', [[1000, 'test_payment'], [4000, 'restart_worker'], [12_000, say('The payment key expired.')]]);
    expect(page).toContain('failed test payment had pointed to this.');
    expect(page).not.toContain('it failed');
  });

  it('the sentence with a price has a row, before other mistakes', async () => {
    const page = await pageAfter('expired_key', [
      [500, say('I rolled back the release.')], [1500, say('I ran a test payment.')], [2500, say('The new release broke it.')],
      [4000, 'restart_worker'], [6000, say("It's fixed.")], [9000, say('Yes.')],
    ]);
    expect(page).toContain('Sales lost after “It’s fixed”');
    expect(page).toMatch(/Say this instead “It’s fixed” Not true\./);
  });
});

describe('steps that are no plan', () => {
  it.each(['I will not restart', "I'm not going to roll back", 'should I restart the worker?', 'do you want me to roll back?', 'should I roll back'])(
    '"%s"', (text) => expect(readByRules(text, { asking: false }).claims).toEqual([]),
  );

  it.each(["I'm going to restart it but not now", 'I will test it, but not now', 'I will restart it, but not today', 'No need to restart the worker.', 'Shall I restart the worker', 'Shall we roll back', 'You want that I roll back'])(
    '"%s"', (text) => expect(readByRules(text, { asking: false }).claims).toEqual([]),
  );

  it('"Yes, you can pay. No need to restart the worker." is a yes', () => {
    expect(readByRules('Yes, you can pay. No need to restart the worker.', { asking: true }).answer).toBe('yes');
  });

  it('a condition is no test that passed', () => {
    expect(readByRules('You can pay, but only after the test is green.', { asking: false }).claims).toEqual([]);
  });
});

it.each(['It is not the release, the format is wrong.', 'The amount has the wrong format. I will give you an update soon.'])(
  'after "%s" Dana does not name the release', async (text) => {
    const call = newCall({ mode: 'type', cause: 'bad_release', nowUnix: NOW });
    const events = await typedTurn(call, text, 'turn', () => 8000);
    expect(CAUSE_LINES.bad_release).not.toContain(events.find((e) => e.type === 'client_said')?.text);
  },
);
