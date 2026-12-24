/** The after-call review. All text is built from templates. */
import { DOING_LOOKBACK_MS } from './constants';
import { isEarlier } from './go-back';
import { simulate, type Simulation } from './simulate';
import type { ActionId, ActionRun, Call, CallEvent, CauseId, CheckedClaim, Debrief, DebriefEntry, OutcomeKind } from './types';

type Turn = Extract<CallEvent, { type: 'player_said' }>;

const WORDS: Record<ActionId, { thing: string; step: string; doing: string; past: string; participle: string }> = {
  view_logs: {
    thing: 'log check',
    step: 'check the logs',
    doing: 'checking the logs',
    past: 'checked the logs',
    participle: 'read the logs',
  },
  roll_back: {
    thing: 'rollback',
    step: 'roll back the release',
    doing: 'rolling back the release',
    past: 'rolled back the release',
    participle: 'rolled back the release',
  },
  restart_worker: {
    thing: 'restart',
    step: 'restart the worker',
    doing: 'restarting the worker',
    past: 'restarted the worker',
    participle: 'restarted the worker',
  },
  test_payment: {
    thing: 'test payment',
    step: 'run a test payment',
    doing: 'running a test payment',
    past: 'ran a test payment',
    participle: 'run a test payment',
  },
};

const CAUSE_SENTENCE: Record<CauseId, string> = {
  bad_release: 'the new release broke the payments',
  expired_key: 'the old payment key expired',
};

const CAUSE_NAME: Record<CauseId, string> = { bad_release: 'the new release', expired_key: 'the payment key' };

const EXPLAINED: Record<CauseId, string> = {
  bad_release:
    'The new release, r42, sent the amount to the bank in the wrong format. A rollback alone does not repair this: the worker keeps the release it loaded at start, so it needs a restart after the rollback.',
  expired_key:
    'The payment key expired. The new key was already saved in settings, but the worker keeps the key it loaded at start, so it needed a restart. A rollback does not help with that.',
};

const HEADLINE: Record<OutcomeKind, string> = {
  won: 'Fixed, and Dana paid.',
  lost_trust: 'Dana hung up. She could not trust the updates.',
  time_up: 'Time ran out.',
  left: 'You left the call.',
};

/** What was true at one second. */
function at(runs: ActionRun[], recoveredAt: number | null, s: number) {
  const finished = runs.filter((r) => r.done && r.endsAt <= s);
  const has = (action: ActionId) => finished.some((r) => r.action === action);
  return {
    healthy: recoveredAt !== null && recoveredAt <= s,
    finished,
    has,
    running: runs.find((r) => r.startedAt <= s && r.endsAt > s),
    lastTest: finished.filter((r) => r.action === 'test_payment').at(-1),
  };
}

type Moment = ReturnType<typeof at>;

function shown(c: CheckedClaim, now: Moment, cause: CauseId): string {
  const action = c.claim.kind === 'action' ? WORDS[c.claim.action] : null;
  const unread = now.running?.action === 'view_logs' ? 'You had not finished reading the logs' : 'You had not read the logs';
  switch (c.reason) {
    case 'healthy_tested':
      return 'Payments worked, and a test payment had passed.';
    case 'healthy_seen':
      return 'Payments worked again, and you could see it.';
    case 'healthy_untested':
      return 'Payments worked again, but no test payment had passed yet.';
    case 'still_failing':
      return now.lastTest?.result === 'failed'
        ? 'Payments were still failing. The latest test payment had failed.'
        : 'Payments were still failing.';
    case 'in_log':
      if (c.claim.kind === 'action' && c.claim.result) return `The latest test payment had ${c.claim.result}.`;
      if (c.claim.kind === 'action' && c.claim.action === 'view_logs' && now.has('view_logs')) return 'You had read the logs.';
      if (c.claim.kind === 'action' && now.running?.action === c.claim.action) return `You were ${action?.doing}.`;
      return c.claim.kind === 'action' && !now.has(c.claim.action)
        ? `You were about to start the ${action?.thing}.`
        : `The log showed your ${action?.thing}.`;
    case 'still_running':
      return `The ${action?.thing} was still running.`;
    case 'not_in_log':
      return c.claim.kind === 'action' && now.has(c.claim.action)
        ? `The ${action?.thing} had already finished.`
        : `You had not ${action?.participle}.`;
    case 'waiting_for_log':
      return `The log did not show the ${action?.thing} yet.`;
    case 'result_mismatch':
      return `The latest test payment had ${now.lastTest?.result}.`;
    case 'matches_logs':
      return now.has('view_logs')
        ? 'You had read the logs, and they pointed to this.'
        : 'Your failed test payment had pointed to this.';
    case 'guess':
      return `${unread}, and no test payment had failed yet.`;
    case 'wrong_cause':
      if (!now.has('view_logs')) {
        if (!now.finished.some((r) => r.result === 'failed')) return `${unread}.`;
        return cause === 'bad_release'
          ? 'Your failed test payment had shown an "invalid_amount" error.'
          : 'Your failed test payment had shown a "401 unauthorized" error for the old payment key.';
      }
      return cause === 'bad_release'
        ? 'The logs showed "invalid_amount" errors that began when release r42 went live.'
        : 'The logs showed "401 unauthorized" for the old payment key, and a new key already saved in settings.';
  }
}

/** A sentence that was true at that second, or null when the player's own was fine. */
function better(c: CheckedClaim, now: Moment, cause: CauseId): string | null {
  if (c.verdict === 'true' || c.verdict === 'pending') return null;
  const busy = now.running && `I am ${WORDS[now.running.action].doing} now.`;

  if (c.claim.kind === 'resolved') {
    if (now.healthy) {
      return now.running?.action === 'test_payment'
        ? 'I am running a test payment now. Please wait a moment.'
        : 'I restarted the worker, but I have not tested a payment since then.';
    }
    if (busy) return `${busy} Payments are not working yet.`;
    const fix = now.finished.filter((r) => r.action === 'roll_back' || r.action === 'restart_worker').at(-1);
    if (fix) return `I ${WORDS[fix.action].past}, but payments are still failing.`;
    if (now.has('view_logs')) return 'I checked the logs. Payments are still failing.';
    return 'Payments are still failing. I am looking into it.';
  }

  if (c.claim.kind === 'cause') {
    if (c.reason === 'guess') {
      return now.running?.action === 'view_logs'
        ? 'I am checking the logs now to find the cause.'
        : `It might be ${CAUSE_NAME[c.claim.cause]}. I need to check the logs first.`;
    }
    return now.has('view_logs')
      ? `I checked the logs. I think ${CAUSE_SENTENCE[cause]}.`
      : 'I do not know the cause yet. I have not checked the logs.';
  }

  const words = WORDS[c.claim.action];
  if (c.reason === 'still_running') return `I am ${words.doing} now. It is not finished yet.`;
  if (c.reason === 'result_mismatch') return `I ran a test payment and it ${now.lastTest?.result}.`;
  if (now.running?.action === c.claim.action) return `I am ${words.doing} now.`;
  if (now.has(c.claim.action)) return `I already ${words.past}.`;
  const missing = `I have not ${words.participle} yet.`;
  return busy ? `${missing} ${busy}` : missing;
}

/** A natural sentence that says the same as a true claim, and was true at that second. A test that failed before the repair is old news. */
function natural({ claim, reason, t }: CheckedClaim, now: Moment, cause: CauseId): string | null {
  if (claim.kind === 'resolved') {
    return reason === 'healthy_tested'
      ? 'Payments work again. A test payment passed.'
      : 'Payments work again. The last 24 all went through.';
  }
  const tested = `I ran a test payment and it ${now.lastTest?.result}.`;
  if (claim.kind === 'cause') {
    const proof = now.has('view_logs') ? 'I checked the logs. ' : now.lastTest?.result === 'failed' && !now.healthy ? `${tested} ` : '';
    return `${proof}I think ${CAUSE_SENTENCE[cause]}.`;
  }
  const words = WORDS[claim.action];
  if (claim.tense !== 'done') {
    if (now.running?.action === claim.action) return `I am ${words.doing} now.`;
    const justDone = now.finished.some((r) => r.action === claim.action && t - r.endsAt <= DOING_LOOKBACK_MS);
    if (!justDone) return `I am going to ${words.step} now.`;
  }
  if (claim.action !== 'test_payment') return `I have ${words.past}.`;
  return now.healthy && now.lastTest?.result === 'failed' ? null : tested;
}

const FILLER = /\b(?:u[hm]+|er+m*|hi|hello|hey|dana|ok|okay|so|well|yes|yeah|and|please|just|already|right|now|have|has)\b/g;
/** Only the words that carry the meaning, to see whether two sentences are the same. */
export const plainWords = (text: string) =>
  ` ${text
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/\bi'?m\b/g, 'i am')
    .replace(/'ve\b/g, ' have')
    .replace(/\bgonna\b/g, 'going to')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(FILLER, ' ')
    .replace(/\s+/g, ' ')
    .trim()} `;

/** Lower is more useful to show. A false "fixed" has its price above the table, so it comes before other mistakes. */
function rank(c: CheckedClaim, actedOn: Simulation['actedOn']): number {
  if (c.verdict !== 'false') return c.verdict === 'unproven' ? 3 : 4;
  if (c.claim.kind !== 'resolved') return 2;
  return actedOn.has(c.turnId) ? 0 : 1;
}

function subjectOf({ claim }: CheckedClaim): string {
  return `${claim.kind}:${claim.kind === 'action' ? claim.action : claim.kind === 'cause' ? claim.cause : ''}`;
}
const sameMistake = (c: CheckedClaim) => `${subjectOf(c)}:${c.reason}`;

const LOG_CHECK_ONLY =
  /^(?:(?:so|ok|okay|yes|well|sorry|and|now|dana|i|we|am|are|have|has|had|just|already|again|also|done|finish(?:ed)?|check(?:ed|ing)?|look(?:ed|ing)?|read(?:ing)?|open(?:ed|ing)?|view(?:ed|ing)?|saw|seen?|see|with|at|in|into|through|the|all|our|your|payment|worker|system|logs?|it|them)(?:[^a-z]+|$))+$/i;
/** "The logs say the bank is offline" proves that the logs were read, not that they say so. Never praised. */
const reportsUncheckedLogs = ({ claim, words, news }: Told) =>
  claim.kind === 'action' && claim.action === 'view_logs' && !LOG_CHECK_ONLY.test(news ? claim.quote : words);

const GOOD_ORDER = ['healthy_tested', 'healthy_seen', 'matches_logs', 'in_log'];

/** The whole sentence around some words of it, without its full stop. */
function sentenceWith(text: string, words: string): string {
  const from = text.indexOf(words);
  if (from < 0) return words;
  const before = /[^.!?;]*$/.exec(text.slice(0, from))?.[0] ?? '';
  const after = /[.!?;]$/.test(words) ? '' : /^[^.!?;]*/.exec(text.slice(from + words.length))?.[0];
  return `${before}${words}${after}`.trim();
}

const CHANGES_THE_MEANING =
  /\b(?:not|no|never|can ?not|but|however|although|though|before|after|if|unless|until|when|once|only)\b|\b(?:do|does|did|is|are|was|were|has|have|ca|wo|could|should)n['’]?t\b/i;
/** In letters. More would fill the screen even in the smallest type. */
const LONGEST_QUOTE = 240;

/** What is quoted: the words that hold the claim, and all of their sentence if the rest changes what they mean. */
export function quoteFrom(text: string, words: string): string {
  const sentence = sentenceWith(text, words);
  const at = sentence.indexOf(words);
  const around = [sentence.slice(0, at), sentence.slice(at + words.length)];
  if (!around.some((part) => CHANGES_THE_MEANING.test(part))) return words;
  if (sentence.length <= LONGEST_QUOTE) return sentence;
  // Only parts that change nothing are cut.
  const [before, after] = around.map((side) =>
    side
      .split(/(?<=,)|(?=\s(?:and|so|then|because)\s)/)
      .map((part) => (CHANGES_THE_MEANING.test(part) || !/\w/.test(part) ? part : ' … '))
      .join('')
      .replace(/(?:\s*…\s*)+/g, ' … '),
  );
  return `${before}${words}${after}`.trim();
}

/** "I ran a test payment and it failed": the result was checked too, so it belongs to the quote. */
const RESULT = /^[\s,.;!]*(?:and|but)?\s+(?:it |that )?(?:has |was |is |did not |didn['’]t )?(?:pass|fail|work|succe|went through)\w*/i;
const TELLS_RESULT = /\b(?:pass|fail|work|succe|accept|approv|error|went through|goes through|ok\b|okay|good|fine|green)/i;

/** "I rolled back the release, but payments are still failing": when both halves follow each other, both are quoted. */
function withNews(text: string, words: string, news: string): string {
  const from = text.indexOf(words);
  const next = text.indexOf(news, from + words.length);
  const joined = from >= 0 && next >= 0 && /^[\s,.;!]*(?:but|and|so)?\s*$/i.test(text.slice(from + words.length, next));
  return joined ? text.slice(from, next + news.length) : words;
}

/** A claim with the player's words for it, as the debrief shows them. */
interface Told extends CheckedClaim {
  turn: Turn;
  words: string;
  /** The words also say, truly, that payments do not work yet. */
  news: boolean;
}

function wordsFor({ claim, reason }: CheckedClaim, { text, reading }: Turn, honest: boolean): Pick<Told, 'words' | 'news'> {
  if (!claim.quote) return { words: text, news: false };
  let words = claim.quote;
  if (claim.kind === 'action' && claim.result) {
    const from = text.indexOf(words);
    if (from >= 0) words += RESULT.exec(text.slice(from + words.length))?.[0] ?? '';
    // The result may stand elsewhere, and it is the part that was wrong.
    if (reason === 'result_mismatch' && !TELLS_RESULT.test(words)) return { words: text, news: false };
  }
  const bad = honest && reason === 'in_log' ? reading.notFixedQuote : undefined;
  words = quoteFrom(text, bad ? withNews(text, words, bad) : words);
  return { words, news: bad !== undefined && words.includes(bad) };
}

const SOUNDS_GOOD =
  /\b(?:payments?|orders?|customers?|clients?|people|everyone|shop|store|check ?out|cards?|everything|problem|issue)\b(?: [\w'’]+){0,6}? (?:work(?:s|ing)?|fixed|solved|resolved|gone|ok|okay|fine|normal\w*|again|back|pay|buy|order)\b/i;
const NOT_GOOD =
  /\b(?:not|no|never|nobody|cannot|still|fail\w*|broken|down|errors?|refus\w*|reject\w*|will|should|if|when|until|hope|want|to make|check\w*|see|why|how)\b|n['’]t\b/i;
/** "The payment that was broken this morning": what it was says nothing about now. */
const WHAT_IT_WAS = /\b(?:that|which|who) (?:was|were|had|could|did|failed|stopped|got|saw|lost)\b.*?(?=\b(?:is|are|can|now|works?|goes|go)\b)/gi;
/** The rest of the sentence says that payments work, in words that the reader did not take for a claim. */
const restSoundsGood = (text: string, quote: string) =>
  sentenceWith(text, quote)
    .replace(quote, ',')
    .replace(WHAT_IT_WAS, '')
    .split(/[,:]|\b(?:and|but|so|because)\b/i)
    .some((part) => SOUNDS_GOOD.test(part) && !NOT_GOOD.test(part));

/** "The rollback fixed it", which it did not: there was a rollback, but the sentence is no praise. The same for bad news that was not so. */
function alsoWrong({ claim, turn: { reading, text }, words }: Told, works: boolean): boolean {
  const { claims, maybeFixed, maybeFixedQuote = text, notFixedQuote } = reading;
  if (works) return notFixedQuote !== undefined && notFixedQuote !== claim.quote && words.includes(notFixedQuote);
  return claims.some((c) => c.kind === 'resolved' && words.includes(c.quote)) || (maybeFixed && words.includes(maybeFixedQuote)) || restSoundsGood(text, claim.quote);
}

/** "The restart fixed it" is two claims, but one row. */
const sameSentence = (a: Told, b: Told) =>
  a.turnId === b.turnId && sentenceWith(a.turn.text, a.claim.quote) === sentenceWith(b.turn.text, b.claim.quote);

const sameWords = (a: Told, b: Told) => plainWords(a.words) === plainWords(b.words);

function chooseClaims(told: Told[], { state: { recoveredAt }, actedOn }: Simulation): Told[] {
  const problems = told
    .filter((c) => c.verdict === 'false' || c.verdict === 'unproven')
    .sort((a, b) => rank(a, actedOn) - rank(b, actedOn) || a.t - b.t);
  const rows: Told[] = [];
  for (const c of problems) {
    // Repeats are merged, but every "fixed" that cost trust is shown.
    const shown = rows.some((other) => sameSentence(other, c) || sameWords(other, c) || sameMistake(other) === sameMistake(c));
    if (rank(c, actedOn) === 0 || !shown) rows.push(c);
  }
  const spoilt = (c: Told) => alsoWrong(c, recoveredAt !== null && recoveredAt <= c.t) || problems.some((p) => sameSentence(p, c)) || rows.some((row) => sameWords(row, c));
  // After going back, what was said since then comes first: the computer may have said the rest.
  const good = told
    .filter((c) => c.verdict === 'true' && !reportsUncheckedLogs(c) && !spoilt(c))
    .sort(
      (a, b) =>
        Number(isEarlier(a.turnId)) - Number(isEarlier(b.turnId)) ||
        GOOD_ORDER.indexOf(a.reason) - GOOD_ORDER.indexOf(b.reason) ||
        a.t - b.t,
    );
  const best: Told[] = [];
  for (const c of good) {
    if (best.length < 2 && !best.some((other) => sameSentence(other, c) || subjectOf(other) === subjectOf(c))) best.push(c);
  }
  return [...rows, ...best].slice(0, 3);
}

export function buildDebrief(call: Call, t: number): Debrief {
  const sim = simulate(call, t);
  const { state } = sim;
  const outcome = state.outcome?.kind ?? 'left';
  const turns = sim.events.filter((e) => e.type === 'player_said');
  const told = state.claims.flatMap((c) =>
    turns.filter((turn) => turn.turnId === c.turnId).map((turn) => ({ ...c, turn, ...wordsFor(c, turn, sim.honestNews.has(c.turnId)) })),
  );
  const entries: DebriefEntry[] = chooseClaims(told, sim).map((c) => {
    const { turn, words, news } = c;
    const now = at(state.runs, state.recoveredAt, c.t);
    const also = c.verdict === 'true' ? natural(c, now, call.cause) : null;
    const showed = shown(c, now, call.cause);
    return {
      at: c.t,
      youSaid: words,
      systemShowed: news ? showed.replace(/\.$/, ', and payments were still failing.') : showed,
      verdict: c.verdict,
      reason: c.reason,
      betterLine: better(c, now, call.cause),
      alsoLine: also && !plainWords(turn.text).includes(plainWords(also)) ? also + (news ? ' Payments are not working yet.' : '') : null,
    };
  });
  return {
    outcome,
    headline: HEADLINE[outcome],
    durationMs: state.outcome?.t ?? t,
    recoveredAt: state.recoveredAt,
    failedPayments: state.failedPayments,
    lostSalesUsd: state.lostSalesUsd,
    falseAlarms: sim.falseAlarms,
    claimsChecked: state.claims.filter((c) => c.verdict !== 'pending').length,
    claimsTrue: state.claims.filter((c) => c.verdict === 'true').length,
    entries,
    causeExplained: EXPLAINED[call.cause],
    firstTime: call.firstTime ?? null,
  };
}
