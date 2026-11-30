// What came of a hand-over or leave form (step 2.133 part 3, O-7, R-17), left as the
// screen's one-time notice (saved-notice.ts), never in the address: only these names are
// read back. The first three are done; the rest say why nothing changed. A page left open
// after the offer ended is told so plainly, never "you do not have access" (T-714).
import type { TextKey } from '../../server/messages.ts';

export const handOverSaid = {
  accepted: 'adminAccess.handOver.said.accepted',
  declined: 'adminAccess.handOver.said.declined',
  withdrawn: 'adminAccess.handOver.said.withdrawn',
  changedAtOnce: 'adminAccess.handOver.problem.changedAtOnce',
  noOpenOffer: 'adminAccess.handOver.problem.noOpenOffer',
  notAnAdmin: 'adminAccess.handOver.problem.notAnAdmin',
  notTheNamedAdmin: 'adminAccess.handOver.problem.notTheNamedAdmin',
  notTheOwner: 'adminAccess.handOver.problem.notTheOwner',
  offerOpen: 'adminAccess.handOver.problem.offerOpen',
  tooManyAttempts: 'adminAccess.handOver.problem.tooManyAttempts',
  wrongPassword: 'adminAccess.handOver.problem.wrongPassword',
} as const satisfies Record<string, TextKey>;

export type HandOverSaid = keyof typeof handOverSaid;

export const leaveSaid = {
  changedAtOnce: 'account.leave.problem.changedAtOnce',
  tooManyAttempts: 'account.leave.problem.tooManyAttempts',
  wrongPassword: 'account.leave.problem.wrongPassword',
} as const satisfies Record<string, TextKey>;

export type LeaveSaid = keyof typeof leaveSaid;

/** Whether a notice says the thing was done (a status), not why it was not (an alert). */
export const saidDone = (said: HandOverSaid): boolean =>
  said === 'accepted' || said === 'declined' || said === 'withdrawn';

/** The name a notice said, if it is one of `names`; else undefined. */
export function saidOf<K extends string>(
  names: Readonly<Record<K, TextKey>>,
  said: string | undefined,
): K | undefined {
  return said !== undefined && Object.hasOwn(names, said) ? (said as K) : undefined;
}

/**
 * The notice for a code a hand-over command refused with; undefined: not this person's.
 * On the Offer form, `not-allowed` is the owner's own check failing (the league was handed
 * over while the form was open), so it is said plainly as `notTheOwner`, never a 403.
 */
export function saidOfRefusal(code: string, on?: 'offer'): HandOverSaid | undefined {
  if (on === 'offer' && code === 'not-allowed') return 'notTheOwner';
  switch (code) {
    case 'offer-open':
      return 'offerOpen';
    case 'not-an-admin':
      return 'notAnAdmin';
    case 'no-open-offer':
      return 'noOpenOffer';
    case 'not-the-named-admin':
      return 'notTheNamedAdmin';
    case 'not-the-owner':
      return 'notTheOwner';
    default:
      return undefined;
  }
}
