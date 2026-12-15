import type { PreSignUpTriggerEvent, SNSEvent } from 'aws-lambda';

// Two of ADR-015's hard spending caps: a sign-up cap and the budget kill switch.

/**
 * Cognito pre-sign-up trigger: refuse new accounts once the pool holds `max` users, which keeps
 * Cognito inside its free tier. Federated sign-ups (Google, Apple) pass through here too.
 */
export function createPreSignUp(countUsers: (userPoolId: string) => Promise<number>, max: number) {
  return async (event: PreSignUpTriggerEvent): Promise<PreSignUpTriggerEvent> => {
    if ((await countUsers(event.userPoolId)) >= max) {
      // Cognito shows this message on the sign-up page.
      throw new Error(
        'Wonderlust isn’t taking new accounts right now. Trips still work without one.',
      );
    }
    return event;
  };
}

export interface Throttle {
  readonly rateLimit: number;
  readonly burstLimit: number;
}

export type KillSwitchEvent = SNSEvent | { readonly action: 'kill' | 'restore' };

/**
 * The budget action: when the AWS Budget hits 100% it notifies SNS, and this sets the API's
 * throttle to zero so requests stop costing money. Invoke with `{"action":"restore"}` to undo,
 * or `{"action":"kill"}` to test it in a dev stack. The app keeps working offline and signed out.
 */
export function createKillSwitch(setThrottle: (t: Throttle) => Promise<void>, normal: Throttle) {
  return async (event: KillSwitchEvent): Promise<Throttle> => {
    const restore = 'action' in event && event.action === 'restore';
    const throttle = restore ? normal : { rateLimit: 0, burstLimit: 0 };
    await setThrottle(throttle);
    console.log(
      restore ? 'API throttle restored' : 'API throttled to zero by the budget kill switch',
    );
    return throttle;
  };
}
