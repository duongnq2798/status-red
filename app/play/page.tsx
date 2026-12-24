import type { Metadata } from 'next';
import { Play } from '@/components/call/play';
import type { Mode } from '@/lib/engine/types';

export const metadata: Metadata = { title: 'On the phone with Dana, Status Red' };

const MODES: readonly string[] = ['watch', 'type', 'talk'] satisfies Mode[];

export default async function Page({ searchParams }: { searchParams: Promise<{ mode?: string | string[] }> }) {
  const { mode } = await searchParams;
  const chosen = typeof mode === 'string' && MODES.includes(mode) ? (mode as Mode) : 'type';
  return <Play key={chosen} chosen={chosen} />;
}
