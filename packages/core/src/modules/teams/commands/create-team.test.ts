import { describe, expect, it } from 'vitest';
import {
  divisionId,
  memoryTeams,
  otherSeasonDivisionId,
  otherSeasonId,
  ownerId,
  programAdminGrant,
  programAdminId,
  schedulerGrant,
  schedulerId,
  seasonId,
  seasons,
  team,
} from '../memory-teams.test-helper.ts';
import { createTeam } from './create-team.ts';

const levelRule = (value: unknown) => ({
  'teams.startingStatsLevel': [{ level: 'league' as const, document: { version: 1, value } }],
});

const input = { seasonId, name: ' Hawks ', shortName: 'Hawks-1', statsVisibility: 'everyone' };

describe('createTeam', () => {
  it('adds a team with its own lineage and logs it', async () => {
    const { db, deps, as } = memoryTeams();
    const first = await createTeam(
      as(ownerId),
      { ...input, color: '#AABBCC', divisionId, statsVisibility: 'staff' },
      deps,
    );
    expect(first).toMatchObject({ ok: true });
    await createTeam(as(ownerId), { ...input, name: 'Owls', shortName: 'owls' }, deps);
    expect(db.state.teams[0]).toMatchObject({
      name: 'Hawks',
      slug: 'hawks-1',
      color: '#aabbcc',
      divisionId,
      statsVisibility: 'staff',
    });
    expect(db.state.teams[0]?.lineageId).not.toBe(db.state.teams[1]?.lineageId);
    expect(db.state.activity.map((a) => a.action)).toEqual([
      'teams.create_team',
      'teams.create_team',
    ]);
  });

  it('refuses a short name or name another team of the season has, not one in the bin or another season', async () => {
    const { deps, as } = memoryTeams({
      teams: [
        team(1, { slug: 'hawks', name: 'Hawks' }),
        team(2, { slug: 'old', name: 'Old', binned: true }),
        team(3, { seasonId: otherSeasonId, slug: 'elsewhere', name: 'Elsewhere' }),
      ],
    });
    expect(
      await createTeam(as(ownerId), { ...input, shortName: 'hawks', name: 'X' }, deps),
    ).toEqual({
      ok: false,
      error: { code: 'team-short-name-taken' },
    });
    expect(
      await createTeam(as(ownerId), { ...input, shortName: 'x', name: 'HAWKS' }, deps),
    ).toEqual({ ok: false, error: { code: 'team-name-taken' } });
    expect(
      await createTeam(as(ownerId), { ...input, shortName: 'old', name: 'Old' }, deps),
    ).toMatchObject({
      ok: true,
    });
    expect(
      await createTeam(as(ownerId), { ...input, shortName: 'elsewhere', name: 'Elsewhere' }, deps),
    ).toMatchObject({ ok: true });
  });

  it('refuses a missing season, and a division of another season', async () => {
    const { deps, as } = memoryTeams();
    expect(
      await createTeam(
        as(ownerId),
        { ...input, seasonId: '01900000-0000-7000-8000-0000000000ff' },
        deps,
      ),
    ).toMatchObject({ error: { code: 'season-not-found' } });
    expect(
      await createTeam(as(ownerId), { ...input, divisionId: otherSeasonDivisionId }, deps),
    ).toMatchObject({ error: { code: 'division-not-found' } });
  });

  it('refuses a short name that cannot be an address, and a numbers choice not offered', async () => {
    const { deps, as } = memoryTeams();
    for (const bad of [
      { ...input, shortName: 'Has Space' },
      { ...input, shortName: '-x' },
      { ...input, shortName: '' },
      { ...input, shortName: 'a'.repeat(61) },
      { ...input, statsVisibility: 'members' },
    ]) {
      expect(await createTeam(as(ownerId), bad, deps)).toMatchObject({
        error: { code: 'invalid-input' },
      });
    }
  });

  it('lets the owner and an admin of its program in, and refuses others and an archived league (U-9)', async () => {
    const { db, deps, as } = memoryTeams({ grants: [programAdminGrant, schedulerGrant] });
    expect(await createTeam(as(programAdminId), input, deps)).toMatchObject({ ok: true });
    expect(
      await createTeam(
        as(programAdminId),
        { ...input, seasonId: otherSeasonId, shortName: 'b', name: 'B' },
        deps,
      ),
    ).toMatchObject({ error: { code: 'not-allowed' } });
    expect(
      await createTeam(as(schedulerId), { ...input, shortName: 'c', name: 'C' }, deps),
    ).toMatchObject({
      error: { code: 'not-allowed' },
    });
    expect(await createTeam(as(null), input, deps)).toMatchObject({
      error: { code: 'not-allowed' },
    });
    db.state.status = 'archived';
    expect(
      await createTeam(as(ownerId), { ...input, shortName: 'd', name: 'D' }, deps),
    ).toMatchObject({
      error: { code: 'not-allowed' },
    });
  });

  it("adds a team kept to staff from its first line, said by the league's admins only (S-259, T-889)", async () => {
    const { db, deps, as } = memoryTeams({ grants: [programAdminGrant] });
    expect(
      await createTeam(as(ownerId), { ...input, rosterVisibility: 'staff' }, deps),
    ).toMatchObject({ ok: true });
    expect(db.state.teams.at(-1)?.rosterVisibility).toBe('staff');
    // An admin limited to one program may add the team, but not say staff only.
    expect(
      await createTeam(
        as(programAdminId),
        { ...input, shortName: 'b', name: 'B', rosterVisibility: 'staff' },
        deps,
      ),
    ).toMatchObject({ error: { code: 'not-allowed' } });
    expect(db.state.teams).toHaveLength(1);
    for (const [shortName, said] of [
      ['c', { rosterVisibility: 'shown' }],
      ['d', {}],
    ] as const) {
      expect(
        await createTeam(
          as(programAdminId),
          { ...input, shortName, name: shortName, ...said },
          deps,
        ),
      ).toMatchObject({ ok: true });
      expect(db.state.teams.at(-1)?.rosterVisibility).toBe('shown');
    }
    expect(
      await createTeam(
        as(ownerId),
        { ...input, shortName: 'e', name: 'E', rosterVisibility: 'none' },
        deps,
      ),
    ).toMatchObject({ ok: false });
  });

  describe('without a statistics level', () => {
    const { statsVisibility: _stated, ...unstated } = input;

    it('starts at everyone when the league set none', async () => {
      const { db, deps, as } = memoryTeams();
      expect(await createTeam(as(ownerId), unstated, deps)).toMatchObject({ ok: true });
      expect(db.state.teams[0]?.statsVisibility).toBe('everyone');
    });

    it('starts at the level the league set, and the caller can still state its own', async () => {
      const { db, deps, as } = memoryTeams({ settings: levelRule('staff') });
      await createTeam(as(ownerId), unstated, deps);
      await createTeam(
        as(ownerId),
        { ...unstated, name: 'Owls', shortName: 'owls', statsVisibility: 'everyone' },
        deps,
      );
      expect(db.state.teams.map((t) => t.statsVisibility)).toEqual(['staff', 'everyone']);
    });

    it('falls back to everyone when the stored value cannot be used', async () => {
      const { db, deps, as } = memoryTeams({ settings: levelRule('nobody') });
      await createTeam(as(ownerId), unstated, deps);
      expect(db.state.teams[0]?.statsVisibility).toBe('everyone');
    });
  });

  describe('sameTeamAs (step 2.79, T-605)', () => {
    const earlierSeasonId = '01900000-0000-7000-8000-0000000000c3';
    const earlier = team(1, { seasonId: earlierSeasonId, lineageId: 'lineage-club' });
    const withEarlier = () =>
      memoryTeams({
        seasons: [...seasons, { id: earlierSeasonId, programId: 'p1' }],
        teams: [earlier, team(2), team(3, { seasonId: otherSeasonId })],
      });

    it('continues the lineage of a team of an earlier season of the same program', async () => {
      const { db, deps, as } = withEarlier();
      const made = await createTeam(as(ownerId), { ...input, sameTeamAs: earlier.id }, deps);
      expect(made).toMatchObject({ ok: true });
      expect(db.state.teams.at(-1)?.lineageId).toBe('lineage-club');
    });

    it('keeps the roster setting of the team it continues (S-259, T-892)', async () => {
      const { db, deps, as } = withEarlier();
      db.state.teams[0] = { ...earlier, rosterVisibility: 'staff' };
      await createTeam(as(ownerId), { ...input, sameTeamAs: earlier.id }, deps);
      expect(db.state.teams.at(-1)?.rosterVisibility).toBe('staff');
      await createTeam(as(ownerId), { ...input, name: 'Owls', shortName: 'owls' }, deps);
      expect(db.state.teams.at(-1)?.rosterVisibility).toBe('shown');
    });

    it("takes the lineage's setting, staff when any team of it says so, the bin too (fix 5)", async () => {
      const laterSeasonId = '01900000-0000-7000-8000-0000000000c4';
      const { db, deps, as } = memoryTeams({
        seasons: [
          ...seasons,
          { id: earlierSeasonId, programId: 'p1', startsOn: '2025-09-01' },
          { id: laterSeasonId, programId: 'p1', startsOn: '2026-01-10' },
        ],
        teams: [
          earlier,
          team(4, {
            seasonId: laterSeasonId,
            lineageId: 'lineage-club',
            rosterVisibility: 'staff',
          }),
        ],
      });
      await createTeam(as(ownerId), { ...input, sameTeamAs: earlier.id }, deps);
      expect(db.state.teams.at(-1)?.rosterVisibility).toBe('staff');
      // A program admin removes the staff-only team and adds one continuing last season's
      // (look 3, Medium 3): the team in the bin still says staff, so the new one is staff.
      const binned = memoryTeams({
        seasons: [
          ...seasons,
          { id: earlierSeasonId, programId: 'p1', startsOn: '2025-09-01' },
          { id: laterSeasonId, programId: 'p1', startsOn: '2026-01-10' },
        ],
        teams: [
          earlier,
          team(4, {
            seasonId: laterSeasonId,
            lineageId: 'lineage-club',
            rosterVisibility: 'staff',
            binned: true,
          }),
        ],
        grants: [programAdminGrant],
      });
      await createTeam(
        binned.as(programAdminId),
        { ...input, sameTeamAs: earlier.id },
        binned.deps,
      );
      expect(binned.db.state.teams.at(-1)?.rosterVisibility).toBe('staff');
    });

    it('keeps a continued team kept to staff so when shown is said; staff said wins over shown', async () => {
      const kept = withEarlier();
      kept.db.state.teams[0] = { ...earlier, rosterVisibility: 'staff' };
      const said = { ...input, sameTeamAs: earlier.id, rosterVisibility: 'shown' as const };
      expect(await createTeam(kept.as(ownerId), said, kept.deps)).toMatchObject({ ok: true });
      expect(kept.db.state.teams.at(-1)?.rosterVisibility).toBe('staff');
      const shown = withEarlier();
      const staff = { ...input, sameTeamAs: earlier.id, rosterVisibility: 'staff' as const };
      expect(await createTeam(shown.as(ownerId), staff, shown.deps)).toMatchObject({ ok: true });
      expect(shown.db.state.teams.at(-1)?.rosterVisibility).toBe('staff');
      // One value for the lineage (fix 5): the team it continues is saved as staff too.
      expect(shown.db.state.teams[0]?.rosterVisibility).toBe('staff');
    });

    it('refuses a team that is not there, in the bin, of this season or of another program', async () => {
      for (const [sameTeamAs, binned] of [
        ['01900000-0000-7000-8000-0000000a9999', false],
        [earlier.id, true],
        [team(2).id, false],
        [team(3).id, false],
      ] as const) {
        const { db, deps, as } = withEarlier();
        if (binned) db.state.teams[0] = { ...earlier, binned: true };
        expect(await createTeam(as(ownerId), { ...input, sameTeamAs }, deps)).toEqual({
          ok: false,
          error: { code: 'same-team-not-found' },
        });
      }
    });

    it('refuses, in plain words, a lineage the season already holds', async () => {
      const { db, deps, as } = withEarlier();
      await createTeam(as(ownerId), { ...input, sameTeamAs: earlier.id }, deps);
      const again = await createTeam(
        as(ownerId),
        { ...input, name: 'Owls', shortName: 'owls', sameTeamAs: earlier.id },
        deps,
      );
      expect(again).toEqual({ ok: false, error: { code: 'same-team-in-season' } });
      expect(db.state.teams.filter((t) => t.seasonId === seasonId)).toHaveLength(2);
    });
  });
});
