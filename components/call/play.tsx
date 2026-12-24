'use client';

import { useState } from 'react';
import { useMotion } from '@/components/ui/use-motion';
import type { Mode } from '@/lib/engine/types';
import { useLocalCall, type GoneBack } from '@/lib/play/use-local-call';
import { CallScreen } from './call-screen';
import { TalkCall } from './talk-call';

interface LocalProps {
  mode: 'type' | 'watch';
  from?: GoneBack;
  onAgain: () => void;
  onGoBack: (from: GoneBack) => void;
}

function LocalCall({ mode, from, onAgain, onGoBack }: LocalProps) {
  return <CallScreen session={useLocalCall(mode, from)} mode={mode} onAgain={onAgain} onGoBack={onGoBack} />;
}

/** `chosen` is how the first call is played. Going back makes a watched call a typed one. */
export function Play({ chosen }: { chosen: Mode }) {
  useMotion();
  const [{ round, mode, from }, setCall] = useState<{ round: number; mode: Mode; from?: GoneBack }>({ round: 0, mode: chosen });
  const again = () => setCall({ round: round + 1, mode });
  const goBack = (back: GoneBack) => setCall({ round: round + 1, mode: 'type', from: back });
  // A new key is a new call: nothing of the last one is left but what `from` holds.
  if (mode === 'talk') return <TalkCall key={round} onAgain={again} />;
  return <LocalCall key={round} mode={mode} from={from} onAgain={again} onGoBack={goBack} />;
}
