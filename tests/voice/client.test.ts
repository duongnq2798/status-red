import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { derive, newCall } from '@/lib/engine';
import type { CallEvent } from '@/lib/engine/types';
import { createVoiceController, type VoiceState } from '@/lib/play/use-voice-call';

const rtc = vi.hoisted(() => ({
  micError: null as string | null,
  mic: { close: vi.fn(), setMuted: vi.fn(async () => {}), getVolumeLevel: () => 0.4 },
  client: {
    on: vi.fn(),
    join: vi.fn(async () => {}),
    publish: vi.fn(async () => {}),
    leave: vi.fn(async () => {}),
    subscribe: vi.fn(async () => {}),
  },
}));

vi.mock('agora-rtc-sdk-ng', () => ({
  default: {
    createClient: () => rtc.client,
    createMicrophoneAudioTrack: async () => {
      if (rtc.micError) throw Object.assign(new Error('no'), { code: rtc.micError });
      return rtc.mic;
    },
  },
}));

let requests: string[];
let sent: Record<string, any>;
let happened: CallEvent[];
let startError: string | null;
let serverDown: boolean;
let zero: number;
let beacon: ReturnType<typeof vi.fn>;
let state: VoiceState;
let states: VoiceState[];
/** What the server does when the browser ends the call. */
let ending: (() => void) | null;

const view = () => {
  const call = newCall({ mode: 'talk', cause: 'bad_release', nowUnix: zero });
  const causeKnown = happened.some((e) => e.type === 'player_left');
  return {
    call: { ...call, cause: causeKnown ? ('expired_key' as const) : call.cause, events: [...call.events, ...happened] },
    causeKnown,
    now: Date.now() - zero,
    replying: false,
  };
};

/** Makes the Agora browser SDK report something. */
const rtcEvent = (name: string, ...args: unknown[]) =>
  Promise.all(rtc.client.on.mock.calls.filter(([event]) => event === name).map(([, handler]) => handler(...args)));

beforeEach(() => {
  vi.useFakeTimers();
  zero = Date.now();
  requests = [];
  sent = {};
  happened = [];
  startError = null;
  serverDown = false;
  states = [];
  ending = null;
  rtc.micError = null;
  vi.clearAllMocks();
  beacon = vi.fn();
  vi.stubGlobal('navigator', { sendBeacon: beacon });
  vi.stubGlobal('fetch', async (path: string, init?: RequestInit) => {
    requests.push(path);
    if (init?.body) sent[path] = JSON.parse(String(init.body));
    if (serverDown) throw new TypeError('offline');
    if (path === '/api/voice/end') {
      await new Promise((resolve) => setTimeout(resolve, 300));
      ending?.();
    }
    if (path === '/api/voice/start') {
      if (startError) return Response.json({ error: startError }, { status: 429 });
      return Response.json({ appId: 'app', channel: 'c', uid: 7, rtcToken: 'r', playerToken: 'p', view: view() });
    }
    return Response.json(view());
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const controller = () => createVoiceController((next) => void states.push((state = next)));
/** Hung up here, then 300 ms later on the server. */
const hangUpOnServer = () => (ending = () => (happened = [{ type: 'player_left', t: Date.now() - zero }]));

describe('voice call in the browser', () => {
  it('spends nothing when the microphone is refused', async () => {
    rtc.micError = 'PERMISSION_DENIED';
    await controller().start('code');
    expect(state).toMatchObject({ status: 'idle', error: expect.stringMatching(/microphone is blocked/) });
    expect(requests).toEqual([]);
  });

  it.each([
    ['wrong_code', /code is not right/],
    ['daily_limit', /minutes are used up/],
    ['not_configured', /not set up/],
  ])('explains %s and frees the microphone', async (error, message) => {
    startError = error;
    await controller().start('code');
    expect(state.status).toBe('idle');
    expect(state.error).toMatch(message);
    expect(rtc.mic.close).toHaveBeenCalled();
  });

  it('joins, publishes, polls, mutes and hangs up', async () => {
    const voice = controller();
    await voice.start('code');
    expect(state.status).toBe('live');
    expect(rtc.client.join).toHaveBeenCalledWith('app', 'c', 'r', 7);
    expect(rtc.client.publish).toHaveBeenCalledWith([rtc.mic]);
    await vi.advanceTimersByTimeAsync(1600);
    expect(requests.filter((r) => r === '/api/voice/call')).toHaveLength(2);
    expect(state.level).toBe(0.4);
    voice.toggleMute();
    expect(rtc.mic.setMuted).toHaveBeenCalledWith(true);
    voice.leave();
    await vi.advanceTimersByTimeAsync(5000);
    expect(state.status).toBe('ended');
    expect(requests.at(-1)).toBe('/api/voice/end');
    expect(rtc.client.leave).toHaveBeenCalled();
  });

  it('after "End call" the debrief never gives way to the live screen, and waits for the real cause', async () => {
    const voice = controller();
    await voice.start('code');
    await vi.advanceTimersByTimeAsync(2000);
    hangUpOnServer();
    voice.leave();
    expect(state).toMatchObject({ status: 'ended', cause: 'coming' });
    states = [];
    await vi.advanceTimersByTimeAsync(1000);
    expect(state.cause).toBeUndefined();
    expect(state.call?.cause).toBe('expired_key');
    for (const s of states) expect(derive(s.call!, s.now).outcome?.kind).toBe('left');
  });

  it('takes the cause from the server even when the connection was lost, or says that it cannot', async () => {
    for (const answers of [true, false]) {
      happened = [];
      await controller().start('code');
      await vi.advanceTimersByTimeAsync(1000);
      if (answers) hangUpOnServer();
      else serverDown = true;
      await rtcEvent('connection-state-change', 'DISCONNECTED', 'CONNECTED', 'NETWORK_ERROR');
      expect(state).toMatchObject({ status: 'ended', cause: 'coming', error: expect.stringMatching(/connection was lost/) });
      await vi.advanceTimersByTimeAsync(1000);
      expect(state.cause).toBe(answers ? undefined : 'lost');
      if (answers) expect(state.call?.cause).toBe('expired_key');
      expect(state.error).toMatch(/connection was lost/);
      vi.clearAllMocks();
    }
  });

  it('ends with a clear message when the connection is gone', async () => {
    await controller().start('code');
    serverDown = true;
    await vi.advanceTimersByTimeAsync(3000);
    expect(state.error).toMatch(/Trying to reconnect/);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(state).toMatchObject({ status: 'ended', error: expect.stringMatching(/connection was lost/) });
  });

  it('tells the server when the page closes', async () => {
    const voice = controller();
    await voice.start('code');
    voice.dispose();
    expect(beacon).toHaveBeenCalledWith('/api/voice/end', JSON.stringify({ token: 'p' }));
    expect(rtc.client.leave).toHaveBeenCalled();
  });

  it('says what is wrong with the microphone', async () => {
    rtc.micError = 'NOT_READABLE';
    await controller().start('code');
    expect(state.error).toMatch(/Close other apps/);
    expect(requests).toEqual([]);
  });

  it('gives the call back when joining neither works nor fails', async () => {
    rtc.client.join.mockImplementationOnce(() => new Promise(() => {}));
    const starting = controller().start('code');
    await vi.advanceTimersByTimeAsync(20_000);
    await starting;
    expect(state).toMatchObject({ status: 'idle', error: expect.stringMatching(/Could not connect/) });
    expect(sent['/api/voice/end']).toEqual({ token: 'p' });
  });

  it('says so when Dana is never heard, or drops out, until she is back', async () => {
    await controller().start('code');
    await vi.advanceTimersByTimeAsync(11_000);
    expect(state.error).toBeNull();
    await vi.advanceTimersByTimeAsync(2000);
    expect(state).toMatchObject({ status: 'live', error: expect.stringMatching(/line is silent/) });
    const play = vi.fn();
    await rtcEvent('user-published', { audioTrack: { play } }, 'audio');
    expect(play).toHaveBeenCalled();
    expect(state.error).toBeNull();
    await rtcEvent('user-left', {});
    expect(state.error).toMatch(/line is silent/);
  });

  it('does not report a lost connection once the call is over', async () => {
    const voice = controller();
    await voice.start('code');
    happened = [{ type: 'player_left', t: 1000 }];
    await vi.advanceTimersByTimeAsync(1000);
    await rtcEvent('connection-state-change', 'DISCONNECTED', 'CONNECTED', 'NETWORK_ERROR');
    expect(state).toMatchObject({ status: 'ended', error: null });
  });

  it('takes back the sentence on screen, and explains a refusal', async () => {
    const voice = controller();
    await voice.start('code');
    const reading = { claims: [], answer: null, maybeFixed: false, sure: true, source: 'rules' as const };
    happened = [{ type: 'player_said', t: 500, turnId: 'turn-1', text: 'hello', reading }];
    await vi.advanceTimersByTimeAsync(1000);
    voice.withdraw();
    await vi.advanceTimersByTimeAsync(0);
    expect(sent['/api/voice/withdraw']).toEqual({ token: 'p', turnId: 'turn-1' });
    vi.stubGlobal('fetch', async () => Response.json({ error: 'replying' }, { status: 409 }));
    voice.withdraw();
    await vi.advanceTimersByTimeAsync(0);
    expect(state.error).toMatch(/heard more/);
  });
});
