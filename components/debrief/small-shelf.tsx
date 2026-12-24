import { countText } from '@/lib/play/story';

/** The last payments at one second, small: a candle with a flame went through, a stump did not. */
export function SmallShelf({ payments, className }: { payments: boolean[]; className?: string }) {
  return (
    <svg className={className} viewBox={`0 0 ${payments.length * 14} 26`} role="img" aria-label={countText(payments)}>
      {payments.map((ok, i) => {
        const height = 10 + ((i * 5) % 7);
        return ok ? (
          <g key={i} transform={`translate(${i * 14} 0)`}>
            <rect x="2.500" y={26 - height} width="7" height={height} rx="1" fill="#0b2a2e" />
            <path d={`M6 ${24 - height}c-2.800 0-3.300-3.400 0-8 3.300 4.600 2.800 8 0 8z`} fill="#d98300" />
          </g>
        ) : (
          <rect key={i} x={i * 14 + 2.5} y={26 - height} width="7" height={height} rx="1" fill="#7c9694" />
        );
      })}
    </svg>
  );
}
