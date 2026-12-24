/**
 * Can Dana understand these words as English? A rough count against a short list.
 * Weak English must always pass: telling a learner that their English is not
 * English would be cruel, while small talk about foreign words does no harm.
 */

const list = (words: string) => new Set(words.trim().split(/\s+/));

const COMMON = list(`
  i you she it we they my your his her our their this that these those here there
  who what when where why how which and but if because then than too also very just not never ever only
  is are were been being did does done have has had could would should shall might must
  of from with without about after before again against into over under out off up down for between during since until
  all any both each every everyone everybody everything some someone something nobody nothing anything none other another same
  more most much many less few little bit lot enough again now today tonight yesterday tomorrow soon later still yet already always
  one two three four five six seven eight nine ten first last next half
  yes yeah yep yup yea ya no nope nah ok okay okey k sure maybe perhaps probably almost exactly correct right wrong true false
  hi hello hey bye goodbye thanks thank please pls plz sorry excuse welcome madam sir miss dear friend boss lord god
  good great bad fine nice cool perfect better best worse ready busy happy sad angry afraid nervous tired calm new old big small long short
  fast slow easy hard difficult important possible impossible different clear normal strange broken full empty open close closed
  hold hurry relax retry whatever awesome cheers roger huh brb
  be go going gone went come came coming get got give given gave take taken took make made put see seen saw look find found know knew known
  think thought say said tell told ask answer talk speak spoke hear heard listen read write wrote written understand understood mean
  want need like love hate hope wish try tried help work wait stay stop start begin finish end keep leave left let call
  use turn change move bring send sent run ran show happen feel believe promise remember forget forgot learn check
  buy bought sell sold pay paid order cost lose lost win won cancel refund charge accept refuse reject decline
  fix solve repair resolve break broke fail pass test restart reboot reload refresh update upgrade deploy release roll rollback back
  revert log logs worker key expire version button click press screen page site website shop store server service system
  computer phone line internet network code data database setting config configuration file tool bug issue problem error
  payment bank card money cash dollar amount number format gateway request message email candle candles customer client people person
  man woman team manager engineer developer colleague company job name time day night morning evening week month year hour minute second moment
  thing way part side place reason cause result status red green live online offline
  idea question word english language school home house room water coffee food
  dana
  trust absolutely definitely certainly honestly patience patient merry christmas holiday worry breathe intern blame human assure apologize apology swear joke funny
  affirmative negative restore patch hotfix
  gonna wanna gotta gimme dunno idk im ive id ill youre dont doesnt didnt isnt wasnt cant couldnt wont wouldnt thats whats lets
  u ur thx ty wat pardon oops wow damn shit hell lol
  invalid unauthorized unknown trouble mistake fault serious quick quickly slowly really actually finally again together alone around
  investigate confirm continue complete success successful
`);

/** English, but just as common in some other language, so they say nothing either way. */
const SHARED = list('a an as at am be by can do die for he hang in me may man no on or per so the to was will');

const NOISE = /^(?:h+m+|m+h*m+|u+[hm]+|a+h+|o+h+|e+r+m*|(?:ha)+h?|a+w+|u+g+h+)$/;
const ENDINGS = /(?:s|es|d|ed|r|er|ly|ing|ning|ting|ping)$/;

function isKnown(word: string): boolean {
  if (/^\d+$|^r4[12]$/.test(word) || COMMON.has(word) || NOISE.test(word)) return true;
  if (/^[a-z]{3,}ing$/.test(word)) return true;
  const stem = word.replace(/ie[sd]$/, 'y').replace(ENDINGS, '');
  return stem.length > 1 && stem !== word && (COMMON.has(stem) || COMMON.has(`${stem}e`));
}

const AGAIN = '(?:again|one more time|once more)';
/** "Please say again", "I not understand", "can you speak more slow": the player lost what Dana said. */
const LOST = new RegExp(
  [
    '\\b(?:not|no|never)(?: (?:really|quite|well|can|clear\\w*))* (?:understand|understood|catch|follow|hear)\\b(?! back)',
    '(?<!\\bi )\\brepeat\\b|\\bpardon\\b|\\b(?:slowly|slower|more slow|slow down|my english)\\b',
    `(?<!\\bi )\\b(?:say|tell me|explain)(?: (?:it|that|this|me|please))* ${AGAIN}\\b`,
    '\\bwhat (?:(?:did|do|are) )?you (?:just )?(?:say|said|saying|mean)\\b',
    '\\b(?:easy|easier|simple|simpler) (?:english|words)\\b',
    `^(?:(?:sorry|please|dana|what) )*${AGAIN}(?: (?:please|sorry|dana))*$`,
  ].join('|'),
);

export function asksToRepeat(text: string): boolean {
  const words = text
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/n't\b|\bcannot\b|\b(?:do|did|ca)nt\b/g, ' not')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  return LOST.test(words);
}

export function soundsEnglish(text: string): boolean {
  // Not in the list: "y" is also a word of Spanish.
  if (/^[^\p{L}\p{N}]*[yn][^\p{L}\p{N}]*$/iu.test(text)) return true;
  const words = text
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/\b(?:ca|wo)n't\b|n't\b/g, ' not')
    .replace(/'(?:m|re|ll|ve|d|s)\b/g, '')
    .match(/[\p{L}\p{M}\p{N}']+/gu);
  if (!words) return false;
  const known = words.filter((word) => !SHARED.has(word) && isKnown(word)).length;
  // Letters that English does not use weigh more than a word that is only missing from the list.
  const foreign = words
    .filter((word) => !SHARED.has(word) && !isKnown(word))
    .reduce((sum, word) => sum + (/[^a-z0-9']/.test(word) ? 2 : 1), 0);
  return known * 2 >= foreign;
}
