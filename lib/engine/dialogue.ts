/** Dialogue policy: what happens after the player says something. */
import { MAX_NUDGES, QUIET_TURNS_AFTER_NO, SILENCE_MS, TIME_LIMIT_MS } from './constants';
import { asksToRepeat, soundsEnglish } from './english';
import { ACTION_LINES, BOSS_LINES, CAUSE_LINES, CAUSE_NOTED, LINES, TOPIC_LINES, pick } from './lines';
import { simulate, type Simulation } from './simulate';
import type { Call, CallEvent, CallState, CauseId, Claim, Reading, TurnAi } from './types';

type Turn = { turnId: string; text: string; saidAt: number; reading: Reading };

/** "The amount has the wrong format" blames the release without naming it, and then she must not name it either. */
const NAMES_CAUSE: Record<CauseId, RegExp> = {
  // Not "a quick update for you" or "I keep you updated".
  bad_release: /\b(?:releas|version|deploy)|(?<!\b(?:quick|short|status|small|have an|is an|you) )\bupdat(?!\w*(?: \w+)? you\b)/i,
  expired_key: /\bkeys?\b.*\bexpir|\bexpir\w*\b.*\bkeys?\b/is,
};

const failedTest = (all: Claim[]) => all.some((c) => c.kind === 'action' && c.tense === 'done' && c.result === 'failed');

/** The line that repeats back what the player reported. */
function echo(all: Claim[]): string[] | null {
  if (failedTest(all)) return LINES.testFailed;
  const cause = all.find((c) => c.kind === 'cause');
  if (cause) return NAMES_CAUSE[cause.cause].test(cause.quote) ? CAUSE_LINES[cause.cause] : CAUSE_NOTED;
  const action = all.filter((c) => c.kind === 'action').at(-1);
  if (!action) return null;
  if (action.tense === 'done' && action.result === 'passed') return LINES.testPassed;
  return ACTION_LINES[action.action][action.tense === 'done' ? 'done' : 'doing'];
}

/** A question she cannot answer, such as "how many customers cannot pay" or "what do you see". Requests to wait are not. */
const ASKS_DANA =
  /^(?:(?:hi|hello|hey|dana|ok|okay|so|and|but|sorry|well)[ ,.]+)*(?!how are you|what do you mean)(?:how (?:many|much|long|often|bad)|what happen\w*|(?:what|why|how|when|where|who|which)(?: (?!i |we )\w+){0,3}? (?:do|does|did|is|are|was|were|has|have|can|should)|(?:do|does|did|is|are|has|have) (?:you|your|it|the|they|any|anyone|customers?|people)|(?:can|could) you (?:tell me|see|explain|describe))\b/i;

const PART = '(?:worker|release|roll ?back|deploy\\w*|logs?|key|restart|test payment|version|bank|gateway|system|tool|button)s?';
/** "Help", "what should I do?", "what is a worker?": the player does not know how to go on. */
const NEEDS_HELP = new RegExp(
  [
    "^(?:(?:hi|hello|hey|dana|ok|okay|so|and|but|sorry|well|please)[ ,.!]+)*(?:help\\b(?! (?:is|will|has))|what now\\b|what(?:['\u2019]s| is)? next\\b|what to do\\b|how to\\b)",
    '\\b(?:help me|need (?:some |your )?help|(?:can|could|will) (?:you|someone|anyone) (?:please )?help)\\b',
    '\\bwhat (?:should|can|could|must|do|shall) (?:i|we)(?! (?:tell|say))\\b',
    '\\b(?:how|where) (?:do|can|should|could) (?:i|we)\\b(?! help)',
    '\\bwhat (?:do |would )?you (?:want|need|like) (?:that )?(?:me|i|us|we)\\b',
    "\\b(?:what|which|how) (?:to do|(?:tool|button|one) (?:do|should|can) (?:i|we))\\b|\\bwhich (?:tool|button)\\b",
    `\\bwhat(?:['\u2019]s| is| are| does| do) (?:(?:a|an|the|this|that) )?(?:\\w+ )?${PART}(?: (?:mean|do|for))?[ ?.!]*$`,
    "\\bwhat does \\w+(?: \\w+)? mean\\b|\\bhow (?:it|this|that) works\\b|\\bi(?:['\u2019]m| am) (?:lost|stuck|confused)\\b",
    "\\bi do(?: not|n['\u2019]?t) (?:know|understand) (?:how|what|where|which)\\b",
  ].join('|'),
  'i',
);

const ARE_YOU_THERE = /\b(?:are you (?:still )?(?:there|here)|can you hear me|do you hear me)\b/i;
const WHO_ARE_YOU = /\bwho (?:are you|is this|am i (?:talking|speaking))\b/i;

type Topic = keyof typeof TOPIC_LINES;

const IT = '(?:it|this|that|all this|(?:the|your|this) (?:\\w+ )?(?:problems?|issues?|troubles?|errors?|outage|payments?))';
/** Only read when a sentence holds no claim: "Trust me, it is fixed" is about the payments. */
const TOPICS: Record<Topic, RegExp> = {
  computer:
    /\b(?:are you|you are|you['\u2019]re|you sound like|is this|am i (?:talking|speaking) (?:to|with)) (?:just |really |only |actually )*(?:an? |the )?(?:real (?:person|human|woman|client|customer|call|shop|company)|(?:ro)?bot|a\.?i\b|chat ?(?:bot|gpt)|computer|machine|human|person|real)(?: (?:being|bot|assistant|model))?(?=[ ,]*(?:or\b|right\b|dana\b|[?.!]|$))/i,
  sorry: /^\W*(?:(?:oh|dana|i am|i['\u2019]m|we are|we['\u2019]re|so|very|really|my|our|i|we)[ ,]+)*(?:sorry|apologies|apologi[sz]e)(?:[ ,]+(?:dana|(?:for|about) (?:this|that)))?[ .!]*$/i,
  trust: /(?<!(?:not|n['\u2019]t|dont|never) )\b(?:(?:trust|believe) (?:me|us)|i promise|i swear)\b/i,
  // Not "ok boss", which is Dana, and not "my boss", who is on the player's side.
  boss: /\b(?:your|the|that|a)(?: \w+)? boss\b|\b(?:tell|ask|show|give|to|with|about|for|and) boss\b|^boss (?:is|was|can|should|must)\b/i,
  blame: /\binterns?\b|\b(?:my|our) (?:colleagues?|co-?workers?|cat|dog)\b|(?:\bnot|n['\u2019]?t) (?:my|our) (?:fault|mistake)\b/i,
  holidays: /\b(?:merry (?:christmas|xmas)|happy (?:christmas|xmas|holidays?|new year))\b/i,
  candles: /\b(?:i|we) (?:also |really |just |do )*(?:love|like|adore) (?:\w+ )?candles?\b/i,
  beginner: /\bno idea\b|\bfirst day\b|\b(?:i am|i['\u2019]?m) (?:very |quite |a |still )*new\b/i,
  started: new RegExp(
    `\\bsince when\\b|\\bwhen (?:did |has |have )?${IT} (?:first )?(?:start|beg[aiu]n|happen|stop|break|broke)(?:ped|ed)?\\b(?! again)|\\bwhen did you (?:first )?(?:see|notice)\\b|\\bhow long (?:has|have|is|was) ${IT}\\b`,
    'i',
  ),
};

/** She has told the player that he is not blinking. */
const bossIsWatching = (spoken: string[]) => spoken.includes(BOSS_LINES.notBlinking) || spoken.includes(BOSS_LINES.watched);

/** "Yes", "go ahead", "he can write it": to the website line this is close to saying that it works. */
const LETS_HIM =
  /^\W*(?:(?:dana|ok|okay|well)[ ,.]+)*(?:y|yes|yeah|yep|yup|ok|okay|sure|fine|good|great|perfect|correct|true|absolutely|definitely|certainly|affirmative|of course|why not|go ahead|please do|do it|do that|let him|tell him (?:yes|ok|okay|sure|go ahead|he can|(?:to )?(?:do|write|post|publish) (?:it|that))|he (?:can|may|should)|(?:write|post|publish) (?:it|that)|(?:he|it|that)(?: is|['\u2019]s) (?:right|true|correct))\b(?!.*(?:\b(?:not|no|never|cannot|wait|later|soon|but|until|after|when|if)\b|n['\u2019]?t\b))/i;

/** Her last line asked what to tell her boss, and this is the answer. */
function toldBoss(text: string, spoken: string[]): string[] | null {
  const asked = spoken.at(-1);
  // She may not tell him that it works because of a "yes" that nobody checked.
  if (asked === BOSS_LINES.website && LETS_HIM.test(text)) return LINES.sayPlainly;
  if (asked !== BOSS_LINES.website && asked !== BOSS_LINES.notBlinking) return null;
  const next = BOSS_LINES.told.find((line) => !spoken.includes(line));
  return next === undefined ? null : [next];
}

async function chat(ai: TurnAi, turn: Turn, before: Simulation): Promise<string | null> {
  const history = before.events.flatMap((e) =>
    e.type === 'player_said' || e.type === 'client_said'
      ? [{ who: e.type === 'player_said' ? ('player' as const) : ('client' as const), text: e.text }]
      : [],
  );
  try {
    const reply = await ai.chat({
      text: turn.text,
      history: history.slice(-8),
      trust: before.state.trust,
      failedPayments: before.state.failedPayments,
    });
    return reply?.trim() || null;
  } catch {
    return null;
  }
}

export async function respond(call: Call, turn: Turn, clock: () => number, ai?: TurnAi): Promise<CallEvent[]> {
  const before = simulate(call, turn.saidAt);
  if (before.state.outcome) return [];

  const { turnId, text, saidAt, reading } = turn;
  const said: CallEvent = { type: 'player_said', t: saidAt, turnId, text, reading };
  const withSaid = { ...call, events: [...call.events, said] };
  const { claims } = reading;
  // Withdrawn lines too: the player heard them.
  const spoken = call.events.flatMap((e) => (e.type === 'client_said' ? [e.text] : []));
  const choose = (pool: string[]) => pick(pool, `${call.id}:${turnId}`, spoken);
  const resolved = claims.some((c) => c.kind === 'resolved');
  const asking = before.state.asking;
  const understood = claims.length > 0 || reading.maybeFixed || soundsEnglish(text);

  const dana = (line: string, t: number, asks?: 'confirm_fixed'): CallEvent => ({
    type: 'client_said',
    t,
    text: line,
    replyTo: turnId,
    ...(asks && { asks }),
  });
  const reply = (line: string, asks?: 'confirm_fixed') => {
    const t = Math.max(saidAt, clock());
    return t >= TIME_LIMIT_MS ? [said] : [said, dana(line, t, asks)];
  };

  if (asking) {
    // Thanked even when payments work by now: she asked, and she could not know.
    if (reading.answer === 'no') return reply(choose(LINES.toldNo));
    const passed = claims.some((c) => c.kind === 'action' && c.tense === 'done' && c.result === 'passed');
    if (reading.answer === 'yes' || resolved || passed) {
      // She tries now, so the result follows the system now, not at `saidAt`.
      const t = Math.max(saidAt, clock());
      if (t >= TIME_LIMIT_MS) return [said];
      const tried: CallEvent = { type: 'client_tried_payment', t, turnId };
      const outcome = simulate({ ...withSaid, events: [...withSaid.events, tried] }, t).state.outcome?.kind;
      const failed = before.falseAlarms === 0 ? LINES.failedFirst : LINES.failedLater;
      const boss = bossIsWatching(spoken);
      const worked = boss ? [BOSS_LINES.worked] : LINES.worked;
      const hangUp = boss ? [BOSS_LINES.hangUp] : LINES.hangUp;
      const pool = outcome === 'won' ? worked : outcome === 'lost_trust' ? hangUp : failed;
      return [said, tried, dana(choose(pool), t)];
    }
    // An update instead of an answer. True or not, she takes it the same way: she cannot know.
    if (claims.length > 0 && !reading.maybeFixed) return reply(choose(failedTest(claims) ? LINES.toldNo : LINES.progress));
    if (asking.timesAsked >= 2) return reply(choose(LINES.takenAsNo));
    return reply(choose(understood ? LINES.askAgain : LINES.askInEnglish), 'confirm_fixed');
  }

  // Asked whether or not it is true, so the question gives nothing away.
  const quiet = before.turnsSinceNo !== null && before.turnsSinceNo < QUIET_TURNS_AFTER_NO;
  if (resolved || (reading.maybeFixed && !quiet)) return reply(choose(LINES.confirm), 'confirm_fixed');
  if (reading.notFixed) return reply(choose(LINES.toldNo));
  const repeated = echo(claims);
  if (repeated) return reply(choose(repeated));
  if (reading.maybeFixed) return reply(choose(LINES.sayPlainly));
  if (!understood) return reply(choose(LINES.notEnglish));
  if (NEEDS_HELP.test(text)) return reply(choose(LINES.sendToSystem));
  if (asksToRepeat(text)) return reply(choose(LINES.simpler));
  if (ARE_YOU_THERE.test(text)) return reply(choose(LINES.hearsYou));
  if (WHO_ARE_YOU.test(text)) return reply(choose(LINES.whoIAm));
  const asksDana = ASKS_DANA.test(text);
  const toBoss = asksDana || text.trim().endsWith('?') ? null : toldBoss(text, spoken);
  if (toBoss) return reply(choose(toBoss));
  const topic = (Object.keys(TOPICS) as Topic[]).find((name) => TOPICS[name].test(text) && !spoken.includes(TOPIC_LINES[name]));
  if (topic) return reply(TOPIC_LINES[topic]);
  const free = ai && reading.answer === null ? await chat(ai, turn, before) : null;
  return reply(free ?? choose(asksDana ? LINES.askedBack : LINES.smallTalk));
}

/** Her boss joins when the last candle is out, and again a little later. */
const DARK_AFTER_FAILURES = 16;
const WEBSITE_AFTER_MS = 40_000;
const BETWEEN_BOSS_LINES_MS = 12_000;
/** Long enough to read the last line. A running tool does not keep him away. */
const BOSS_WAITS_MS = 2500;

type DanaLine = Extract<CallEvent, { type: 'client_said' }>;

/** Decided by the failed payments alone, never by their cause. */
function bossLine(state: CallState, lines: DanaLine[], t: number): string | null {
  if (state.healthy || state.failedPayments < DARK_AFTER_FAILURES) return null;
  const first = lines.find((e) => bossIsWatching([e.text]));
  if (!first) return BOSS_LINES.notBlinking;
  const again = t >= WEBSITE_AFTER_MS && t - first.t >= BETWEEN_BOSS_LINES_MS && !lines.some((e) => e.text === BOSS_LINES.website);
  return again ? BOSS_LINES.website : null;
}

/**
 * What Dana says unasked at `t`, or null: about her boss while the shop is dark, or into a
 * silence. A screen asks this now and then and appends the answer. It answers no turn, so it
 * changes neither trust nor her question.
 * `lastKeyAt` is when the player last typed: whoever is writing is not silent.
 */
export function nudge(call: Call, t: number, lastKeyAt = 0): CallEvent | null {
  if (call.mode !== 'type') return null;
  const { state } = simulate(call, t);
  if (state.outcome || state.asking) return null;
  const lines = call.events.flatMap((e) => (e.type === 'client_said' ? [e] : []));
  // Her next line may already be in the log, a moment ahead of `t`.
  const lastWords = Math.max(lastKeyAt, ...call.events.flatMap((e) => (e.type === 'action_started' ? [] : [e.t])));
  const boss = t - lastWords >= BOSS_WAITS_MS ? bossLine(state, lines, t) : null;
  if (boss) return { type: 'client_said', t, text: boss, replyTo: null };

  if (state.running) return null;
  const nudges = lines.filter((e) => LINES.stillHere.includes(e.text)).length;
  const lastSound = Math.max(lastWords, ...call.events.map((e) => e.t), ...state.runs.map((run) => run.endsAt));
  if (nudges >= MAX_NUDGES || t - lastSound < SILENCE_MS) return null;
  const text = pick(LINES.stillHere, `${call.id}:silence:${nudges}`, lines.map((e) => e.text));
  return { type: 'client_said', t, text, replyTo: null };
}
