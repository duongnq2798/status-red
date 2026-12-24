'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Scene } from '@/components/scene';
import { Microphone } from '@/components/ui/icons';
import ui from '@/components/ui/ui.module.css';
import { useKeepOptions } from '@/components/ui/use-motion';
import { CLIENT } from '@/lib/engine';
import { idleShelfView } from '@/lib/play/shelf';
import { useVoiceCall } from '@/lib/play/use-voice-call';
import { CallScreen } from './call-screen';
import s from './talk.module.css';

/** `open`: no code is needed. */
type Voice = 'asking' | 'ready' | 'open' | 'missing' | 'unknown';

function useVoiceStatus(): Voice {
  const [voice, setVoice] = useState<Voice>('asking');
  useEffect(() => {
    fetch('/api/voice/status')
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error('no answer'))))
      .then((body: { configured?: boolean; open?: boolean }) =>
        setVoice(!body.configured ? 'missing' : body.open ? 'open' : 'ready'),
      )
      .catch(() => setVoice('unknown'));
  }, []);
  return voice;
}

export function TalkCall({ onAgain }: { onAgain: () => void }) {
  const session = useVoiceCall();
  if (session.call) return <CallScreen session={session} mode="talk" onAgain={onAgain} />;
  return (
    <TalkDoor
      connecting={session.status === 'connecting'}
      error={session.error}
      onStart={session.start}
      onCancel={session.leave}
    />
  );
}

/** Before a voice call: the code, and a word about the microphone. */
function TalkDoor({
  connecting,
  error,
  onStart,
  onCancel,
}: {
  connecting: boolean;
  error: string | null;
  onStart: (code: string) => Promise<void>;
  onCancel: () => void;
}) {
  const keep = useKeepOptions();
  const voice = useVoiceStatus();
  const closed = voice === 'missing' || voice === 'unknown';
  const [code, setCode] = useState('');
  /** Without need, but with a code: calls with one have their own line and minutes. */
  const [hasCode, setHasCode] = useState(false);
  const askCode = voice === 'ready' || hasCode;
  const ready = voice === 'open' || (voice === 'ready' && code.trim() !== '');
  const shelf = useMemo(() => idleShelfView(0), []);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (ready && !connecting) void onStart(code.trim());
  };

  return (
    <div className={s.page}>
      <section className={s.room}>
        <div className={s.scene}>
          <Scene shelf={shelf} dana="hidden" layout="landing" />
        </div>
        <header className={s.bar}>
          <Link className={ui.ghost} href={keep('/')}>
            Back to start
          </Link>
        </header>
        <div className={s.words}>
          <h1>
            {connecting
              ? `Calling ${CLIENT.name}`
              : voice === 'missing'
                ? 'Voice calls are not set up here.'
                : voice === 'unknown'
                  ? 'We could not reach the voice service.'
                  : 'Talk to Dana out loud.'}
          </h1>
          <p>
            {connecting
              ? 'If your browser asks for the microphone, choose Allow.'
              : closed
                ? 'The same call works with your keyboard: same shop, same Dana, same rules.'
                : 'She hears you through your microphone and answers with her own voice. The call lasts at most 8 minutes.'}
          </p>
        </div>
      </section>

      <main className={s.counter}>
        {closed ? (
          <Link className={ui.primary} href={keep('/play?mode=type')}>
            Type instead
          </Link>
        ) : (
          <form className={askCode ? s.form : `${s.form} ${s.open}`} onSubmit={submit}>
            {askCode && (
              <label className={s.code}>
                <b>Access code</b>
                <input
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  maxLength={100}
                  disabled={connecting}
                />
                <span>
                  {voice === 'open'
                    ? 'A code has its own line and minutes. Without one, leave this empty.'
                    : 'Voice minutes cost money, so this mode needs a code.'}
                </span>
              </label>
            )}
            <p className={s.microphone}>
              <Microphone className={s.microphoneIcon} />
              <span>
                Your browser will ask to use your <b>microphone</b>. Choose Allow, or Dana cannot hear you. Headphones
                help.
              </span>
            </p>
            <div className={s.actions}>
              {connecting ? (
                <button type="button" className={ui.secondary} onClick={onCancel}>
                  Cancel
                </button>
              ) : (
                <button type="submit" className={ui.primary} disabled={!ready}>
                  Call Dana
                </button>
              )}
              <Link className={ui.secondary} href={keep('/play?mode=type')}>
                Type instead
              </Link>
              {voice === 'open' && !hasCode && !connecting && (
                <button type="button" className={s.hasCode} onClick={() => setHasCode(true)}>
                  I have a code
                </button>
              )}
            </div>
            {error && (
              <p className={s.error} role="alert">
                {error}
              </p>
            )}
          </form>
        )}
      </main>
    </div>
  );
}
