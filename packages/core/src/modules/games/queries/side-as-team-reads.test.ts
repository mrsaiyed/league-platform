// The public reads of a game whose other side the tracker's transfer kept as a team (step
// 2.233, T-770, T-771): that side is shown as a team whose numbers are not public, to
// everyone, its Total read from the plays, and no answer (the page with its play-by-play,
// the snapshot with its recent plays, the live message) holds a stand-in's id.
import { basketball } from '@srleagues/sports';
import { describe, expect, it } from 'vitest';
import {
  defaultNamePolicy,
  publicViewer,
  signedInViewer,
  type Viewer,
} from '../../people/index.ts';
import type { GameSnapshotStore } from '../read-ports.ts';
import { readGamePage, type GameViewing } from './read-game-page.ts';
import { liveMessageOf, readGameSnapshot } from './read-game-snapshot.ts';

const leagueId = '01900000-0000-7000-8000-000000000001';
const gameId = '01900000-0000-7000-8000-0000000b0001';
const home = '01900000-0000-7000-8000-0000000a0001';
const away = '01900000-0000-7000-8000-0000000a0002';
const player = (n: number) => `01900000-0000-7000-8000-00000000f${n.toString().padStart(3, '0')}`;
const homeIds = [1, 2, 3, 4, 5].map(player);
/** The away side's stand-ins: no one's people, with no line and no roster place. */
const standIns = [1, 2, 3, 4, 5, 6].map(
  (n) => `5ade0000-0000-8000-8000-${n.toString().padStart(12, '0')}`,
);

/** Line-ups, tip-off, and plays of both sides, a stand-in's substitution among them. */
function playedState(end: boolean): basketball.GameState {
  let state = basketball.newGame(basketball.QUARTERS, 0);
  let n = 0;
  const tap = (command: basketball.Command) => {
    n += 1;
    state = basketball.apply(state, command, { id: `c${n}`, now: 1000 * n });
  };
  const [a = '', b = '', , , , bench = ''] = standIns;
  tap({ type: 'lineup', side: 'home', playerIds: homeIds });
  tap({ type: 'lineup', side: 'away', playerIds: standIns.slice(0, 5) });
  tap({ type: 'start' });
  tap({ type: 'score', side: 'home', playerId: homeIds[0] ?? '', points: 2 });
  tap({ type: 'score', side: 'away', playerId: a, points: 3 });
  tap({ type: 'score', side: 'away', playerId: b, points: 1 });
  tap({ type: 'foul', side: 'away', playerId: a });
  tap({ type: 'turnover', side: 'away', playerId: b });
  tap({ type: 'team-turnover', side: 'away' });
  tap({ type: 'sub', side: 'away', outId: a, inId: bench });
  if (end) tap({ type: 'end' });
  return state;
}

function store(status: 'live' | 'final', sideAsTeam: 'away' | undefined): GameSnapshotStore {
  const state = playedState(status === 'final');
  return {
    findGame: async (id) =>
      id === gameId
        ? {
            id,
            seasonId: 's',
            homeTeamId: home,
            awayTeamId: away,
            startsAt: null,
            status,
            captureMode: 'live',
            homeScore: status === 'final' ? 2 : null,
            awayScore: status === 'final' ? 4 : null,
            overtimePeriods: null,
            finalizedAt: null,
            binned: false,
            rules: null,
            ...(sideAsTeam === undefined ? {} : { sideAsTeam }),
          }
        : undefined,
    seasonStatistics: async () => ({ statKeys: [], rules: null }),
    // Both teams show their numbers to everyone: the mark alone hides the stand-ins.
    teams: async () => [
      {
        id: home,
        name: 'Home',
        slug: 'h',
        color: null,
        statsVisibility: 'everyone',
        rosterVisibility: 'shown',
      },
      {
        id: away,
        name: 'Away',
        slug: 'a',
        color: null,
        statsVisibility: 'everyone',
        rosterVisibility: 'shown',
      },
    ],
    state: async () => state,
    savedState: async () => ({ seq: 11, state }),
    lines: async () =>
      homeIds.map((personId, i) => ({
        teamId: home,
        personId,
        jerseyNumber: String(i + 4),
        played: true,
        secondsPlayed: 3,
        stats: { points: i === 0 ? 2 : 0, fg1: 0, fg2: i === 0 ? 1 : 0, fg3: 0, fouls: 0 },
      })),
    people: async (ids) =>
      ids
        .filter((id) => homeIds.includes(id))
        .map((id) => ({
          id,
          firstName: 'Made',
          lastName: 'Up',
          isMinor: false,
          visibility: 'none',
        })),
    correctedOn: async () => undefined,
    resultBeingCorrected: async () => undefined,
  };
}

const viewing = (viewer: Viewer): GameViewing => ({
  leagueId,
  viewer,
  audience: 'adult',
  policy: defaultNamePolicy,
});
const admin = signedInViewer(leagueId, { accountId: 'made-up-admin', isOwner: true, grants: [] });
const keyOf = (game: string, id: string) =>
  `aaaaaaaa-bbbb-8ccc-8ddd-${(game + id).length.toString(16).padStart(12, '0')}`;

/** Every public answer of the game, as one text, for this viewer. */
async function everything(status: 'live' | 'final', viewer: Viewer, mark = true) {
  const s = store(status, mark ? 'away' : undefined);
  const page = await readGamePage(s, { gameId }, viewing(viewer), keyOf);
  const snapshot = await readGameSnapshot(s, { gameId }, viewing(viewer), 1, keyOf);
  if (!page.ok || !snapshot.ok) throw new Error('setup: the game was not read');
  return {
    page: page.value,
    snapshot: snapshot.value,
    text: JSON.stringify([page.value, snapshot.value, liveMessageOf(snapshot.value)]),
  };
}

describe('a game with a side kept as a team, in public (step 2.233, T-771)', () => {
  for (const status of ['live', 'final'] as const) {
    for (const [who, viewer] of [
      ['a visitor', publicViewer(leagueId)],
      ['the league’s admin', admin],
    ] as const) {
      it(`${status}, to ${who}: no answer holds a stand-in, and that side is a team`, async () => {
        const { page, snapshot, text } = await everything(status, viewer);
        for (const id of standIns) expect(text).not.toContain(id);
        const box = page.boxScores.find((b) => b.side === 'away');
        expect(box).toMatchObject({ playerLinesShown: false, players: [], playersPoints: null });
        // Its Total, from the plays: what a line of each stand-in would have added up to.
        expect(box?.totals).toMatchObject({ points: 4, fg3: 1, fg1: 1, fouls: 1, turnovers: 2 });
        expect(snapshot.teams.away.statsVisible).toBe(false);
        expect(snapshot.players.every((p) => p.side === 'home')).toBe(true);
        // The play-by-play keeps the side's plays, naming no one, and drops its changes.
        const plays = page.plays.filter((p) => p.side === 'away');
        expect(plays.map((p) => p.type)).toEqual([
          'score',
          'score',
          'foul',
          'turnover',
          'team-turnover',
        ]);
        expect(plays.every((p) => p.player === null)).toBe(true);
        if (status === 'live') {
          expect(snapshot.recentPlays?.length).toBeGreaterThan(0);
          expect(snapshot.recentPlays?.every((p) => p.playerName === null)).toBe(true);
        }
        // The home side's players are still shown, by name.
        expect(page.boxScores[0]?.players.length).toBe(5);
      });
    }
  }

  it('without the mark the same plays would name the stand-ins’ keys: the scan can fail', async () => {
    const { snapshot } = await everything('live', publicViewer(leagueId), false);
    expect(snapshot.teams.away.statsVisible).toBe(true);
    expect(snapshot.players.some((p) => p.side === 'away')).toBe(true);
  });
});
