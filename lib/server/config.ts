/** Server only. What voice calls need from the environment. */
export interface VoiceConfig {
  appId: string;
  appCertificate: string;
  publicBaseUrl: string;
  signingSecret: string;
  accessCode: string;
  /** Anyone may start a call without the code, within the minutes of one address. */
  open: boolean;
  dailyMinutes: number;
  /** The part of `dailyMinutes` that calls without the code may use. */
  openMinutes: number;
}

const env = (name: string) => process.env[name]?.trim() ?? '';

/** Agora's servers call this address, so only a public https one can work. Any path is dropped. */
function publicOrigin(value: string): string | null {
  if (!URL.canParse(value)) return null;
  const { protocol, hostname, origin } = new URL(value);
  return protocol === 'https:' && !/^(localhost|127\..*|\[::1\])$/.test(hostname) ? origin : null;
}

/** Null when voice cannot work here. The reason goes to the server log only, without any value. */
export function voiceConfig(): VoiceConfig | null {
  const agoraId = /^[0-9a-f]{32}$/i;
  const open = env('VOICE_OPEN') === '1';
  const publicBaseUrl = publicOrigin(env('PUBLIC_BASE_URL'));
  const checks: [name: string, ok: boolean, need: string][] = [
    ['AGORA_APP_ID', agoraId.test(env('AGORA_APP_ID')), '32 letters and digits'],
    ['AGORA_APP_CERTIFICATE', agoraId.test(env('AGORA_APP_CERTIFICATE')), '32 letters and digits'],
    ['PUBLIC_BASE_URL', publicBaseUrl !== null, 'a public https:// address'],
    // A short one could be guessed offline from a token, and then every call could be read.
    ['CALL_SIGNING_SECRET', env('CALL_SIGNING_SECRET').length >= 16, 'at least 16 characters'],
    // Whoever guesses it spends the voice minutes.
    ['VOICE_ACCESS_CODE', open || env('VOICE_ACCESS_CODE').length >= 12, 'at least 12 characters, or VOICE_OPEN=1'],
  ];
  const minutes = Number(env('VOICE_DAILY_MINUTES') || 120);
  const openMinutes = Number(env('VOICE_OPEN_MINUTES') || minutes);
  const wrong = checks.filter(([, ok]) => !ok).map(([name, , need]) => `${name} (${need})`);
  if (!(minutes >= 8)) wrong.push('VOICE_DAILY_MINUTES (empty, or a number from 8 up, without words)');
  if (open && !(openMinutes >= 8)) wrong.push('VOICE_OPEN_MINUTES (empty, or a number from 8 up, without words)');
  // Each serverless instance has its own memory, so a call would be lost between requests.
  if (env('VERCEL') && !(env('KV_REST_API_URL') && env('KV_REST_API_TOKEN'))) {
    wrong.push('KV_REST_API_URL and KV_REST_API_TOKEN (needed on serverless)');
  }
  if (wrong.length || !publicBaseUrl) {
    // Silent when nothing is filled in: that is the normal Watch and Type setup.
    if (checks.some(([name]) => env(name))) console.warn(`voice is off, check: ${wrong.join(', ')}`);
    return null;
  }
  return {
    appId: env('AGORA_APP_ID'),
    appCertificate: env('AGORA_APP_CERTIFICATE'),
    publicBaseUrl,
    signingSecret: env('CALL_SIGNING_SECRET'),
    // A short one counts as none.
    accessCode: env('VOICE_ACCESS_CODE').length >= 12 ? env('VOICE_ACCESS_CODE') : '',
    open,
    dailyMinutes: minutes,
    openMinutes: Math.min(openMinutes, minutes),
  };
}
