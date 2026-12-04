// A season's sponsors kept in memory, behind core's ContentStore (step 2.283): for the
// sponsor commands' own tests. Ids are made up.
import {
  memoryDatabase,
  memoryTransaction,
  testDeps,
} from '../../../command/testing/memory-transaction.ts';
import type { Grant } from '../../access/index.ts';
import type { LogosTx } from '../../leagues/index.ts';
import { memoryLogos } from '../../leagues/logo-png.test-helper.ts';
import type { ContentStore, ContentTx, SponsorRecord } from '../ports.ts';

export const leagueId = '01900000-0000-7000-8000-000000000001';
export const seasonId = '01900000-0000-7000-8000-000000000051';
export const otherSeasonId = '01900000-0000-7000-8000-000000000052';
export const ownerId = '01900000-0000-7000-8000-0000000000a1';
export const adminId = '01900000-0000-7000-8000-0000000000a2';
export const scorerId = '01900000-0000-7000-8000-0000000000a3';
/** A division of `seasonId`; `otherDivisionId` is of no season here (another league's). */
export const divisionId = '01900000-0000-7000-8000-000000000061';
export const otherDivisionId = '01900000-0000-7000-8000-000000000062';
export const sponsorIds = [1, 2, 3].map((n) => `01900000-0000-7000-8000-00000000010${n}`);

export const grantOf = (accountId: string, role: Grant['role']): Grant => ({
  id: `grant-${accountId}`,
  accountId,
  role,
  scope: { type: 'league' },
  grantedByAccountId: ownerId,
  revokedAt: null,
});

type Kept = { -readonly [K in keyof SponsorRecord]: SponsorRecord[K] } & { removed: boolean };

export function sponsorsWorld(
  options: {
    readonly grants?: readonly Grant[];
    readonly status?: string;
    readonly sortOrders?: readonly number[];
  } = {},
) {
  const rows: Kept[] = sponsorIds.map((id, i) => ({
    id,
    seasonId,
    tier: i === 0 ? 'Title sponsor' : 'Gold',
    name: `Made-up Co ${i + 1}`,
    link: null,
    divisionId: null,
    divisionName: null,
    sortOrder: options.sortOrders?.[i] ?? i,
    version: 1,
    logoId: null,
    removed: false,
  }));
  // The sponsors' logos (step 2.323): a sponsor is read with the id of the one kept.
  const logos = memoryLogos();
  const activity: string[] = [];
  const shown = (r: Kept): SponsorRecord => {
    const { removed: _removed, ...record } = r;
    const logo = logos.sponsorKept.find((l) => l.sponsorId === r.id);
    return { ...record, logoId: logo?.id ?? null };
  };
  const live = (seasonOf: string) =>
    rows
      .filter((r) => !r.removed && r.seasonId === seasonOf)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id));
  const content: ContentStore = {
    listAwardTypes: async () => [],
    listKeptNotes: async () => [],
    findAwardType: async () => undefined,
    insertAwardType: async () => false,
    renameAwardType: async () => undefined,
    insertAward: async () => false,
    addAwardType: async () => '',
    awardTypeInUse: async () => false,
    removeAwardType: async () => false,
    listGivenAwards: async () => [],
    awardChoices: async () => ({ rounds: [], teams: [], people: [] }),
    seasonAwardRows: async () => [],
    leagueAudience: async () => undefined,
    leagueSettingRows: async () => [],
    findAward: async () => undefined,
    giveAward: async () => '',
    changeAward: async () => undefined,
    removeAward: async () => false,
    clearAwardNote: async () => false,
    seasonThere: async (id) => id === seasonId,
    seasonHoldsAll: async () => true,
    listSponsors: async (id) => live(id).map(shown),
    findSponsor: async (id) => {
      const r = rows.find((x) => x.id === id && !x.removed);
      return r === undefined ? undefined : shown(r);
    },
    insertTransferredSponsor: async () => false,
    addSponsor: async (s) => {
      const id = `01900000-0000-7000-8000-0000000002${String(rows.length).padStart(2, '0')}`;
      const last = Math.max(-1, ...live(s.seasonId).map((r) => r.sortOrder));
      rows.push({
        id,
        ...s,
        divisionName: s.divisionId === null ? null : 'North',
        sortOrder: last + 1,
        version: 1,
        logoId: null,
        removed: false,
      });
      return id;
    },
    updateSponsor: async (id, change, version) => {
      const r = rows.find((x) => x.id === id && !x.removed && x.version === version);
      if (r === undefined) return undefined;
      Object.assign(r, change, {
        divisionName: change.divisionId === null ? null : 'North',
        version: r.version + 1,
      });
      return r.version;
    },
    removeSponsor: async (id, version) => {
      const r = rows.find((x) => x.id === id && !x.removed && x.version === version);
      if (r === undefined) return false;
      r.removed = true;
      return true;
    },
    setSponsorOrder: async (id, sortOrder) => {
      const r = rows.find((x) => x.id === id);
      if (r !== undefined) Object.assign(r, { sortOrder, version: r.version + 1 });
    },
    seasonHoldsDivisions: async (id, ids) => id === seasonId && ids.every((d) => d === divisionId),
  };
  const db = memoryDatabase({ grants: [...(options.grants ?? [grantOf(adminId, 'admin')])] });
  const transaction = memoryTransaction(db, (s, jobs): ContentTx & LogosTx => ({
    jobs,
    access: {
      ownerAccountId: async () => ownerId,
      leagueStatus: async () => options.status ?? 'live',
      activeGrantsOf: async (account) => s.grants.filter((g) => g.accountId === account),
    },
    activity: {
      record: async (entry) => {
        activity.push(entry.action);
      },
      list: async () => [],
    },
    content,
    logos: logos.store,
  }));
  const as = (accountId: string | null) => ({ leagueId, accountId, requestId: 'r-1' });
  const order = () => live(seasonId).map((r) => r.name);
  return { deps: testDeps(transaction), as, rows, activity, order, logos: logos.sponsorKept };
}
