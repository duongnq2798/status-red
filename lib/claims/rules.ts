import { asksToRepeat } from '@/lib/engine/english';
import type { ActionId, CauseId, Claim, Reading } from '@/lib/engine/types';
import { isPlan } from './reading';

// The priority is never to hear "fixed" in an honest sentence. So a resolved claim
// needs a whole clause to match a known shape; anything looser is left unsure, and
// marked maybeFixed when it may mean that payments work, so that Dana asks.

interface Clause {
  quote: string;
  /** Lower case, contractions expanded, no punctuation or fillers. */
  words: string;
  /** The word that joined this clause to the one before, if any. */
  joiner: string;
  /** Split off a longer run of words that had no punctuation or joining word. */
  runOn: boolean;
  asked: boolean;
  sentence: number;
}

/** "No need to restart the worker" is neither a step nor a "no". */
const NO_NEED =
  /\b(?:no need|(?:i|we|you) do not (?:need|have)) (?:to|for) (?:(?:do|run|a|an|any|the|another|more) )*(?:re ?start|reboot|roll|revert|undo|test|check|look|read)\w*(?: (?:back|at|it|this|that|again|any ?more|a|the|new|last|old|payment|worker|release|version|logs?|test)\b)*/g;

/** "The payment that was broken this morning is ok now": what it was says nothing about now. */
const WHO_HAD_TROUBLE =
  /\b(payments?|orders?|customers?|clients?|people|cards?|check ?out|shop|store|site|page|system) (?:that|which|who) (?:was|were|had|could|did|fail(?:ed)?|stopped|got|saw|lost)\b(?: \w+){0,6}? (?=(?:is|are|can|now|works?|goes|go|pass(?:es)?|will|again)\b)/g;
/** "I want to tell you that it works" is no plan. */
const WANTS_TO_SAY =
  /\b(?:i|we) (?:(?:just|also|really) )*(?:want(?:ed)?|would like|(?:am|are) (?:happy|glad|pleased)) to (?:tell|say|inform|let)(?: (?:to )?you)?(?: know)?(?: that)? (?=(?:i|we|the|all|your|our|it|this|payments?|orders?|everything|customers|now|you can)\b)/g;

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/\bcan't\b|\bcant\b|\bcannot\b/g, 'can not')
    .replace(/\bwon't\b|\bwont\b/g, 'will not')
    .replace(/\blet's\b/g, 'let us')
    .replace(/n't\b/g, ' not')
    .replace(/\b(is|does|did|do)nt\b/g, '$1 not')
    .replace(/'m\b/g, ' am')
    .replace(/'re\b/g, ' are')
    .replace(/'ll\b/g, ' will')
    .replace(/'ve\b/g, ' have')
    .replace(/'s\b/g, ' is')
    .replace(/\bim\b/g, 'i am')
    .replace(/\bits\b/g, 'it is')
    .replace(NO_NEED, ' ')
    .replace(/%/g, ' percent')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\bma am\b/g, 'madam')
    .replace(/\b(?:(?:a|one) )?hundred per ?cent\b/g, '100 percent')
    .replace(/\b(um+|uh+|erm*|ah+|hmm+|you know|i mean)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\b(?:you )?do not (?:(?:need|have) to )?worry\b(?: about (?:it|that|this))?(?: any ?more)?|(?<!\b(is|are|see|have) )\bno (problem|worries)\b(?! now)/g, ' ')
    // "It is fixed, tell me if you see an error" puts no condition on "fixed".
    .replace(/\b(please )?(tell me|let me know|call me) (if|when)\b.*$/, ' ')
    .replace(/\bif you (want|like)\b|\bif (?:he|she|they|people|(?:any|some)(?:one|body)|(?:(?:your|the|a) )?(?:customers?|boss)) asks?\b(?: (?:you|me|about it))*/g, ' ')
    .replace(/\bnothing to worry(?: about)?\b/g, ' ')
    .replace(/\bnot (?:so|that|very|too) (fast|quick)/g, 'not $1')
    .replace(/\s+/g, ' ')
    .replace(WHO_HAD_TROUBLE, '$1 ')
    .replace(WANTS_TO_SAY, '')
    .replace(/\brole back\b/g, 'roll back')
    .replace(/\b(?:r|release|version) (?:4 ?|forty )(?:1|one)\b/g, 'r41')
    .replace(/\b(?:r|release|version) (?:4 ?|forty )(?:2|two)\b/g, 'r42')
    .replace(/\b(?:done|finish(?:ed)?) (?:fixing|repairing|solving)\b/g, 'fixed')
    .replace(/\s+/g, ' ')
    .trim();
}

const QUESTION =
  /^(?:(?:and|so|ok|okay|now) )*(?:(?:is|are|am|was|were|do|does|did|can|could|will|would|should|shall|has|have|may|what|why|how|where|who) (?:it|the|this|that|you|i|we|they|any|anyone|payments?|everything|there|my|your|customers?)|(?:what|why|how|when|where|who|which) (?:is|are|was|were|do|does|did|can|could|should|would|will|has|have)|you want(?: that)? (?:me|us|i|we))\b/;
/** "After I restarted it" tells what happened; "after I restart it" is still a condition. */
const HAPPENED = ' (?:i|we) (?:(?:have|had|just|already) )*(?:(?!need)\\w+ed|did|ran|went|put|found)\\b';
const CONDITION = new RegExp(
  `\\b(?:if|unless|until(?! now)|as soon as|whether|(?:when|once)(?!${HAPPENED})|(?:after(?= (?:i|we)\\b)|only after)(?!${HAPPENED})|after (?:the|a|my|this|next) (?:\\w+ )?(?:test|restart|rollback)(?: payment)? (?:is|pass(?:es)?|finish(?:es)?))\\b`,
);
/** "After the restart I tested it", "after the restart the payments work": the step is behind us. */
const AFTER_DONE =
  /\bafter (?:(?:the|a|my|our|this|that) )?(?:\w+ )?(?:rollback|roll back|restart|reboot|test|fix|repair|change)(?: payment)? (?=(?:(?:i|we) (?:(?:have|had|just|already|also) )*(?!need)(?:\w+ed|did|ran|made|saw|sent)|(?:(?:the |your |all )*(?:payments?|orders?)|everything|it) (?:(?:is|are|all|now|also) )*(?:works?|working|worked|went|goes|passed|fixed|ok|okay|fine))\b)/;
/** "After I restart the worker, now the payment is work again": the -ed is missing, and it may well have happened. */
const STEP_BEFORE = /\b(?:after|when|once) (?=(?:i|we) )/g;
const HOLDS_NOW = /^(?!.*\b(?:can|could|please|try|should|will|would|must|may|might)\b).*\b(?:now|again|already|is (?:fix(?:ed)?|(?:re)?solved?))\b/;
const IN_SOME_TIME = '(?:in|within|after) (?!the last|last)(?:\\w+ ){0,3}(?:second|sec|minute|min|moment|hour)s?\\b(?! ago)';
const FUTURE = new RegExp(
  `\\b(?:will|gonna|going to|about to|let me|let us|need(?:s|ed)? to|ha(?:ve|s) to|want(?:s)? to|trying to|(?<!\\bcan )try to|soon|shortly|later|tomorrow|almost|nearly|hope|wish|working on|fixing|in progress|any (?:second|minute|moment)|${IN_SOME_TIME})\\b`,
);
/** A clause that postpones the one before: "you can pay, but after I test it", "..., but let me test first". */
const POSTPONES = new RegExp(
  `^(?:(?:only|just|maybe) )*(?:if|unless|until|(?:when|once|after)(?!${HAPPENED})|as soon as|later|soon|tomorrow|(?:please )?wait|hold on|.*\\bfirst|(?!(?:i|we) ).*\\b(?:later|tomorrow|soon)$|${IN_SOME_TIME})\\b`,
);
const NOT_YET_DOING = /\b(except|should|must|can|could|would|might|may|maybe|before|next|ready to|plan|wait(?:ing)? (?:for|on))\b/;
const UNCERTAIN = /\b(maybe|might|may|could|perhaps|possibly)\b/;
const NEGATED = /\b(not|never|no|zero|nobody|none)\b/;
/** What a bank does with a payment it does not want, in any form of the word. */
const REFUSED = '(?:refus|reject|declin|block|bounc|cancel)\\w*|den(?:y|ie)\\w*|sen(?:ds?|t|ding) (?:\\w+ ){1,3}back';
/** "It works, and then it stops", "it works but very slow". */
const TROUBLE_AFTER = new RegExp(
  `\\b(?:stop\\w*|slow\\w*|fail\\w*|down|except|${REFUSED}|(?:show|see|have|get)\\w* (?:an? |the |some )?errors?)\\b`,
);
/** "You can order, but the payment does not go through." */
const SALES_DENIED = /\b(not|never|no|zero|nobody)\b.*\b(pay\w*|paid|order\w*|buy|bought|work\w*|through)\b/;
const DENIES = /\b(not|never) (think|say|tell|know|believe|sure|promise|confirm)\b/;
const PAST_STATE = /\b(was|were|used to|yesterday|last (week|night|time))\b/;
/** "Some" counts beside what is sold or paid: "I drank some tea" limits nothing. */
const PARTLY =
  /\b(only|some(?=$| (?:(?:of|the|your|our|small|big|other|old|new|more|few) )*(?:customers?|clients?|people|users?|them|payments?|orders?|cards?|banks?|places?|cases?|browsers?|phones?|shops?|items?|products?|countries|ones?|pages?|parts?|errors?|problems?|issues?)\b)|sometimes|half|partly|partially|else)\b/;
/** "It was only a small bug", "I only restarted it". */
const ONLY_THAT = /\b(was|were) only (?=(?:a|an|the|one)\b)|\b(i|we) only (?=(?:restarted|rolled|reverted|changed|replaced|removed)\b)/g;
const partly = (words: string) => PARTLY.test(words.replace(ONLY_THAT, '$1$2 '));
const HEDGE = /\b(i think|i believe|i guess|probably|should)\b/;
const WILL_CHECK =
  /\b(let me|need to|have to|want to|going to|will|must|should) (\w+ ){0,2}(test|check|confirm|verify|make sure|be sure)\b/;
/** Work that is left: "next step is restart", "just waiting for the test", "the worker needs a restart". */
const LEFT_TO_DO =
  /\b(?:(?<!\bfor )waiting|wait (?:for|on)|(?:next|last|final|other|another|one more) (?:step|thing|part|test|check)|(?:one|once) more|next (?:i|we)|(?<!\b(?:no|not|you) )(?:need(?:s|ed)?|must|ha(?:ve|s) to)|let me(?! (?:know|tell|say|explain)\b)|loading|booting|starting|takes? (?:\w+ ){0,3}(?:time|seconds?|minutes?))\b/;
const FAILING =
  /\bstill (not|fail\w*|broken|down|can not|getting|see\w* (the )?error)|(?<!\b(was|were) )\b(failing|fails|failed|(?<!not )fail)\b(?! (before|earlier|yesterday))|(?<!\b(was|were) )\bbroken\b|\bnot (yet|now|working|work|fixed|fix|solved|resolved|good|ok|okay|fine|sure)\b|\bnot (be |been )?(fixed|working)\b|\bdo not (pay|try)\b|\bcan not (pay|order|buy)\b|\b(is|are|do|does|did) not$|\bnothing (is |has )?(been )?(work|fix|chang)\w*|\bnot (\w+ ){1,3}(sure|certain)\b|\b(payments?|system|check ?out|it) (is|are) (all |still )?down\b/;
const TOPIC =
  /\b(fix\w*|solv\w*|resolv\w*|work\w*|roll\w*|revert\w*|restart\w*|reboot\w*|test\w*|logs?|key|release|expir\w*|deploy\w*|problem|issue|bug|error\w*|done|pay\w*|cause\w*|found|version|r4[12]|restor\w*|buy|orders?|check ?out|recover\w*|normal|online|back|everything)\b/;
const SOUNDS_FIXED =
  /\b(fixed|solved|resolved|working|works?|back|normal|can (now )?(pay|order|buy|sell|try)|no (more )?(errors?|problems?|issues?))\b/;

// ---- Resolved ----

const LEAD =
  /^(?:(?:ok|okay|so|and|but|well|oh|yes|yeah|yep|sure|of course|go ahead and|hi|hello|hey|dana|now|alright|all right|great|cool|good news|great news|actually|finally|i (?:think|believe|guess)(?: that)?|probably|i am (?:(?:pretty|very) )?sure(?: that)?|i can (?:confirm|say|tell you)(?: that)?|i am (?:happy|glad) to (?:say|tell you)(?: that)?) )+/;
const TAIL =
  '(?: (?:now|right now|already|again|anymore|for you|for everyone|for customers|for your customers|on my side|on our side|fine|well|normally|correctly|properly|successfully|as (?:usual|normal|always|before)|like (?:normal|usual|always|before)|from now(?: on)?|immediately|too|today|dana|please|i think|i believe|i guess|since (?:\\w+ )?(?:moment|seconds?|minutes?)(?: ago)?|\\w+ (?:moment|seconds?|minutes?) ago))*';
const SALES = '(?:the |your |all |all the )?(?:payments?|orders?)';
const THING = '(?:the |your |all |all the )?(?:payments?(?: system)?|orders?|system|check ?out)';
// A site can be up and working while payments fail, so these need "again" or "now". A server
// or worker that is "back" says nothing about payments, so neither is listed.
const PLACE = '(?:the |your )?(?:site|website|shop|store)';
// A problem that is "back" or "working" is not fixed.
const TROUBLE = '(?:the |your |that |this )?(?:payment |check ?out )?(?:problem|issue|bug|error|incident|outage)s?';
const SERVICE = '(?:the |your |our |all )?(?:payment |check ?out )?services?';
const PRONOUN = '(?:it|this|that)';
const LINK =
  '(?:(?:is|are|has|have|got|been|be|should|now|already|all|fully|completely|finally|probably|actually|just) )*';
const DONE_VERB = '(?:fixed|fix|solved|solve|resolved|resolve|sorted|repaired)';
const RETURNED =
  '(?:recovered|back up|back online|back to normal|running again|(?:working|works|work|online)(?= now| again))';
const RECOVERED =
  '(?:working|works|work|recovered|healthy|back up|back online|back to normal|back|running again|(?:up|online|normal)(?= now| again))';
const FINE = '(?:good|fine|ok|okay)';
const OBJECT = `(?: (?:${PRONOUN}|${THING}|${PLACE}|${TROUBLE}))`;
const BUYER = '(?:you|they|(?:the |your |all )?(?:customers?|clients?)|people|everyone|everybody)';
const BUYING = [
  '(?:try to )?(?:pay|order|buy|sell|check ?out)',
  'try|retry',
  '(?:make|place) (?:a |an |the |your |their )?(?:payments?|orders?)',
  '(?:continue|start|keep)(?: to)? (?:sell|selling|pay|paying|buy|buying|order|ordering|shopping)',
].join('|');

const whole = (shape: string) => new RegExp(`^(?:${shape})${TAIL}$`);
const matches = (shapes: RegExp[], words: string) => shapes.some((shape) => shape.test(words));

const RESOLVED_SHAPES = [
  `(?:${PRONOUN}|${THING}|everything) ${LINK}(?:${DONE_VERB}|${RECOVERED})`,
  `${PLACE} ${LINK}(?:${DONE_VERB}|${RETURNED})`,
  `${TROUBLE} ${LINK}(?:${DONE_VERB}|gone|over|closed)`,
  `${SALES} ${LINK}(?:success|successful|succeeding|accepted|(?:go|goes|going|pass|passes|passing) through|coming in)`,
  `(?:${SALES}|everything) ${LINK}(?:${FINE}|normal)`,
  // Without "now", "the system is ok" can be the first half of "..., the problem is the key".
  `${THING} ${LINK}${FINE}(?= now| again)`,
  `(?:${PRONOUN} ${LINK})?all ${FINE}(?= now| again)`,
  // Not "that is okay now", which usually answers the client.
  `it ${LINK}${FINE}(?= now| again)`,
  // Not "it is restored", which may be the old version.
  `(?:${THING}|${PLACE}|${SERVICE}|everything) ${LINK}restored`,
  `there (?:is|are) no more (?:errors?|problems?|issues?)`,
  `(?:there (?:is|are) )?no (?:more )?(?:errors?|problems?|issues?)(?= now| anymore)`,
  // "rollback is done" is an action, so "done" only counts with a vague subject or none.
  `(?:(?:it|everything) ${LINK}|is (?:all )?|all )done`,
  `(?:is |all |is all )?(?:fixed|solved|resolved)`,
  `is (?:now )?(?:working|${FINE}(?= now| again))`,
  `(?:i|we) (?:have |has )?(?:just |already |finally )?(?:fixed|solved|resolved)${OBJECT}?`,
  `(?:i|we) (?:have )?(?:fix|solve|resolve)${OBJECT}?(?= already)`,
  `we (?:are|have) (?:now )?(?:recovered|back|back online|back to normal|up|up and running|(?:all )?${FINE}(?= now| again))`,
].map(whole);
/** Says that it works, but only by what she may do: "It is fixed now, you can try" is quoted by its first half. */
const MAY_BUY = whole(`${BUYER} (?:can|are able to|should be able to) (?:now |already |go ahead and )?(?:${BUYING})(?: it| the payment| your order| candles| your candles| online)?`);
/** "Please try now": alone it says that it works, but beside a clearer sentence or a yes it only invites her. */
const TRY_NOW = whole('(?:please )?(?:you )?(?:try|pay)(?: it)?(?: again)?(?= now)');
const saysFixed = (words: string) => TRY_NOW.test(words) || MAY_BUY.test(words) || matches(RESOLVED_SHAPES, words);
const onlyInvites = (claim: Claim) => claim.kind === 'resolved' && TRY_NOW.test(core(normalize(claim.quote)));

const ACTION_FIXED_IT = new RegExp(
  `^(?:the |that )?(restart|reboot|rollback|roll back) (?:has )?(?:fixed|solved|fix|solve)${OBJECT}${TAIL}$`,
);

/** "The rollback did not fix it" also says that there was a rollback. */
const ACTION_IN_VAIN = /^(?:the |that |my )?(restart|reboot|rollback|roll back) (?:did|does|has) (?:still )?not (?:fix|solve|help|repair|change)\w*\b/;

function core(words: string): string {
  return words.replace(/\bup and running\b/g, 'running again').replace(LEAD, '').replace(AFTER_DONE, '').replace(LEAD, '');
}

// ---- Not working yet ----

const SHOP = `(?:${PRONOUN}|${THING}|${PLACE}|everything|(?:every|each)(?: single)? (?:payment|order|card)|(?:the |your |all |all the |their |our )?(?:cards?|customers?))`;
const STATE = '(?:(?:is|are|has|have|does|do|did|be|been|being|get|gets|getting|keep|keeps|still|just|also|now|really|always|all) )*';
const REPAIRED = '(?:fix(?:ed)?|solved?|resolved?|repair(?:ed)?|recovered|restored)';
const TO_BUY = '(?:pay|order|buy|sell|check ?out)';

/**
 * Clear words for "it does not work yet". She thanks the player for these, so doubts,
 * plans and results of a single test ("it failed") are left out.
 */
const NOT_WORKING = [
  `\\bnot (?:(?:yet|been|really|completely|fully) )*(?:fixed|working|solved|resolved)\\b(?! (?:on|for you|today)\\b)`,
  `\\b${SHOP} ${STATE}not (?:(?:yet|been|really|even) )*(?:${REPAIRED}|works?|(?:go|goes|going|gone) through|(?:come|came|coming) back)\\b`,
  `\\b(?:${THING}|${TROUBLE}|(?:the |my |our )?(?:fix|repair)) ${STATE}not (?:(?:yet|been|really|completely) )*(?:done|finish(?:ed)?|ready|back|normal|ok|okay|gone|over)\\b`,
  `\\bstill ${STATE}(?:not (?:${REPAIRED}|works?)|fail\\w*|broken|down|the same|${REFUSED})\\b`,
  `\\b(?:it|we|${THING}|${PLACE}|everything) ${STATE}not (?:(?:yet|been|really|completely|all) )*(?:back|normal|ok|okay|good|fine|green|healthy|ready|success\\w*)\\b`,
  '\\bstill (?:(?:have|has|got|a|an|the|some|same) )*(?:errors?|problems?|issues?|trouble|red|bad|no good)\\b',
  '^(?:(?:there is|it is|the|a|still|sorry|again) )*payments? (?:errors?|problems?)(?: (?:now|again|still|dana|sorry))*$',
  '^(?:(?:no|sorry|dana) )*not yet(?: (?:dana|sorry|please))*$',
  `\\b${TROUBLE} (?:is |are )?still (?:there|here)\\b`,
  `\\bstill (?:see|get|have|show)\\w* (?:\\w+ ){0,3}(?:errors?|problems?|issues?|failures?|failed)\\b`,
  `\\b${SHOP} ${STATE}(?:fails?|failing|broken|down|stuck|blocked|refused|rejected|declined|cancell?ed)\\b`,
  `\\b(?:nobody|no one|(?:no|zero) (?:customers?|clients?|people|payments?|orders?)) (?:(?:can|is|are|able to|still|now) )*(?:${TO_BUY}|(?:go|goes|going|come|comes|coming|get|gets|getting) through|works?|working)\\b`,
  `\\b(?:can (?:still )?not|not able to|unable to) (?:\\w+ )?(?:${TO_BUY}|(?:take|receive|accept|get) (?:(?:any|the) )?(?:money|payments?|orders?|cards?))\\b(?! the log)`,
  '\\bstill (?:lose|losing|lost)\\b',
  `\\b${SERVICE} ${STATE}not (?:(?:yet|been|fully|completely) )*restored\\b`,
  '\\bnothing (?:(?:is|has|have|been|still) )*(?:works?|working|worked|fixed|changed?|changes|goes through|helped|helps)\\b',
  '\\bbank (?:(?:is|still|always|just|now|also|keeps?) )*(?:refus(?:es?|ing)|reject(?:s|ing)?|declin(?:es?|ing)|block(?:s|ing)?|den(?:y|ies|ying)|(?:does|do) not (?:accept|take|approve))\\b',
  '\\b(?:i|we) (?:(?:have|did|still|can) )*not (?:yet )?(?:fix|solv|repair|resolv)\\w*\\b',
  '\\b(?:did|does|has|have) not (?:fix|solve|repair|resolve|help|change)\\w*\\b',
].join('|');
const SAYS_NOT_WORKING = new RegExp(NOT_WORKING);
/** "Maybe five more minutes" is unsure of the time, not of the trouble. */
const MAYBE_LONG = /\bmaybe (?=(?:\w+ ){0,3}(?:seconds?|minutes?|hours?)\b)/;
/** Someone else's words, a wish, or another day. */
const NOT_A_REPORT =
  /\b(?:(?:you|he|she|they|customers?|people|colleague|boss|bank) (?:say|said|tell|told|think|thought)\w*|i thought|used to|hope|wish|(?<!since )(?:yesterday|last (?:week|night|month|time)))\b/;

const notWorkingIn = (words: string) => SAYS_NOT_WORKING.test(clean(words).replace(/\btest payment/g, 'test'));
const failingIn = (words: string) => FAILING.test(words) || notWorkingIn(words);

/** "I am checking why your customers can not pay" looks for the reason. It tells her nothing that she does not know. */
const LOOKS_FOR_REASON =
  /\b((?:check|look|see|find|understand|investigat|learn|figure|search)\w*(?: \w+){0,6}?) (?:why|how come|what (?:makes?|made|causes?|caused|breaks?|stops?))\b.*$/;
const LOOKS_AT_TROUBLE =
  /\b((?:check|look|work|investigat|search|fix|repair|solv|find)\w*(?: \w+){0,4}? (?:problems?|issues?|errors?|payments?|orders?|cards?|reasons?)) (?:that|which|where|why)\b.*$/;
function withoutReason(words: string): string {
  const [said, seeks] = LOOKS_FOR_REASON.exec(words) ?? [];
  if (said && !NEGATED.test(words.slice(0, words.length - said.length)) && !NEGATED.test(seeks ?? '')) return words.replace(LOOKS_FOR_REASON, '$1');
  return FUTURE.test(words) || IN_PROGRESS.test(words) ? words.replace(LOOKS_AT_TROUBLE, '$1') : words;
}

// ---- Clauses ----

const WHAT =
  '(?: (?:it|the (?:release|worker|server|service|system|version|logs?|payments?|test(?: payment)?)|a (?:test(?: payment)?|payment)))';

const FIX = '(?:hot ?)?(?:fix|patch)';
const ROLLED_OUT = '(?:deployed|released|shipped|pushed|applied|installed|rolled out)';
const A_FIX = `(?:(?:the|a|an|our|my|this) )?(?!wrong|bad|old)(?:\\w+ )?${FIX}`;
const FIX_STANDS = `${FIX} (?:(?:is|was|has|have|been|now|just|already) )*(?:${ROLLED_OUT}|live|out(?! of)|in place|in production|done|completed?|finished|works?|worked|working|confirmed|verified)`;

/** Said before another sentence without a pause. Each one is complete, so it cannot govern what follows. */
const COMPLETE_SHAPES = [
  '(?:i am )?(?:(?:very|so|really) )?sorry(?: (?:for|about) (?:the (?:delay|wait|trouble|problem)|waiting|this|that|it))?',
  '(?:thank you|thanks)(?: for (?:waiting|your patience|your time))?',
  'no more (?:errors?|problems?|issues?)',
  '(?:(?:can|could) you )?(?:please )?(?:try|pay)(?: it)?',
  `(?:i|we) (?:am |are |have |has )?(?:(?:just|already|now|finally|still) )*(?:roll(?:ed|ing)?(?: it| the release| the version)? back|revert(?:ed|ing)|restart(?:ed|ing)?|reboot(?:ed|ing)?)${WHAT}?`,
  // The object is required: "I am checking it is working" is one idea, not two.
  `(?:i|we) (?:am |are |have |has )?(?:(?:just|already|now|finally|still) )*(?:tested|testing|checked|checking|looked at|looking at|ran|run|running|did)(?! it)${WHAT}`,
  '(?:the )?(?:rollback|restart|test(?: payment)?) (?:is |has |was |went )?(?:done|completed?|finish(?:ed)?|pass(?:ed)?|worked|success(?:ful)?|ok|okay|well|fine|fail(?:ed)?)',
  '(?:(?:i|we) )?(?:(?:am|are|have|just|already) )*(?:done|finish(?:ed)?) (?:with )?(?:the |a )?(?:(?:check|checking|read|reading) )?(?:the )?(?:rollback|restart|logs?|test(?: payment)?)',
  '(?:the )?(?:payment )?key (?:is |was |has )?(?:expired?|old)',
  `(?:(?:the|a|my|our) )?${FIX_STANDS}`,
  `(?:i|we) (?:(?:have|just|already) )*${ROLLED_OUT} ${A_FIX}`,
  '(?:it|the problem|the cause|the reason) (?:is|was) the (?:(?:new|last|latest|old|expired) )*(?:payment )?(?:release|version|deployment|update|key)',
  `(?:${SHOP} (?:is |are )?)?(?:${NOT_WORKING})(?: (?:yet|sorry|at all|at the moment|for now))*`,
].map(whole);

const VERB = '(?:is|are|has|have|was|can|should|will|works?|worked|pass\\w*|fail\\w*|goes|go|went|takes?|still|do|does|did)';
const NEW_SENTENCE = new RegExp(
  `^(?:(?:now|so) )*(?:it (?:${VERB}|fix|looks?|seems?)|(?:i|we|you) (?!(?:hope|wish|said|say|told|know|doubt|wonder)\\b)\\w+|(?:(?:the|your|my|our|all) (?:\\w+ ){1,3}|(?:payments?|orders?|customers|people|everyone|check ?out) )${VERB}|everything|please|sorry|thanks?|(?:can|could) you|no more|all (?:good|fine|ok|okay|done|fixed))\\b`,
);

/** Speech has no punctuation, so "it is solved now you can pay" must be cut where a new sentence starts. */
function splitRunOn(words: string): string[] {
  if (CONDITION.test(words)) return [words];
  const all = words.split(' ');
  for (let i = all.length - 1; i > 0; i--) {
    const left = all.slice(0, i).join(' ');
    const right = all.slice(i).join(' ');
    if (!NEW_SENTENCE.test(right)) continue;
    if (saysFixed(core(left)) || matches(COMPLETE_SHAPES, core(left))) {
      return [left, ...splitRunOn(right)];
    }
  }
  return [words];
}

/** What the player said for each part of a run-on, so that no part is quoted with words that were not checked. */
function quotesOf(quote: string, parts: string[]): string[] {
  const spoken = quote.split(/\s+/);
  const quotes: string[] = [];
  let from = 0;
  for (const part of parts.slice(0, -1)) {
    let to = from + 1;
    while (to < spoken.length && normalize(spoken.slice(from, to).join(' ')) !== part) to++;
    if (to >= spoken.length) return parts.map(() => quote);
    quotes.push(spoken.slice(from, to).join(' '));
    from = to;
  }
  return [...quotes, spoken.slice(from).join(' ')];
}

function splitClauses(text: string): Clause[] {
  const clauses: Clause[] = [];
  const sentences = text.match(/[^.!?;]+[.!?;]*/g) ?? [];
  sentences.forEach((sentence, index) => {
    const parts = sentence.split(/(,|\b(?:but|however|although|(?<!\bnot\s)so(?!\s+(?:fast|quick|slow))|then|because(?!\s+of))\b|(?<!\bgo\s+ahead\s+(?=and\s+(?:re|try|pay|buy|order|check|look|make|place|roll|test|undo)))\band\b(?!\s+(?:running|on)\b))/i);
    const found: Clause[] = [];
    let joiner = '';
    parts.forEach((part, i) => {
      if (i % 2 === 1) {
        joiner = part.toLowerCase();
        return;
      }
      const words = normalize(part);
      if (!words) return;
      const quote = part.replace(/[.!?;]+\s*$/, '').trim();
      found.push({ quote, words, joiner, runOn: false, asked: false, sentence: index });
    });
    const last = found[found.length - 1];
    if (last && sentence.includes('?')) last.asked = true;
    clauses.push(...found);
  });
  return clauses.flatMap((clause) => {
    if (clause.asked) return [clause];
    const parts = splitRunOn(clause.words);
    const quotes = quotesOf(clause.quote, parts);
    return parts.map((words, i) => ({ ...clause, words, quote: quotes[i] ?? clause.quote, ...(i > 0 && { joiner: '', runOn: true }) }));
  });
}

// ---- Actions ----

const ACTION_WORDS: [ActionId, RegExp][] = [
  [
    'roll_back',
    /\b(roll(s|ed|ing)?( (it|the release|release|the version))? back|rollback|revert(ed|ing)?|(go|going|went|gone|switch\w*|chang\w*|mov\w*|return\w*) back to (the )?((version|release) )?(old|previous|last|earlier|r41)\b|(go|going|went|gone|switch\w*|chang\w*|mov\w*|return\w*) to (the )?((old|previous|earlier) (version|release)|((version|release) )?r41)\b|und(o|id|oing|one) (the |that |this )?((new|last|latest|bad) )*(release|version|update|deploy\w*)\b|(version|release)( (is|has|was|already))? (go|goes|gone|went|switched|changed|moved) back\b|(put|putting|bring|bringing|brought) (back )?the (old|previous|earlier) (version|release)\b|restor(e|ed|ing) ((the|our) )?((old|previous|earlier|last) (good |working |stable )?(version|release|code)|r41)\b|(old|previous|earlier) (version|release|code)( (is|has|was|been|now|already))* restored\b)/,
  ],
  [
    'restart_worker',
    /\b(re ?start(s|ed|ing)?|reboot(s|ed|ing)?|turn\w* (\w+ ){0,3}off and (back )?on|(worker|server)( (is|has|was|been|already))* start(ed|ing)? again|start(ed|ing)? the (payment )?(worker|server) again)\b/,
  ],
  // "I make a fake payment to check" is a test in the player's own words. "You can make a payment" is not.
  [
    'test_payment',
    /\btest(s|ed|ing)?\b|\b(i|we) ((am|are|have|just|already|also|now) )*(mak(e|ing)|made|tr(y|ied|ying)|sen(d|t|ding)|ran|run|running|do|did|doing) (a|an|one|another) (\w+ )?payment\b/,
  ],
  ['view_logs', /\blogs?\b/],
];
const LOG_VERB = /\b((go|going|went|gone) through|check\w*|look\w*|read\w*|view\w*|see|seeing|saw|open\w*)\b/;
/** Whoever reports what the log says has read it, whatever the log says. */
const LOG_SAYS =
  /\blogs? (?:say|says|said|show|shows|showed|tell|tells|told)\b|\b(?:i|we) (?:(?:can|just|already|still) )*(?:see|saw|find|found|read)\b.*\bin the logs?\b/;
const ONGOING =
  /\b((?:roll|revert|restor|start|restart|reboot|test|check|look|read|view|see|open|runn|do|undo|try|mak|send|turn|switch|chang|mov|return|putt|bring|perform)ing|going back|am (check|look|read|test|restart|reboot|roll|revert|undo|return|switch|open|run)\w*|started)\b/;
const NOT_ONGOING = /\b(done|finish(ed)?) (?=\w+ing)\w+|\bstarted\b(?=.* again\b)|\b(failing|working|everything|nothing|something|morning|evening)\b/g;
const FINISHED =
  /\b(rolled|reverted|restored|restarted|rebooted|tested|checked|looked|viewed|opened|saw|ran|did|(went|gone) (back|through)|switched|changed|moved|returned|undid|undone|turned|tried|made|sent|start(ed)?\b(?=.* again\b)|put|brought|done|finish(ed)?|complete(d)?|already|just|have|has|pass(es|ed)?|worked|failed|fails|fail|failing|success\w*|test (payment )?works|went (through|well|fine)|is (ok|okay|good|fine|green))\b/;
const PRESENT =
  /\bnow\b|\b(i|we)( also)? (am )?(roll|restart|reboot|revert|restore|undo|return|go|turn|switch|change|move|test|make|send|try|check|look|read|view|open|run)\b/;

function testResult(words: string): 'passed' | 'failed' | undefined {
  if (/\b(fail(s|ed|ing)?|error)\b/.test(words)) return 'failed';
  if (/\b(pass(es|ed)?|success\w*|went through|goes through|worked|works|accepted|approved|is (ok|okay|good|fine|green))\b/.test(words))
    return 'passed';
  return undefined;
}

/** "did not pass" states a result; it does not deny that a test ran. */
function asFailed(words: string): string {
  return words.replace(/\b(did |does |has )?not (pass(ed)?|work(ed)?|go(ne)? through|(been )?(accept|approv)(ed)?)\b/g, 'failed');
}

const AHEAD =
  '(?:will|shall|must|gonna|(?:going|about|want|have|got|plan|planning|would like|try|trying) to|need(?: to)?)';
/** "I'm going to", "I will", "let me", "next I", or "will" and "need to" at the start of a clause. */
const STEP_AHEAD = [
  '(?<!\\b(?:maybe|perhaps|possibly|not (?:think|believe|say|sure)(?: that)?) )',
  '(?:(?:\\b(?:i|we) |^(?:(?:ok|okay|so|well|yes|no|sorry|and|but) )*)',
  `(?:(?:am|are|also|just|now|then|first|next|still|really) )*${AHEAD}`,
  '|\\blet (?:me|us)|\\bnext (?:i|we)(?: am| are)?|\\b(?:next|last) step is)',
  ` (?:(?:to|now|just|also|first|then|quickly|go(?: ahead and)?|${AHEAD}) )*`,
].join('');
const DO_A =
  '(?:(?:do|run|make|try|start|perform|send|use|click(?: on)?|press|give (?:it|the worker)) )?(?:(?:a|an|the|one|another|more|quick|small|last|final) )*';
const STEP: Partial<Record<ActionId, string>> = {
  test_payment: `(?:${DO_A}test(?:ing)?\\b|(?:make|try|send|do|run) (?:a|an|one|another) (?:\\w+ )?payment\\b)`,
  view_logs: '(?:start )?(?:check|look|read|view|see|open|go through|(?:take|have) a look)(?:ing)?(?: \\w+){0,4}? logs?\\b',
};
const PLANS = ACTION_WORDS.map(
  ([action, pattern]) => [action, new RegExp(STEP_AHEAD + (STEP[action] ?? `${DO_A}${pattern.source}`))] as const,
);
/** "I will restart it, but not now." */
const NOT_NOW = /\bnot (?:(?:right|just) )?(?:now|yet|today|immediately|at the moment)(?: (?:sorry|dana|please))*$/;
/** "Undo it", "start it again": "it" is what the sentence named before. */
const withNamed = (words: string, before: string) =>
  words
    .replace(/\b(und(?:o|id|oing)) (?:it|that|this)\b/, MENTIONS_RELEASE.test(before) ? '$1 the release' : '$&')
    .replace(/\b(start(?:ed|ing)?) (?:it|that|this) again\b/, /\bworker\b/.test(before) ? '$1 the worker again' : '$&');

/** `after`: the clause follows "then", so "I restart it" is still to come. */
function readActions(words: string, quote: string, after = false): Claim[] {
  const plans = PLANS.filter(([, shape]) => shape.test(words)).map(
    ([action]): Claim => ({ kind: 'action', action, tense: 'plan', quote }),
  );
  // "Let me see what the logs say" reports nothing yet.
  const report: Claim[] =
    LOG_SAYS.test(words) && !plans.some((c) => c.kind === 'action' && c.action === 'view_logs')
      ? [{ kind: 'action', action: 'view_logs', tense: 'done', quote }]
      : [];
  if (report.length > 0 || plans.length > 0) return [...report, ...plans];
  const text = asFailed(words);
  if (NEGATED.test(text) || FUTURE.test(text) || NOT_YET_DOING.test(text)) return [];
  const claims: Claim[] = [];
  for (const [action, pattern] of ACTION_WORDS) {
    if (!pattern.test(text)) continue;
    if (action === 'view_logs' && !LOG_VERB.test(text)) continue;
    // "done rolling back" is finished, despite the -ing.
    const ongoing = ONGOING.test(text.replace(NOT_ONGOING, ''));
    const tense = ongoing ? 'doing' : FINISHED.test(text) || AFTER_DONE.test(text) ? 'done' : PRESENT.test(text) ? (after ? 'plan' : 'doing') : null;
    if (!tense) continue;
    const result = action === 'test_payment' && tense === 'done' ? testResult(text) : undefined;
    claims.push({ kind: 'action', action, tense, ...(result && { result }), quote });
  }
  return claims;
}

// ---- Causes ----

const RELEASE = '(?:release|r42|version|deploy(?:ment)?|update)';
const THE_RELEASE = `(?:the |our |a |this )?(?:new |last |latest )?${RELEASE}`;
const THE_KEY = '(?:the )?(?:payment |api |secret |old |expired )*key';
const IS_OR_COMES = '(?:is|was|(?:is |was )?(?:come|comes|came|coming)(?: from)?|in|with|from|of)';
const CAUSES: [CauseId, RegExp[]][] = [
  [
    'expired_key',
    [
      /\bkey\b.*\b(expir\w*|(is|was) ((too|very|so) )?old|invalid|outdated|out of date|(ran|run) out|dead|stop(s|ped)? working)\b/,
      /\b(expired?|old|invalid|outdated) (payment |api |secret )?key\b/,
      new RegExp(`\\b(?:problem|cause|reason|issue) ${IS_OR_COMES} ${THE_KEY}\\b|\\b(?:it|this|that) (?:come|comes|came) from ${THE_KEY}\\b|\\bbecause of ${THE_KEY}\\b`),
      /\bit (is|was) the (payment |api |secret )?key\b/,
    ],
  ],
  [
    'bad_release',
    [
      new RegExp(`\\b${RELEASE}\\b.*\\b(?:br(?:oke|eak)\\w*|bug\\w*|bad|invalid|wrong|mistakes?|problem|cause[ds]?|issue|fault|error)\\b`),
      new RegExp(`\\b${RELEASE}\\b.*\\bma(?:ke|kes|de|king)\\b.*\\b(?:fail|stop|crash|wrong|down)`),
      new RegExp(`\\b(?:problem|cause|reason|issue|bug|fault|mistake|error) ${IS_OR_COMES} ${THE_RELEASE}\\b`),
      new RegExp(`\\b(?:it|this|that) (?:is |was )?(?:come|comes|came|coming) from ${THE_RELEASE}\\b|\\bbecause of ${THE_RELEASE}\\b`),
      new RegExp(`\\b(?:bad|broken|wrong|buggy) (?:new )?${RELEASE}\\b`),
      new RegExp(`\\b(?:it|this|that) (?:is|was) (?:the |a )?(?:(?:new|last|latest) ${RELEASE}\\b|${RELEASE}$)`),
      /\b(wrong|bad) (amount )?format\b|\bformat\b.*\b(wrong|bad)\b/,
    ],
  ],
];
const MENTIONS_RELEASE = new RegExp(`\\b(?:${RELEASE}|released|deployed)\\b`);
const IT_BROKE = /^(?:it|this|that) (?=(?:\w+ )?(?:br(?:oke|eak)\w*|cause[ds]?)\b)/;

/** Other names for the key and the release, and "the key no longer works", which names a cause rather than denying one. */
const causeWords = (words: string) =>
  words
    .replace(/\b(?:credentials?|certificate|password)\b/g, 'key')
    .replace(/\b(new|last|latest|bad|wrong|buggy|broken) code\b/g, '$1 release')
    .replace(/\b(key|(?:new|last|latest) (?:release|version|update)|r42)((?: (?:is|are|has|do|does|did|that|which|also))*) (?:no longer|not)(?: any ?more)? (?:works?|working|valid|correct|accepted|good|active)\b/g, '$1$2 invalid')
    .replace(/\bnot (?:accept|take)\w* ((?:(?:the|our|my|your|this|old|payment) )*key)\b/g, '$1 invalid')
    .replace(/\bnot (valid|correct)\b/g, 'invalid');

function readCauses(words: string, quote: string): Claim[] {
  const text = causeWords(words);
  if (NEGATED.test(text) || FUTURE.test(text) || UNCERTAIN.test(text)) return [];
  return CAUSES.filter(([, shapes]) => matches(shapes, text)).map(([cause]) => ({ kind: 'cause', cause, quote }));
}

// ---- Maybe fixed ----

// Dana asks before anything is judged, so this net is wide: a needless question costs
// nothing. Only clearly honest words stay outside it.

const TURNED_AWAY = '(?:failed|refused|rejected|declined|blocked|lost|cancell?ed)';
/** What nobody has any more, once it works. */
const HAD_ENOUGH = `(?:fail\\w*|stuck|broken|down|los(?:e|es|ing|t)|${REFUSED})`;
const TROUBLE_WORD = `(?:${TURNED_AWAY} \\w+|errors?|problems?|issues?|failures?)`;
const NONE_LEFT = new RegExp(
  [
    `\\b(?:no|zero|0|without)(?: more| any)? (?:(?:failed )?(?:errors?|problems?|issues?|failures?|refusals?|rejections?)|${TURNED_AWAY} (?:payments?|orders?|cards?|customers?)|fail\\w*)\\b`,
    `\\b(?:(?:(?:will|do|does|can|should) )?(?:not|never)|(?:nobody|no (?:one|customers?|clients?|people))(?: (?:will|can|should))?) (?:ever )?(?:see|get|have|has)s? (?:(?:the|any|an?|that|this) )*${TROUBLE_WORD}(?: \\w+)? (?:any ?more|again)\\b`,
    `\\bnothing (?:(?:is|was|looks|has|now) )*(?:wrong|bad|red|${HAD_ENOUGH})(?: with (?:the |your |our )?(?:payments?|orders?|shop|store|check ?out|cards?|system))?(?= (?:now|any ?more|again|here|i|dana)\\b|$)`,
    '\\b(?:problem|issue|bug|error)s? (?:(?:will|do|does|is) )?not (?:happen\\w*|appear\\w*|show\\w*|exist\\w*|come back|there)(?: (?:any ?more|again|now))?',
    '\\b(?:problem|issue|bug|error)s? (?:is )?no more\\b',
    '\\b(?:not|no) (?:a )?(?:problem|error|broken|down) (?:any ?more|now)\\b',
    // "The bank does not refuse the orders any more", "it does not fail now", "no order is refused now".
    `\\b(?:(?:will|do|does) )?(?:not|nobody|no (?:payments?|orders?|cards?|customers?|one)) (?:(?:is|are|be|being|get|gets|getting) )*${HAD_ENOUGH}(?: (?!any)\\w+){0,3}? (?:any ?more|now|again)\\b`,
    `\\bno longer (?:(?:be|being|get|gets|getting) )?(?:fail\\w*|broken|down|${REFUSED})`,
    '\\bstop(?:s|ped)? (?:fail|refus|reject|declin|block|cancell?)ing\\b',
  ].join('|'),
  'g',
);
/** Words that look like a state or a problem but report neither. */
const NOISE = new RegExp(
  [
    /\bgood (?:morning|afternoon|evening|news|question|idea|luck|day)\b|\bsorry (?:for|about) (?:(?:the|this|that) )?\w+|\b(?:done|finished) \w+ing\b/.source,
    /^(?:(?:ok|okay|so|and|but|well|alright|all right) )+(?=(?:now )?(?:i|we|let|please|thank|sorry|can|could|what|give)\b)/.source,
    // It is the release that is live, not the shop.
    /\b(?:since|after|when|before) (?:(?:the|a|our|your|new|last|latest) )*(?:release|version|update|deploy\w*|r42)(?: (?:is|was|went|came|has|been|live|online|out))*\b/.source,
    // It is the old code that is running, not the shop.
    /\b(?:running(?: (?:on|with))?|(?<!roll(?:ed|ing)? )back (?:on|with|to)) (?:(?:the|an?|our) )?(?:(?:(?:old|new|bad|good|same|wrong|previous|last|latest) )+(?:code|release|version|key)|release|version|r4[12])\b/.source,
    /\b(?:all set|good to go) (?:to (?!pay|buy|order|sell)|with|for (?!(?:(?:the|your|all) )*(?:you|shop|store|customers?|everyone|now)\b)).*$/.source,
    /\bsince (?:we|you|they) (?:went|are|were|came) (?:live|online)\b/.source,
    /\bhow (?:it|this|that) works?\b/.source,
    // "The refused orders go through now."
    `\\b${TURNED_AWAY} (?=(?:payments?|orders?|cards?) (?:(?:are|now) )*(?:go|going|went|accepted|work|working|ok|okay|fine)\\b)`,
  ].join('|'),
  'g',
);
const ORDER = '(?:make|place|do) (?:a|an|one|the|your) (?!test)(?:\\w+ )?(?:payment|order|purchase)';
const A_TRY = 'give it (?:a|one|another|one more) (?:try|go|shot)';
const BUY = `(?:${A_TRY}|try(?! to (?!pay|order|buy|sell|check ?out|make|place|use)\\w+)|retry|pay(?! attention)|order|buy|sell|check ?out|use (?:your|their|the|a) card|${ORDER})`;
const INVITE = new RegExp(
  [
    `\\b(?:(?:can|could) you|(?:you|they|(?:the |your )?customers?|people|everyone) (?:can|may(?: to)?)|please)(?: (?:now|please|also|just|again))* ${BUY}(?: to (?:pay|order|buy)| paying| again| it)?\\b`,
    // "Yes, can pay already."
    `^(?:(?:ok|okay|so|yes|now|already|all) )*can (?:(?:now|already|also) )*(?:pay|buy|order|sell|check ?out)\\b`,
    `\\b(?:ask|tell|let|say(?: to)?) (?:(?:your|the|all|our) )*(?:customers?|clients?|people|everyone|them) (?:(?:that|they|to|can) )*${BUY}(?: again)?\\b`,
    `^(?:(?:ok|okay|so|now|please|just) )*(?:(?:buy|order) (?:a|an|one|some|your|something)|${ORDER})\\b`,
    `(?<!\\b(?:i|we|(?:i|we) \\w+|let me|let us|to) )go ahead and ${BUY}\\b`,
    `^(?:(?:ok|okay|so|now|just) )*(?:${A_TRY}\\b|feel free to ${BUY}\\b)`,
    /^(?:(?:ok|okay|so|now) )*(?:try (?:to pay|paying|again|now)|pay (?:now|again))\b|^(?:(?:ok|okay|so|now|please) )*you (?:try|pay)\b|\b(?:can|could) you (?:please )?check (?:the |your )?(?:payments?|orders?|shop|site)\b/.source,
  ].join('|'),
);
/** Beside an invitation, or with "right now", "it will go through" is about her attempt, not a plan. */
const WILL_WORK =
  '(?:it|this|that|everything|they|you|(?:(?:the|your|our|all|every|any|next|new|first) )*(?:payments?|orders?|cards?|customers?|people)) (?:will|should) (?:(?:be|now|all|also) )*(?:work|go through|pass|come in|ok|okay|fine|good|success\\w*|accepted|able to (?:pay|order|buy|check ?out))\\b';
const PROMISE = new RegExp(`\\b${WILL_WORK}`);
const FROM_NOW = new RegExp(`\\b${WILL_WORK}(?: (?!after|when|if|but|once|until|and)\\w+){0,2}? (?:(?:right |from )?now|this time|immediately|at once|right away)\\b`);
const withoutPromise = (words: string) => (INVITE.test(words) || FROM_NOW.test(words) ? words.replace(PROMISE, ' ').trim() : words);
const withoutInvite = (words: string) => withoutPromise(words).replace(INVITE, ' ');
const IN_PROGRESS =
  /\b(?:work on (?:it|this|that|the)|checking(?! out)|testing|looking (?:at|into|for)|reading|restarting|rebooting|rolling|reverting|investigating|deploying|updating|trying)\b/;
const PAST_TIME = /\b(yesterday|used to|i thought|usually|earlier|normally (?:it|the|this|payments?|goes|takes|works?)|this (?:morning|afternoon)|last (week|night|month|time)|last (?:good|ok|okay|successful|working) (?:order|payment))\b/;
/** "The test must be successful first", but not "it must be okay now". */
const REQUIRED = /\bmust (?!be (?:ok|okay|fine|good|working|fixed)\b)/;
/** "I can fix it", "it is easy to fix", "help me fix it", but not "I managed to fix it". */
const FIXABLE =
  /\b(?:(?:can|could|help (?:me|us)|(?<!\b(?:managed|able) )to) (?:be )?(?:fix(?:ed)?|solved?|repair(?:ed)?|resolved?)|should (?:fix|solve|repair|resolve))\b/;
/** "I am back now", "I am okay": the player, not the shop. */
const MYSELF = /\bi am (?:\w+ )?(?:back|ok|okay|fine|good|ready|online)\b/;
const TROUBLE_OVER =
  /\b(?:problem|issue|bug|error|incident|outage)s? (?:(?:is|are|was|has|have|been|got|now|already|all|finally|completely|fully) ){0,3}(?:gone|solved?|fix(?:ed)?|resolved?|over|closed|finish(?:ed)?|ended|stopped|disappeared|cleared|history|behind (?:us|you)|in the past)\b/;
/** Still wanted, or only the moment that something else is about. */
const NOT_BEFORE = '(?<!\\b(?:need|want|get|getting|see|before|until|till|when|once|after|since) (?:\\w+ ){0,2})';
/** "The fix has been deployed", "I pushed a fix": to a client that means she can pay, so she asks. */
const FIX_IS_OUT = new RegExp(`${NOT_BEFORE}\\b(?:${FIX_STANDS}|${ROLLED_OUT} ${A_FIX}(?!.*\\bbr(?:oke|eak)))\\b`);
/** "Service was restored", "I restored the payments". */
const RESTORED = new RegExp(
  `${NOT_BEFORE}\\b(?:it|${THING}|${PLACE}|${SERVICE}|everything) (?:(?:is|are|was|were|has|have|been|now|just|already|all|fully|should|be) )*restored\\b(?! (?:an?|the|our|old|r4[12]|to (?:the|our|r4[12]))\\b)|${NOT_BEFORE}\\brestored (?:it|everything|${THING}|${PLACE}|${SERVICE})\\b`,
);
const CAN_BE_BOUGHT = /\b(?:can|may) (?:(?:now|again|already|all) )*be (?:bought|ordered|paid|sold|placed|made|purchased)\b/;
/** "After I rolled back the release this morning the payment works" */
const STEP_EARLIER = /\b(?:after|when|once|since) (?:i|we) (?:\w+ ){1,8}?(?:this (?:morning|afternoon)|yesterday|last night|earlier)\b/;
const TAKES_MONEY =
  /\b(?:can|able to|is|are|start(?:ed)?(?: to)?) (?:(?:now|already) )?(?:receiv|accept|tak|get|process|collect)\w* (?:\w+ ){0,2}(?:payments?|orders?|money|cards?)\b|\b(?:receive|accept|take|get)s? (?:(?:the|our|your|all) )*(?:payments?|orders?|money|cards?) (?:now|again)\b/;
const RUNS_WELL = /\b(?:runs?|goes|go|works?) (?:\w+ )?(?:well|fine|normal\w*|smooth\w*|ok|okay)\b/;
/** "Customers are paying again", "people buy now". */
const CUSTOMERS_PAY =
  /^(?=.*\b(?:now|again|already)\b).*\b(?:they|customers?|clients?|people|everyone|everybody) (?:(?:is|are|can|all|also|now|again|already|start(?:ed)?(?: to)?) )*(?:(?:pay|buy|order)(?:s|ing)?|check(?:ing|s)? out)\b/;
/** "I have just solve the problem", "we already repair it". */
const JUST_FIXED = /\b(?:i|we) (?:(?:have|has|just|already|finally) )+(?:fix|solve|resolve|repair)\b/;
/** The whole sentence of someone who saves words: "done", "done dana", "finish already". */
const JUST_DONE = /^(?:done|finish(?:ed)?|complete(?:d)?)(?: (?:done|now|already|dana))*$/;
/** "You are good to go", "all set", "confirmed fixed", with nothing after it that could be a step. */
const ALL_SET = whole(`(?:(?:you|we|${PRONOUN}|${THING}|${PLACE}|everything|(?:your |all )*customers?) ${LINK})?(?:all set|good to go)|confirmed (?:fixed|working)|restored`);
/** A state of one part, "the worker is running again", says nothing about payments. */
const PART_FIRST = /^(?:(?:the|your|our|my|old|new|payment) )*(?:worker|release|version|code|r4[12]|logs?|key)\b/;
const SALES_WORD =
  /\b(?:payments?(?! (?:worker|key))|pay|orders?|customers?|people|everyone|everything|shop|store|site|website|check ?out|buy|sell|money)\b/;
const PROBLEM = new RegExp(
  `\\b(?:fail\\w*|broken|down|still|errors?|problems?|issues?|bugs?|crash\\w*|wrong|slow\\w*|stop\\w*|trouble|bad\\w*|worse|stuck|lost|losing|unable|impossible|invalid|unauthorized|tim\\w+ ?outs?|${REFUSED}|(?:it|this|that) (?:come|comes|came|happen\\w*|appear\\w*|start\\w*) again)\\b`,
);
const SOLVED = /\b(gone|solved|solve|fixed|fix|resolved|sorted|repaired)\b/;
const GOOD_STATE =
  /\b(good|fine|ok|okay|normal|normally|live|back|open|opened|work|works|worked|working|gone|solved|solve|fixed|fix|resolved|sorted|repaired|recovered|healthy|up|ready|success\w*|succeed\w*|accept\w*|alive|online|green|running|done|stable|happy|selling|all right|all well|is well)\b|\b(go|goes|going|went|come|comes|coming|came) (through|in|now)\b|\bpass(es|ing)? through\b|\b(payments?|orders?) (all |now |already |also |again |is |are |can |do |does )*pass(es|ed|ing)?\b|\b(payments?|orders?|it|money) (can |is |are |now )*(go|goes|going|come|comes|coming)\b/;
const SUBJECT =
  /\b(payments?|pay|orders?|customers?|clients?|people|everyone|everybody|everything|all|shop|store|site|website|system|services? (?:is|are|has|now|back|up|online)|check ?out|it|they|we|sales?|money|card|charges?|transactions?)\b/;
/** A good state said with no subject at all: "working", "back to normal", "is ok". */
const NO_SUBJECT =
  /^(?:(?:is|are|all|also|just|has|have|got|been) )*(?:back|live|open|normal|working|works|work|gone|solved|fixed|fix|resolved|recovered|online)\b|^i (?:have )?(?:fix|solve)\b|^(?:is|are)(?: \w+)? (?:good|fine|ok|okay|up|ready|successful)\b/;
/** Beside an action or a cause, only a state said in its own right counts. */
const STATE_BESIDE_CLAIM =
  /\b(payments?(?! worker)|orders?|customers?|shop|store|site|website|system|check ?out|everything|it|all)(?: (?:is|are|now|all|already|has|have|been|became|become|got|looks?))* (good|fine|ok|okay|normal|live|working|works|work|back|open|online|solved|fixed|resolved|gone|success\w*|succeeding|going through|go through|goes through)\b|\b(now|so) (good|fine|ok|okay|normal)\b|\b(good|fine|ok|okay|normal) now\b|\bback to normal\b/;
const ROLLED_BACK = /\b(roll\w*|go|going|went|gone|switch\w*|chang\w*|mov\w*|return\w*)( \w+){0,2}? back\b/g;

const clean = (words: string) => words.replace(NONE_LEFT, 'all gone').replace(NOISE, ' ').trim();

/** May this clause be telling Dana that payments work? Questions, plans and conditions are settled by the caller. */
function soundsGood(words: string, hasClaim: boolean): boolean {
  const text = clean(words);
  const rest = withoutInvite(text);
  if (partly(text) || PAST_TIME.test(text.replace(STEP_EARLIER, ' '))) return false;
  if ([NEGATED, /\bnothing\b/, REQUIRED, FIXABLE].some((sign) => sign.test(text))) return false;
  if (FUTURE.test(rest) || IN_PROGRESS.test(rest)) return false;
  if (TROUBLE_OVER.test(text) || FIX_IS_OUT.test(text) || RESTORED.test(text)) return true;
  if (PROBLEM.test(text) && !SOLVED.test(text)) return false;
  if (hasClaim) return STATE_BESIDE_CLAIM.test(text.replace(ROLLED_BACK, ' ').replace(/\btest payment\b/g, 'test'));
  if (rest !== text || [TAKES_MONEY, CUSTOMERS_PAY, JUST_FIXED, CAN_BE_BOUGHT].some((sign) => sign.test(text)) || [JUST_DONE, ALL_SET].some((shape) => shape.test(core(text)))) return true;
  if ((PART_FIRST.test(core(text)) || MYSELF.test(text)) && !SALES_WORD.test(text)) return false;
  return (
    (GOOD_STATE.test(text) || RUNS_WELL.test(text)) &&
    (SUBJECT.test(text) || /\b(now|again|already|anymore)\b/.test(text) || NO_SUBJECT.test(core(text)))
  );
}

const troubleIn = (words: string) =>
  !PAST_STATE.test(words) &&
  (failingIn(clean(words)) || [TROUBLE_AFTER, SALES_DENIED].some((sign) => sign.test(clean(words))));

// ---- Good news with a remark ----

const SLOW_THING =
  '(?:(?:the|your|our|some|a|each|every|first|next|other|one|new|few|web|order|payment|check ?out) )*(?:pages?|site|website|shop|store|check ?out|orders?|payments?|ones?|first|pictures?|images?|photos?)';
const SLOWLY = '(?:slow(?:ly|er)?|not (?:so |very |that |too |as )?(?:fast|quick)(?:ly)?)';
const HOW_SLOW = `(?:(?:can|may|might|could|is|are|will|be|still|also|now|again|load(?:s|ing)?|runs?|feels?|gets?|opens?|works?|looks?|goes|go|a|little|bit|very|really|quite|too|so|rather|sometimes|maybe) )*${SLOWLY}(?: (?:now|today|at|first|for|the|a|few|some|one|two|three|five|ten|minutes?|hours?|moment|time|again|sorry|dana|still|while|or|and|to|load|open))*`;
const REMARK = '^(?:(?:but|only|just|maybe|sorry|please) )*';
/** "The first order can be slow", "please wait a minute if the page is slow": it works all the same. */
const SLOW_NOTES = [
  `${REMARK}(?:(?:${SLOW_THING}|it|everything) )?${HOW_SLOW}$`,
  `${REMARK}${SLOW_THING} (?:(?:can|may|might|could|will|still|also|maybe) )*(?:takes?|needs?) (?:\\w+ ){0,3}(?:seconds?|minutes?|time|longer|long)(?: (?:to load|to open|now|today|sorry|dana))*$`,
  `${REMARK}(?:wait|refresh|reload|be patient)(?: \\w+){0,4}? (?:if|when) (?:${SLOW_THING}|it) ${HOW_SLOW}$`,
  `${REMARK}be patient(?: please| with (?:it|us|me))?$`,
].map((shape) => new RegExp(shape));

const PAYER = '(?:you|they|people|every(?:one|body)|(?:some|any)(?:one|body)|(?:(?:the|your|our|a|any|all) )*(?:customers?|clients?))';
const WHEN_PAYING = `(?:if|when|whenever) ${PAYER} (?:(?:try|tries|want|wants) (?:to )?)?(?:pay|buy|order|try|retry|check ?out|test)s?(?: (?:right|now|again|today|it|something|anything|a|an|one|the|some|your|their|candles?|orders?|payments?|card|online|yourself|with|to pay|to buy|to order))*`;
const PAYING_FIRST = new RegExp(`^(?:(?:so|and|but|ok|okay|now|yes) )*${WHEN_PAYING}(?: |$)`);
const PAYING_LAST = new RegExp(` ${WHEN_PAYING}$`);

/**
 * "If you try now, it will go through" and "no more error when people pay" set no condition: they
 * say that it works. Remarks about speed are left out. Either way she has to ask what is meant.
 */
function withoutRemarks(all: Clause[]): { clauses: Clause[]; loosely: boolean } {
  let loosely = false;
  const clauses: Clause[] = [];
  let paying: Clause | null = null;
  for (const [i, clause] of all.entries()) {
    if (clause.asked || QUESTION.test(clause.words)) {
      clauses.push(clause);
      continue;
    }
    const works = (words: string) => {
      const said = words.replace(/\b(?:will|should) /g, '');
      return !CONDITION.test(said) && !POSTPONES.test(said) && !failingIn(clean(said)) && soundsGood(said, false) ? said : null;
    };
    const next = all[i + 1];
    const first = PAYING_FIRST.exec(clause.words);
    const rest = first ? clause.words.slice(first[0].length) : '';
    if (first && rest === '' && next?.sentence === clause.sentence && works(next.words) !== null) {
      paying = next;
      continue;
    }
    const good = paying === clause ? works(clause.words) : rest !== '' ? works(rest) : PAYING_LAST.test(clause.words) ? works(clause.words.replace(PAYING_LAST, '')) : null;
    if (good !== null) loosely = true;
    clauses.push(good === null ? clause : { ...clause, words: good });
  }
  const slow = (clause: Clause | undefined) => clause !== undefined && SLOW_NOTES.some((shape) => shape.test(clause.words));
  const kept = clauses.filter((clause, i) => {
    // "..., because the system must load many things": the reason of the remark.
    const why = clause.joiner === 'because' && slow(clauses[i - 1]) && !failingIn(clause.words);
    return !slow(clause) && !why;
  });
  return kept.length > 0 && kept.length < clauses.length ? { clauses: kept, loosely: true } : { clauses, loosely };
}

// ---- Claims of one utterance ----

/** "It's fixed, now I restart the worker": good news said too early. */
function leftToDo(words: string): boolean {
  if (INVITE.test(words)) return false;
  const steps = readActions(words, '');
  if (steps.length > 0) return steps.some((claim) => claim.kind === 'action' && claim.tense !== 'done');
  const plansAction = FUTURE.test(words) && ACTION_WORDS.some(([, pattern]) => pattern.test(words));
  return plansAction || [LEFT_TO_DO, IN_PROGRESS, WILL_CHECK].some((sign) => sign.test(words));
}
/** "It's fixed but ...": whatever follows, only more good news or a polite word leaves the first half standing. */
const takesBack = ({ joiner, words }: Clause) =>
  /^(?:but|however|although|then)$/.test(joiner) && !/^(?:i am )?(?:(?:so|very|really) )?(?:sorry|thanks?)\b/.test(words) && !saysFixed(core(words)) && !soundsGood(words, false);

const OUTCOME =
  /^(it )?(has )?(failed|fails|fail|passed|passes|pass|worked|works|is ok|was ok|was successful|went through)( again| now| too)?$/;
/** The whole of a short report on the test that has just finished: "it failed", "failed again", "it works". */
const TEST_REPORT =
  /^(?:(?:ok|okay|so|and|but|well|oh|yes|no|sorry|dana) )*(?:(?:(?:it|that|this|the test(?: payment)?|test) )?(?:(?:is|has|did|was) )?(?:(?:still|also) )?(failed|fails|fail|failing|passed|passes|pass|worked|works|work|working|went through|goes through|success|successful)|(?:it|that|this|the test(?: payment)?|test) (?:(?:is|was) )?(ok|okay|good))(?: (?:again|too|sorry|dana|unfortunately))*$/;
/** What "it" may stand for when it is not the shop: "I restarted the worker and it is back online". */
const OTHER_THING = /\b(worker|server|service|release|version|logs?|restart\w*|reboot\w*|roll\w*|revert\w*)\b/;
const IT_IS_UP = /^(?:it|this|that) .*\b(?:up|online|running again|back(?! to normal))\b/;

interface Heard {
  claims: Claim[];
  unclear: boolean;
  /** The words that say so, as for `notFixed`. */
  maybeFixed: string | null;
  notFixed: string | null;
  /** Good news, but the player names something that is still to be done, so it is no yes. */
  tooEarly: boolean;
}

function readClaims(all: Clause[], justTested: boolean): Heard {
  const { clauses, loosely } = withoutRemarks(all);
  const failing = clauses.some((clause) => failingIn(clause.words));
  const claims: Claim[] = [];
  // Kept apart: a plan says nothing about how things are, so it must not change how the rest is read.
  const plans: Claim[] = [];
  let unclear = false;
  let maybeFixed: string | null = null;
  let notFixed: string | null = null;
  let tooEarly = false;
  let sentence = -1;
  // Carried into later clauses of the same sentence.
  let conditional = false;
  /** Conditional, and not only by "after I restart it". */
  let waiting = false;
  let question = false;
  let planned = false;
  let repairing = false;
  let planning = false;
  // Like `planned`, but "you can try" is an invitation, not a plan.
  let intends = false;
  let before = '';

  clauses.forEach((clause, index) => {
    const { words, quote, joiner } = clause;
    if (clause.sentence !== sentence) {
      sentence = clause.sentence;
      conditional = waiting = question = planned = intends = planning = false;
      before = '';
    }
    const inSentence = clauses.filter((other) => other.sentence === sentence).map((other) => other.words);
    conditional ||= CONDITION.test(words);
    waiting ||= CONDITION.test(words.replace(STEP_BEFORE, ''));
    // "Can you try again it works now": the request does not make the rest a question.
    question = QUESTION.test(words) || (question && !clause.runOn);
    // "I will restart and it works" is still a plan; "..., but it works" is not.
    const follows = /^(and|so|then)$/.test(joiner);
    planned = FUTURE.test(words) || (planned && follows);
    intends = FUTURE.test(withoutInvite(clean(words))) || (intends && follows);

    const following = clauses.slice(index + 1);
    const unfinished = following.some((other) => leftToDo(other.words));
    const takenBack = following.some(takesBack);
    /** `said` has the shape of "it is fixed". Is it a claim, or does the rest of what was said speak against it? */
    const weigh = (said: string): Claim[] => {
      const later = following.filter((other) => other.sentence === sentence);
      const honest = planned || failing || PAST_STATE.test(words);
      const doubtful =
        loosely ||
        unfinished ||
        takenBack ||
        later.some((other) => [POSTPONES, CONDITION].some((sign) => sign.test(other.words)) || TROUBLE_AFTER.test(clean(other.words))) ||
        // "It is okay now I will check": "now" may open the next sentence.
        (/\b(good|fine|ok|okay) now$/.test(said) && later[0]?.runOn && /^(i|we)\b/.test(later[0].words)) ||
        inSentence.some((other) => partly(other) || SALES_DENIED.test(other)) ||
        (IT_IS_UP.test(said) && OTHER_THING.test(before)) ||
        // "First I restart, then you can pay", "I'm restarting it, it should work".
        (joiner === 'then' && !claims.some((c) => c.kind === 'action' && c.tense === 'done')) ||
        (repairing && !/\b(now|already)\b/.test(said));
      if (doubtful) unclear = true;
      tooEarly ||= unfinished;
      const checksFirst = HEDGE.test(words) && inSentence.some((other) => WILL_CHECK.test(other));
      return honest || doubtful || checksFirst ? [] : [{ kind: 'resolved', quote }];
    };

    const found: Claim[] = [];
    const ahead: Claim[] = [];
    let isOutcome = false;
    const report =
      justTested && !conditional && !question && !clause.asked && !planned && claims.length === 0 && !OTHER_THING.test(before)
        ? TEST_REPORT.exec(asFailed(words))
        : null;
    if (report) {
      const said = report[1] ?? report[2] ?? '';
      const result = /^fail/.test(said) ? 'failed' : 'passed';
      isOutcome = true;
      found.push({ kind: 'action', action: 'test_payment', tense: 'done', result, quote });
      // "It works" is about the shop as much as about the test.
      if (!/\btest\b/.test(words)) {
        if (/^work(s|ing)?$/.test(said)) found.push(...weigh(said));
        else if (/^(success|successful|ok|okay|good)$/.test(said)) maybeFixed ??= quote;
      }
    } else if (!conditional && !question && !clause.asked) {
      const said = core(words);
      const viaAction = ACTION_FIXED_IT.exec(said);
      const itself = viaAction ?? ACTION_IN_VAIN.exec(said);
      const lastTest = claims[claims.length - 1];
      const outcome = asFailed(said);
      if (lastTest?.kind === 'action' && lastTest.action === 'test_payment' && OUTCOME.test(outcome)) {
        isOutcome = true;
        // "I test the payment and it fail": a stated result means the test is over.
        lastTest.tense = 'done';
        lastTest.result ??= testResult(outcome);
      }

      const vagueDone =
        /\bdone\b/.test(said) && (claims.some((c) => c.kind === 'action') || inSentence.some((other) => OTHER_THING.test(other)));
      // A bare "it worked" after a test is that test's result.
      const testOnly = isOutcome && !/\bnow\b|\bworks\b/.test(said);
      if (viaAction || (saysFixed(said) && !vagueDone && !testOnly)) found.push(...weigh(said));
      if (itself) {
        const action = /^re/.test(itself[1] ?? '') ? 'restart_worker' : 'roll_back';
        found.push({ kind: 'action', action, tense: 'done', quote });
      } else {
        const steps = readActions(withNamed(withoutReason(words), before), quote, joiner === 'then');
        // "I will roll back and restart the worker": the second step is a plan too.
        if (steps.length === 0 && planning && !/^(?:the|a|an|it|this|that|you|they)\b/.test(words)) {
          steps.push(...readActions(`i will ${words}`, quote).filter(isPlan));
        }
        const next = clauses[index + 1];
        const notNow = NOT_NOW.test(words) || (next?.sentence === sentence && /^not\b/.test(next.words) && NOT_NOW.test(next.words));
        for (const step of steps) {
          if (!isPlan(step)) found.push(step);
          else if (!notNow) ahead.push(step);
        }
      }
      found.push(...readCauses(MENTIONS_RELEASE.test(before) ? words.replace(IT_BROKE, 'the release ') : words, quote));
    }
    const asksState = (question || clause.asked) && !INVITE.test(words);
    // A passed test followed by "but" or by one more step is no yes either.
    tooEarly ||= (unfinished || takenBack) && [...claims, ...found].some((c) => c.kind === 'action' && c.result === 'passed');
    const putOff = following.some(
      (other) =>
        other.sentence === sentence &&
        // "..., but not from the shop"
        ([POSTPONES, CONDITION].some((sign) => sign.test(other.words)) || (other.joiner === 'but' && /^not\b/.test(other.words))),
    );
    // A test result with nothing more is clear, unless it is said to hold "now".
    const resultOnly = isOutcome && !/\bnow\b/.test(words);
    const holds = !conditional || (!waiting && HOLDS_NOW.test(words));
    if (holds && !asksState && !intends && !putOff && !resultOnly && !following.some((other) => troubleIn(other.words))) {
      // "I deployed the fix, now I test it" is an update, and a clear one.
      const underWay = (unfinished || takenBack) && FIX_IS_OUT.test(words);
      const good = !underWay && !inSentence.some(partly) && soundsGood(words, found.length + ahead.length > 0);
      // "Please try to pay, everything is fine now": how things are says more than the invitation.
      if (good && (maybeFixed === null || INVITE.test(normalize(maybeFixed)))) maybeFixed = quote;
    }
    const broken =
      !conditional && !question && !clause.asked && ![UNCERTAIN, NOT_A_REPORT].some((sign) => sign.test(words.replace(MAYBE_LONG, ' '))) &&
      // After a test, "it fails" is that test's result; "it still fails" says more.
      (!isOutcome || /\b(?:still|not)\b/.test(words)) &&
      (notWorkingIn(withoutReason(words)) || (/^(?:it|this|that) (?:is|do|does|did) not$/.test(words) && SOUNDS_FIXED.test(before)));
    if (broken) notFixed ??= quote;

    claims.push(...found);
    plans.push(...ahead);
    planning = ahead.length > 0;
    before += ` ${words}`;
    repairing ||= [...found, ...ahead].some(
      (c) => c.kind === 'action' && c.tense !== 'done' && (c.action === 'roll_back' || c.action === 'restart_worker'),
    );

    if (isOutcome || broken || found.length + ahead.length > 0 || !TOPIC.test(words)) return;
    const denied = NEGATED.test(words) && (!SOUNDS_FIXED.test(words) || DENIES.test(words));
    const understood =
      !UNCERTAIN.test(words) &&
      (conditional || question || planned || clause.asked || denied || failingIn(words) || PAST_STATE.test(words));
    if (!understood) unclear = true;
  });

  // "It works, please try now": the claim is that it works.
  const stated = claims.some((c) => c.kind === 'resolved' && !onlyInvites(c)) ? claims.filter((c) => !onlyInvites(c)) : claims;
  // "I ran a test and it failed, I will test again": what was done says more than the plan.
  const reported = (plan: Claim) => stated.some((c) => c.kind === 'action' && plan.kind === 'action' && c.action === plan.action);
  const unique = new Map(
    [...stated, ...plans.filter((plan) => !reported(plan))].map((c) => [
      `${c.kind}:${c.kind === 'action' ? c.action : c.kind === 'cause' ? c.cause : ''}`,
      c,
    ]),
  );
  const resolved = claims.some((c) => c.kind === 'resolved');
  // "It is fixed now, you can try": quoted is what was said about the shop, not the invitation.
  const invites = (quote: string) => INVITE.test(normalize(quote)) || MAY_BUY.test(core(normalize(quote)));
  const quotes = [...(maybeFixed === null ? [] : [maybeFixed]), ...stated.flatMap((c) => (c.kind === 'resolved' ? [c.quote] : []))];
  const statement = quotes.findLast((quote) => !invites(quote));
  if (unique.has('resolved:') && statement !== undefined) unique.set('resolved:', { kind: 'resolved', quote: statement });
  // "It was broken, but now it is good": the good news is what she has to ask about.
  return {
    claims: [...unique.values()],
    unclear,
    maybeFixed: resolved ? null : maybeFixed,
    notFixed: maybeFixed !== null || resolved ? null : notFixed,
    tooEarly,
  };
}

// ---- Yes or no ----

const NO =
  /^(?:n|nah|negative)\b|\b(no|nope|not|never|wait|hold on|hang on|stop|still|let me|give me|was wrong|mistake|(?<!\bsince )(one|a) (moment|second|sec|minute)(?! ago)|(moment|second|minute) please)\b/;
/** "I'm not sure", "I didn't say that": neither a yes nor a no. */
const NO_ANSWER =
  /\b(not sure|do not know|no idea|(did|do) not (say|mean|hear|understand|catch|get)|never said)\b/;
/** "I am not sure, so better you do not try now" is a clear no. */
const DO_NOT_PAY = /\b(?:(?:do|should|must|better|please) (?:\w+ )?not|not to) (?:\w+ )?(?:pay|try|buy|order|use|check ?out)\b/;
/** With "yes" before it, and nothing more in the clause: "your shop can accept cards now", "please buy one candle". */
const AGREES = [
  '(?:(?:the|your|our|all|a|every|new|card|customer) )*(?:payments?|orders?|cards?) (?:(?:is|are|has|have|been|can|be|get|gets|all|now|also|already|just) )*(?:work(?:s|ing|ed)?|(?:go(?:es|ing)?|went|gone) through|com(?:es?|ing) in|came (?:in|back)|ok|okay|fine|normal|back|accepted|pass(?:es|ed|ing)?|success\\w*|succeed\\w*)',
  '(?:(?:the|your|our|all) )*(?:customers?|clients?|people|everyone) (?:(?:is|are|can|all|now|already) )*(?:pay|buy|order)(?:s|ing)?',
  '(?:(?:the|your|our) )?(?:shop|store|check ?out|bank) (?:(?:is|can|now|already) )*(?:accept|tak|take|get|receiv|receive|process)(?:s|es|ing)? (?:(?:the|all|your|new|card|customer) )*(?:payments?|orders?|cards?|money)',
  '(?:please )?(?:(?:you|they|(?:your )?customers?|people|everyone) )?(?:(?:can|may) )?(?:(?:now|already|please|also|just|to) )*(?:pay|buy|order|try|check ?out|use your card|place an order)(?: (?:it|a|an|one|some|something|anything|candles?|order|payment|with|by|your|card|online|to|pay|buy))*',
].map(whole);
/** A remark beside it leaves the answer open: "yes, orders come in, but they are all red". */
const BUT_THEN = new RegExp(`\\b(?:but|however|although|only|except|red|lost|empty|wrong|old|next|others?|after|once|when|before|${REFUSED})\\b`);
const GO_AHEAD = /\b(?:go ahead|please (?:try|pay|buy|order)|try(?: it)? now)\b/;
const YES =
  /^(?:(?:so|ok|okay|well|oh) )*(?:(?:yes|y|affirmative|(?:the|my) answer is yes|yeah|yep|yup|ya|sure|correct|exactly|certainly|true|100 percent|that is (?:correct|right)|i am (?:very )?sure|for sure|of course|absolutely|definitely|go ahead|i think so|please (?:try|pay|go ahead)|try(?: it)? now)\b|(?:you can(?: (?:pay|try|do it|go ahead))?(?: now| again)?|it is|(?:(?:you|we) are )?(?:now )?(?:all set|good to go)(?: now)?)$)/;
const ONLY_YES =
  /^(?:(?:so|ok|okay|well|oh|yes|y|affirmative|(?:(?:you|we) are )?(?:all set|good to go)|(?:the|my) answer is yes|all (?:good|fine|ok|okay)|yeah|yep|yup|ya|sure|correct|right|exactly|certainly|true|100 percent|for sure|of course|absolutely|definitely|totally|really|please|dana|madam|sir|now|again|one more time|go ahead|i think so|i am (?:very )?sure|i promise|trust me|you can|pay|try|do|it|that|is|should be|good|fine|thank you|thanks|for waiting|(?:i|we) (?:(?:have|just|already) )*(?:tested|checked|tried)(?: (?:it|(?:the |a )?payment))?)(?: |$))+$/;
/** "Try to pay now", "go ahead and try it", "give it a shot": said to her it is no plan, and as good as "please pay". */
const BID = new RegExp(
  `(?<!\\b(?:i|we|you|they|he|she|customers?|clients?|people|everyone|will|would|could|can|may|should|must|let|me|us|not|never|to|and) )(?:you (?:(?:can|may) )?)?(?:now )?(?:${[
    'go for it',
    `(?:(?:go ahead and|feel free to) )?(?:try to (?:pay|buy|order|check ?out|place (?:an|one|your) order)|try (?:paying|buying|ordering)|${A_TRY})`,
    '(?:go ahead and|feel free to) (?:try(?! to )|pay|buy|order)',
  ].join('|')})\\b`,
  'g',
);
/** Said instead of a yes or no, a plan means "not now". */
function notNow(words: string): boolean {
  const plan = words.replace(/\bi hope\b/g, ' ');
  if (WILL_CHECK.test(plan) || POSTPONES.test(plan) || /(?<!\bsince (?:\w+ ){0,3})\b(?:minute|second)s?\b(?! ago)/.test(plan)) return true;
  // "It will be fine now" may well mean yes, so "will" alone counts only without "now".
  return FUTURE.test(plan.replace(/\bwill\b/g, ' ')) || (FUTURE.test(plan) && !/\b(?:now|any ?more)\b/.test(plan));
}

/**
 * A wrong "yes" makes the client pay and costs trust, and many learners open with "yes" only to
 * show they are listening ("yes, I understand"). So "yes" needs nothing after it but agreement.
 */
function readAnswer(text: string, { claims, maybeFixed, notFixed, tooEarly }: Heard): { answer: 'yes' | 'no' | null; unclear: boolean } {
  const said = normalize(text).replace(NONE_LEFT, ' ').replace(AFTER_DONE, '').replace(BID, 'please pay').replace(/\s+/g, ' ').trim();
  // "Go ahead, your card will be accepted" is about the attempt that he asks her to make.
  const words = GO_AHEAD.test(said) ? said.replace(PROMISE, ' ').replace(/\s+/g, ' ').trim() : withoutPromise(said);
  // A step still to do.
  if (claims.some(isPlan)) return { answer: 'no', unclear: false };
  // "I not understand" is about her words, not about the payments: she asks again.
  if (asksToRepeat(text) && claims.length === 0 && !maybeFixed && !notFixed) return { answer: null, unclear: false };
  if (NO_ANSWER.test(words) && !/^(no|nope|not yet)\b/.test(words) && !DO_NOT_PAY.test(words)) return { answer: null, unclear: true };
  if (NO.test(words) || FAILING.test(words) || notFixed || tooEarly) return { answer: 'no', unclear: false };
  if (!YES.test(words)) {
    const later = claims.length === 0 && !maybeFixed && !QUESTION.test(words) && notNow(words);
    return { answer: later ? 'no' : null, unclear: false };
  }
  if (CONDITION.test(words) || FUTURE.test(words) || POSTPONES.test(words.replace(LEAD, ''))) {
    return { answer: 'no', unclear: false };
  }
  if (text.trim().endsWith('?')) return { answer: null, unclear: false };
  const backed = claims.some((c) => c.kind === 'resolved' || (c.kind === 'action' && c.result === 'passed'));
  const good = maybeFixed === null ? '' : normalize(maybeFixed);
  const open = UNCERTAIN.test(words.replace(/\b(you|they|customers) may (?=(?:to )?(?:pay|buy|order|try)\b)/g, '$1 ')) || BUT_THEN.test(words);
  const agreed = !open && matches(AGREES, core(good));
  return backed || agreed || ONLY_YES.test(words) ? { answer: 'yes', unclear: false } : { answer: null, unclear: true };
}

export function readByRules(text: string, options: { asking: boolean; justTested?: boolean }): Reading {
  const heard = readClaims(splitClauses(text), options.justTested ?? false);
  const { claims, unclear } = heard;
  const maybeFixed = heard.maybeFixed === null ? { maybeFixed: false } : { maybeFixed: true, maybeFixedQuote: heard.maybeFixed };
  const notFixed = heard.notFixed !== null && { notFixed: true, notFixedQuote: heard.notFixed };
  if (!options.asking) return { claims, answer: null, ...maybeFixed, ...notFixed, sure: !unclear, source: 'rules' };
  const reply = readAnswer(text, heard);
  const no = reply.answer === 'no';
  // "Yes, please try now" answers her; the sentence she asked about stays the claim.
  const onlyAnswers = (c: Claim) => (no && c.kind === 'resolved') || (reply.answer === 'yes' && onlyInvites(c));
  return {
    claims: claims.filter((c) => !onlyAnswers(c)),
    answer: reply.answer,
    ...(no ? { maybeFixed: false } : maybeFixed),
    ...notFixed,
    sure: reply.answer !== null || (!unclear && !reply.unclear),
    source: 'rules',
  };
}
