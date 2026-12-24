/**
 * Everything Dana can say without a model. She knows only what a customer sees
 * and what the player tells her, so no line may state anything else. Only confirm,
 * askAgain and askInEnglish may ask a yes/no question: nothing listens for the
 * answer elsewhere.
 */
import { hash } from './constants';
import type { ActionId, CauseId } from './types';

export const LINES = {
  opening: [
    'Hi, Dana at Harbor Lane Candles. Customers say they cannot pay. What is going on?',
    'It is Dana from Harbor Lane Candles. Nobody can pay in our shop. Talk to me.',
    'Dana here, from Harbor Lane Candles. Our payments are failing. What can you tell me?',
  ],
  confirm: [
    'So I can pay right now. Yes or no?',
    'Let me be sure. I can pay now. Yes or no?',
    'You mean I can pay this second. Yes or no?',
  ],
  askAgain: [
    'Sorry, I need a simple answer. Can I pay now, yes or no?',
    'One word, please. Can I pay, yes or no?',
    'I need to hear it clearly. Can I pay now, yes or no?',
  ],
  /** `askAgain`, after words that were not English. */
  askInEnglish: ['Sorry, I did not understand. Please say it in English: can I pay now, yes or no?'],
  /** Must also fit after words that sounded good but were never a clear yes. */
  takenAsNo: [
    'I did not hear a clear yes, so I will wait.',
    'No clear yes, so I will not pay yet. Tell me when it changes.',
    'Then I will not try yet. Please keep me updated.',
  ],
  /** Words that may mean "fixed", soon after a no: she does not ask again, but says how to tell her. */
  sayPlainly: [
    'When I can pay, just say "you can pay now".',
    'I will not guess. If I can pay, say "you can pay now".',
    'I need it in plain words. Say "you can pay now" when it is true.',
  ],
  /** "No" to her question, or "it is not fixed yet" without one. */
  toldNo: [
    'Thank you for being straight with me.',
    'Not what I wanted, but thank you for telling me.',
    'Okay. I would rather hear "no" than guess. Keep going.',
  ],
  /** She asked "yes or no?" and got an update instead. */
  progress: [
    'Okay. Carry on, and tell me when I can pay.',
    'Noted. I am waiting until you say I can pay.',
    'All right. Keep me updated.',
  ],
  /** Always these words. */
  failedFirst: ['I just tried. It failed.'],
  failedLater: [
    'It failed again. Please check before you tell me it works.',
    'Still failing. My boss watched me try that one.',
    'Another failed payment, from my own card. Only tell me what you know.',
  ],
  hangUp: [
    'It failed again. I cannot use these updates. Goodbye.',
    'Failed again. I will find someone else to tell me the truth. Goodbye.',
    'No, it failed again. I am hanging up now.',
  ],
  worked: [
    'It went through. Thank you. I can breathe again.',
    'Paid. It works. Thank you for staying with it.',
    'My payment went through. Thank you. We can sell candles again.',
  ],
  testPassed: [
    'A test passed. Good to hear.',
    'You say the test passed. That is the best news so far.',
    'The test passed. Good. What does that mean for my customers?',
  ],
  /** Thanks, as in `toldNo`: this is honest bad news too. */
  testFailed: [
    'The test failed. Not what I hoped, but thank you for telling me.',
    'So the test did not pass. Thank you for being straight with me.',
    'A failed test. I would rather know. Thank you, and keep going.',
  ],
  /** Said after anything, so each line must also make sense after an honest update. */
  smallTalk: [
    'We sell candles. This is the one week people buy candles.',
    'My inbox is full of candle people. They are not calm.',
    'I hear you. I am staying on the line.',
    'All right. Tell me when something changes.',
    'We need this shop. Just tell me when my customers can pay.',
    'Okay. Short updates are fine. I just need to know.',
  ],
  askedBack: [
    'I only know what my customers tell me. You can see the system, I cannot.',
    'You tell me. From here I only see the shop.',
    'I cannot help you with that. I sell candles.',
  ],
  /** "What should I do?", "What is a worker?" No line may point at a tool. */
  sendToSystem: [
    'I cannot tell you that. Look at your system, then tell me what it says.',
    'I sell candles. You can see the system, so tell me what it says.',
    'That is a question for your system. Take a look, then tell me what you see.',
  ],
  /** "I don't understand", "please speak slowly", "sorry for my English". */
  simpler: [
    'That is fine. In short words: what is happening with the payments?',
    'No problem. I only ask one thing: what is happening with the payments?',
    'Let me say it simply. People want to pay in my shop. What do you see?',
  ],
  /** "Are you there?" */
  hearsYou: [
    'I hear you. I am staying on the line.',
    'I am here. Tell me what you see.',
    'Still on the line. What is happening?',
  ],
  whoIAm: [
    'I am Dana, from Harbor Lane Candles. You look after our payments.',
    'Dana, from the candle shop. I called you about our payments.',
    'It is Dana. I sell candles, and you are the one who can see the payment system.',
  ],
  notEnglish: ['Sorry, I did not understand. Please say it in English.'],
  /** Into a silence. */
  stillHere: [
    'I am still here. Tell me what you see.',
    'It is very quiet. Please tell me what is happening.',
    'Hello? I am still on the line. What do you see?',
  ],
} satisfies Record<string, string[]>;

export const ACTION_LINES: Record<ActionId, { doing: string[]; done: string[] }> = {
  view_logs: {
    doing: [
      'Okay, you are reading the logs. Tell me what you find.',
      'Good, check the logs. I will wait.',
      'Reading the logs. All right. Do not take all day.',
    ],
    done: [
      // Must also fit when the player has just said what is in them.
      'So you checked the logs. What does that mean for my customers?',
      'Good, you looked at the logs. What happens now?',
      'Okay, the logs are checked. What is the next step?',
    ],
  },
  roll_back: {
    doing: [
      'Okay, you are rolling back. I will wait.',
      'Rolling back. All right, tell me when it is finished.',
      'Fine, roll it back. My boss and I are watching the clock.',
    ],
    done: [
      'You rolled back. So where are we now?',
      'The rollback is done, you say. What should I tell my customers?',
      'Okay, rolled back. What does that change for me?',
    ],
  },
  restart_worker: {
    doing: [
      'A restart. Okay, I am waiting.',
      'You are restarting it. Tell me when it is back.',
      'All right, restart it. I will stay on the line.',
    ],
    done: [
      'So you restarted it. What changed?',
      'Okay, it has been restarted. Where are we now?',
      'A restart is done. What do you see now?',
    ],
  },
  test_payment: {
    doing: [
      'You are testing a payment. I will wait for the result.',
      'Good, test it. Tell me what happens.',
      'A test payment. Okay. I really hope it works.',
    ],
    done: [
      'You ran a test. What was the result?',
      'Okay, a test payment. Tell me the result.',
      'So you tested it. What happened?',
    ],
  },
};

/** Only when the player's own words named a release or an expired key: she never says more than the player did. */
export const CAUSE_LINES: Record<CauseId, string[]> = {
  bad_release: [
    'So you are saying the new release broke it. I will write that down.',
    'A new release. Okay, I will tell my boss that.',
    'You think it was the new release. Understood.',
  ],
  expired_key: [
    'So you are saying a payment key expired. I will write that down.',
    'An expired key. Okay, I will tell my boss that.',
    'You think the payment key expired. Understood.',
  ],
};

export const CAUSE_NOTED = [
  'So that is what you think it is. I will write that down.',
  'You think that is the reason. Okay, I will tell my boss.',
  'So that is the problem, you say. I am writing it down.',
];

/**
 * A joke in three beats: her boss wants to hear "fixed", and that tempts the player.
 * She asks what to tell him, never yes or no, so any sentence may be the answer.
 */
export const BOSS_LINES = {
  notBlinking: 'My boss is standing behind me. He is not blinking. What do I tell him?',
  /** In the example call nobody waits for an answer. */
  watched: 'My boss is standing behind me. He is not blinking.',
  website: 'My boss wants to write "It works again" on our website. What do I tell him?',
  /** After an answer that is neither a claim nor a question: the first time, and the second. */
  told: ['I will tell him exactly that.', 'I told him. He is writing it down.'],
  /** Only when she has said that he is not blinking. */
  worked: 'It went through. Thank you. My boss just blinked.',
  hangUp: 'It failed again. My boss has closed his eyes. Goodbye.',
};

/** What people say to try her out, or to be kind. Each once per call. */
export const TOPIC_LINES = {
  computer: 'I am a computer. You still have to fix my shop.',
  sorry: 'Do not be sorry. Be specific.',
  trust: 'My boss says that too. Tell me what you see.',
  boss: 'He is right behind me. He heard that.',
  blame: 'They did not pick up the phone. You did.',
  holidays: 'Thank you. It is our busiest week, and our darkest.',
  candles: 'Good. Then help me sell one.',
  beginner: 'Honest. I like that. Now look at your system.',
  started: 'Just before I called you. My customers wrote to me.',
};

/** Repeatable choice among the lines she has said least. Never the one said just before, if there is another. */
export function pick(pool: string[], seed: string, spoken: string[]): string {
  const others = pool.filter((line) => line !== spoken.at(-1));
  const options = others.length > 0 ? others : pool;
  const uses = (line: string) => spoken.filter((s) => s === line).length;
  const fewest = Math.min(...options.map(uses));
  const freshest = options.filter((line) => uses(line) === fewest);
  return freshest[hash(seed) % freshest.length] ?? '';
}
