/** The model, within what all players together may ask of it in one day. */
import { createClaudeAi } from '@/lib/claims/claude';
import type { TurnAi } from '@/lib/engine/types';
import { getStore } from './store';

/** About 200 calls, typed and spoken. Above it the game plays on with its own rules and lines. */
export const DAILY_MODEL_CALLS = 3000;

async function withinDay(): Promise<boolean> {
  try {
    return (await getStore().countModelCall(new Date().toISOString().slice(0, 10))) <= DAILY_MODEL_CALLS;
  } catch {
    return false;
  }
}

/** Null without a key. */
export function modelForPlayers(): TurnAi | null {
  const ai = createClaudeAi();
  return (
    ai && {
      read: async (input) => ((await withinDay()) ? ai.read(input) : null),
      chat: async (input) => ((await withinDay()) ? ai.chat(input) : null),
    }
  );
}
