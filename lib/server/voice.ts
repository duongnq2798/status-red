/** Server only. The life of a voice call: start, what the browser sees, and the end. */
import { TIME_LIMIT_MS, derive, leave, newCall, startAction, withdrawLastTurn } from '@/lib/engine';
import { HANGUP_UNDO_MS, MAX_WITHDRAWALS } from '@/lib/engine/constants';
import { simulate } from '@/lib/engine/simulate';
import type { ActionId, Call, OutcomeKind } from '@/lib/engine/types';
import { AGENT_LIFETIME_S, describeError, mayHaveStarted, startAgent, stopAgent, stopStrayAgents } from './agent';
import type { VoiceConfig } from './config';
import { CALL_TTL_MS, type CallRecord, type Store } from './store';
import { createToken } from './tokens';
import { visibleCall, withCallLock } from './turns';
import { generateRtcToken } from 'agora-agents';

export const CALL_MINUTES = TIME_LIMIT_MS / 60_000;
const MAX_LIVE_CALLS = 3;
/** Without the code, one address gets three full calls a day, or many short ones, and never the whole day's minutes. */
export const CALLER_MINUTES = 3 * CALL_MINUTES;

/**
 * How long the agent stays after the end, so that Dana's last line is heard.
 * After a hang-up the player also has 10 s to say "That's not what I said".
 */
export const END_GRACE_MS: Record<OutcomeKind, number> = { won: 8000, lost_trust: HANGUP_UNDO_MS + 1000, time_up: 0, left: 0 };

export interface CallView {
  call: Call;
  /** False while `call.cause` is only a stand-in. */
  causeKnown: boolean;
  /** Server time of this view, in milliseconds since the call started. */
  now: number;
  /** Dana is working out her reply. */
  replying: boolean;
}

export type StartError = 'daily_limit' | 'caller_limit' | 'busy' | 'agent_failed';

export interface StartedCall {
  callId: string;
  appId: string;
  channel: string;
  uid: number;
  rtcToken: string;
  playerToken: string;
  view: CallView;
}

/**
 * The cause stays on the server until the player starts something whose result
 * depends on it. Until then every cause looks the same on screen, so a stand-in
 * is sent.
 */
function hideCause(call: Call, now: number): { call: Call; causeKnown: boolean } {
  const revealing = call.events.some((e) => e.type === 'action_started' && e.action !== 'roll_back');
  const causeKnown = revealing || derive(call, now).outcome !== null;
  return { call: causeKnown ? call : { ...call, cause: 'bad_release' }, causeKnown };
}

async function end(store: Store, config: VoiceConfig, record: CallRecord): Promise<void> {
  const used = Math.min(CALL_MINUTES, Math.max(1, Math.ceil((Date.now() - record.startedAtUnix) / 60_000)));
  // Only the first caller gets true, so the agent is stopped and the minutes returned once.
  // A line nobody joined may have lapsed before, and then the agent is still there.
  if (!(await store.release(record.id, record.day, CALL_MINUTES - used, record.caller)) && record.joined) return;
  if (record.agentId) await stopAgent(config, record.agentId);
}

/** What the browser may see now. Also ends the agent once the call is over. */
export async function viewCall(store: Store, config: VoiceConfig, callId: string): Promise<CallView | null> {
  // Taken before the read, so that a slow read cannot look newer than a button press made meanwhile.
  const asOf = Date.now();
  const stored = await store.read(callId);
  if (!stored) return null;
  const call = visibleCall(stored);
  const now = asOf - stored.record.startedAtUnix;
  const outcome = derive(call, now).outcome;
  if (outcome && now - outcome.t >= END_GRACE_MS[outcome.kind]) await end(store, config, stored.record);
  if (!outcome && !stored.record.joined) await store.join(stored.record);
  return { ...hideCause(call, now), now, replying: stored.busy };
}

/**
 * `gone` is aborted when the browser left before it could learn which call to end.
 * `caller` stands for the address of someone who gave no code.
 */
export async function startCall(
  store: Store,
  config: VoiceConfig,
  gone?: AbortSignal,
  caller?: string,
): Promise<StartedCall | StartError> {
  const startedAtUnix = Date.now();
  const day = new Date(startedAtUnix).toISOString().slice(0, 10);
  const call = newCall({ mode: 'talk', nowUnix: startedAtUnix });
  const record: CallRecord = { id: call.id, cause: call.cause, startedAtUnix, day, caller };
  const uid = 2000 + Math.floor(Math.random() * 1_000_000);
  let agentId = '';
  try {
    const reserved = await store.reserve(call.id, {
      day,
      minutes: CALL_MINUTES,
      dailyMinutes: caller ? config.openMinutes : config.dailyMinutes,
      // The last line is kept for somebody with the code.
      maxLive: caller ? MAX_LIVE_CALLS - 1 : MAX_LIVE_CALLS,
      caller: caller ? { id: caller, minutes: CALLER_MINUTES } : undefined,
    });
    if (reserved !== 'ok') return reserved;
    await store.create(record);
    await store.append(call.id, call.events);
    const opening = call.events[0];
    agentId = await startAgent(config, {
      channel: call.id,
      playerUid: uid,
      llmToken: createToken('llm', call.id, startedAtUnix + CALL_TTL_MS, config.signingSecret),
      greeting: opening?.type === 'client_said' ? opening.text : '',
    });
    await store.setAgent(record, agentId);
    if (gone?.aborted) throw new Error('the browser left');
  } catch (error) {
    console.warn(`starting a voice call failed: ${describeError(error)}`);
    if (agentId) await stopAgent(config, agentId);
    else if (mayHaveStarted(error)) await stopStrayAgents(config, call.id);
    // When storage is down too, the minutes stay spent and the slot frees itself.
    await store.release(call.id, day, CALL_MINUTES, caller).catch(() => {});
    return 'agent_failed';
  }

  return {
    callId: call.id,
    appId: config.appId,
    channel: call.id,
    uid,
    // Expires with the agent's, so staying in the channel cannot keep the agent running.
    rtcToken: generateRtcToken({
      appId: config.appId,
      appCertificate: config.appCertificate,
      channel: call.id,
      uid,
      expirySeconds: AGENT_LIFETIME_S,
    }),
    playerToken: createToken('player', call.id, startedAtUnix + CALL_TTL_MS, config.signingSecret),
    view: { ...hideCause(call, 0), now: Date.now() - startedAtUnix, replying: false },
  };
}

export async function actOnCall(
  store: Store,
  config: VoiceConfig,
  callId: string,
  action: ActionId,
): Promise<CallView | null> {
  const stored = await store.read(callId);
  if (!stored) return null;
  const event = startAction(visibleCall(stored), action, Date.now() - stored.record.startedAtUnix);
  if (event) await store.append(callId, [event]);
  return viewCall(store, config, callId);
}

export type WithdrawResult = 'done' | 'limit' | 'nothing' | 'replying';

/**
 * `seen` is the sentence the player had on screen. Without it, two quick presses
 * would take back two sentences, and a press just before a new turn the wrong one.
 */
export function withdrawTurn(store: Store, callId: string, seen?: string): Promise<WithdrawResult> {
  return withCallLock<WithdrawResult>(
    store,
    callId,
    async () => {
      const stored = await store.read(callId);
      if (!stored) return 'nothing';
      const call = visibleCall(stored);
      if (call.events.some((e) => e.type === 'turn_withdrawn' && e.turnId === seen)) return 'done';
      const t = Date.now() - stored.record.startedAtUnix;
      if (simulate(call, t).withdrawals >= MAX_WITHDRAWALS) return 'limit';
      const event = withdrawLastTurn(call, t);
      if (event?.type !== 'turn_withdrawn') return 'nothing';
      if (seen !== undefined && event.turnId !== seen) return 'replying';
      await store.append(callId, [event]);
      return 'done';
    },
    'replying',
  );
}

/** The player hung up or closed the page. */
export async function endCall(store: Store, config: VoiceConfig, callId: string): Promise<CallView | null> {
  const stored = await store.read(callId);
  if (!stored) return null;
  const event = leave(visibleCall(stored), Date.now() - stored.record.startedAtUnix);
  if (event) await store.append(callId, [event]);
  if (!stored.record.joined) await store.join(stored.record, true);
  await end(store, config, stored.record);
  return viewCall(store, config, callId);
}
