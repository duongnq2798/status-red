'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { onSoundChange, playSound, setSound, soundIsOn, unlockSound } from '@/lib/play/sound';
import { prepareSpeech, stopSpeaking } from '@/lib/play/speech';
import { Mark } from './icons';
import ui from './ui.module.css';

/** Sound starts with the player's first click or key press on the page; browsers allow nothing earlier. */
function useUnlock() {
  useEffect(() => {
    prepareSpeech();
    window.addEventListener('pointerdown', unlockSound);
    window.addEventListener('keydown', unlockSound);
    return () => {
      window.removeEventListener('pointerdown', unlockSound);
      window.removeEventListener('keydown', unlockSound);
    };
  }, []);
}

export function SoundSwitch() {
  useUnlock();
  const on = useSyncExternalStore(onSoundChange, soundIsOn, () => true);
  const toggle = () => {
    setSound(!on);
    if (on) stopSpeaking();
    else playSound('key');
  };
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={on ? 'Sound on' : 'Sound off'}
      className={ui.ghost}
      onClick={toggle}
    >
      <Mark name={on ? 'soundOn' : 'soundOff'} className={ui.ghostIcon} />
      <span className={ui.wideOnly}>{on ? 'Sound on' : 'Sound off'}</span>
    </button>
  );
}
