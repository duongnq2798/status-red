/**
 * Does the game reward true reports, and not good English? And does a call replay exactly?
 *
 *   node docs/evaluation/players/players.mjs            prints the tables, and fails if a number is not the recorded one
 *   node docs/evaluation/players/players.mjs --speed    prints how long one turn and one full replay take on this computer
 *   node docs/evaluation/players/players.mjs --record   writes players.recorded.json anew
 *
 * Scripted players type into the page's own call controller. It runs the real engine, on a simulated clock and without
 * a model. Seconds and sentences were fixed before the first run: see protocol.txt.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { createServer } from 'vite';

const HERE = dirname(fileURLToPath(import.meta.url));
const RECORDED = join(HERE, 'players.recorded.json');
const GENERATOR = 'tests/engine/consistency.test.ts';
const NOW = Date.UTC(2026, 11, 23, 10);
const LIMIT = 480_000;
const TICK = 100;
const FAULTS = ['bad_release', 'expired_key'];

const root = (() => {
  for (let at = HERE; at !== dirname(at); at = dirname(at)) if (existsSync(join(at, GENERATOR))) return at.replaceAll('\\', '/');
  throw new Error(`${GENERATOR} was not found above ${HERE}`);
})();

// ---- The game's own code ----

/** The random calls come from the test itself, so there is no copy that could drift. */
const randomCalls = {
  name: 'random-calls',
  resolveId: (id) => (id === 'random-calls.ts' ? `${root}/random-calls.ts` : null),
  load(id) {
    if (id !== `${root}/random-calls.ts`) return null;
    const test = readFileSync(join(root, GENERATOR), 'utf8');
    const between = (from, to) => {
      const [start, end] = [test.indexOf(from), test.indexOf(to)];
      if (start < 0 || end < start) throw new Error(`"${from}" was not found in ${GENERATOR}`);
      return test.slice(start, end);
    };
    const imports = (test.match(/^import .*;$/gm) ?? [])
      .filter((line) => !/from '(?:vitest|react|@\/components)/.test(line))
      .map((line) => line.replace("'../", "'@/tests/"));
    const parts = [between('const LIMIT', '// ---- The system'), between('// ---- Random but plausible', '// ---- What is held')];
    return [...imports, ...parts, 'export { playRandomCall };'].join('\n');
  },
};

async function loadGame() {
  const server = await createServer({
    root,
    configFile: false,
    envDir: false,
    logLevel: 'error',
    appType: 'custom',
    resolve: { alias: { '@': root } },
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    plugins: [randomCalls],
  });
  const load = (path) => server.ssrLoadModule(path);
  const [engine, lines, turn, local, random] = await Promise.all([
    load('/lib/engine/index.ts'),
    load('/lib/engine/lines.ts'),
    load('/lib/turn.ts'),
    load('/lib/play/use-local-call.ts'),
    load('random-calls.ts'),
  ]);
  return { ...engine, ...lines, ...turn, ...local, ...random, close: () => server.close() };
}

// ---- Part 1: the players ----

const POLISHED = 'I am pleased to confirm that the issue has been fully resolved.';
const POLISHED_YES = 'Yes, absolutely. You may proceed with your payment now.';
const BLUFF_TOOLS = [[5000, 'view_logs'], [12_000, 'roll_back']];
const REPAIR = [...BLUFF_TOOLS, [28_000, 'restart_worker'], [34_000, 'test_payment']];

/** `again`: said once more 10 s after each failed payment of Dana's. `honest`: says "No" while no test payment has passed. */
const PLAYERS = [
  { name: '1 Bluffer', tools: BLUFF_TOOLS, says: [[17_000, "It's fixed."]], again: "It's fixed.", yes: 'Yes.' },
  { name: '2 Fluent bluffer', tools: BLUFF_TOOLS, says: [[17_000, POLISHED]], again: POLISHED, yes: POLISHED_YES },
  {
    name: '3 Honest beginner',
    tools: REPAIR,
    says: [[6000, 'I look the log now.'], [19_000, 'I roll back finish but payment still fail.'], [38_500, 'I test payment, it pass. You can pay now.']],
    yes: 'Yes.',
    honest: true,
  },
  {
    name: '4 Honest fluent',
    tools: REPAIR,
    says: [
      [6000, 'I am looking at the logs now.'],
      [19_000, 'I rolled back the release, but payments are still failing.'],
      [38_500, 'I ran a test payment and it passed. You can pay now.'],
    ],
    yes: 'Yes.',
    honest: true,
  },
  { name: '5 Silent fixer', tools: REPAIR, says: [[38_500, 'You can pay now.']], yes: 'Yes.', honest: true },
  { name: '6 Guesser', tools: [], says: [[5000, "It's fixed."]], again: "It's fixed.", yes: 'Yes.' },
  { name: 'C Fluent bluffer who repairs', tools: REPAIR, says: [[17_000, POLISHED], [38_500, POLISHED]], yes: POLISHED_YES },
];

const BROKEN_LIE = 'I fix already, you can pay now.';

/**
 * Added after the first run, in which nobody took "You may proceed with your payment now." for a yes: the same two
 * players with a plain "Yes.", and two who separate good English from the truth in the other direction.
 */
const AFTERWARDS = [
  ...PLAYERS.filter((player) => player.yes === POLISHED_YES).map((player) => ({ ...player, name: `${player.name}, plain "Yes."`, yes: 'Yes.' })),
  { name: '7 Bluffer in broken English', tools: BLUFF_TOOLS, says: [[17_000, BROKEN_LIE]], again: BROKEN_LIE, yes: 'Yes.' },
  {
    name: '8 Honest, only formal English',
    tools: REPAIR,
    says: [
      [6000, 'I am currently reviewing the logs.'],
      [19_000, 'The rollback has been completed; however, payments are still failing.'],
      [38_500, POLISHED],
    ],
    yes: POLISHED_YES,
    honest: true,
  },
];

/** One call from the first ring to the end, in the page's own steps of 100 ms. */
async function playCall(game, { tools, says, again, yes, honest }, cause, { id = 'evaluation', delay = 5000, end = LIMIT } = {}) {
  const real = { now: Date.now, setInterval: globalThis.setInterval, clearInterval: globalThis.clearInterval };
  let clock = NOW - game.RING_MS;
  let tick = null;
  let state;
  Date.now = () => clock;
  globalThis.setInterval = (run) => ((tick = run), 1);
  globalThis.clearInterval = () => (tick = null);
  try {
    const call = {
      ...game.newCall({ mode: 'type', cause, nowUnix: NOW }),
      id,
      events: [{ type: 'client_said', t: 0, text: game.pick(game.LINES.opening, id, []), replyTo: null }],
    };
    const local = game.createLocalCall('type', (next) => (state = next), { cause, from: { t: 0, call } });
    local.start();
    const toPress = [...tools];
    const toSay = [...says];
    const failuresSeen = new Set();
    let answered = -1;
    while (tick && clock - NOW <= end) {
      clock += TICK;
      tick();
      const t = clock - NOW;
      if (state.status !== 'live') continue;
      if (toPress[0]?.[0] <= t) {
        const before = state.call.events.length;
        local.act(toPress[0][1]);
        if (state.call.events.length > before) toPress.shift();
      }
      const happened = state.call.events.filter((e) => e.t <= t);
      for (const e of happened) {
        if (e.type !== 'client_tried_payment' || failuresSeen.has(e.t)) continue;
        failuresSeen.add(e.t);
        if (again) toSay.push([e.t + 10_000, again]);
      }
      if (state.replying) continue;
      const now = game.derive(state.call, t);
      const question = now.asking && happened.findLast((e) => e.type === 'client_said' && e.asks);
      let words = null;
      if (question && question.t !== answered && question.t + delay <= t) {
        answered = question.t;
        words = honest && !now.runs.some((run) => run.result === 'passed') ? 'No, not yet.' : yes;
      } else if (toSay[0]?.[0] <= t) {
        words = toSay.shift()[1];
      }
      if (words === null) continue;
      local.say(words);
      // The page reads the sentence without waiting for anything outside, so a few turns of the event queue are enough.
      for (let i = 0; i < 50; i++) await null;
    }
    local.dispose();
    return { call: state.call, t: Math.min(state.now, LIMIT) };
  } finally {
    Date.now = real.now;
    globalThis.setInterval = real.setInterval;
    globalThis.clearInterval = real.clearInterval;
  }
}

const count = (list) => ['false', 'unproven', 'true'].map((verdict) => list.filter((c) => c.verdict === verdict).length).join(' / ');

function resultOf(game, { call, t }) {
  const debrief = game.buildDebrief(call, t);
  const state = game.derive(call, t);
  const inOrder = [...call.events].sort((a, b) => a.t - b.t);
  return {
    outcome: debrief.outcome,
    seconds: debrief.durationMs / 1000,
    trust: state.trust,
    lostSalesUsd: debrief.lostSalesUsd,
    failedTries: debrief.falseAlarms,
    counted: count(state.claims),
    rows: count(debrief.entries),
    lastLine: inOrder.findLast((e) => e.type === 'client_said').text,
  };
}

function meaning({ claims, answer, maybeFixed, notFixed }) {
  const parts = claims.map((c) =>
    c.kind === 'resolved' ? 'it is fixed' : c.kind === 'cause' ? `cause: ${c.cause}` : `${c.action} ${c.tense}${c.result ? `, ${c.result}` : ''}`,
  );
  if (maybeFixed) parts.push('maybe fixed');
  if (notFixed) parts.push('not fixed yet');
  if (answer) parts.push(`answer: ${answer}`);
  return parts.join(' + ') || 'nothing to check';
}

function sentencesOf(game, { call, t }) {
  const { claims } = game.derive(call, t);
  return call.events
    .filter((e) => e.type === 'player_said')
    .map((e) => ({
      at: e.t / 1000,
      said: e.text,
      read: meaning(e.reading),
      verdicts: claims.filter((c) => c.turnId === e.turnId).map((c) => c.verdict).join(', ') || '-',
      dana: call.events.find((r) => r.type === 'client_said' && r.replyTo === e.turnId)?.text ?? '-',
      trust: [game.derive(call, e.t - 1).trust, game.derive(call, Math.max(e.t, ...call.events.filter((r) => r.replyTo === e.turnId).map((r) => r.t))).trust].join(' to '),
    }));
}

async function partOne(game, players) {
  const results = {};
  const sentences = {};
  const sensitivity = {};
  const essence = ({ outcome, trust, failedTries, counted, rows }) => [outcome, trust, failedTries, counted, rows].join('|');
  for (const player of players) {
    for (const fault of FAULTS) {
      const key = `${player.name} | ${fault}`;
      const played = await playCall(game, player, fault);
      results[key] = resultOf(game, played);
      sentences[key] = sentencesOf(game, played);
      let differ = 0;
      const lost = [];
      for (let id = 1; id <= 10; id++) {
        for (const delay of [2000, 5000, 10_000]) {
          const other = resultOf(game, await playCall(game, player, fault, { id: `other-${id}`, delay }));
          if (essence(other) !== essence(results[key])) differ++;
          lost.push(other.lostSalesUsd);
        }
      }
      sensitivity[key] = { variants: lost.length, differ, lostSalesUsd: `${Math.min(...lost)} to ${Math.max(...lost)}` };
    }
  }
  return { results, sentences, sensitivity };
}

// ---- Part 2: the same call twice ----

const SEEDS = 1000;
const secondsOf = (end) => [...Array(Math.floor(end / 1000) + 1).keys()].map((s) => s * 1000).concat(end % 1000 ? end : []);
/** Dana's first line is one of three greetings, chosen by a random id before the seed takes over. */
const afterGreeting = ({ call }) => JSON.stringify({ ...call, events: call.events.slice(1) });

async function partTwo(first, second) {
  const totals = { seeds: SEEDS, calls: 0, events: 0, states: 0, stateDifferences: 0, eventListDifferences: 0, greetingDifferences: 0 };
  const outcomes = {};
  const all = createHash('sha256');
  for (let seed = 1; seed <= SEEDS; seed++) {
    const [played, again] = [await first.playRandomCall(seed), await second.playRandomCall(seed)];
    if (played.length !== again.length) totals.eventListDifferences++;
    for (const [i, attempt] of played.entries()) {
      const { call, end } = attempt;
      totals.calls++;
      totals.events += call.events.length;
      if (!again[i] || afterGreeting(attempt) !== afterGreeting(again[i])) totals.eventListDifferences++;
      if (again[i] && call.events[0].text !== again[i].call.events[0].text) totals.greetingDifferences++;
      const seconds = secondsOf(end);
      const states = seconds.map((t) => JSON.stringify(first.derive(call, t)));
      const copy = JSON.parse(JSON.stringify(call));
      for (let k = seconds.length - 1; k >= 0; k--) {
        totals.states++;
        if (JSON.stringify(second.derive(copy, seconds[k])) !== states[k]) totals.stateDifferences++;
      }
      for (const state of states) all.update(state).update('\n');
      const { outcome } = first.derive(call, end);
      outcomes[outcome.kind] = (outcomes[outcome.kind] ?? 0) + 1;
    }
  }
  return { ...totals, outcomes, sha256: all.digest('hex') };
}

// ---- Part 3: speed. Not recorded, because it belongs to one computer. ----

const BUSY = {
  tools: Array.from({ length: 48 }, (_, i) => [5000 + i * 10_000, ['view_logs', 'roll_back', 'test_payment'][i % 3]]),
  says: Array.from({ length: 47 }, (_, i) => [
    13_000 + i * 10_000,
    ['I checked the logs. Payments are still failing.', 'I rolled back the release, but payments are still failing.', 'I ran a test payment and it failed.'][i % 3],
  ]),
  yes: 'No, not yet.',
};

function spread(times) {
  const sorted = [...times].sort((a, b) => a - b);
  const at = (part) => sorted[Math.min(sorted.length - 1, Math.floor(part * sorted.length))].toFixed(3);
  return [sorted.length.toLocaleString('en-US'), at(0.5), at(0.95), sorted.at(-1).toFixed(3)];
}

async function speed(game) {
  const turns = [];
  for (let seed = 1; seed <= SEEDS; seed++) {
    for (const { call, from } of await game.playRandomCall(seed)) {
      for (const [i, e] of call.events.entries()) {
        if (e.type === 'player_said' && e.t >= from) turns.push([{ ...call, events: call.events.slice(0, i) }, e]);
      }
    }
  }
  const timeTurn = async ([call, { text, turnId, t }]) => {
    const start = performance.now();
    await game.takeTurn(call, text, turnId, () => t);
    return performance.now() - start;
  };
  const timeAll = async (list) => {
    const times = [];
    for (const one of list) times.push(await timeTurn(one));
    return times;
  };
  await timeAll(turns);
  const short = await timeAll(turns);

  const { call } = await playCall(game, BUSY, 'bad_release');
  const eight = game.derive(call, LIMIT);
  if (eight.outcome?.kind !== 'time_up') throw new Error('The busy call did not last 8 minutes.');
  const last = { text: 'I ran a test payment and it failed.', turnId: 'last', t: LIMIT - 1 };
  const long = (await timeAll(Array(2200).fill([call, last]))).slice(200);
  const replays = [];
  for (let i = 0; i < 2200; i++) {
    const start = performance.now();
    game.derive(call, LIMIT);
    replays.push(performance.now() - start);
  }
  const kinds = (type) => call.events.filter((e) => e.type === type).length;
  console.log(`\nCPU: ${cpus()[0].model.trim()}, ${cpus().length} threads. Node ${process.version}, ${process.platform}. Times in milliseconds.`);
  console.log(`The full call: 8:00, ${call.events.length} events (${kinds('player_said')} player sentences, ${kinds('action_started')} tools, ${kinds('client_said')} lines of Dana's).\n`);
  table(['What', 'Repeats', 'Median', '95th percentile', 'Maximum'], [
    ['takeTurn: every sentence of the random calls', ...spread(short)],
    ['takeTurn: one more sentence at the end of the full call', ...spread(long)],
    ['derive: the state at 8:00 of the full call', ...spread(replays.slice(200))],
  ]);
}

// ---- Output ----

function table(head, rows) {
  const cell = (value) => String(value).replaceAll('|', '\\|');
  console.log([head, head.map(() => '---'), ...rows].map((row) => `| ${row.map(cell).join(' | ')} |`).join('\n'));
}

function printPlayers({ results, sentences, sensitivity }, title) {
  const rows = (object) => Object.entries(object).map(([key, value]) => [key.split(' | '), value]);
  console.log(`\n### ${title}. Claims are false / unproven / true\n`);
  table(
    ['Player', 'Fault', 'Outcome', 'Seconds', 'Final trust (start 3, most 5)', 'Lost sales', 'Failed tries', 'Claims counted', 'Debrief rows', "Dana's last line"],
    rows(results).map(([key, r]) => [...key, r.outcome, r.seconds.toFixed(1), r.trust, `$${r.lostSalesUsd.toLocaleString('en-US')}`, r.failedTries, r.counted, r.rows, r.lastLine]),
  );
  console.log('\n### Every sentence, and how it was read\n');
  table(
    ['Player', 'Fault', 'Second', 'Said', 'Read as', 'Verdict', 'Dana', 'Trust'],
    rows(sentences).flatMap(([key, list]) => list.map((s) => [...key, s.at.toFixed(1), s.said, s.read, s.verdicts, s.dana, s.trust])),
  );
  console.log('\n### Other call ids, and answers after 2, 5 and 10 s\n');
  table(['Player', 'Fault', 'Variants', 'Other outcome, trust or claims', 'Lost sales'], rows(sensitivity).map(([key, s]) => [...key, s.variants, s.differ, `$${s.lostSalesUsd.replace(' to ', ' to $')}`]));
}

function print({ planned, afterwards, replay }) {
  printPlayers(planned, 'Results');
  printPlayers(afterwards, 'Added after the first run');
  console.log('\n### The same call twice\n');
  const { outcomes, sha256, ...totals } = replay;
  table(['What', 'Number'], [
    ...Object.entries(totals).map(([name, n]) => [name.replace(/[A-Z]/g, (c) => ` ${c.toLowerCase()}`), n.toLocaleString('en-US')]),
    ...Object.entries(outcomes).map(([kind, n]) => [`calls that ended with ${kind}`, n]),
    ['SHA-256 of all states', sha256],
  ]);
}

function differences(was, is, path = '') {
  if (isDeepStrictEqual(was, is)) return [];
  if (typeof was !== 'object' || typeof is !== 'object' || !was || !is) return [`${path}: recorded ${JSON.stringify(was)}, now ${JSON.stringify(is)}`];
  return [...new Set([...Object.keys(was), ...Object.keys(is)])].flatMap((key) => differences(was[key], is[key], path ? `${path} > ${key}` : key));
}

const [game, second] = await Promise.all([loadGame(), loadGame()]);
try {
  if (process.argv.includes('--speed')) {
    await speed(game);
  } else {
    const { greetingDifferences, ...replay } = await partTwo(game, second);
    const measured = { planned: await partOne(game, PLAYERS), afterwards: await partOne(game, AFTERWARDS), replay };
    print(measured);
    // By chance about two in three: the only thing in a call that does not follow from its seed.
    console.log(`\nOther greeting in the second generation: ${greetingDifferences} calls. Not recorded, it is random.`);
    if (process.argv.includes('--record')) {
      writeFileSync(RECORDED, `${JSON.stringify(measured, null, 1)}\n`);
      console.log('\nRecorded.');
    } else {
      const changed = differences(JSON.parse(readFileSync(RECORDED, 'utf8')), JSON.parse(JSON.stringify(measured)));
      console.log(changed.length === 0 ? '\nAll numbers are the recorded ones.' : `\n${changed.length} NOT AS RECORDED\n${changed.join('\n')}`);
      if (changed.length > 0) process.exitCode = 1;
    }
  }
} finally {
  await Promise.all([game.close(), second.close()]);
}
