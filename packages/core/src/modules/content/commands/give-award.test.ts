// Giving, changing and removing awards by hand, and adding and removing the awards a league
// gives (step 2.305), on a store kept in memory. Ids are made up.
import { describe, expect, it } from 'vitest';
import {
  memoryDatabase,
  memoryTransaction,
  testDeps,
} from '../../../command/testing/memory-transaction.ts';
import type { Grant } from '../../access/index.ts';
import type { AwardTypeRecord, ContentStore, ContentTx, GivenAwardRecord } from '../ports.ts';
import { addAwardType } from './add-award-type.ts';
import { changeAward } from './change-award.ts';
import { giveAward } from './give-award.ts';
import { removeAward } from './remove-award.ts';
import { removeAwardType } from './remove-award-type.ts';

const leagueId = '01900000-0000-7000-8000-000000000001';
const seasonId = '01900000-0000-7000-8000-000000000051';
const otherSeasonId = '01900000-0000-7000-8000-000000000052';
const ownerId = '01900000-0000-7000-8000-0000000000a1';
const adminId = '01900000-0000-7000-8000-0000000000a2';
const scorerId = '01900000-0000-7000-8000-0000000000a3';
const editorId = '01900000-0000-7000-8000-0000000000a4';
const roundId = '01900000-0000-7000-8000-000000000071';
const teamId = '01900000-0000-7000-8000-000000000081';
const otherTeamId = '01900000-0000-7000-8000-000000000082';
const personId = '01900000-0000-7000-8000-000000000091';
const playoffsMvp = '01900000-0000-7000-8000-0000000000c1';
const weekly = '01900000-0000-7000-8000-0000000000c2';

const grantOf = (accountId: string, role: Grant['role']): Grant => ({
  id: `grant-${accountId}`,
  accountId,
  role,
  scope: { type: 'league' },
  grantedByAccountId: ownerId,
  revokedAt: null,
});

function world(options: { readonly status?: string; readonly grants?: readonly Grant[] } = {}) {
  const types: (AwardTypeRecord & { removed: boolean })[] = [
    {
      id: playoffsMvp,
      name: 'Playoffs MVP',
      sourceKey: 'playoffs_mvp',
      sortOrder: 3,
      cadence: 'season',
      version: 1,
      removed: false,
    },
    {
      id: weekly,
      name: 'Akhlaq',
      sourceKey: null,
      sortOrder: 0,
      cadence: 'round',
      version: 1,
      removed: false,
    },
  ];
  const awards: (GivenAwardRecord & { removed: boolean })[] = [];
  const activity: string[] = [];
  const liveType = (id: string) => types.find((t) => t.id === id && !t.removed);
  const content: Partial<ContentStore> = {
    listAwardTypes: async () => types.filter((t) => !t.removed),
    findAwardType: async (id) => liveType(id),
    addAwardType: async (type) => {
      const id = `01900000-0000-7000-8000-0000000003${String(types.length).padStart(2, '0')}`;
      types.push({
        id,
        ...type,
        sourceKey: null,
        sortOrder: types.length,
        version: 1,
        removed: false,
      });
      return id;
    },
    awardTypeInUse: async (id) => awards.some((a) => a.awardTypeId === id && !a.removed),
    removeAwardType: async (id, version) => {
      const t = types.find((x) => x.id === id && !x.removed && x.version === version);
      if (t === undefined) return false;
      t.removed = true;
      return true;
    },
    seasonThere: async (id) => id === seasonId,
    // The season's own round, team and person only.
    seasonHoldsAll: async (id, parts) =>
      id === seasonId &&
      parts.roundIds.every((r) => r === roundId) &&
      parts.teamIds.every((t) => t === teamId) &&
      parts.personIds.every((p) => p === personId),
    findAward: async (id) => awards.find((a) => a.id === id && !a.removed),
    giveAward: async (a) => {
      const id = `01900000-0000-7000-8000-0000000004${String(awards.length).padStart(2, '0')}`;
      const type = liveType(a.awardTypeId);
      awards.push({
        id,
        ...a,
        typeName: type?.name ?? '',
        cadence: type?.cadence ?? 'round',
        roundNumber: null,
        personName: null,
        teamName: null,
        note: null,
        version: 1,
        removed: false,
      });
      return id;
    },
    changeAward: async (id, winner, version) => {
      const a = awards.find((x) => x.id === id && !x.removed && x.version === version);
      if (a === undefined) return undefined;
      Object.assign(a, winner, { note: null, version: a.version + 1 });
      return a.version;
    },
    removeAward: async (id, version) => {
      const a = awards.find((x) => x.id === id && !x.removed && x.version === version);
      if (a === undefined) return false;
      a.removed = true;
      return true;
    },
  };
  const db = memoryDatabase({ grants: [...(options.grants ?? [grantOf(adminId, 'admin')])] });
  const transaction = memoryTransaction(
    db,
    (s, jobs): ContentTx => ({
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
      content: content as ContentStore,
    }),
  );
  const as = (accountId: string | null) => ({ leagueId, accountId, requestId: 'r-1' });
  return { deps: testDeps(transaction), as, types, awards, activity };
}

describe('content.give_award (step 2.305)', () => {
  it('gives a Playoffs MVP by hand, to a person of the season, on no round', async () => {
    const w = world();
    const r = await giveAward(
      w.as(adminId),
      { seasonId, awardTypeId: playoffsMvp, roundId: null, personId, teamId: null },
      w.deps,
    );
    expect(r.ok).toBe(true);
    expect(w.awards).toMatchObject([{ awardTypeId: playoffsMvp, personId, roundId: null }]);
    expect(w.activity).toEqual(['content.give_award']);
  });

  it('refuses a season award on a round, a weekly one on none, two winners or none', async () => {
    const w = world();
    const give = (input: {
      awardTypeId: string;
      roundId: string | null;
      personId: string | null;
      teamId: string | null;
    }) => giveAward(w.as(adminId), { seasonId, ...input }, w.deps);
    expect(await give({ awardTypeId: playoffsMvp, roundId, personId, teamId: null })).toMatchObject(
      { ok: false, error: { code: 'no-round-for-season-award' } },
    );
    expect(
      await give({ awardTypeId: weekly, roundId: null, personId, teamId: null }),
    ).toMatchObject({ ok: false, error: { code: 'round-needed' } });
    expect(await give({ awardTypeId: playoffsMvp, roundId: null, personId, teamId })).toMatchObject(
      { ok: false, error: { code: 'one-winner' } },
    );
    expect(
      await give({ awardTypeId: playoffsMvp, roundId: null, personId: null, teamId: null }),
    ).toMatchObject({ ok: false, error: { code: 'one-winner' } });
    expect(w.awards).toEqual([]);
  });

  it('refuses a team not of the season, and a season not the league’s', async () => {
    const w = world();
    expect(
      await giveAward(
        w.as(adminId),
        { seasonId, awardTypeId: playoffsMvp, roundId: null, personId: null, teamId: otherTeamId },
        w.deps,
      ),
    ).toMatchObject({ ok: false, error: { code: 'not-in-season' } });
    expect(
      await giveAward(
        w.as(adminId),
        {
          seasonId: otherSeasonId,
          awardTypeId: playoffsMvp,
          roundId: null,
          personId: null,
          teamId,
        },
        w.deps,
      ),
    ).toMatchObject({ ok: false, error: { code: 'season-not-found' } });
    expect(w.awards).toEqual([]);
  });

  it('refuses a scorekeeper, and an archived league', async () => {
    const input = { seasonId, awardTypeId: playoffsMvp, roundId: null, personId, teamId: null };
    const scorer = world({ grants: [grantOf(scorerId, 'scorekeeper')] });
    expect(await giveAward(scorer.as(scorerId), input, scorer.deps)).toMatchObject({
      ok: false,
      error: { code: 'not-allowed' },
    });
    const archived = world({ status: 'archived' });
    expect(await giveAward(archived.as(adminId), input, archived.deps)).toMatchObject({
      ok: false,
      error: { code: 'not-allowed' },
    });
    expect([...scorer.awards, ...archived.awards]).toEqual([]);
  });
});

describe('an editor and people (step 2.305, fix round 1)', () => {
  const grants = [grantOf(adminId, 'admin'), grantOf(editorId, 'editor')];

  it('refuses an editor giving a person, and gives a team', async () => {
    const w = world({ grants });
    const input = { seasonId, awardTypeId: playoffsMvp, roundId: null };
    expect(
      await giveAward(w.as(editorId), { ...input, personId, teamId: null }, w.deps),
    ).toMatchObject({ ok: false, error: { code: 'people-not-allowed' } });
    expect(w.awards).toEqual([]);
    expect(
      await giveAward(w.as(editorId), { ...input, personId: null, teamId }, w.deps),
    ).toMatchObject({ ok: true });
    expect(w.awards).toMatchObject([{ teamId, personId: null }]);
  });

  it('refuses an editor changing an award to a person; an admin may', async () => {
    const w = world({ grants });
    const given = await giveAward(
      w.as(adminId),
      { seasonId, awardTypeId: playoffsMvp, roundId: null, personId: null, teamId },
      w.deps,
    );
    if (!given.ok) throw new Error('not given');
    const toPerson = { awardId: given.value.awardId, roundId: null, personId, teamId: null };
    expect(await changeAward(w.as(editorId), { ...toPerson, version: 1 }, w.deps)).toMatchObject({
      ok: false,
      error: { code: 'people-not-allowed' },
    });
    expect(w.awards[0]).toMatchObject({ personId: null, teamId, version: 1 });
    expect(await changeAward(w.as(adminId), { ...toPerson, version: 1 }, w.deps)).toMatchObject({
      ok: true,
    });
    expect(w.awards[0]).toMatchObject({ personId, teamId: null });
  });
});

describe('content.change_award and content.remove_award (step 2.305)', () => {
  it('changes the winner at the version read, then removes it', async () => {
    const w = world();
    const given = await giveAward(
      w.as(adminId),
      { seasonId, awardTypeId: playoffsMvp, roundId: null, personId, teamId: null },
      w.deps,
    );
    if (!given.ok) throw new Error('not given');
    const awardId = given.value.awardId;
    const changed = await changeAward(
      w.as(adminId),
      { awardId, version: 1, roundId: null, personId: null, teamId },
      w.deps,
    );
    expect(changed).toMatchObject({ ok: true, value: { version: 2 } });
    expect(w.awards[0]).toMatchObject({ personId: null, teamId });
    const stale = await removeAward(w.as(adminId), { awardId, version: 1 }, w.deps);
    expect(stale).toMatchObject({ ok: false, error: { code: 'changed-since-read' } });
    expect(await removeAward(w.as(adminId), { awardId, version: 2 }, w.deps)).toMatchObject({
      ok: true,
    });
    expect(w.awards[0]?.removed).toBe(true);
    expect(w.activity).toEqual([
      'content.give_award',
      'content.change_award',
      'content.remove_award',
    ]);
  });
});

describe('content.add_award_type and content.remove_award_type (step 2.305)', () => {
  it('adds a season award, and removes one only while nobody has been given it', async () => {
    const w = world();
    const added = await addAwardType(
      w.as(adminId),
      { name: ' Sixth Player ', cadence: 'season' },
      w.deps,
    );
    expect(added.ok).toBe(true);
    expect(w.types.at(-1)).toMatchObject({ name: 'Sixth Player', cadence: 'season' });
    await giveAward(
      w.as(adminId),
      { seasonId, awardTypeId: playoffsMvp, roundId: null, personId, teamId: null },
      w.deps,
    );
    expect(
      await removeAwardType(w.as(adminId), { awardTypeId: playoffsMvp, version: 1 }, w.deps),
    ).toMatchObject({ ok: false, error: { code: 'award-type-given' } });
    expect(
      await removeAwardType(w.as(adminId), { awardTypeId: weekly, version: 1 }, w.deps),
    ).toMatchObject({ ok: true });
    expect(w.types.find((t) => t.id === weekly)?.removed).toBe(true);
  });
});
