// Step 2.358: divisions suggested by distance and "Use these divisions", on the made-up
// association of the design (divisions-by-place §9): its 24 schools at their invented points,
// typed in here by hand, in their four districts as today, with no games unless a case gives
// some. Permissions expected are written by hand (P4 §4), never read from the commands.
import { aboutMiles } from '@srleagues/contracts';
import { describe, expect, it } from 'vitest';
import type { PlacePoint, TravelEstimator } from '../../scheduling/index.ts';
import type { DivisionsSuggested } from '../division-suggestion.ts';
import {
  game,
  memoryTeams,
  otherSeasonId,
  ownerId,
  programAdminGrant,
  programAdminId,
  schedulerGrant,
  schedulerId,
  seasonId,
  team,
  teamUuid,
  type MemoryGame,
} from '../memory-teams.test-helper.ts';
import { applyDivisionSuggestion } from './apply-division-suggestion.ts';
import { suggestDivisions } from './suggest-divisions.ts';

/** The design's table: name, today's district, miles east and north of the centre. */
const schools: readonly (readonly [string, number, number, number])[] = [
  ['Nettlewyn Charter', 1, 1, 2],
  ['Amberwick Collegiate', 1, -2, 1],
  ['Sablewynd Prep', 1, -3, 14],
  ['Kestrelmark STEM', 1, 5, 18],
  ['Dunmorrow Academy', 1, 2, 5],
  ['Willowquill Prep', 1, -2, -30],
  ['Glimmerstone Academy', 2, -7, 21],
  ['Hazelmoor Collegiate', 2, 3, -1],
  ['Pebblewick Charter', 2, -4, -1],
  ['Junipine STEM', 2, 4, 3],
  ['Umberfell Prep', 2, -16, -5],
  ['Briarquill Academy', 2, 16, 4],
  ['Marrowbrook Prep', 3, 9, 24],
  ['Cobaltine Academy', 3, -1, -3],
  ['Yarrowmere Charter', 3, 22, -4],
  ['Fernquill Collegiate', 3, -22, 7],
  ['Tamblewick STEM', 3, 2, 30],
  ['Ironwhistle Academy', 3, 19, 11],
  ['Quarrymoor Charter', 4, 6, -17],
  ['Lindenquay Academy', 4, 0, -6],
  ['Elderfen Prep', 4, -5, -21],
  ['Vantmesa Collegiate', 4, 36, 8],
  ['Oakmistle Charter', 4, 10, -26],
  ['Rushfennel STEM', 4, -40, -2],
];

const four = (n: number) => Math.round(n * 10000) / 10000;
const districtId = (n: number) => `01900000-0000-7000-8000-0000000d01${String(n).padStart(2, '0')}`;
const idOf = (name: string) => teamUuid(schools.findIndex(([n]) => n === name) + 1);

/** Great-circle miles, the earth's radius taken as 3,958.8 miles (design §3). */
function straightLine(from: PlacePoint, to: PlacePoint): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const a =
    Math.sin(rad(to.lat - from.lat) / 2) ** 2 +
    Math.cos(rad(from.lat)) * Math.cos(rad(to.lat)) * Math.sin(rad(to.lon - from.lon) / 2) ** 2;
  return 2 * 3958.8 * Math.asin(Math.sqrt(a));
}
const travel: TravelEstimator = {
  estimate: (pairs) =>
    pairs.map(({ from, to }) => ({
      miles: straightLine(from, to),
      minutes: null,
      kind: 'straight-line',
    })),
};

type World = {
  games?: MemoryGame[];
  archived?: boolean;
  onLock?: (committed: MemoryGame[]) => void;
};

function world({ games = [], archived = false, onLock }: World = {}) {
  const made = memoryTeams({
    grants: [schedulerGrant, programAdminGrant],
    seasons: [
      { id: seasonId, programId: 'p1', ...(archived ? { status: 'completed' } : {}) },
      { id: otherSeasonId, programId: 'p2' },
    ],
    divisions: [1, 2, 3, 4].map((n) => ({
      id: districtId(n),
      seasonId,
      binned: false,
      name: `District ${n}`,
      parentDivisionId: null,
      sort: n,
      version: 1,
    })),
    teams: schools.map(([name, district], i) =>
      team(i + 1, { name, slug: `school-${i + 1}`, divisionId: districtId(district) }),
    ),
    points: Object.fromEntries(
      schools.map(([, , east, north], i) => [
        teamUuid(i + 1),
        { lat: four(31.1 + north / 69.0), lon: four(-96.7 + east / 59.2) },
      ]),
    ),
    games,
  });
  // Games another save committed while this one ran: its own reads after a hold see them.
  const committed: MemoryGame[] = [];
  const transaction: typeof made.deps.transaction = (context, work) =>
    made.deps.transaction(context, (tx) =>
      work({
        ...tx,
        travel,
        teams: {
          ...tx.teams,
          lockToBin: async (id) => {
            onLock?.(committed);
            await tx.teams.lockToBin(id);
          },
          games: async (teamId, season) => {
            const stored = await tx.teams.games(teamId, season);
            const more = committed.filter(
              (g) => g.homeTeamId === teamId || g.awayTeamId === teamId,
            );
            return {
              ...stored,
              toPlay: [
                ...stored.toPlay,
                ...more.map((g) => ({ id: g.id, date: g.date, round: g.round })),
              ],
            };
          },
        },
      }),
    );
  return { ...made, deps: { ...made.deps, transaction } };
}

type Asked = {
  count?: number;
  arrangement?: number;
  pins?: { teamId: string; key: string }[];
  moves?: { teamId: string; key: string }[];
};

async function suggested(
  w: ReturnType<typeof world>,
  asked: Asked = {},
): Promise<DivisionsSuggested> {
  const result = await suggestDivisions(
    w.as(ownerId),
    { seasonId, count: 4, evenSizes: true, ...asked },
    w.deps,
  );
  if (!result.ok) throw new Error(`refused: ${result.error.code}`);
  return result.value;
}

const worst = (s: DivisionsSuggested) => Math.max(...s.groups.map((g) => g.longest?.miles ?? 0));
const groupOf = (s: DivisionsSuggested, id: string) =>
  s.groups.find((g) => g.teams.some((t) => t.teamId === id));

/** What "Use these divisions" sends for what the screen showed. */
const saveOf = (s: DivisionsSuggested) => ({
  seasonId,
  parentDivisionId: null,
  groups: s.groups.map((g) => ({
    divisionId: g.divisionId,
    ...(g.divisionId === null ? { name: `District ${4 + (g.newNumber ?? 0)}` } : {}),
    teamIds: g.teams.map((t) => t.teamId),
  })),
  teams: s.basis.teams.map((t) => ({ ...t })),
  divisions: s.basis.divisions.map((d) => ({ ...d })),
});

describe('teams.suggest_divisions and leagues.apply_division_suggestion (step 2.358)', () => {
  it('suggests 4 even districts: 13 schools move, the longest trip about 75 today and about 40 suggested', async () => {
    const s = await suggested(world());
    expect(s.problem).toBeNull();
    expect(s.moved).toHaveLength(13);
    expect(aboutMiles(s.todayLongest?.miles ?? 0)).toBe('about 75 miles');
    expect(aboutMiles(worst(s))).toBe('about 40 miles');
    expect(s.groups.map((g) => g.teams.length)).toEqual([6, 6, 6, 6]);
    expect(s.groups.map((g) => g.name)).toEqual([1, 2, 3, 4].map((n) => `District ${n}`));
  });

  it('a school moved by hand changes both groups’ trips, and moved back gives them back', async () => {
    const w = world();
    const first = await suggested(w);
    const vantmesa = idOf('Vantmesa Collegiate');
    const from = groupOf(first, vantmesa);
    const to = first.groups.find((g) => g.key !== from?.key);
    if (from === undefined || to === undefined) throw new Error('no groups');
    const moved = await suggested(w, { moves: [{ teamId: vantmesa, key: to.key }] });
    const after = (key: string) => moved.groups.find((g) => g.key === key);
    expect(after(to.key)?.teams.some((t) => t.teamId === vantmesa && t.movedByHand)).toBe(true);
    expect(after(from.key)?.usualMiles).not.toBe(from.usualMiles);
    expect(after(to.key)?.longest?.miles).not.toBe(to.longest?.miles);
    const back = await suggested(w, { moves: [{ teamId: vantmesa, key: from.key }] });
    expect(back.groups.map((g) => g.teams.map((t) => t.teamId))).toEqual(
      first.groups.map((g) => g.teams.map((t) => t.teamId)),
    );
    expect(back.groups.map((g) => g.longest?.miles)).toEqual(
      first.groups.map((g) => g.longest?.miles),
    );
  });

  it('Suggest again keeps a pinned school and a hand-moved one where they were put (S-417)', async () => {
    const w = world();
    const first = await suggested(w);
    const pinned = idOf('Rushfennel STEM');
    const pinKey = groupOf(first, pinned)?.key ?? '';
    const hand = idOf('Willowquill Prep');
    const handKey = first.groups.find((g) => g.key !== groupOf(first, hand)?.key)?.key ?? '';
    // Suggest again: the next arrangement, the hand move now kept as a pin.
    const again = await suggested(w, {
      arrangement: 1,
      pins: [
        { teamId: pinned, key: pinKey },
        { teamId: hand, key: handKey },
      ],
    });
    expect(again.problem).toBeNull();
    expect(groupOf(again, pinned)?.key).toBe(pinKey);
    expect(groupOf(again, pinned)?.teams.find((t) => t.teamId === pinned)?.pinned).toBe(true);
    expect(groupOf(again, hand)?.key).toBe(handKey);
  });

  it('changes nothing before Use these divisions, then moves the 13 in one save, one log entry', async () => {
    const w = world();
    const s = await suggested(w);
    expect(w.db.state.teams.map((t) => [t.divisionId, t.version])).toEqual(
      schools.map(([, d]) => [districtId(d), 1]),
    );
    expect(w.db.state.activity).toHaveLength(0);
    const saved = await applyDivisionSuggestion(w.as(ownerId), saveOf(s), w.deps);
    expect(saved).toEqual({ ok: true, value: { moved: 13, created: [] } });
    for (const g of s.groups) {
      for (const t of g.teams) {
        expect(w.db.state.teams.find((x) => x.id === t.teamId)?.divisionId).toBe(g.divisionId);
      }
    }
    expect(w.db.state.activity).toHaveLength(1);
    expect(w.db.state.activity[0]).toMatchObject({
      action: 'leagues.apply_division_suggestion',
      details: { count: 13 },
    });
    // The same suggestion asked again now moves nothing, the longest still about 40.
    const now = await suggested(w);
    expect(now.moved).toHaveLength(0);
    expect(aboutMiles(now.todayLongest?.miles ?? 0)).toBe('about 40 miles');
  });

  it('a fifth district is created by the name given, and none is deleted', async () => {
    const w = world();
    const s = await suggested(w, { count: 5 });
    expect(s.groups.filter((g) => g.divisionId === null)).toHaveLength(1);
    const saved = await applyDivisionSuggestion(w.as(ownerId), saveOf(s), w.deps);
    if (!saved.ok) throw new Error(saved.error.code);
    expect(saved.value.created).toHaveLength(1);
    expect(w.db.state.divisions.filter((d) => d.seasonId === seasonId).map((d) => d.name)).toEqual([
      'District 1',
      'District 2',
      'District 3',
      'District 4',
      'District 5',
    ]);
  });

  it('a school with games stays in its district, marked, and is never moved', async () => {
    const vantmesa = schools.findIndex(([n]) => n === 'Vantmesa Collegiate') + 1;
    const rushfennel = schools.findIndex(([n]) => n === 'Rushfennel STEM') + 1;
    const s = await suggested(world({ games: [game(1, vantmesa, rushfennel, 'final')] }));
    const stays = s.groups.find((g) => g.key === districtId(4))?.teams;
    expect(stays?.find((t) => t.teamId === teamUuid(vantmesa))?.hasGames).toBe(true);
    expect(stays?.some((t) => t.teamId === teamUuid(rushfennel))).toBe(true);
    expect(s.moved).not.toContain(teamUuid(vantmesa));
  });

  it('a team given a game after the suggestion refuses the whole save', async () => {
    const w = world();
    const s = await suggested(w);
    const mover = s.moved[0] ?? '';
    const n = Number(mover.slice(-4));
    w.db.state.games.push(game(1, n, n === 1 ? 2 : 1, 'scheduled'));
    const saved = await applyDivisionSuggestion(w.as(ownerId), saveOf(s), w.deps);
    expect(saved).toEqual({ ok: false, error: { code: 'team-has-games' } });
    expect(
      w.db.state.teams.every((t, i) => t.divisionId === districtId(schools[i]?.[1] ?? 0)),
    ).toBe(true);
    expect(w.db.state.activity).toHaveLength(0);
  });

  it('race: a game saved while the save holds its teams is seen, and refuses it all', async () => {
    let raced = false;
    let mover = 0;
    const w = world({
      onLock: (committed) => {
        if (raced || mover === 0) return;
        raced = true;
        // The other side: a schedule save gives a moving team a game after the suggestion.
        committed.push(game(2, mover, mover === 1 ? 2 : 1, 'scheduled'));
      },
    });
    const first = await suggested(w);
    mover = Number((first.moved[0] ?? '').slice(-4));
    const saved = await applyDivisionSuggestion(w.as(ownerId), saveOf(first), w.deps);
    if (!raced) throw new Error('did not race: no game was saved while the teams were held');
    expect(saved).toEqual({ ok: false, error: { code: 'team-has-games' } });
    expect(w.db.state.activity).toHaveLength(0);
  });

  it('refuses whole when a team was saved since the suggestion', async () => {
    const w = world();
    const s = await suggested(w);
    const bumped = w.db.state.teams[0];
    if (bumped !== undefined) w.db.state.teams[0] = { ...bumped, version: 2 };
    expect(await applyDivisionSuggestion(w.as(ownerId), saveOf(s), w.deps)).toEqual({
      ok: false,
      error: { code: 'changed-since-read' },
    });
    expect(w.db.state.teams.filter((t) => t.version > 1)).toHaveLength(1);
  });

  it('is refused in an archived season', async () => {
    const live = await suggested(world());
    const w = world({ archived: true });
    expect(await applyDivisionSuggestion(w.as(ownerId), saveOf(live), w.deps)).toMatchObject({
      ok: false,
      error: { code: 'season-archived' },
    });
  });

  it('is for those who manage divisions: refused to a scheduler and another program’s admin', async () => {
    const w = world();
    const s = await suggested(w);
    // Written by hand: a scheduler does not manage divisions; the admin of p1 only does p1.
    for (const account of [schedulerId]) {
      expect(
        await suggestDivisions(w.as(account), { seasonId, count: 4, evenSizes: true }, w.deps),
      ).toMatchObject({ ok: false });
      expect(await applyDivisionSuggestion(w.as(account), saveOf(s), w.deps)).toMatchObject({
        ok: false,
      });
    }
    expect(
      await suggestDivisions(
        w.as(programAdminId),
        { seasonId: otherSeasonId, count: 2, evenSizes: true },
        w.deps,
      ),
    ).toMatchObject({ ok: false });
    expect(
      await suggestDivisions(w.as(programAdminId), { seasonId, count: 4, evenSizes: true }, w.deps),
    ).toMatchObject({
      ok: true,
    });
  });
});
