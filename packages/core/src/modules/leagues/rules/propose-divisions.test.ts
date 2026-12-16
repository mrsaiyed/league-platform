import { describe, expect, it } from 'vitest';
import type { MilesBetween } from './division-trips.ts';
import {
  aboutMiles,
  districtIds,
  madeUpSchools,
  straightMiles,
} from './made-up-association.test-helper.ts';
import {
  newGroupKey,
  proposeDivisions,
  type DivisionSuggestion,
  type DivisionSuggestionInput,
  type SuggestionTeam,
} from './propose-divisions.ts';

const base: DivisionSuggestionInput = {
  teams: madeUpSchools,
  divisionIds: districtIds,
  count: 4,
  evenSizes: true,
  longTripMiles: 30,
  arrangement: 0,
  miles: straightMiles,
};

function suggest(change: Partial<DivisionSuggestionInput> = {}): DivisionSuggestion {
  const result = proposeDivisions({ ...base, ...change });
  if (!result.ok) throw new Error(`refused: ${result.problem}`);
  return result.suggestion;
}

const withTeams = (change: (team: SuggestionTeam, index: number) => Partial<SuggestionTeam>) =>
  madeUpSchools.map((team, index) => ({ ...team, ...change(team, index) }));

const groupOf = (suggestion: DivisionSuggestion, teamId: string) =>
  suggestion.groups.find((group) => group.teamIds.includes(teamId))?.key;

describe('proposeDivisions on the made-up association (design §9)', () => {
  it('suggests 4 even districts of about 25, 30, 35 and 40 miles and moves 13 of 24 schools', () => {
    const suggestion = suggest();
    expect(suggestion.groups.map((group) => group.teamIds.length)).toEqual([6, 6, 6, 6]);
    expect(suggestion.groups.map((group) => group.key)).toEqual([...districtIds]);
    const longest = suggestion.groups.map((group) => aboutMiles(group.trips.longest!.miles));
    expect([...longest].sort((a, b) => a - b)).toEqual([25, 30, 35, 40]);
    expect(suggestion.moved).toHaveLength(13);
    // Two districts stay flagged: the outlying schools are 35 to 40 miles from most others.
    const flagged = suggestion.groups.filter((group) => group.trips.pastLongTrip > 0);
    expect(flagged.map((group) => aboutMiles(group.trips.longest!.miles)).sort()).toEqual([35, 40]);
    expect(suggestion.leftOut).toEqual([]);
    expect(suggestion.emptied).toEqual([]);
  });

  it('gives the same answer to the same inputs, and arrangement 1 differs', () => {
    expect(suggest()).toEqual(suggest());
    const next = suggest({ arrangement: 1 });
    expect(next).toEqual(suggest({ arrangement: 1 }));
    expect(next.groups.map((group) => group.teamIds)).not.toEqual(
      suggest().groups.map((group) => group.teamIds),
    );
    // Suggest again goes round when the arrangements run out.
    expect(suggest({ arrangement: suggest().arrangements })).toEqual(suggest());
  });

  it("keeps a team with games in its own division's group", () => {
    const moving = suggest().moved.slice(0, 2);
    const teams = withTeams((team) => ({ hasGames: moving.includes(team.id) }));
    for (const arrangement of [0, 1]) {
      const suggestion = suggest({ teams, arrangement });
      for (const id of moving) {
        const team = teams.find((each) => each.id === id)!;
        expect(groupOf(suggestion, id)).toBe(team.divisionId);
      }
      expect(suggestion.moved).not.toContain(moving[0]);
    }
  });

  it('keeps two pinned schools where the admin put them, on Suggest again too', () => {
    const first = suggest();
    const [a, b] = first.moved;
    // One pinned where it is today, one moved by hand to another group of the suggestion.
    const pins = new Map([
      [a!, madeUpSchools.find((team) => team.id === a)!.divisionId!],
      [b!, first.groups.find((group) => !group.teamIds.includes(b!))!.key],
    ]);
    const teams = withTeams((team) => ({ pinnedTo: pins.get(team.id) ?? null }));
    for (const arrangement of [0, 1, 2]) {
      const suggestion = suggest({ teams, arrangement });
      expect(groupOf(suggestion, a!)).toBe(pins.get(a!));
      expect(groupOf(suggestion, b!)).toBe(pins.get(b!));
    }
  });

  it('keeps teams pinned in a new group there, together', () => {
    const pinned = ['Rushfennel STEM', 'Nettlewyn Charter'];
    const teams = withTeams((team) => ({
      pinnedTo: pinned.includes(team.id) ? newGroupKey(1) : null,
    }));
    const suggestion = suggest({ teams, count: 5 });
    for (const id of pinned) expect(groupOf(suggestion, id)).toBe(newGroupKey(1));
    expect(suggestion.groups.at(-1)).toMatchObject({ key: newGroupKey(1), divisionId: null });
  });

  it('leaves out and names teams with no place, and they stay where they are', () => {
    const noPlace = ['Vantmesa Collegiate', 'Rushfennel STEM'];
    const teams = withTeams((team) => (noPlace.includes(team.id) ? { point: null } : {}));
    const suggestion = suggest({ teams, count: 4 });
    expect(suggestion.leftOut).toEqual(noPlace.map((teamId) => ({ teamId, reason: 'noPlace' })));
    const grouped = suggestion.groups.flatMap((group) => group.teamIds);
    expect(grouped).toHaveLength(22);
    for (const id of noPlace) expect(grouped).not.toContain(id);
    expect(suggestion.moved).not.toContain('Rushfennel STEM');
  });

  it('leaves out a team with games and no division of this level', () => {
    const teams = withTeams((team, index) =>
      index === 0 ? { divisionId: null, hasGames: true } : {},
    );
    const suggestion = suggest({ teams });
    expect(suggestion.leftOut).toEqual([{ teamId: madeUpSchools[0]!.id, reason: 'hasGames' }]);
  });

  it('never mixes two groups the admin keeps apart', () => {
    // A size class by turns down the list: by distance alone they would mix.
    const teams = withTeams((_, index) => ({ keptApart: index % 2 === 0 ? '1A' : '2A' }));
    const mixedByDistance = suggest().groups.some((group) => {
      const classes = new Set(
        group.teamIds.map((id) => madeUpSchools.findIndex((t) => t.id === id) % 2),
      );
      return classes.size > 1;
    });
    expect(mixedByDistance).toBe(true);
    for (const arrangement of [0, 1]) {
      const suggestion = suggest({ teams, arrangement });
      expect(suggestion.groups).toHaveLength(4);
      for (const group of suggestion.groups) {
        const classes = new Set(
          group.teamIds.map((id) => teams.find((team) => team.id === id)!.keptApart),
        );
        expect(classes.size).toBe(1);
      }
    }
  });

  it('suggests teams in no kept-apart group with each other only', () => {
    const teams = withTeams((_, index) => ({ keptApart: index < 8 ? 'small' : null }));
    const suggestion = suggest({ teams });
    for (const group of suggestion.groups) {
      const inSmall = group.teamIds.filter((id) => teams.find((t) => t.id === id)!.keptApart);
      expect([0, group.teamIds.length]).toContain(inSmall.length);
    }
  });

  it('names a division left empty and a group left over', () => {
    const three = suggest({ count: 3 });
    expect(three.groups).toHaveLength(3);
    expect(three.emptied).toHaveLength(1);
    expect(three.groups.map((group) => group.key)).not.toContain(three.emptied[0]);
    const five = suggest({ count: 5 });
    expect(five.groups.map((group) => group.key)).toEqual([...districtIds, newGroupKey(1)]);
    expect(five.groups.at(-1)!.divisionId).toBeNull();
  });

  it('with sizes free keeps at least two teams in each group', () => {
    const suggestion = suggest({ evenSizes: false });
    for (const group of suggestion.groups) expect(group.teamIds.length).toBeGreaterThanOrEqual(2);
    expect(suggestion.groups.flatMap((group) => group.teamIds)).toHaveLength(24);
  });

  it('refuses what cannot be suggested, saying why', () => {
    const problem = (change: Partial<DivisionSuggestionInput>) => {
      const result = proposeDivisions({ ...base, ...change });
      return result.ok ? 'answered' : result.problem;
    };
    expect(problem({ count: 0 })).toBe('tooFewDivisions');
    expect(problem({ count: 25 })).toBe('moreDivisionsThanTeams');
    const threeClasses = withTeams((_, index) => ({ keptApart: `class-${index % 3}` }));
    expect(problem({ teams: threeClasses, count: 2 })).toBe('tooFewDivisions');
    const sevenWithGames = withTeams((team, index) =>
      index < 7 ? { divisionId: 'district-1', hasGames: true } : {},
    );
    expect(problem({ teams: sevenWithGames })).toBe('staysDoNotFit');
    expect(problem({ teams: sevenWithGames, evenSizes: false })).toBe('answered');
    const pinnedAcross = withTeams((_, index) => ({
      keptApart: index % 2 === 0 ? '1A' : '2A',
      pinnedTo: index < 2 ? 'district-1' : null,
    }));
    expect(problem({ teams: pinnedAcross })).toBe('staysAcrossKeptApart');
  });

  it("is never worse than today's divisions, even where its own search would miss them", () => {
    // Eight points where the seeds and swaps alone stop at a longest trip of about 33.1;
    // today's divisions (found by trying every split) have 32.2.
    const points = [
      [7, 13],
      [10, 2],
      [9, 24],
      [33, 3],
      [37, 32],
      [4, 29],
      [14, 29],
      [6, 23],
    ] as const;
    const flat: MilesBetween = (a, b) => Math.hypot(a.lat - b.lat, a.lon - b.lon);
    const firstGroup = [0, 1, 5, 7];
    const teams = points.map(([lat, lon], index) => ({
      id: `team-${index}`,
      divisionId: firstGroup.includes(index) ? 'west' : 'east',
      point: { lat, lon },
      hasGames: false,
      pinnedTo: null,
      keptApart: null,
    }));
    const input = {
      ...base,
      teams,
      divisionIds: ['west', 'east'],
      count: 2,
      miles: flat,
      longTripMiles: 1000,
    };
    const suggestion = suggest(input);
    const longest = Math.max(...suggestion.groups.map((group) => group.trips.longest!.miles));
    expect(longest).toBeCloseTo(32.2025, 3);
    expect(suggestion.moved).toEqual([]);
  });

  it('answers 200 teams in under a second', () => {
    const random = randomFrom(200);
    const teams = Array.from({ length: 200 }, (_, index) => ({
      id: `team-${index}`,
      divisionId: `division-${index % 8}`,
      point: { lat: 31 + random.real() * 1.2, lon: -97 + random.real() * 1.4 },
      hasGames: false,
      pinnedTo: null,
      keptApart: null,
    }));
    const divisionIds = Array.from({ length: 8 }, (_, index) => `division-${index}`);
    const started = performance.now();
    const result = proposeDivisions({ ...base, teams, divisionIds, count: 8 });
    expect(performance.now() - started).toBeLessThan(1000);
    expect(result.ok).toBe(true);
  });
});

/** A small seeded random source for the generated-input tests (T-182). */
function randomFrom(seed: number): { real(): number; int(below: number): number } {
  let state = seed >>> 0;
  const real = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { real, int: (below) => Math.floor(real() * below) };
}

type Score = { longest: number; past: number; total: number };

/** The order of T-1095, worked out again here from the groups' own trips. */
function scoreOf(
  groups: readonly (readonly SuggestionTeam[])[],
  miles: MilesBetween,
  figure: number,
): Score {
  const score = { longest: 0, past: 0, total: 0 };
  for (const group of groups) {
    for (let i = 0; i < group.length; i += 1) {
      for (let j = i + 1; j < group.length; j += 1) {
        const distance = miles(group[i]!.point!, group[j]!.point!);
        score.longest = Math.max(score.longest, distance);
        if (distance > figure) score.past += 1;
        score.total += distance;
      }
    }
  }
  return score;
}

function notWorse(a: Score, b: Score): boolean {
  if (a.longest < b.longest - 1e-6) return true;
  if (a.longest > b.longest + 1e-6) return false;
  if (a.past !== b.past) return a.past < b.past;
  return a.total <= b.total + 1e-6;
}

function randomInput(seed: number, keptApart: boolean): DivisionSuggestionInput {
  const random = randomFrom(seed);
  const size = random.int(40) + 2;
  const today = random.int(5) + 1;
  const divisionIds = Array.from({ length: today }, (_, index) => `division-${index}`);
  const teams: SuggestionTeam[] = Array.from({ length: size }, (_, index) => ({
    id: `team-${index}`,
    divisionId: divisionIds[random.int(today)]!,
    point: random.int(10) === 0 ? null : { lat: 30 + random.real(), lon: -97 + random.real() },
    hasGames: random.int(12) === 0,
    pinnedTo: random.int(15) === 0 ? divisionIds[random.int(today)]! : null,
    keptApart: keptApart && random.int(3) > 0 ? `class-${random.int(2)}` : null,
  }));
  return {
    teams,
    divisionIds,
    count: random.int(3) === 0 ? today : random.int(Math.min(size, 6)) + 1,
    evenSizes: random.int(3) > 0,
    longTripMiles: 20 + random.int(40),
    arrangement: random.int(3),
    miles: straightMiles,
  };
}

/** The same league with today's divisions even, every team placed, none staying: comparable. */
function evenToday(input: DivisionSuggestionInput): DivisionSuggestionInput {
  const today = input.divisionIds.length;
  const teams = input.teams.map((team, index) => ({
    ...team,
    divisionId: input.divisionIds[index % today]!,
    point: team.point ?? { lat: 30.5, lon: -96.5 },
    hasGames: false,
    pinnedTo: null,
  }));
  return { ...input, teams, count: Math.min(today, teams.length), arrangement: 0 };
}

describe('proposeDivisions, generated inputs (T-182)', () => {
  const seeds = Array.from({ length: 300 }, (_, index) => index + 1);
  let answered = 0;
  let compared = 0;

  it.each(seeds)('keeps every rule for made-up league %i', (seed) => {
    for (const keptApart of [false, true, 'even today'] as const) {
      const input =
        keptApart === 'even today'
          ? evenToday(randomInput(seed, false))
          : randomInput(seed, keptApart);
      const result = proposeDivisions(input);
      if (!result.ok) {
        expect([
          'moreDivisionsThanTeams',
          'staysDoNotFit',
          'tooFewDivisions',
          'staysAcrossKeptApart',
        ]).toContain(result.problem);
        continue;
      }
      answered += 1;
      const { groups, leftOut } = result.suggestion;
      const byId = new Map(input.teams.map((team) => [team.id, team]));
      const grouped = groups.flatMap((group) => group.teamIds);
      // Every placed team is in exactly one group; every other is left out and named.
      expect(new Set(grouped).size).toBe(grouped.length);
      expect(grouped.length + leftOut.length).toBe(input.teams.length);
      for (const { teamId } of leftOut) expect(grouped).not.toContain(teamId);
      expect(groups).toHaveLength(input.count);
      expect(new Set(groups.map((group) => group.key)).size).toBe(groups.length);
      // Each kept-apart class (and the rest) on its own: never mixed, sizes as asked.
      const classes = new Map<string | null, number[]>();
      for (const group of groups) {
        const kinds = new Set(group.teamIds.map((id) => byId.get(id)!.keptApart));
        expect(kinds.size).toBe(1);
        const kind = [...kinds][0]!;
        classes.set(kind, [...(classes.get(kind) ?? []), group.teamIds.length]);
      }
      for (const sizes of classes.values()) {
        const total = sizes.reduce((sum, each) => sum + each, 0);
        if (input.evenSizes) expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1);
        else
          for (const each of sizes)
            expect(each).toBeGreaterThanOrEqual(Math.min(2, Math.floor(total / sizes.length)));
      }
      // Teams with games stay in their division; pinned teams where they were put.
      for (const group of groups) {
        for (const id of group.teamIds) {
          const team = byId.get(id)!;
          if (team.hasGames) expect(group.key).toBe(team.divisionId);
          else if (team.pinnedTo !== null) expect(group.key).toBe(team.pinnedTo);
        }
      }
      // Never worse than today's divisions, when today's fit what is asked.
      const placed = input.teams.filter((team) => grouped.includes(team.id));
      const today = input.divisionIds
        .map((division) => placed.filter((team) => team.divisionId === division))
        .filter((group) => group.length > 0);
      const sizes = today.map((group) => group.length);
      const fits =
        keptApart !== true &&
        today.length === input.count &&
        (input.evenSizes
          ? Math.max(...sizes) - Math.min(...sizes) <= 1
          : Math.min(...sizes) >= Math.min(2, Math.floor(placed.length / input.count))) &&
        placed.every(
          (team) => team.hasGames || team.pinnedTo === null || team.pinnedTo === team.divisionId,
        );
      const suggested = groups.map((group) => group.teamIds.map((id) => byId.get(id)!));
      if (keptApart === 'even today') {
        // Its own answer, used and suggested again, is never made worse.
        const used = input.teams.map((team) => ({
          ...team,
          divisionId: groups.find((group) => group.teamIds.includes(team.id))!.key,
        }));
        const again = proposeDivisions({
          ...input,
          teams: used,
          divisionIds: groups.map((group) => group.key),
        });
        if (!again.ok) throw new Error(again.problem);
        const regrouped = again.suggestion.groups.map((group) =>
          group.teamIds.map((id) => byId.get(id)!),
        );
        expect(
          notWorse(
            scoreOf(regrouped, input.miles, input.longTripMiles),
            scoreOf(suggested, input.miles, input.longTripMiles),
          ),
        ).toBe(true);
      }
      if (fits && input.arrangement === 0) {
        compared += 1;
        expect(
          notWorse(
            scoreOf(suggested, input.miles, input.longTripMiles),
            scoreOf(today, input.miles, input.longTripMiles),
          ),
        ).toBe(true);
      }
    }
  });

  it('answered most of them, and compared many with the starting divisions', () => {
    expect(answered).toBeGreaterThan(seeds.length);
    expect(compared).toBeGreaterThan(200);
  });
});
