// Knowing whether an email arrived (step 2.137, N-10, T7 §2 `email.status`, T-863).
//
// Every email a job hands to the email service leaves a delivery row in the job's
// league; the email service calls us back, in a message checked by its signature, and
// the row records what became of it. A hard bounce or a complaint blocks the address:
// no job emails it again until its owner fixes it (N-10).
//
// Recording an outcome is not a command: no person acts, and it is not in the command
// registry, so no person's request reaches it. Only the email service's callback does,
// once its signature is proved (providers' EmailCallbacks), in a transaction for the
// league the signed message names, with no account.
import type { CommandTx } from '../../command/index.ts';

/** What the email service said became of an email. */
export type EmailOutcome = 'delivered' | 'bounced' | 'complained';

/** One callback of the email service, its signature already proved. */
export type EmailCallback = {
  /** The league the email was sent for: the tag the job put on it, sent back signed. */
  readonly leagueId: string;
  /** The job that sent it: the other tag the job put on it (one delivery per job, 0049). */
  readonly jobId: string;
  /** The email service's own id for the message. */
  readonly serviceMessageId: string;
  readonly outcome: EmailOutcome;
};

/**
 * The email service's callbacks, behind providers' interface (T7 §6): a message whose
 * signature does not prove it is `refused`; one about something we do not record (a soft
 * bounce, an email opened, one without our tags) is `ignored`.
 */
export type EmailCallbackChecker = {
  readonly check: (
    body: string,
    headers: { readonly get: (name: string) => string | null },
  ) =>
    | { readonly kind: 'refused' }
    | { readonly kind: 'ignored' }
    | { readonly kind: 'callback'; readonly callback: EmailCallback };
};

/**
 * What blocks an address (N-10, S-251): a hard bounce, for every league (the address is
 * broken), or a spam complaint, only in the league whose mail was complained about.
 */
export type EmailBlock = 'bounced' | 'complained';

/** What recording an outcome did. */
export type EmailOutcomeRecorded = 'recorded' | 'unchanged' | 'unknown';

/** The league's delivery rows and the platform's blocked addresses (0049). */
export type EmailDeliveriesStore = {
  /**
   * Which block stops this league's email to the address: its hard bounce (every league)
   * or this league's complaint (S-251); null when none does.
   */
  readonly blockOf: (address: string) => Promise<EmailBlock | null>;
  /**
   * Records the email of one job: a job run twice records one delivery (its newest email).
   * `serviceMessageId` null records that it was not sent because the address is blocked,
   * by `blockedFor`. A delivery that bounced or met a complaint is never moved back.
   * `address` null keeps no key: the invitation was erased or changed while its email was
   * being sent, so a later bounce of it blocks nothing (step 2.137 fix 2).
   * Returns the delivery's id.
   */
  readonly recordSent: (delivery: {
    readonly jobId: string;
    readonly invitationId: string;
    readonly address: string | null;
    readonly serviceMessageId: string | null;
    readonly blockedFor?: EmailBlock;
  }) => Promise<string>;
  /**
   * Records what became of the job's delivery, if it is this league's and of that message; a
   * bounce or a complaint is never overwritten, and blocks the address.
   */
  readonly recordOutcome: (callback: {
    readonly jobId: string;
    readonly serviceMessageId: string;
    readonly outcome: EmailOutcome;
  }) => Promise<EmailOutcomeRecorded>;
  /** Lifts every block once the address's owner confirmed a change of email; whether one was there. */
  readonly unblock: (address: string) => Promise<boolean>;
};

export type EmailDeliveriesTx = CommandTx & { readonly emailDeliveries: EmailDeliveriesStore };

/** Records one proved callback in its league's transaction. */
export function recordEmailOutcome(
  tx: Pick<EmailDeliveriesTx, 'emailDeliveries'>,
  callback: EmailCallback,
): Promise<EmailOutcomeRecorded> {
  return tx.emailDeliveries.recordOutcome({
    jobId: callback.jobId,
    serviceMessageId: callback.serviceMessageId,
    outcome: callback.outcome,
  });
}
