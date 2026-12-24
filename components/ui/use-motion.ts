'use client';

import { useEffect, useState } from 'react';
import { motionAllowed } from '@/components/scene/motion';

/** Tells the style sheets whether things may move: `data-motion` on the page. */
export function useMotion(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const allowed = motionAllowed();
    document.documentElement.dataset.motion = allowed ? 'on' : 'off';
    setOn(allowed);
  }, []);
  return on;
}

/** Links inside the site keep ?motion=on and ?cause=, which are for recording and testing. */
export function useKeepOptions(): (path: string) => string {
  const [extra, setExtra] = useState('');
  useEffect(() => {
    const given = new URLSearchParams(window.location.search);
    setExtra(new URLSearchParams([...given].filter(([name]) => name === 'motion' || name === 'cause')).toString());
  }, []);
  return (path) => (extra ? `${path}${path.includes('?') ? '&' : '?'}${extra}` : path);
}
