import { describe, expect, it } from 'vitest';
import {
  defaultNamePolicy,
  type NamePolicy,
  type PersonForDisplay,
  type TeamStatsSetting,
} from '../people/index.ts';
import {
  keptNoteShown,
  publicSeasonAwards,
  publicSeasonHonours,
  type SeasonAwardRow,
} from './public-awards.ts';

const leagueId = 'league-1';
const fullNames: NamePolicy = { ...defaultNamePolicy, names: 'full_name', childrenInFull: false };
const initials: NamePolicy = { ...defaultNamePolicy, names: 'first_name_last_initial' };
const hiddenNames: NamePolicy = { ...defaultNamePolicy, names: 'hidden' };

const adult: PersonForDisplay = {
  firstName: 'Amina',
  lastName: 'Yusuf',
  isMinor: false,
  nameRequest: 'none',
};

const shownTeam: TeamStatsSetting = {
  leagueId,
  teamId: 'team-1',
  statsVisibility: 'everyone',
  rosterVisibility: 'shown',
};
const onTeam = { places: [shownTeam] };

function row(overrides: Partial<SeasonAwardRow>): SeasonAwardRow {
  return {
    awardId: 'award-1',
    awardTypeId: 'type-mvp',
    typeName: 'MVP',
    typeSort: 1,
    cadence: 'round',
    roundId: 'round-1',
    roundNumber: 1,
    roundLabel: 'Week 1',
    sortOrder: 0,
    person: null,
    places: [],
    teamName: null,
    teamId: null,
    note: null,
    ...overrides,
  };
}

describe('publicSeasonAwards (step 2.282)', () => {
  it('lists weeks newest first, each award by its order, winners by theirs', () => {
    const weeks = publicSeasonAwards(
      [
        row({ person: adult, ...onTeam }),
        row({ roundId: 'round-2', roundNumber: 2, roundLabel: 'Week 2', teamName: 'Hawks' }),
        row({ awardTypeId: 'type-akhlaq', typeName: 'Akhlaq', typeSort: 0, teamName: 'Owls' }),
        row({ sortOrder: 1, teamName: 'Lions' }),
      ],
      { leagueId, audience: 'adult', policy: fullNames },
    );
    expect(weeks).toEqual([
      {
        roundNumber: 2,
        roundLabel: 'Week 2',
        awards: [{ typeName: 'MVP', winners: [{ kind: 'team', text: 'Hawks' }] }],
      },
      {
        roundNumber: 1,
        roundLabel: 'Week 1',
        awards: [
          { typeName: 'Akhlaq', winners: [{ kind: 'team', text: 'Owls' }] },
          {
            typeName: 'MVP',
            winners: [
              { kind: 'person', text: 'Amina Yusuf' },
              { kind: 'team', text: 'Lions' },
            ],
          },
        ],
      },
    ]);
  });

  it('shows a kept name only in an adults league that shows full names (T-921)', () => {
    const kept = [row({ note: 'Yusuf A' })];
    const shown = publicSeasonAwards(kept, { leagueId, audience: 'adult', policy: fullNames });
    expect(shown[0]?.awards[0]?.winners).toEqual([{ kind: 'note', text: 'Yusuf A' }]);
    for (const where of [
      { audience: 'youth', policy: fullNames },
      { audience: 'mixed', policy: fullNames },
      { audience: 'adult', policy: initials },
      { audience: 'adult', policy: { ...defaultNamePolicy, names: 'hidden' } },
    ] as const) {
      expect(keptNoteShown(where.audience, where.policy)).toBe(false);
      const weeks = publicSeasonAwards(kept, { leagueId, ...where });
      expect(weeks[0]?.awards[0]?.winners).toEqual([{ kind: 'not-matched' }]);
      expect(JSON.stringify(weeks)).not.toContain('Yusuf A');
    }
  });

  it('names a person by the league rules, and keeps off one the rules hide', () => {
    const where = { leagueId, audience: 'adult' as const, policy: initials };
    expect(
      publicSeasonAwards([row({ person: adult, ...onTeam })], where)[0]?.awards[0]?.winners,
    ).toEqual([{ kind: 'person', text: 'Amina Y.' }]);
    const hidden = { ...where, policy: { ...defaultNamePolicy, names: 'hidden' as const } };
    expect(
      publicSeasonAwards([row({ person: adult, ...onTeam })], hidden)[0]?.awards[0]?.winners,
    ).toEqual([{ kind: 'not-shown' }]);
  });

  it('keeps off a person whose roster or statistics the public is not sent (S-259, S-22)', () => {
    const where = { leagueId, audience: 'youth' as const, policy: fullNames };
    const child: PersonForDisplay = { ...adult, firstName: 'Sami', isMinor: true };
    const staffOnly = { ...shownTeam, teamId: 'team-2', rosterVisibility: 'staff' };
    const statsStaff = { ...shownTeam, teamId: 'team-3', statsVisibility: 'staff' as const };
    expect(
      publicSeasonAwards([row({ person: child, ...onTeam })], where)[0]?.awards[0]?.winners,
    ).toEqual([{ kind: 'person', text: 'Sami Y.' }]);
    for (const places of [[staffOnly], [shownTeam, staffOnly], [statsStaff], []]) {
      const weeks = publicSeasonAwards([row({ person: child, places })], where);
      expect(weeks[0]?.awards[0]?.winners, JSON.stringify(places)).toEqual([{ kind: 'not-shown' }]);
      expect(JSON.stringify(weeks)).not.toMatch(/Sami|S\. ?Y\./);
    }
  });

  it('names nobody whose only places are on teams in the bin, though such a place still vetoes (fix 2)', () => {
    const where = { leagueId, audience: 'adult' as const, policy: fullNames };
    const binned = { ...shownTeam, teamId: 'team-4', teamInBin: true as const };
    const binnedStaff = { ...binned, rosterVisibility: 'staff' };
    const winners = (places: SeasonAwardRow['places']) =>
      publicSeasonAwards([row({ person: adult, places })], where)[0]?.awards[0]?.winners;
    expect(winners([binned])).toEqual([{ kind: 'not-shown' }]);
    expect(winners([shownTeam, binnedStaff])).toEqual([{ kind: 'not-shown' }]);
    expect(winners([shownTeam, binned])).toEqual([{ kind: 'person', text: 'Amina Yusuf' }]);
  });
});

describe('publicSeasonHonours (step 2.305)', () => {
  const champion = row({
    awardTypeId: 'type-champ',
    typeName: 'Championship',
    typeSort: 0,
    cadence: 'season',
    roundId: null,
    roundNumber: null,
    roundLabel: null,
    teamName: 'Made-up Comets',
    teamId: 'team-1',
  });
  const mvp = row({
    awardTypeId: 'type-mvp-season',
    typeName: 'Most Valuable Player',
    typeSort: 1,
    cadence: 'season',
    roundId: null,
    roundNumber: null,
    roundLabel: null,
    person: adult,
    ...onTeam,
  });
  const weekly = row({ person: adult, ...onTeam });

  it('lists the season’s own awards apart from the weeks, a team with its id', () => {
    const where = { leagueId, audience: 'adult' as const, policy: fullNames };
    expect(publicSeasonHonours([weekly, mvp, champion], where)).toEqual([
      {
        typeName: 'Championship',
        winners: [{ kind: 'team', text: 'Made-up Comets', teamId: 'team-1' }],
      },
      { typeName: 'Most Valuable Player', winners: [{ kind: 'person', text: 'Amina Yusuf' }] },
    ]);
    // The weeks never hold a season award.
    const weeks = publicSeasonAwards([weekly, mvp, champion], where);
    expect(weeks.map((w) => w.roundNumber)).toEqual([1]);
  });

  it('names nobody in a league that hides names', () => {
    const where = { leagueId, audience: 'adult' as const, policy: hiddenNames };
    expect(publicSeasonHonours([mvp], where)[0]?.winners).toEqual([{ kind: 'not-shown' }]);
    expect(JSON.stringify(publicSeasonHonours([mvp], where))).not.toContain('Amina');
  });
});

// Step 2.329 part 1 (from 2.143's list): the awards pages under a youth league's rule that
// keeps surnames off (R-14, R-24 to R-27), and the next read after the name setting turns
// off. Both read the rules afresh on every request (database-awards.ts); nothing is kept.
describe('the awards pages follow the name rules (step 2.329)', () => {
  const child: PersonForDisplay = { ...adult, firstName: 'Sami', isMinor: true };
  const seasonMvp = row({
    awardTypeId: 'type-mvp-season',
    typeName: 'Most Valuable Player',
    cadence: 'season',
    roundId: null,
    roundNumber: null,
    roundLabel: null,
    person: child,
    ...onTeam,
  });
  const weekly = row({ person: child, ...onTeam });
  const both = (where: {
    leagueId: string;
    audience: 'youth' | 'mixed' | 'adult';
    policy: NamePolicy;
  }) => ({
    weeks: publicSeasonAwards([weekly, seasonMvp], where),
    honours: publicSeasonHonours([weekly, seasonMvp], where),
  });

  it("shows a child in a youth or mixed league by first name and last initial, never the surname, on the week's and the season's awards", () => {
    for (const audience of ['youth', 'mixed'] as const) {
      // The league's starting rule: children never in full (R-14), whatever adults show.
      for (const policy of [defaultNamePolicy, fullNames]) {
        const shown = both({ leagueId, audience, policy });
        expect(shown.weeks[0]?.awards[0]?.winners, audience).toEqual([
          { kind: 'person', text: 'Sami Y.' },
        ]);
        expect(shown.honours[0]?.winners, audience).toEqual([{ kind: 'person', text: 'Sami Y.' }]);
        expect(JSON.stringify(shown), audience).not.toContain('Yusuf');
      }
    }
  });

  it("keeps a child's request to be taken off, and a league that hides names, on both lists (R-17, R-24)", () => {
    const off = { ...child, nameRequest: 'removed' as const };
    const where = { leagueId, audience: 'youth' as const, policy: defaultNamePolicy };
    const asked = publicSeasonHonours([{ ...seasonMvp, person: off }], where);
    expect(asked[0]?.winners).toEqual([{ kind: 'not-shown' }]);
    const hidden = both({ ...where, policy: hiddenNames });
    expect(hidden.weeks[0]?.awards[0]?.winners).toEqual([{ kind: 'not-shown' }]);
    expect(hidden.honours[0]?.winners).toEqual([{ kind: 'not-shown' }]);
    expect(JSON.stringify(hidden)).not.toMatch(/Sami|Yusuf/);
  });

  it('names nobody on the next read once the name setting turns off, from the very same rows', () => {
    const rows = [weekly, { ...seasonMvp, person: adult }];
    const on = { leagueId, audience: 'adult' as const, policy: fullNames };
    expect(JSON.stringify(publicSeasonHonours(rows, on))).toContain('Amina Yusuf');
    const off = { ...on, policy: hiddenNames };
    const after = [publicSeasonAwards(rows, off), publicSeasonHonours(rows, off)];
    expect(JSON.stringify(after)).not.toMatch(/Amina|Yusuf|Sami/);
  });
});
