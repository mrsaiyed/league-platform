// What the access module needs from storage. packages/database supplies it, bound
// to one transaction for one league, so none of these take a league id: they can
// only ever reach the league the transaction is for (T-28). Every read is fresh
// from the database, so removing someone's access works at once (T-75).
import type { CommandTx } from '../../command/index.ts';
import type { InvitationStatus } from './access-values.ts';
import type { Role } from './roles.ts';
import type { ActivitySearch } from './activity-search.ts';
import type { Scope } from './scopes.ts';
import type { EmailBlock } from './email-deliveries.ts';

/** An invitation whose newest email could not be delivered, and why (N-10, S-251). */
export type UndeliveredInvitation = {
  readonly invitationId: string;
  readonly reason: EmailBlock;
};

/** "This account has this role here" (T3 §5). */
export type Grant = {
  readonly id: string;
  readonly accountId: string;
  readonly role: Role;
  readonly scope: Scope;
  readonly grantedByAccountId: string | null;
  /** Null while the grant is in force. */
  readonly revokedAt: string | null;
};

export type Invitation = {
  readonly id: string;
  readonly email: string;
  readonly role: Role;
  readonly scope: Scope;
  /** Worked out by the database from its own clock, so expiry needs no clock here. */
  readonly status: InvitationStatus;
  readonly invitedByAccountId: string | null;
  readonly expiresAt: string;
  /**
   * Who accepted it, once accepted: so the person who did, opening the link again, is told
   * it is done; anyone else is told only that the link does not work (step 2.97).
   */
  readonly acceptedByAccountId: string | null;
};

export type NewInvitation = {
  readonly email: string;
  readonly role: Role;
  readonly scope: Scope;
  /**
   * SHA-256 of a token no one has: the invitation has no working link until its
   * email is sent (issueInvitationLink). The token itself is never stored.
   */
  readonly tokenHash: string;
  readonly invitedByAccountId: string;
  /** The link works for this many days from now (the database's now). */
  readonly lifetimeDays: number;
};

export type NewGrant = {
  readonly accountId: string;
  readonly role: Role;
  readonly scope: Scope;
  readonly grantedByAccountId: string | null;
};

/** What a permission check reads (policy.ts). Other modules' transactions offer it too. */
export type AccessReader = {
  /** The league's one owner (O-7), or undefined if the league is in the bin or out of sight. */
  readonly ownerAccountId: () => Promise<string | undefined>;
  /** The league's state (draft, live, archived, suspended), or undefined as above. */
  readonly leagueStatus: () => Promise<string | undefined>;
  /** The account's grants in force in this league. */
  readonly activeGrantsOf: (accountId: string) => Promise<readonly Grant[]>;
};

export type AccessStore = AccessReader & {
  readonly programExists: (programId: string) => Promise<boolean>;
  /**
   * Whether a pending, unexpired invitation for this email, role and scope exists.
   * Holds that question for the rest of the transaction, so two invitations of the
   * same person to the same role and place cannot both be made at once.
   */
  readonly hasPendingInvitation: (email: string, role: Role, scope: Scope) => Promise<boolean>;
  readonly createInvitation: (invitation: NewInvitation) => Promise<Invitation>;
  readonly findInvitation: (invitationId: string) => Promise<Invitation | undefined>;
  readonly findInvitationByTokenHash: (tokenHash: string) => Promise<Invitation | undefined>;
  /**
   * A new link and a new expiry for an invitation not accepted or cancelled, which
   * ends the old link: undefined if it was accepted or cancelled.
   */
  readonly renewInvitation: (
    invitationId: string,
    tokenHash: string,
    lifetimeDays: number,
  ) => Promise<Invitation | undefined>;
  /**
   * A new link (token hash) for a pending, unexpired invitation, ending the one
   * before; the expiry stays. Undefined if it is not pending.
   */
  readonly replaceInvitationLink: (
    invitationId: string,
    tokenHash: string,
  ) => Promise<Invitation | undefined>;
  /** Cancels an invitation not accepted or cancelled: false if it was. */
  readonly cancelInvitation: (invitationId: string) => Promise<boolean>;
  /**
   * Marks a pending, unexpired invitation accepted by the account, only while its link
   * is still `tokenHash`: false if it is not (used, cancelled, expired or re-sent).
   */
  readonly acceptInvitation: (
    invitationId: string,
    tokenHash: string,
    accountId: string,
  ) => Promise<boolean>;
  /** A new grant, or 'already-held' when the account has that role there already. */
  readonly createGrant: (grant: NewGrant) => Promise<Grant | 'already-held'>;
  readonly findGrant: (grantId: string) => Promise<Grant | undefined>;
  /** Ends a grant in force, at once: false if it was already ended. */
  readonly revokeGrant: (grantId: string, byAccountId: string) => Promise<boolean>;
  /**
   * Takes the account off every game of the league it was assigned to score and gives up
   * every scoring lease it holds here, so another scorer can take the game over (R-17,
   * T-716): what was scored stays. Games of the programs in `keepPrograms` (a game's
   * program is its season's) are left as they are. Leaving runs it keeping none; removing
   * someone's access runs it keeping the programs they may still score (step 2.63 fixes B
   * and D, S-271). How many of each ended.
   */
  readonly endScoringOf: (
    accountId: string,
    keepPrograms?: readonly string[],
  ) => Promise<{ readonly assignments: number; readonly leases: number }>;
  /**
   * Ends the league's open offer to hand it over (O-7) while it names the account, taking
   * the league row's lock when it does: false if no open offer names it (T-715). Removing
   * an admin's access ends an offer to them before their grant ends, so the league row is
   * always locked before a grant row, as the offer's commands lock it (T-708).
   */
  readonly endOwnershipOfferTo: (accountId: string) => Promise<boolean>;
  /** Every grant in force. */
  readonly listGrants: () => Promise<readonly Grant[]>;
  /** Every invitation neither accepted nor cancelled (pending or expired). */
  readonly listOpenInvitations: () => Promise<readonly Invitation[]>;
  /**
   * The invitations whose newest email bounced, met a complaint or was blocked, with why
   * (N-10, S-251).
   */
  readonly listUndeliveredInvitations: () => Promise<readonly UndeliveredInvitation[]>;
  /**
   * Lifts one block on the address (S-251): the hard bounce's (an admin's "Send again" of
   * an invitation that could not be delivered) or this league's complaint (the person
   * accepted an invitation of this league by its link). Whether one was there.
   */
  readonly liftEmailBlock: (address: string, why: EmailBlock) => Promise<boolean>;
  /**
   * Erases the league's person in place (T-52, T-527): their name, birth date, contact
   * email and profile link emptied, their lines kept nameless, and the league's
   * invitations to their address never accepted lose it; the family profile that was
   * linked goes once no person links to it (S-141). 'already-erased' when nothing was
   * left to empty and 'not-found' when the league has no such person: nothing changed
   * (T-550). It cannot be undone.
   */
  readonly erasePerson: (personId: string) => Promise<'erased' | 'already-erased' | 'not-found'>;
};

/** One entry of the activity log (A-6). Ids and fixed words only, never personal details. */
export type ActivityEntry = {
  readonly actorAccountId: string | null;
  /** The command's name, `module.action`. */
  readonly action: string;
  readonly targetType: string | null;
  readonly targetId: string | null;
  /** A message key (T-187): the page turns it into words, filled from `details`. */
  readonly summary: string;
  readonly details: Readonly<Record<string, string | number | boolean | null>>;
};

export type ActivityRecord = ActivityEntry & { readonly id: string; readonly at: string };

/** Where to carry on reading the log from: the last entry already shown. */
export type ActivityCursor = { readonly at: string; readonly id: string };

export type ActivityLog = {
  readonly record: (entry: ActivityEntry) => Promise<void>;
  /**
   * Newest first, at most `limit`, older than `before` when given. For a program,
   * club or team scope, only the entries whose details name that scope. A search keeps
   * only the entries it names, and with `after` gives the `limit` entries just newer than
   * it instead, still newest first (step 2.77).
   */
  readonly list: (
    limit: number,
    before: ActivityCursor | undefined,
    scope: Scope,
    search?: ActivitySearch,
  ) => Promise<readonly ActivityRecord[]>;
};

/** A transaction a permission check can run in: any module's that offers `access`. */
export type PermissionsTx = CommandTx & { readonly access: AccessReader };

/** A transaction whose commands write the activity log. */
export type ActivityTx = CommandTx & { readonly activity: ActivityLog };

export type AccessTx = CommandTx & {
  readonly access: AccessStore;
  readonly activity: ActivityLog;
};

/** The league's owner and its open offer to hand the league over (O-7), read under the lock. */
export type OwnershipNow = {
  readonly ownerAccountId: string;
  /**
   * The open offer, or null with none: a league has at most one (0042). An offer whose
   * account is no longer an admin of the whole league reads as none (T-715): it can never
   * be accepted, so it neither shows nor stops a new one.
   */
  readonly offer: {
    readonly toAccountId: string;
    readonly offeredAt: string;
    /** Whether the owner stays an admin once it is accepted (S-185). */
    readonly ownerStaysAdmin: boolean;
  } | null;
};

/** Handing a league over (O-7, step 2.133 part 3): the league row's owner and offer. */
export type OwnershipStore = {
  /**
   * The owner and the open offer, the league row locked (`for no key update`, T-403) for
   * the rest of the transaction (T-708), so every command about the offer on one league
   * runs after the one before; always after lockAccounts (T-719):
   * undefined if the league is in the bin, deleted or out of sight.
   */
  readonly lockOwnership: () => Promise<OwnershipNow | undefined>;
  /** The same, read plainly for a screen (no lock): undefined as lockOwnership. */
  readonly readOwnership: () => Promise<OwnershipNow | undefined>;
  /**
   * The first lock every command about the owner takes, before lockOwnership (T-719):
   * the signed-in account's row and the league owner's, `for key share` in id order, for
   * the rest of the transaction. erase_account locks an account row `for update` before
   * any league row, so the one order everywhere is the account rows, then the league
   * row: an erasure of either account runs before or after the command, never each
   * waiting on the other (T-713). Answers the owner it read before the league row was
   * locked (the caller checks lockOwnership still names them); undefined if the league
   * or a row cannot be read.
   */
  readonly lockAccounts: () => Promise<string | undefined>;
  /** Opens an offer to the account while none is open: false if one is. */
  readonly offerOwnership: (toAccountId: string, ownerStaysAdmin: boolean) => Promise<boolean>;
  /** Ends the open offer to the account (withdrawn or declined): false if it is not open. */
  readonly endOwnershipOffer: (toAccountId: string) => Promise<boolean>;
  /**
   * Moves the owner from `fromAccountId` to the account the open offer names, clearing
   * the offer in the same update: false if the owner or the offer is no longer that.
   */
  readonly handOver: (fromAccountId: string, toAccountId: string) => Promise<boolean>;
};

export type OwnershipTx = AccessTx & { readonly ownership: OwnershipStore };
