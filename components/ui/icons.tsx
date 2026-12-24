import type { ActionId } from '@/lib/engine/types';

const TOOL_PATHS: Record<ActionId, string> = {
  view_logs: 'M5 3h10l4 4v14H5zM8.500 10h7M8.500 13.500h7M8.500 17h4',
  roll_back: 'M8.500 4L4 8.500 8.500 13M4 8.500h10.500a5.500 5.500 0 0 1 0 11H8',
  restart_worker: 'M19.500 12a7.500 7.500 0 1 1-2.300-5.400M19.500 3v4.500H15',
  test_payment: 'M3 6h18v12H3zM3 10h18M6.500 14.500h4',
};

const MARK_PATHS = {
  good: 'M4 12.500l5 5L20 6',
  bad: 'M5 5l14 14M19 5L5 19',
  unsure: 'M8 8.500a4 4 0 1 1 5.500 3.700c-1.200.500-1.500 1.200-1.500 2.300M12 18.500v.1',
  soundOn: 'M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4 4 0 0 1 0 6M18 6.500a7.500 7.500 0 0 1 0 11',
  soundOff: 'M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM16 9.500l5 5M21 9.500l-5 5',
};

export type MarkName = keyof typeof MARK_PATHS;

function Drawing({ d, className, width }: { d: string; className?: string; width: number }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path d={d} fill="none" stroke="currentColor" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export const ToolIcon = ({ action, className }: { action: ActionId; className?: string }) => (
  <Drawing d={TOOL_PATHS[action]} className={className} width={2.1} />
);

export const Mark = ({ name, className }: { name: MarkName; className?: string }) => (
  <Drawing d={MARK_PATHS[name]} className={className} width={name.startsWith('sound') ? 2 : 3.4} />
);

export const Microphone = ({ className }: { className?: string }) => (
  <svg className={className} viewBox="0 0 16 18" aria-hidden="true">
    <rect x="5" y="0" width="6" height="10" rx="3" fill="currentColor" />
    <path d="M2 8a6 6 0 0 0 12 0M8 14v3" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" />
  </svg>
);
