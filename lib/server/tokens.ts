/** Server only. Per-call tokens: `kind.callId.expiry.signature`. */
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

/** `player` goes to the browser; `llm` goes to Agora. One can never be used as the other. */
export type TokenKind = 'player' | 'llm';

const sign = (payload: string, secret: string) => createHmac('sha256', secret).update(payload).digest('base64url');

/** Compares without leaking, through timing, where two strings differ. */
export function sameSecret(a: string, b: string): boolean {
  const digest = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(a), digest(b));
}

/** Stands for a caller's address in storage, where the address itself is never written. */
export const callerId = (address: string, secret: string) => sign(`caller.${address}`, secret).slice(0, 22);

export function createToken(kind: TokenKind, callId: string, expiresAtMs: number, secret: string): string {
  const payload = `${kind}.${callId}.${expiresAtMs}`;
  return `${payload}.${sign(payload, secret)}`;
}

/** The call id, or null when the token is forged, expired or of the other kind. */
export function readToken(kind: TokenKind, token: unknown, secret: string, now = Date.now()): string | null {
  if (typeof token !== 'string' || token.length > 300) return null;
  const [found, callId, expires, signature, ...rest] = token.split('.');
  if (found !== kind || !callId || !expires || !signature || rest.length) return null;
  if (!sameSecret(signature, sign(`${found}.${callId}.${expires}`, secret))) return null;
  return now < Number(expires) ? callId : null;
}
