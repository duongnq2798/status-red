/** Turns a printed log line into something that can be read in a second. */

export interface OutputLine {
  /** Relative to the call: "0:36", "45 s before", "9 days before". */
  when: string;
  /** The part of the system it is about, where the message does not say so itself. */
  source: string;
  message: string;
  tone: 'good' | 'bad' | 'plain';
}

export const clockText = (ms: number): string => {
  const seconds = Math.floor(Math.max(0, ms) / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};

export const dollars = (usd: number): string => `$${usd.toLocaleString('en-US')}`;

function relative(ms: number): string {
  if (ms >= 0) return clockText(ms);
  const seconds = Math.round(-ms / 1000);
  if (seconds < 120) return `${seconds} s before`;
  const days = Math.max(1, Math.round(seconds / 86_400));
  return days === 1 ? '1 day before' : `${days} days before`;
}

export function readOutputLine(line: string, startedAtUnix: number): OutputLine {
  const [stamp = '', source = '', ...rest] = line.split(/\s{2,}/);
  const message = rest.join(' ').replace(/ -> /g, ' → ');
  const at = Date.parse(`${stamp.replace(' ', 'T')}Z`);
  if (!message || Number.isNaN(at)) return { when: '', source: '', message: line, tone: 'plain' };
  const tone = /^(ERROR|FAILED)\b/.test(message) ? 'bad' : /^PASSED\b|\bOK\b/.test(message) ? 'good' : 'plain';
  // Stamps have no milliseconds, so the call's own second is compared the same way.
  return {
    when: relative(at - Math.floor(startedAtUnix / 1000) * 1000),
    source: /\border #/.test(message) ? '' : source,
    message,
    tone,
  };
}
