import { describe, expect, it } from 'vitest';
import { pickVoice } from '@/lib/play/speech';

const voice = (name: string, lang = 'en-US') => ({ name, lang, localService: true });
const picked = (...voices: ReturnType<typeof voice>[]) => pickVoice(voices)?.name ?? null;

describe('the voice for Dana', () => {
  it('prefers a natural voice to an old one', () => {
    expect(
      picked(voice('Microsoft Zira - English (United States)'), voice('Microsoft Aria Online (Natural) - English (United States)')),
    ).toBe('Microsoft Aria Online (Natural) - English (United States)');
  });

  it('prefers a woman with an old voice to a man with a natural one', () => {
    expect(
      picked(voice('Microsoft Guy Online (Natural) - English (United States)'), voice('Microsoft Zira - English (United States)')),
    ).toBe('Microsoft Zira - English (United States)');
  });

  it('does not take "Female" for "Male"', () => {
    expect(picked(voice('Google UK English Male', 'en-GB'), voice('Google UK English Female', 'en-GB'))).toBe('Google UK English Female');
  });

  it('never reads English with a voice of another language', () => {
    expect(picked(voice('Google Tiếng Việt Female', 'vi-VN'))).toBeNull();
    expect(picked(voice('Microsoft HoaiMy', 'vi-VN'), voice('Microsoft David', 'en-US'))).toBe('Microsoft David');
  });
});
