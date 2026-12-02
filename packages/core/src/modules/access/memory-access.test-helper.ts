// The access module's storage on plain objects, for core's command tests. The same
// commands run against the real database in packages/database (stores, the
// two-league harness and the role matrix). Expiry, which the database works out
// from its own clock, is stood in for by each invitation's `expired` flag.
import {
  memoryDatabase,
  memoryTransaction,
  testDeps,
} from '../../command/testing/memory-transaction.ts';
import { pageOfActivity } from './activity-search.ts';
import { issueInvitationLink } from './invitation-link.ts';
import type { EmailBlock } from './email-deliveries.ts';
import type {
  ActivityEntry,
  Grant,
  Invitation,
  OwnershipNow,
  OwnershipTx,
  UndeliveredInvitation,
} from './ports.ts';
import { sameScope, type Scope } from './scopes.ts';

type StoredInvitation = Omit<Invitation, 'status' | 'acceptedByAccountId'> & {
  tokenHash: string;
  acceptedBy: string | null;
  cancelled: boolean;
  expired: boolean;
};

export type MemoryAccess = {
  /** Undefined stands for a league in the bin or out of sight. */
  ownerId: string | undefined;
  status: string;
  programs: string[];
  grants: Grant[];
  invitations: StoredInvitation[];
  /** The invitations whose newest email could not be delivered, and why (N-10, S-251). */
  undelivered?: UndeliveredInvitation[];
  /** Each block lifted, in order (S-251). */
  liftedBlocks?: { address: string; why: EmailBlock }[];
  activity: ActivityEntry[];
  /** The league's people by id, and whether each has been erased (T-527). */
  people: Record<string, { erased: boolean }>;
  /** The open ownership offer (O-7), or null. */
  offer: { toAccountId: string; ownerStaysAdmin: boolean } | null;
  /**
   * The accounts assigned to score a game here, one entry per game (T-716): an account
   * id for a game of `programId`, or [account id, program id].
   */
  assignments: ScoringEntry[];
  /** The accounts holding a scoring lease here, one entry per lease, as `assignments`. */
  leases: ScoringEntry[];
};

export const leagueId = '01900000-0000-7000-8000-000000000001';
export const ownerId = '01900000-0000-7000-8000-0000000000a1';
export const adminId = '01900000-0000-7000-8000-0000000000a2';
export const strangerId = '01900000-0000-7000-8000-0000000000a3';
export const programId = '01900000-0000-7000-8000-0000000000c1';
export const otherProgramId = '01900000-0000-7000-8000-0000000000c2';

type ScoringEntry = string | readonly [account: string, program: string];
const entryAccount = (e: ScoringEntry): string => (typeof e === 'string' ? e : e[0]);
const entryProgram = (e: ScoringEntry): string => (typeof e === 'string' ? programId : e[1]);

const statusOf = (i: StoredInvitation): Invitation['status'] =>
  i.acceptedBy !== null
    ? 'accepted'
    : i.cancelled
      ? 'cancelled'
      : i.expired
        ? 'expired'
        : 'pending';

const view = (i: StoredInvitation): Invitation => ({
  id: i.id,
  email: i.email,
  role: i.role,
  scope: i.scope,
  status: statusOf(i),
  invitedByAccountId: i.invitedByAccountId,
  expiresAt: i.expiresAt,
  acceptedByAccountId: i.acceptedBy,
});

let ids = 0;
const nextId = () => `01900000-0000-7000-8000-${(++ids).toString(16).padStart(12, '0')}`;

/** A grant in force, for setting up a test. */
export function grantOf(accountId: string, role: Grant['role'], scope: Scope = { type: 'league' }) {
  return { id: nextId(), accountId, role, scope, grantedByAccountId: ownerId, revokedAt: null };
}

/** The league's owner and open offer as the store reads them: an offer to someone no
 * longer an admin of the whole league reads as none (T-715). */
function ownershipOf(s: MemoryAccess): OwnershipNow | undefined {
  const offer = s.offer;
  const named =
    offer !== null &&
    s.grants.some(
      (g) =>
        g.accountId === offer.toAccountId &&
        g.role === 'admin' &&
        g.scope.type === 'league' &&
        g.revokedAt === null,
    );
  return s.ownerId === undefined
    ? undefined
    : {
        ownerAccountId: s.ownerId,
        offer: named ? { ...offer, offeredAt: '2026-11-29T12:00:00.000Z' } : null,
      };
}

export function memoryAccess(state: Partial<MemoryAccess> = {}) {
  const db = memoryDatabase<MemoryAccess>({
    ownerId,
    status: 'live',
    programs: [programId, otherProgramId],
    grants: [grantOf(adminId, 'admin')],
    invitations: [],
    activity: [],
    people: {},
    offer: null,
    assignments: [],
    leases: [],
    ...state,
  });
  const transaction = memoryTransaction(
    db,
    (s, jobs): OwnershipTx => ({
      jobs,
      ownership: {
        lockOwnership: async () => ownershipOf(s),
        readOwnership: async () => ownershipOf(s),
        lockAccounts: async () => ownershipOf(s)?.ownerAccountId,
        offerOwnership: async (toAccountId, ownerStaysAdmin) => {
          if (ownershipOf(s)?.offer) return false;
          s.offer = { toAccountId, ownerStaysAdmin };
          return true;
        },
        endOwnershipOffer: async (toAccountId) => {
          if (s.offer?.toAccountId !== toAccountId) return false;
          s.offer = null;
          return true;
        },
        handOver: async (from, to) => {
          if (s.ownerId !== from || s.offer?.toAccountId !== to) return false;
          s.ownerId = to;
          s.offer = null;
          return true;
        },
      },
      activity: {
        record: async (entry) => void s.activity.push(entry),
        // A second apart from 13 November, in the order written.
        list: async (limit, before, scope, search) =>
          pageOfActivity(
            s.activity.map((entry, n) => ({
              ...entry,
              id: `01900000-0000-7000-8000-${String(n).padStart(12, '0')}`,
              at: new Date(Date.UTC(2026, 10, 13) + n * 1000).toISOString(),
            })),
            limit,
            before,
            scope,
            search,
          ),
      },
      access: {
        ownerAccountId: async () => s.ownerId,
        leagueStatus: async () => (s.ownerId === undefined ? undefined : s.status),
        activeGrantsOf: async (account) =>
          s.grants.filter((g) => g.accountId === account && g.revokedAt === null),
        programExists: async (id) => s.programs.includes(id),
        hasPendingInvitation: async (email, role, scope) =>
          s.invitations.some(
            (i) =>
              statusOf(i) === 'pending' &&
              i.email === email &&
              i.role === role &&
              sameScope(i.scope, scope),
          ),
        createInvitation: async (n) => {
          const stored: StoredInvitation = {
            id: nextId(),
            email: n.email,
            role: n.role,
            scope: n.scope,
            invitedByAccountId: n.invitedByAccountId,
            expiresAt: `in ${n.lifetimeDays} days`,
            tokenHash: n.tokenHash,
            acceptedBy: null,
            cancelled: false,
            expired: false,
          };
          s.invitations.push(stored);
          return view(stored);
        },
        findInvitation: async (id) => {
          const found = s.invitations.find((i) => i.id === id);
          return found === undefined ? undefined : view(found);
        },
        findInvitationByTokenHash: async (hash) => {
          const found = s.invitations.find((i) => i.tokenHash === hash);
          return found === undefined ? undefined : view(found);
        },
        renewInvitation: async (id, tokenHash, days) => {
          const found = s.invitations.find((i) => i.id === id);
          if (found === undefined || found.acceptedBy !== null || found.cancelled) return undefined;
          Object.assign(found, { tokenHash, expired: false, expiresAt: `in ${days} days` });
          return view(found);
        },
        replaceInvitationLink: async (id, tokenHash) => {
          const found = s.invitations.find((i) => i.id === id);
          if (found === undefined || statusOf(found) !== 'pending') return undefined;
          found.tokenHash = tokenHash;
          return view(found);
        },
        cancelInvitation: async (id) => {
          const found = s.invitations.find((i) => i.id === id);
          if (found === undefined || found.acceptedBy !== null || found.cancelled) return false;
          found.cancelled = true;
          return true;
        },
        acceptInvitation: async (id, tokenHash, account) => {
          const found = s.invitations.find((i) => i.id === id);
          if (found === undefined || statusOf(found) !== 'pending') return false;
          if (found.tokenHash !== tokenHash) return false;
          found.acceptedBy = account;
          return true;
        },
        createGrant: async (n) => {
          const held = s.grants.some(
            (g) =>
              g.accountId === n.accountId &&
              g.role === n.role &&
              g.revokedAt === null &&
              sameScope(g.scope, n.scope),
          );
          if (held) return 'already-held';
          const grant: Grant = { id: nextId(), ...n, revokedAt: null };
          s.grants.push(grant);
          return grant;
        },
        findGrant: async (id) => s.grants.find((g) => g.id === id),
        endOwnershipOfferTo: async (accountId) => {
          if (s.offer?.toAccountId !== accountId) return false;
          s.offer = null;
          return true;
        },
        endScoringOf: async (accountId, keepPrograms = []) => {
          const ends = (e: ScoringEntry): boolean =>
            entryAccount(e) === accountId && !keepPrograms.includes(entryProgram(e));
          const assignments = s.assignments.filter(ends).length;
          const leases = s.leases.filter(ends).length;
          s.assignments = s.assignments.filter((e) => !ends(e));
          s.leases = s.leases.filter((e) => !ends(e));
          return { assignments, leases };
        },
        revokeGrant: async (id) => {
          const found = s.grants.find((g) => g.id === id);
          if (found === undefined || found.revokedAt !== null) return false;
          s.grants = s.grants.map((g) => (g === found ? { ...g, revokedAt: 'now' } : g));
          return true;
        },
        listGrants: async () => s.grants.filter((g) => g.revokedAt === null),
        listOpenInvitations: async () =>
          s.invitations.filter((i) => i.acceptedBy === null && !i.cancelled).map(view),
        listUndeliveredInvitations: async () => s.undelivered ?? [],
        liftEmailBlock: async (address, why) => {
          s.liftedBlocks = [...(s.liftedBlocks ?? []), { address, why }];
          return true;
        },
        erasePerson: async (personId) => {
          const person = s.people[personId];
          if (person === undefined) return 'not-found';
          if (person.erased) return 'already-erased';
          person.erased = true;
          return 'erased';
        },
      },
    }),
  );
  const deps = testDeps(transaction);
  const as = (account: string | null) => ({ leagueId, accountId: account, requestId: 'r-1' });
  /** What the worker does as it sends the invitation's email: makes its link. */
  const linkFor = async (invitationId: string) => {
    const link = await transaction(as(null), (tx) => issueInvitationLink(tx, invitationId));
    if (link === undefined) throw new Error('no link: the invitation is not pending');
    return link.token;
  };
  return { db, deps, as, linkFor };
}
