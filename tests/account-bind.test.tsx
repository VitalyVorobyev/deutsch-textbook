/**
 * Connecting a profile to the account asks first when the profile already has progress here. The
 * question rests on a store read, so a read that fails must connect nothing: "nothing read" is not
 * "nothing to merge".
 *
 * `fetch` answers as the Worker does for an approved account; the store reads are mocked
 * process-wide and handed back in `afterAll` (see curriculum-path-loading.test.tsx).
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, mock, test } from 'bun:test';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import type { ComponentType } from 'react';
import * as store from '../src/lib/store';
import { forgetSession, readSyncState } from '../src/lib/sync-remote';

const real = { getAttempts: store.getAttempts, getCardStates: store.getCardStates };
const getAttempts = mock(real.getAttempts);
const getCardStates = mock(real.getCardStates);
mock.module('../src/lib/store', () => ({ ...store, getAttempts, getCardStates }));

const realFetch = globalThis.fetch;
const realConfirm = globalThis.confirm;
const confirm = mock(() => false);

let AccountPanel: ComponentType;
beforeAll(async () => {
  ({ default: AccountPanel } = await import('../src/components/account/AccountPanel'));
});

afterAll(() => {
  getAttempts.mockImplementation(real.getAttempts);
  getCardStates.mockImplementation(real.getCardStates);
});

const session = {
  signedIn: true,
  via: 'cookie',
  providers: ['google'],
  user: {
    id: 'account-1',
    email: 'lerner@example.com',
    displayName: 'Lerner',
    status: 'approved',
    role: 'learner',
    linked: ['google'],
  },
};

beforeEach(() => {
  forgetSession();
  localStorage.clear();
  localStorage.setItem('da:profiles', JSON.stringify([{ id: 'test', label: 'Test' }]));
  localStorage.setItem('da:profile', 'test');
  globalThis.fetch = (async (input: RequestInfo | URL) =>
    String(input).includes('/api/auth/session')
      ? Response.json(session)
      : Response.json({ error: 'unavailable' }, { status: 503 })) as typeof fetch;
  globalThis.confirm = confirm;
  confirm.mockReset().mockImplementation(() => false);
  getAttempts.mockReset().mockImplementation(() => Promise.resolve([]));
  getCardStates.mockReset().mockImplementation(() => Promise.resolve({}));
});

afterEach(() => {
  cleanup();
  globalThis.fetch = realFetch;
  globalThis.confirm = realConfirm;
  forgetSession();
  localStorage.clear();
});

const attempt = { setId: 'a1/s', itemId: 'i', itemType: 'mc', correct: true, given: 'x', ts: 1 };
const connect = async () => {
  render(<AccountPanel />);
  const button = await screen.findByRole('button', { name: /Test$/ });
  act(() => button.click());
};

describe('connecting a profile to the account', () => {
  test('a failed read connects nothing, says so, and the retry asks the question', async () => {
    getAttempts.mockImplementation(() => Promise.reject(new Error('NotFoundError')));
    await connect();

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('the profile was not connected');
    expect(readSyncState().profileId).toBeUndefined();
    expect(confirm).not.toHaveBeenCalled();

    getAttempts.mockImplementation(() => Promise.resolve([attempt] as store.Attempt[]));
    confirm.mockImplementation(() => true);
    const retry = screen.getByRole('button', { name: 'Erneut versuchen' });
    act(() => retry.click());

    await waitFor(() => expect(readSyncState().profileId).toBe('test'));
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  test('a stalled read connects nothing while it is out, and is tried again on a timer', async () => {
    getAttempts.mockImplementationOnce(() => new Promise<store.Attempt[]>(() => {}));
    getAttempts.mockImplementation(() => Promise.resolve([attempt] as store.Attempt[]));
    await connect();

    expect(await screen.findByText(/Checking the progress on this device/)).toBeTruthy();
    expect(readSyncState().profileId).toBeUndefined();
    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1), { timeout: 5000 });
    // The learner said no.
    expect(readSyncState().profileId).toBeUndefined();
  }, 10_000);

  test('an empty read for a profile that has a history is a failure', async () => {
    localStorage.setItem('da:seen-data:attempts:test', '1');
    await connect();

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(readSyncState().profileId).toBeUndefined();
  });

  test('a history of cards alone is progress to ask about', async () => {
    getCardStates.mockImplementation(() =>
      Promise.resolve({ 'deck::Haus::x-de': {} } as unknown as store.CardStates),
    );
    await connect();

    await waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
    expect(readSyncState().profileId).toBeUndefined();
  });

  test('a new profile connects without a question', async () => {
    await connect();

    await waitFor(() => expect(readSyncState().profileId).toBe('test'));
    expect(confirm).not.toHaveBeenCalled();
  });
});
