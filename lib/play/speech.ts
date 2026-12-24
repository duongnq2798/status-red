/** Dana's voice in typed and watched calls: the browser's own speech, when it has one. */

type VoiceInfo = Pick<SpeechSynthesisVoice, 'name' | 'lang' | 'localService'>;

const FEMALE =
  /\b(aria|jenny|michelle|ava|emma|sonia|libby|maisie|natasha|clara|samantha|victoria|karen|moira|tessa|serena|kate|susan|hazel|zira|female|google us english)\b/i;
const MALE = /\b(male|guy|ryan|thomas|david|mark|george|daniel|alex|fred|james|william|liam|christopher|eric|roger|steffan|andrew|brian)\b/i;

/** A natural English woman's voice first, then any English voice that is not a man's, then any English one. */
export function pickVoice<T extends VoiceInfo>(voices: readonly T[]): T | null {
  const score = (voice: T) =>
    (FEMALE.test(voice.name) ? 8 : MALE.test(voice.name) ? 0 : 3) +
    (/natural|neural|premium|enhanced/i.test(voice.name) ? 4 : 0) +
    (/^google/i.test(voice.name) ? 2 : 0) +
    (/^en[-_](us|gb)/i.test(voice.lang) ? 1 : 0);
  return voices
    .filter((voice) => /^en\b/i.test(voice.lang))
    .reduce<T | null>((best, voice) => (best && score(best) >= score(voice) ? best : voice), null);
}

const synth = () => (typeof window === 'undefined' ? undefined : window.speechSynthesis);

/** Voices load in the background; asking early means they are there for her first line. */
export const prepareSpeech = () => void synth()?.getVoices();

export function speak(text: string): void {
  const speech = synth();
  if (!speech) return;
  speech.cancel();
  const words = new SpeechSynthesisUtterance(text);
  const voice = pickVoice(speech.getVoices());
  if (voice) words.voice = voice;
  words.lang = voice?.lang ?? 'en-US';
  words.rate = 1.05;
  speech.speak(words);
}

export const stopSpeaking = () => synth()?.cancel();
