'use client';

import { useState } from 'react';
import { MAX_TRUST } from '@/lib/engine';

/** For screen readers: the matches burn without a sound, so a change of trust is said once. */
export function TrustNews({ trust }: { trust: number }) {
  const [last, setLast] = useState({ trust, news: '' });
  if (last.trust !== trust) {
    const by = trust - last.trust;
    setLast({ trust, news: `Dana’s trust is now ${trust} of ${MAX_TRUST}, ${by > 0 ? 'up' : 'down'} ${Math.abs(by)}.` });
  }
  return (
    <p className="srOnly" aria-live="polite">
      {last.news}
    </p>
  );
}
