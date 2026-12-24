/** Server only. Puts Dana's voice agent into the channel and takes it out. */
import {
  Agent,
  AgoraClient,
  AgoraError,
  AgoraTimeoutError,
  Area,
  CustomLLM,
  DeepgramSTT,
  MiniMaxTTS,
  generateConvoAIToken,
} from 'agora-agents';
import { isRecord } from '@/lib/claims/reading';
import type { VoiceConfig } from './config';
import { LIVE_MS } from './store';

export const AGENT_UID = '1000';
/** The agent's channel token ends after this, so it leaves even if every stop request is lost. */
export const AGENT_LIFETIME_S = LIVE_MS / 1000;
const IDLE_TIMEOUT_S = 45;

const client = (config: VoiceConfig, limits: { timeoutInSeconds: number; maxRetries: number }) =>
  new AgoraClient({ area: Area.US, appId: config.appId, appCertificate: config.appCertificate, ...limits });

/** Shorter than the browser waits. */
const QUICK = { timeoutInSeconds: 5, maxRetries: 1 };

/**
 * What a failure may put in the log. For Agora: its status, reason and detail,
 * never the error's own message, which holds the whole body. Anything as long
 * as a key or a token is cut out.
 */
export function describeError(error: unknown): string {
  const hide = (text: string) => text.replace(/[\w.+/=-]{24,}/g, '[hidden]').slice(0, 300);
  if (!(error instanceof AgoraError)) return error instanceof Error ? hide(`${error.name}: ${error.message}`) : 'error';
  const body = isRecord(error.body) ? error.body : {};
  const why = [body.reason, body.detail].filter((part) => typeof part === 'string').join(': ');
  return `${error.statusCode ?? 'no answer'} ${hide(why)}`.trim();
}

export async function startAgent(
  config: VoiceConfig,
  input: { channel: string; playerUid: number; llmToken: string; greeting: string },
): Promise<string> {
  const agent = new Agent({
    // No retry: if the first try did work, a second one is refused as a duplicate.
    client: client(config, { timeoutInSeconds: 12, maxRetries: 0 }),
    turnDetection: {
      language: 'en-US',
      config: {
        speech_threshold: 0.5,
        // A cough or a short "um" should not cut Dana off.
        start_of_speech: { mode: 'vad', vad_config: { interrupt_duration_ms: 300, prefix_padding_ms: 800 } },
        // Waits for a finished thought, not just a pause: learners stop in the middle of sentences.
        end_of_speech: {
          mode: 'semantic',
          semantic_config: {
            silence_duration_ms: 600,
            max_wait_ms: 4000,
            // On by default, it holds back a sentence that ends in "one moment", so the update would be judged late.
            pause_state_enabled: false,
          },
        },
      },
    },
    // Stopping waits for her last sentence to finish.
    parameters: { farewell_config: { graceful_enabled: true, graceful_timeout_seconds: 10 } },
  })
    // Deepgram and MiniMax run on Agora's own accounts, so neither needs a key.
    .withStt(new DeepgramSTT({ model: 'nova-3', language: 'en' }))
    .withLlm(
      new CustomLLM({
        url: `${config.publicBaseUrl}/api/voice/llm/chat/completions`,
        apiKey: input.llmToken,
        model: 'status-red',
        maxHistory: 20,
        greetingMessage: input.greeting,
        // By default she would greet again each time a lost connection comes back.
        greetingConfigs: { mode: 'single_first' },
        failureMessage: 'Sorry, the line broke up.',
      }),
    )
    .withTts(new MiniMaxTTS({ model: 'speech_2_6_turbo', voiceId: 'English_captivating_female1' }));

  const agentId = await agent
    .createSession({
      name: input.channel,
      channel: input.channel,
      agentUid: AGENT_UID,
      remoteUids: [String(input.playerUid)],
      idleTimeout: IDLE_TIMEOUT_S,
      expiresIn: AGENT_LIFETIME_S,
    })
    .start();
  if (!agentId) throw new Error('no agent id');
  return agentId;
}

/** Never throws: the idle timeout and the token lifetime end the agent if this fails. */
export async function stopAgent(config: VoiceConfig, agentId: string): Promise<void> {
  try {
    await client(config, QUICK).stopAgent(agentId);
  } catch (error) {
    console.warn(`stopping the voice agent failed: ${describeError(error)}`);
  }
}

/** A 4xx is a clear no. After a timeout or a 5xx the agent may be running all the same. */
export const mayHaveStarted = (error: unknown) =>
  error instanceof AgoraTimeoutError || (error instanceof AgoraError && (error.statusCode ?? 500) >= 500);

/** After a start whose answer was lost, an agent may be alone in the channel. Never throws. */
export async function stopStrayAgents(config: VoiceConfig, channel: string): Promise<void> {
  const { appId, appCertificate } = config;
  try {
    const token = generateConvoAIToken({ appId, appCertificate, channelName: channel, uid: AGENT_UID });
    const found = await client(config, QUICK).agents.list(
      { appid: appId, channel, state: '0,1,2' },
      { headers: { Authorization: `agora token=${token}` } },
    );
    await Promise.all(found.data.map(({ agent_id }) => agent_id && stopAgent(config, agent_id)));
  } catch (error) {
    console.warn(`looking for a stray voice agent failed: ${describeError(error)}`);
  }
}
