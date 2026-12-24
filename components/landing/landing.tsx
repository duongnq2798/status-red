'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { Scene } from '@/components/scene';
import { Microphone } from '@/components/ui/icons';
import { ShownCandles } from '@/components/ui/shown-candles';
import { SoundSwitch } from '@/components/ui/sound-switch';
import { useKeepOptions, useMotion } from '@/components/ui/use-motion';
import { FAILED_PAYMENT_EVERY_MS, SALE_USD } from '@/lib/engine/constants';
import { idleShelfView } from '@/lib/play/shelf';
import { playSound, unlockSound } from '@/lib/play/sound';
import { dollars } from '@/lib/play/tool-output';
import s from './landing.module.css';

/**
 * The shop goes dark in front of the visitor: quickly until it is half lit, then a
 * candle now and then, and never all of it. A phone shows only the newest 12 candles.
 */
const WIDE = { out: 8, quickly: 6, inAll: 12 };
const NARROW = { out: 2, quickly: 4, inAll: 7 };
const SLOWLY_MS = 5000;

/** The number of failed payments is always the number of candles that went out in front of the visitor. */
function useIdleShelf() {
  const [failed, setFailed] = useState(0);
  const [size, setSize] = useState(WIDE);
  useEffect(() => {
    if (window.matchMedia('(max-width: 940px), (max-height: 460px)').matches) setSize(NARROW);
  }, []);
  useEffect(() => {
    if (failed >= size.inAll) return;
    const next = setTimeout(() => setFailed(failed + 1), failed < size.quickly ? FAILED_PAYMENT_EVERY_MS : SLOWLY_MS);
    return () => clearTimeout(next);
  }, [failed, size]);
  const shelf = useMemo(() => idleShelfView(failed * FAILED_PAYMENT_EVERY_MS, size.out), [failed, size]);
  return { shelf, failed };
}

/** Null until the server has answered. */
function useVoiceReady(): boolean | null {
  const [ready, setReady] = useState<boolean | null>(null);
  useEffect(() => {
    fetch('/api/voice/status')
      .then((response) => response.json())
      .then((body: { configured?: boolean }) => setReady(body.configured === true))
      .catch(() => setReady(false));
  }, []);
  return ready;
}

/** This click is what allows sound on the next screen. */
const pressed = () => {
  unlockSound();
  playSound('key');
};

export function Landing() {
  useMotion();
  const keep = useKeepOptions();
  const { shelf, failed } = useIdleShelf();
  const voiceReady = useVoiceReady();

  return (
    <div className={s.page}>
      <section className={s.room}>
        <div className={s.scene}>
          <Scene shelf={shelf} dana="hidden" layout="landing" />
        </div>
        <header className={s.bar}>
          <p className={s.brand}>Status Red</p>
          <SoundSwitch />
        </header>
        <main className={s.pitch}>
          <h1>Don&rsquo;t say it&rsquo;s fixed until it is.</h1>
          <p>
            English practice for IT students.{' '}
            <span className={s.how}>
              Repair a candle shop&rsquo;s checkout while the client is on the phone. When you say it works, she tries to pay.
            </span>
          </p>
        </main>
      </section>

      <section className={s.counter}>
        <div className={s.captions}>
          <p className={s.legend}>
            Each candle is one of the last <ShownCandles /> payments.
          </p>
          <p className={s.lost}>
            <b>{failed}</b> {failed === 1 ? 'has' : 'have'} failed since you opened this page. That is{' '}
            <b>{dollars(failed * SALE_USD)}</b> in lost sales.
          </p>
        </div>
        <nav className={s.ways} aria-label="Ways to play">
          <Link className={s.watch} href={keep('/play?mode=watch')} onClick={pressed}>
            <b>Watch a call</b>
            <span>One minute, no microphone.</span>
          </Link>
          <Link className={s.type} href={keep('/play?mode=type')} onClick={pressed}>
            <b>
              Type
              <i className={s.caret} />
            </b>
            <span>Answer Dana with your keyboard.</span>
          </Link>
          <Link className={s.talk} href={keep(voiceReady === false ? '/play?mode=type' : '/play?mode=talk')} onClick={pressed}>
            <Microphone className={s.microphone} />
            <b>Talk</b>
            <span>{voiceReady === false ? 'Voice is not set up here. Type instead.' : 'Speak to Dana out loud. Live voice by Agora.'}</span>
          </Link>
        </nav>
        <p className={s.fiction}>Dana Reyes and Harbor Lane Candles are fictional.</p>
      </section>
    </div>
  );
}
