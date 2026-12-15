import type { PreSignUpTriggerEvent, SNSEvent } from 'aws-lambda';
import { describe, expect, it, vi } from 'vitest';
import { createKillSwitch, createPreSignUp, type Throttle } from './caps';

const signUp = { userPoolId: 'pool-1' } as PreSignUpTriggerEvent;

describe('createPreSignUp', () => {
  it('lets sign-ups through under the cap', async () => {
    const trigger = createPreSignUp(async () => 4_999, 5_000);
    await expect(trigger(signUp)).resolves.toBe(signUp);
  });

  it('refuses sign-ups at the cap', async () => {
    const count = vi.fn(async () => 5_000);
    await expect(createPreSignUp(count, 5_000)(signUp)).rejects.toThrow('new accounts');
    expect(count).toHaveBeenCalledWith('pool-1');
  });
});

describe('createKillSwitch', () => {
  const normal: Throttle = { rateLimit: 50, burstLimit: 100 };

  it('throttles the API to zero when the budget alarm fires', async () => {
    const set = vi.fn(async () => undefined);
    await createKillSwitch(set, normal)({ Records: [] } as unknown as SNSEvent);
    expect(set).toHaveBeenCalledWith({ rateLimit: 0, burstLimit: 0 });
  });

  it('can be tested by hand and restored', async () => {
    const set = vi.fn(async () => undefined);
    const kill = createKillSwitch(set, normal);
    await kill({ action: 'kill' });
    await kill({ action: 'restore' });
    expect(set.mock.calls).toEqual([[{ rateLimit: 0, burstLimit: 0 }], [normal]]);
  });
});
