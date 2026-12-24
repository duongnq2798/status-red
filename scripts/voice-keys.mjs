/**
 * Asks for the Agora keys in your own terminal and stores them in a Vercel project.
 *
 *   node scripts/voice-keys.mjs <vercel-project> <vercel-team>
 *
 * The keys go from this window to Agora (one signed check) and to Vercel. They
 * are not shown, not written to a file and not put on a command line.
 */
import { spawn } from 'node:child_process';
import { randomBytes, randomInt } from 'node:crypto';
import { createInterface } from 'node:readline';
import { AgoraClient, Area, generateConvoAIToken } from 'agora-agents';

const [project, team] = process.argv.slice(2);
// They reach a shell below, so only plain names are allowed.
if (![project, team].every((name) => /^[a-z0-9][a-z0-9._-]*$/i.test(name ?? ''))) {
  console.error('Use: node scripts/voice-keys.mjs <vercel-project> <vercel-team>');
  process.exit(1);
}
if (!process.stdin.isTTY) {
  console.error('Run this in your own terminal window, so that you can type the keys.');
  process.exit(1);
}

function ask(question, { hidden = false } = {}) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl.question(question, (answer) => {
      rl.close();
      if (hidden) process.stdout.write('\n');
      resolve(answer.trim());
    });
    rl.on('SIGINT', () => {
      console.log('\nStopped. Nothing more was saved.');
      process.exit(1);
    });
    // The question is already on screen. From here on, typed characters are not echoed.
    if (hidden) rl._writeToOutput = () => {};
  });
}

async function askKey(question, options) {
  for (;;) {
    const value = await ask(question, options);
    if (/^[0-9a-f]{32}$/i.test(value)) return value;
    console.log(`  That has ${value.length} characters. It must be 32 letters and digits. Try again.`);
  }
}

/** Runs the Vercel CLI. `input` goes in through stdin, so it never appears in a process list. */
function vercel(args, input) {
  return new Promise((resolve) => {
    // One string, because npx on Windows needs a shell. Every part of it is a fixed word or was checked above.
    const child = spawn(['npx --yes vercel@latest', ...args, '--project', project, '--scope', team].join(' '), {
      shell: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let out = '';
    let err = '';
    child.stdout.on('data', (part) => (out += part));
    child.stderr.on('data', (part) => (err += part));
    child.on('close', (code) => resolve({ ok: code === 0, out, err }));
    child.stdin.end(input ?? '');
  });
}

async function save(name, value, kind) {
  const { ok, out, err } = await vercel(['env', 'add', name, '--environment', 'production', kind, '--force', '--yes'], value);
  if (ok) return console.log(`  saved  ${name}`);
  console.error(`  FAILED ${name}\n${`${out}\n${err}`.replaceAll(value, '[hidden]').trim()}`);
  process.exit(1);
}

/** Asks Agora for a list of agents: read only, costs nothing, and refuses a wrong pair of keys. */
async function checkAgora(appId, appCertificate) {
  const token = generateConvoAIToken({ appId, appCertificate, channelName: 'key-check', uid: '1000' });
  const client = new AgoraClient({ area: Area.US, appId, appCertificate, timeoutInSeconds: 12, maxRetries: 1 });
  try {
    await client.agents.list({ appid: appId, state: '2' }, { headers: { Authorization: `agora token=${token}` } });
    return { ok: true };
  } catch (error) {
    const body = typeof error?.body === 'object' && error.body ? error.body : {};
    const why = [body.reason, body.detail ?? body.message].filter((part) => typeof part === 'string').join(': ');
    return { ok: false, status: error?.statusCode, why: why.replaceAll(appCertificate, '[hidden]').slice(0, 200) };
  }
}

const list = await vercel(['env', 'ls', 'production', '--json']);
if (!list.ok) {
  console.error(`Vercel did not answer. Are you logged in?\n${list.err.trim()}`);
  process.exit(1);
}
const has = (name) => new RegExp(`"${name}"`).test(list.out);

console.log(`\nVoice keys for the Vercel project "${project}".`);
console.log('Agora Console > your project > Manage credentials. Paste with Ctrl+V or a right click.\n');

let appId;
let certificate;
for (;;) {
  appId = await askKey('App ID: ');
  certificate = await askKey('Primary certificate (stays hidden while you paste): ', { hidden: true });
  if (appId === certificate) {
    console.log('  Both are the same. The certificate is a different value.\n');
    continue;
  }
  console.log('  Asking Agora...');
  const check = await checkAgora(appId, certificate);
  if (check.ok) {
    console.log('  Agora accepts this pair.\n');
    break;
  }
  if (check.status === 401 || check.status === 403) {
    console.log(`  Agora refused: ${check.status} ${check.why}`);
    console.log('  Check that both come from the same project, and that Conversational AI Engine is on for it.\n');
    continue;
  }
  console.log(`  Agora could not be asked (${check.status ?? 'no answer'} ${check.why}). Saving anyway.\n`);
  break;
}

const claude = await ask('Claude API key, optional (hidden; press Enter to skip): ', { hidden: true });

await save('AGORA_APP_ID', appId, '--sensitive');
await save('AGORA_APP_CERTIFICATE', certificate, '--sensitive');
if (claude.startsWith('sk-ant-')) await save('ANTHROPIC_API_KEY', claude, '--sensitive');
else if (claude) console.log('  skipped ANTHROPIC_API_KEY: it should start with sk-ant-');

// Kept when they exist: a new secret would end running calls, a new code would lock out the judges.
if (has('CALL_SIGNING_SECRET')) console.log('  kept   CALL_SIGNING_SECRET');
else await save('CALL_SIGNING_SECRET', randomBytes(32).toString('hex'), '--sensitive');

if (has('VOICE_ACCESS_CODE')) {
  console.log('  kept   VOICE_ACCESS_CODE');
} else {
  // Without 0, 1, i, l and o, which are easy to mix up when read aloud.
  const letters = 'abcdefghjkmnpqrstuvwxyz23456789';
  const part = () => Array.from({ length: 5 }, () => letters[randomInt(letters.length)]).join('');
  const code = `dana-${part()}-${part()}`;
  await save('VOICE_ACCESS_CODE', code, '--no-sensitive');
  console.log(`\nCode to start a voice call: ${code}`);
  console.log('Give it only to the judges and your testers: each call spends your Agora minutes.');
  console.log('You can read it again in Vercel, under Settings > Environment Variables.');
}
console.log('\nDone. The keys work after the next deployment.');
process.exit(0);
