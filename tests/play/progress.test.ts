import { afterEach, beforeEach, expect, test, vi } from 'vitest';

type Progress = typeof import('@/lib/play/progress');

/** A page that was just opened: nothing in memory, only what the browser has stored. */
async function openPage(): Promise<Progress> {
  vi.resetModules();
  return import('@/lib/play/progress');
}

const refuse = () => {
  throw new Error('refused');
};

beforeEach(() => {
  const stored = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
  });
});
afterEach(() => void vi.unstubAllGlobals());

test('nothing seen: the next fault is left to chance', async () => {
  expect((await openPage()).nextCause()).toBeUndefined();
});

test('one seen: the next is the other one, also on the next visit', async () => {
  for (const [first, other] of [['bad_release', 'expired_key'], ['expired_key', 'bad_release']] as const) {
    vi.stubGlobal('localStorage', { ...localStorage, getItem: () => first });
    expect((await openPage()).nextCause()).toBe(other);
  }
});

test('it is remembered, and seeing the same fault again changes nothing', async () => {
  const page = await openPage();
  page.markSeen('bad_release');
  page.markSeen('bad_release');
  expect(page.nextCause()).toBe('expired_key');
  expect((await openPage()).nextCause()).toBe('expired_key');
});

test('both seen: chance again, and also on the next visit', async () => {
  (await openPage()).markSeen('expired_key');
  const page = await openPage();
  page.markSeen('bad_release');
  expect(page.nextCause()).toBeUndefined();
  expect((await openPage()).nextCause()).toBeUndefined();
});

test('a browser that refuses to store still remembers for this visit', async () => {
  vi.stubGlobal('localStorage', { getItem: refuse, setItem: refuse });
  const page = await openPage();
  expect(page.nextCause()).toBeUndefined();
  page.markSeen('expired_key');
  expect(page.nextCause()).toBe('bad_release');
});

test('on the server there is no storage, and other people’s text in it does no harm', async () => {
  vi.stubGlobal('localStorage', undefined);
  expect((await openPage()).nextCause()).toBeUndefined();
  vi.stubGlobal('localStorage', { getItem: () => 'nonsense,,', setItem: () => {} });
  expect((await openPage()).nextCause()).toBeUndefined();
});
