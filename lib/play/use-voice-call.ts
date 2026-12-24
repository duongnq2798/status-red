'use client';

/**
 * A voice call. The server owns it; the browser sends the microphone to Agora,
 * plays Dana, and polls the server for what happened.
 */
import type { IAgoraRTCClient, IMicrophoneAudioTrack } from 'agora-rtc-sdk-ng';
import { useCallback, useEffect, useRef, useState } from 'react';
import { derive, withdrawLastTurn } from '@/lib/engine';
import type { ActionId, Call, OutcomeKind } from '@/lib/engine/types';
import type { CallSession } from './session';

const POLL_MS = 700;
const TICK_MS = 200;
/** Failed polls in a row before saying so, and before giving up. */
const WARN_AFTER = 3;
const GIVE_UP_AFTER = 20;
/** Longer than the server needs to start the agent, or to say that it could not. */
const START_MS = 30_000;
const JOIN_MS = 20_000;
/** Dana greets as soon as the player joins, so silence after this means something is wrong. */
const FIRST_WORD_MS = 12_000;
/** How long to stay after the end, to hear Dana's last line or to take a sentence back. */
const LINGER_MS: Record<OutcomeKind, number> = { won: 8000, lost_trust: 11_000, time_up: 6000, left: 0 };

const MESSAGES: Record<string, string> = {
  microphone_denied: "The microphone is blocked. Allow it in your browser's address bar, then try again.",
  microphone_missing: 'No microphone was found. Connect one, then try again.',
  microphone_failed: 'The microphone could not be started. Close other apps that use it, reload the page, then try again.',
  wrong_code: 'That access code is not right.',
  rate_limited: 'Too many tries. Wait a few minutes, then try again.',
  daily_limit: "Today's voice minutes are used up. Play in Type mode, or come back tomorrow.",
  caller_limit: 'You have used your voice minutes for today. Play in Type mode, or come back tomorrow.',
  busy: 'All voice lines are busy. Try again in a few minutes.',
  not_configured: 'Voice calls are not set up here. Play in Type mode.',
  agent_failed: 'Dana could not join the call. Try again.',
  connect_failed: 'Could not connect the voice call. Check your internet, then try again.',
  unstable: 'Connection problem. Trying to reconnect.',
  lost: 'The connection was lost, so the call has ended.',
  limit: 'You can only take back two sentences in one call.',
  nothing: 'There is nothing to take back.',
  replying: 'Dana has just heard more. Look at the last sentence, then press again.',
  withdraw_failed: 'That did not work. Try again.',
  action_failed: 'That button did not reach the server. Press it again.',
  autoplay: 'Your browser blocked the sound. Click anywhere to hear Dana.',
  no_voice: "Dana's line is silent. Wait a few seconds. If she stays silent, hang up and start again.",
};

export interface VoiceState {
  call: Call | null;
  now: number;
  status: CallSession['status'];
  error: string | null;
  replying: boolean;
  cause?: CallSession['cause'];
  muted: boolean;
  level: number;
}

const IDLE: VoiceState = {
  call: null,
  now: 0,
  status: 'idle',
  error: null,
  replying: false,
  muted: false,
  level: 0,
};

interface View {
  call: Call;
  causeKnown: boolean;
  now: number;
  replying: boolean;
}

interface Started {
  appId: string;
  channel: string;
  uid: number;
  rtcToken: string;
  playerToken: string;
  view: View;
}

/** Everything belonging to one call, so that a late reply cannot touch the next one. */
interface Live {
  token: string | null;
  client: IAgoraRTCClient | null;
  mic: IMicrophoneAudioTrack | null;
  /** Unix time of the call's second zero, on this browser's clock. */
  zero: number;
  /** Server time of the newest view applied. */
  seen: number;
  timers: ReturnType<typeof setTimeout>[];
  poll: ReturnType<typeof setTimeout> | null;
  linger: ReturnType<typeof setTimeout> | null;
  failures: number;
  causeKnown: boolean;
  /** Dana's sound has arrived at least once. */
  heard: boolean;
  closed: boolean;
}

export function createVoiceController(onChange: (state: VoiceState) => void) {
  let state = IDLE;
  let live: Live | null = null;

  const set = (patch: Partial<VoiceState>) => {
    state = { ...state, ...patch };
    onChange(state);
  };

  const post = (path: string, body: object, limitMs = 20_000) =>
    fetch(`/api/voice/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(limitMs),
    });

  /** Leaves the channel and stops the timers. Safe to call twice. */
  function disconnect(session: Live) {
    session.closed = true;
    session.timers.forEach(clearInterval);
    if (session.poll) clearTimeout(session.poll);
    if (session.linger) clearTimeout(session.linger);
    session.mic?.close();
    void session.client?.leave().catch(() => {});
  }

  async function sendEnd(token: string): Promise<View | null> {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await post('end', { token });
        if (response.ok) return (await response.json()) as View;
        if (response.status < 500) return null;
      } catch {
        // Tried once more; after that the server's own limits end the agent.
      }
    }
    return null;
  }

  function apply(session: Live, view: View) {
    // A slow reply must not replace a newer one.
    if (session.closed || view.now < session.seen) return;
    session.seen = view.now;
    session.causeKnown = view.causeKnown;
    const arrived = Date.now() - view.now;
    session.zero = session.zero === 0 ? arrived : Math.min(session.zero, arrived);
    set({ call: view.call, replying: view.replying });
    tick(session);
  }

  function tick(session: Live) {
    const { call } = state;
    if (session.closed || !call) return;
    const now = Math.max(0, Date.now() - session.zero);
    const outcome = derive(call, now).outcome;
    set({
      now: outcome ? outcome.t : now,
      status: outcome ? 'ended' : 'live',
      level: state.muted ? 0 : (session.mic?.getVolumeLevel() ?? 0),
    });
    if (outcome && !session.linger) {
      session.linger = setTimeout(() => void finish(session), LINGER_MS[outcome.kind]);
    } else if (!outcome && session.linger) {
      // The sentence that ended the call was taken back.
      clearTimeout(session.linger);
      session.linger = null;
    }
  }

  async function finish(session: Live) {
    disconnect(session);
    set({ level: 0, replying: false });
    if (!session.token) return;
    const view = await sendEnd(session.token);
    if (live !== session) return;
    // The server's end of the call can be a little later than ours, and the time has to go with it.
    if (view) set({ call: view.call, now: derive(view.call, view.now).outcome?.t ?? view.now, cause: undefined });
    else if (state.cause) set({ cause: 'lost' });
  }

  /** Shown at once; the server's copy, with the cause, follows. */
  function endHere(session: Live, error: string | null) {
    if (!state.call) return;
    const events = [...state.call.events, { type: 'player_left' as const, t: state.now }];
    set({ call: { ...state.call, events }, status: 'ended', error, cause: session.causeKnown ? undefined : 'coming' });
  }

  function giveUp(session: Live) {
    // Already over: only the rest of Dana's last line is lost.
    if (state.status === 'ended') return void finish(session);
    endHere(session, MESSAGES.lost ?? null);
    void finish(session);
  }

  async function poll(session: Live) {
    try {
      const response = await fetch('/api/voice/call', {
        headers: { Authorization: `Bearer ${session.token}` },
        cache: 'no-store',
        signal: AbortSignal.timeout(8000),
      });
      if (session.closed) return;
      if (response.status === 401 || response.status === 404) return giveUp(session);
      if (!response.ok) throw new Error('poll failed');
      const view = (await response.json()) as View;
      if (session.failures >= WARN_AFTER && state.error === MESSAGES.unstable) set({ error: null });
      session.failures = 0;
      apply(session, view);
    } catch {
      if (session.closed) return;
      session.failures += 1;
      if (session.failures >= GIVE_UP_AFTER) return giveUp(session);
      if (session.failures === WARN_AFTER) set({ error: MESSAGES.unstable });
    }
    if (!session.closed) session.poll = setTimeout(() => void poll(session), POLL_MS);
  }

  /** The call goes on: she may come back, and the player can always hang up. */
  function silent(session: Live) {
    if (!session.closed && state.status !== 'ended') set({ error: MESSAGES.no_voice });
  }

  async function join(session: Live, started: Started) {
    const AgoraRTC = (await import('agora-rtc-sdk-ng')).default;
    const client = AgoraRTC.createClient({ mode: 'rtc', codec: 'vp8' });
    session.client = client;
    AgoraRTC.onAutoplayFailed = () => {
      set({ error: MESSAGES.autoplay });
      document.addEventListener(
        'click',
        () => {
          client.remoteUsers.forEach((user) => user.audioTrack?.play());
          set({ error: null });
        },
        { once: true },
      );
    };
    // The only other one in the channel is Dana.
    client.on('user-published', async (user, mediaType) => {
      if (mediaType !== 'audio') return;
      try {
        await client.subscribe(user, mediaType);
        user.audioTrack?.play();
        session.heard = true;
        if (state.error === MESSAGES.no_voice) set({ error: null });
      } catch {
        silent(session);
      }
    });
    client.on('user-left', () => silent(session));
    client.on('connection-state-change', (current, _previous, reason) => {
      // While connecting, a failure makes join() throw, which is handled there.
      if (session.closed || state.status === 'connecting') return;
      if (current === 'RECONNECTING') set({ error: MESSAGES.unstable });
      else if (current === 'CONNECTED' && state.error === MESSAGES.unstable) set({ error: null });
      else if (current === 'DISCONNECTED' && reason !== 'LEAVE') giveUp(session);
    });
    await client.join(started.appId, started.channel, started.rtcToken, started.uid);
    if (session.mic) await client.publish([session.mic]);
  }

  return {
    async start(accessCode: string): Promise<void> {
      if (state.status === 'connecting' || state.status === 'live') return;
      if (live) disconnect(live);
      const session: Live = {
        token: null,
        client: null,
        mic: null,
        zero: 0,
        seen: 0,
        timers: [],
        poll: null,
        linger: null,
        failures: 0,
        causeKnown: false,
        heard: false,
        closed: false,
      };
      live = session;
      set({ ...IDLE, status: 'connecting' });

      const stop = (reason: string) => {
        // Already hung up by the player: nothing to report.
        if (session.closed) return;
        disconnect(session);
        if (session.token) void sendEnd(session.token);
        if (live === session) set({ ...IDLE, error: MESSAGES[reason] ?? MESSAGES.connect_failed });
      };

      try {
        // Before the server is asked, so that a refused microphone costs no minutes.
        const AgoraRTC = (await import('agora-rtc-sdk-ng')).default;
        session.mic = await AgoraRTC.createMicrophoneAudioTrack({ AEC: true, ANS: true, AGC: true });
      } catch (error) {
        const code = (error as { code?: string }).code;
        if (code === 'PERMISSION_DENIED') return stop('microphone_denied');
        return stop(code === 'DEVICE_NOT_FOUND' ? 'microphone_missing' : 'microphone_failed');
      }
      if (session.closed) return session.mic.close();

      try {
        const response = await post('start', { accessCode }, START_MS);
        const body = (await response.json()) as Started & { error?: string };
        if (!response.ok) return stop(body.error ?? 'connect_failed');
        session.token = body.playerToken;
        // Closed while the server was starting the call: end it now that we have the token.
        if (session.closed) return void sendEnd(body.playerToken);
        // On some networks the join neither works nor fails.
        const tooLong = new Promise<never>((_, reject) => session.timers.push(setTimeout(reject, JOIN_MS)));
        await Promise.race([join(session, body), tooLong]);
        if (session.closed) return disconnect(session);
        apply(session, body.view);
        session.timers.push(
          setInterval(() => tick(session), TICK_MS),
          setTimeout(() => !session.heard && silent(session), FIRST_WORD_MS),
        );
        session.poll = setTimeout(() => void poll(session), POLL_MS);
      } catch {
        stop('connect_failed');
      }
    },

    act(action: ActionId): void {
      const session = live;
      if (!session?.token || state.status !== 'live') return;
      void post('act', { token: session.token, action })
        .then(async (response) => {
          if (!response.ok) throw new Error('refused');
          apply(session, (await response.json()) as View);
          if (state.error === MESSAGES.action_failed) set({ error: null });
        })
        .catch(() => {
          if (!session.closed) set({ error: MESSAGES.action_failed });
        });
    },

    withdraw(): void {
      const session = live;
      if (!session?.token || session.closed) return;
      // The sentence on screen now, so that a newer one is never taken back instead.
      const last = state.call && withdrawLastTurn(state.call, state.now);
      void post('withdraw', { token: session.token, turnId: last?.type === 'turn_withdrawn' ? last.turnId : '' })
        .then(async (response) => {
          const body = (await response.json()) as View & { error?: string };
          if (!response.ok) {
            if (!session.closed) set({ error: MESSAGES[body.error ?? ''] ?? MESSAGES.withdraw_failed });
            return;
          }
          set({ error: null });
          apply(session, body);
        })
        .catch(() => {
          if (!session.closed) set({ error: MESSAGES.withdraw_failed });
        });
    },

    leave(): void {
      const session = live;
      if (!session || session.closed) return;
      if (state.status === 'connecting') {
        disconnect(session);
        if (session.token) void sendEnd(session.token);
        return set(IDLE);
      }
      if (state.status === 'live') endHere(session, state.error);
      void finish(session);
    },

    toggleMute(): void {
      if (!live?.mic || live.closed) return;
      const muted = !state.muted;
      set({ muted, level: 0 });
      void live.mic.setMuted(muted).catch(() => set({ muted: !muted }));
    },

    /** The page is closing or the screen is gone. */
    dispose(): void {
      const session = live;
      if (!session) return;
      // Still has minutes and an agent to give back, even if the screen already says it ended.
      if (session.token && !session.closed) {
        navigator.sendBeacon('/api/voice/end', JSON.stringify({ token: session.token }));
      }
      disconnect(session);
      live = null;
      state = IDLE;
    },
  };
}

export function useVoiceCall(): CallSession & { start(accessCode: string): Promise<void> } {
  const [state, setState] = useState<VoiceState>(IDLE);
  const controller = useRef<ReturnType<typeof createVoiceController> | null>(null);
  const get = useCallback(() => (controller.current ??= createVoiceController(setState)), []);

  useEffect(() => {
    const close = () => {
      controller.current?.dispose();
      setState(IDLE);
    };
    window.addEventListener('pagehide', close);
    return () => {
      window.removeEventListener('pagehide', close);
      controller.current?.dispose();
    };
  }, []);

  const start = useCallback((accessCode: string) => get().start(accessCode), [get]);
  const act = useCallback((action: ActionId) => get().act(action), [get]);
  const leave = useCallback(() => get().leave(), [get]);
  const withdraw = useCallback(() => get().withdraw(), [get]);
  const toggle = useCallback(() => get().toggleMute(), [get]);

  const { muted, level, ...shown } = state;
  return { ...shown, start, act, leave, withdraw, microphone: { muted, toggle, level } };
}
