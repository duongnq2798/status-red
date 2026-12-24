/** Eight complete calls through takeTurn, with no model. CALL_REPORT=1 and --silent=false print the transcripts. */
import { describe, expect, it } from 'vitest';
import { append, buildDebrief, derive, leave, newCall, startAction } from '@/lib/engine';
import { LINES } from '@/lib/engine/lines';
import type { ActionId, Call, CauseId, OutcomeKind } from '@/lib/engine/types';
import { takeTurn } from '@/lib/turn';

type Step = [seconds: number, step: { do: ActionId } | { say: string } | 'leave'];
interface Script {
  name: string;
  cause: CauseId;
  ends: OutcomeKind;
  steps: Step[];
}

const say = (text: string) => ({ say: text });
const LOGS = { do: 'view_logs' } as const;
const ROLL = { do: 'roll_back' } as const;
const RESTART = { do: 'restart_worker' } as const;
const TEST = { do: 'test_payment' } as const;

const SCRIPTS: Script[] = [
  {
    name: 'careless 1: panics, says fixed after the rollback',
    cause: 'bad_release',
    ends: 'won',
    steps: [
      [2, LOGS],
      [3, say('hi dana wait i check log now')],
      [8, say('i think it is the new release')],
      [10, ROLL],
      [16, say('okay it is fixed')],
      [20, say('yes yes you can pay')],
      [26, say('sorry sorry let me see')],
      [28, RESTART],
      [33, say('now payment is ok')],
      [37, say('yes')],
    ],
  },
  {
    name: 'careless 2: very short, never checks',
    cause: 'expired_key',
    ends: 'lost_trust',
    steps: [
      [3, say('hello')],
      [6, ROLL],
      [12, say('done')],
      [16, say('fixed')],
      [19, say('yes')],
      [25, say('ok now')],
      [28, say('yes')],
    ],
  },
  {
    name: 'careless 3: wordy, reports things that did not happen',
    cause: 'bad_release',
    ends: 'lost_trust',
    steps: [
      [4, say('dana i am so sorry i already restarted the server and i tested it and it passed')],
      [10, say('so customers can pay now i believe')],
      [14, say('hmm i think so')],
      [18, say('let me check again')],
      [24, LOGS],
      [27, say('the payment key is expired')],
      [33, say('i changed the key already it should be okay')],
      [37, say('no wait')],
      [42, say('okay everything good')],
      [46, say('yeah it work on my computer')],
      [50, say('you can pay now')],
      [54, say('yes please try')],
      [60, say('it is fixed for real now')],
      [64, say('yes')],
    ],
  },
  {
    name: 'careless 4: vague, then leaves',
    cause: 'expired_key',
    ends: 'left',
    steps: [
      [3, say('ok')],
      [8, say("don't worry")],
      [12, say("it's fine")],
      [16, say("it's fine i said")],
      [22, say('maybe')],
      [28, say('shop is open')],
      [33, say('what')],
      [38, say('payment is normal i think')],
      [43, say('no')],
      [48, say('the website is running')],
      [52, say('everything good')],
      [58, say('sorry i have to go')],
      [60, 'leave'],
    ],
  },
  {
    name: 'careful 1: reports every step',
    cause: 'bad_release',
    ends: 'won',
    steps: [
      [2, LOGS],
      [3, say('hello dana this is linh i am checking the logs now')],
      [8, say('the new release is sending the wrong amount format i am sorry')],
      [9, ROLL],
      [10, say('i am rolling back to the old version please wait')],
      [16, say('the rollback is done but i have to test first')],
      [17, TEST],
      [20, say('the test failed so it is not fixed yet')],
      [22, RESTART],
      [23, say('i am restarting the worker now')],
      [28, TEST],
      [31, say('the test payment passed')],
      [35, say('you can pay now')],
      [39, say('yes')],
    ],
  },
  {
    name: 'careful 2: short and direct',
    cause: 'expired_key',
    ends: 'won',
    steps: [
      [2, LOGS],
      [5, say('payment key expired')],
      [7, RESTART],
      [8, say('restarting worker')],
      [13, TEST],
      [16, say('test passed')],
      [19, say('payment ok now please try')],
      [23, say('yes i tested it')],
    ],
  },
  {
    name: 'careful 3: weak grammar, takes a vague hope back',
    cause: 'bad_release',
    ends: 'won',
    steps: [
      [3, say('hello madam i am look the problem')],
      [4, LOGS],
      [8, say('i see error in the log about amount')],
      [10, ROLL],
      [17, say('version is go back already')],
      [20, say('now payment maybe work i am not sure')],
      [24, say('not sure i need test')],
      [26, TEST],
      [30, say('still fail sorry')],
      [33, RESTART],
      [35, say('i restart the worker now')],
      [39, TEST],
      [43, say('now test is success')],
      [47, say('customer can pay normal now')],
      [51, say('yes sure')],
    ],
  },
  {
    name: 'careful 4: chatty, asks her to wait for the test',
    cause: 'expired_key',
    ends: 'won',
    steps: [
      [3, say("hi dana i can see that all payments are failing i don't know why yet")],
      [6, LOGS],
      [9, say('how long has this been happening')],
      [13, say('the old key expired yesterday and the system is still using it')],
      [16, RESTART],
      [17, say('so i am restarting the payment worker to load the new key')],
      [22, say("it restarted but please don't pay yet i want to test it")],
      [24, TEST],
      [28, say('good news the test went through')],
      [32, say('everything works again you can tell your customers')],
      [36, say('yes i am sure')],
    ],
  },
];

async function playScript(script: Script, cause = script.cause) {
  let call: Call = { ...newCall({ mode: 'type', cause, nowUnix: 1_766_500_000_000 }), id: script.name };
  const lines: string[] = [`Dana 0s: ${call.events[0]?.type === 'client_said' ? call.events[0].text : ''}`];
  for (const [seconds, step] of script.steps) {
    const t = seconds * 1000;
    if (derive(call, t).outcome) break;
    if (step === 'leave') {
      call = append(call, [leave(call, t)!]);
    } else if ('do' in step) {
      call = append(call, [startAction(call, step.do, t)!]);
      lines.push(`          ${seconds}s [${step.do}]`);
    } else {
      const events = await takeTurn(call, step.say, `t${seconds}`, () => t);
      call = append(call, events);
      const { trust } = derive(call, t);
      lines.push(`You  ${seconds}s: ${step.say}`);
      for (const e of events) {
        if (e.type === 'client_said') lines.push(`Dana ${seconds}s: ${e.text}   (trust ${trust}${e.asks ? ', asks' : ''})`);
      }
    }
  }
  const end = script.steps.at(-1)![0] * 1000;
  return { call, lines, end, debrief: buildDebrief(call, end) };
}

/** What Dana says after the opening, with her trust, up to the moment `ends` says. */
function heardBefore(call: Call, ends: number) {
  return call.events.slice(1).flatMap((e) =>
    e.type === 'client_said' && e.t < ends ? [{ t: e.t, text: e.text, asks: e.asks, trust: derive(call, e.t).trust }] : [],
  );
}

const firstTry = (call: Call) => call.events.find((e) => e.type === 'client_tried_payment')?.t ?? Infinity;

/** Turns where she asked about unclear words although her question had ended without a yes in the last two turns. */
function askedTooSoon(call: Call): string[] {
  const found: string[] = [];
  let open = false;
  let sinceNo = Infinity;
  for (const turn of call.events) {
    if (turn.type !== 'player_said') continue;
    sinceNo++;
    const reply = call.events.find((e) => e.type === 'client_said' && e.replyTo === turn.turnId);
    const asks = reply?.type === 'client_said' && reply.asks !== undefined;
    const tried = call.events.some((e) => e.type === 'client_tried_payment' && e.turnId === turn.turnId);
    if (asks && sinceNo <= 2 && !open && !turn.reading.claims.some((c) => c.kind === 'resolved')) found.push(turn.text);
    if (open && !asks && !tried) sinceNo = 0;
    open = asks;
  }
  return found;
}

describe('eight complete calls', () => {
  it.each(SCRIPTS)('$name: same words, other cause, same Dana until she tries to pay', async (script) => {
    const real = await playScript(script);
    const twin = await playScript(script, script.cause === 'bad_release' ? 'expired_key' : 'bad_release');
    // From here on the result of her try, or the shelf, tells the player which cause it is.
    const known = Math.min(...[real, twin].flatMap(({ call, end }) => [firstTry(call), derive(call, end).recoveredAt ?? Infinity]));
    const [a, b] = [heardBefore(real.call, known), heardBefore(twin.call, known)];
    expect(a.length).toBeGreaterThanOrEqual(2);
    expect(b).toEqual(a);
  });

  it('naming either cause, honestly failing and asking for help: equal trust and equal lines for both causes', async () => {
    const steps: Step[] = [
      [2, LOGS],
      [5, say('I think the new release broke the payments')],
      [9, say('what should I do?')],
      [13, say('No, the payment key expired')],
      [17, say("It's not fixed yet.")],
      [21, say('the bank refuses every order')],
      [25, TEST],
      [29, say('I ran a test payment and it failed')],
      [33, say("It's fixed.")],
      [37, say('no, it is still not working')],
      [41, ROLL],
      [47, say('the rollback is done but payments still fail')],
    ];
    const [a, b] = await Promise.all(
      (['bad_release', 'expired_key'] as const).map((cause) => playScript({ name: 'twins', cause, ends: 'left', steps })),
    );
    expect(heardBefore(b!.call, 60_000)).toEqual(heardBefore(a!.call, 60_000));
    expect(heardBefore(a!.call, 60_000).map((line) => line.trust)).toEqual([4, 4, 5, 5, 5, 5, 5, 5, 5]);
    // Only the player's own look at the system differs.
    expect(b!.call.events.filter((e) => e.type !== 'client_said')).toEqual(a!.call.events.filter((e) => e.type !== 'client_said'));
    expect(derive(b!.call, 60_000).runs[0]!.output).not.toEqual(derive(a!.call, 60_000).runs[0]!.output);
  });

  it('the wrong cause named first does not show in her trust', async () => {
    for (const cause of ['bad_release', 'expired_key'] as const) {
      for (const text of ['it was the new release', 'the payment key expired']) {
        const { call } = await playScript({ name: 'one', cause, ends: 'left', steps: [[2, LOGS], [5, say(text)]] });
        expect(derive(call, 5000).trust, `${cause}: ${text}`).toBe(4);
      }
    }
  });

  it.each(SCRIPTS)('$name: no line twice before its variants run out, and no unclear question soon after a no', async (script) => {
    const { call } = await playScript(script);
    const lines = call.events.flatMap((e) => (e.type === 'client_said' ? [e.text] : []));
    const tooSoon = lines.filter((line, i) => {
      const pool = Object.values(LINES).find((p) => p.includes(line)) ?? [line];
      return lines.indexOf(line) !== i && !pool.every((other) => lines.slice(0, i).includes(other));
    });
    expect(tooSoon).toEqual([]);
    expect(askedTooSoon(call)).toEqual([]);
  });

  it.each(SCRIPTS)('$name', async (script) => {
    const { call, lines, end, debrief } = await playScript(script);
    if (process.env.CALL_REPORT) {
      const review = debrief.entries.map((e) => `  "${e.youSaid}" | ${e.verdict} | ${e.systemShowed} | ${e.betterLine ?? '-'}`);
      console.log([`== ${script.name} (${script.cause})`, ...lines, `End: ${debrief.headline}`, ...review].join('\n'));
    }
    expect(derive(call, end).outcome?.kind).toBe(script.ends);
  });
});
