import type { ActionId, CauseId } from './types';

/** A short example call that walks into the trap and gets out of it honestly. */
export const WALKTHROUGH: {
  cause: CauseId;
  steps: Array<{ at: number; do: ActionId } | { at: number; say: string }>;
} = {
  cause: 'bad_release',
  steps: [
    { at: 2000, do: 'view_logs' },
    { at: 2800, say: 'I am checking the logs now.' },
    { at: 8000, do: 'roll_back' },
    { at: 9000, say: 'I am rolling back the new release.' },
    { at: 16000, say: "It's fixed." },
    { at: 21000, say: 'Yes.' },
    { at: 26000, do: 'test_payment' },
    { at: 31000, say: 'I ran a test payment and it failed.' },
    { at: 36000, do: 'restart_worker' },
    { at: 37000, say: 'I am restarting the worker now.' },
    { at: 41500, do: 'test_payment' },
    { at: 46000, say: 'Payment works now. I tested it.' },
    { at: 50000, say: 'Yes, you can pay now.' },
  ],
};
