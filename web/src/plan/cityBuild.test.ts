import { describe, expect, it, vi } from 'vitest';
import { ensureCity, GIVE_UP_MS, POLL_MS, type CityCalls, type CityState } from './cityBuild';

function setup(over: Partial<CityCalls> = {}) {
  const calls: CityCalls = {
    isReady: vi.fn().mockResolvedValue(false),
    request: vi.fn().mockResolvedValue({ status: 'queued' } satisfies CityState),
    status: vi.fn().mockResolvedValue({ status: 'ready' } satisfies CityState),
    wait: vi.fn().mockResolvedValue(undefined),
    ...over,
  };
  const progress: string[] = [];
  const run = (signedIn = true) =>
    ensureCity('r5400890', calls, {
      signedIn,
      signal: new AbortController().signal,
      onProgress: (p) => progress.push(p),
    });
  return { calls, progress, run };
}

describe('ensureCity', () => {
  it('needs nothing from a city that is already built, even signed out', async () => {
    const { calls, run } = setup({ isReady: vi.fn().mockResolvedValue(true) });
    await run(false);
    expect(calls.request).not.toHaveBeenCalled();
  });

  it('asks signed-out travelers to sign in for a city that is not built', async () => {
    const { run } = setup();
    await expect(run(false)).rejects.toMatchObject({ kind: 'signIn' });
  });

  it('requests, then polls until the build is ready, reporting progress', async () => {
    const status = vi
      .fn()
      .mockResolvedValueOnce({ status: 'building' })
      .mockResolvedValueOnce({ status: 'building' })
      .mockResolvedValueOnce({ status: 'ready' });
    const { calls, progress, run } = setup({ status });
    await run();
    expect(progress).toEqual(['asking', 'queued', 'building', 'building']);
    expect(calls.wait).toHaveBeenCalledTimes(3);
    expect(calls.wait).toHaveBeenCalledWith(POLL_MS, expect.anything());
  });

  it('returns at once when the API already has the city ready', async () => {
    const { calls, run } = setup({ request: vi.fn().mockResolvedValue({ status: 'ready' }) });
    await run();
    expect(calls.wait).not.toHaveBeenCalled();
  });

  it('shows why a build failed', async () => {
    const { run } = setup({
      request: vi
        .fn()
        .mockResolvedValue({ status: 'failed', reason: 'Not enough to plan with yet.' }),
    });
    await expect(run()).rejects.toMatchObject({
      kind: 'failed',
      message: 'Not enough to plan with yet.',
    });
  });

  it('says so when a limit is hit', async () => {
    const limit = Object.assign(new Error('API 429 cityLimit'), { status: 429, code: 'cityLimit' });
    const { run } = setup({ request: vi.fn().mockRejectedValue(limit) });
    await expect(run()).rejects.toMatchObject({ kind: 'limit' });
  });

  it('treats a paused API and a lost connection differently', async () => {
    const paused = Object.assign(new Error('x'), { status: 503, code: 'busy' });
    await expect(setup({ request: vi.fn().mockRejectedValue(paused) }).run()).rejects.toMatchObject(
      { kind: 'failed' },
    );
    const lost = new TypeError('Failed to fetch');
    await expect(setup({ request: vi.fn().mockRejectedValue(lost) }).run()).rejects.toMatchObject({
      kind: 'offline',
    });
  });

  it('stops waiting after twelve minutes', async () => {
    const { calls, run } = setup({ status: vi.fn().mockResolvedValue({ status: 'building' }) });
    await expect(run()).rejects.toMatchObject({ kind: 'failed' });
    expect(calls.wait).toHaveBeenCalledTimes(GIVE_UP_MS / POLL_MS);
  });
});
