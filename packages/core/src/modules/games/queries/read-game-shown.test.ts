import { describe, expect, it } from 'vitest';
import type { GamePageTeam, GamesReadStore } from '../read-ports.ts';
import { readGameShown } from './read-game-shown.ts';

const gameId = '01900000-0000-7000-8000-0000000b0001';
const home = '01900000-0000-7000-8000-0000000a0001';
const away = '01900000-0000-7000-8000-0000000a0002';

type Game = NonNullable<Awaited<ReturnType<GamesReadStore['findGame']>>>;

const game: Game = {
  id: gameId,
  seasonId: '01900000-0000-7000-8000-0000000c0001',
  homeTeamId: home,
  awayTeamId: away,
  startsAt: null,
  status: 'live',
  captureMode: 'live',
  homeScore: null,
  awayScore: null,
  overtimePeriods: null,
  finalizedAt: null,
  binned: false,
  rules: null,
};

const team = (id: string): GamePageTeam => ({
  id,
  name: id,
  slug: id,
  color: null,
  statsVisibility: 'full',
  rosterVisibility: 'public',
});

function store(found: Game | undefined, teams: readonly string[]) {
  const asked: string[] = [];
  return {
    asked,
    findGame: async (id: string) => {
      asked.push(`game:${id}`);
      return id === gameId ? found : undefined;
    },
    teams: async (ids: readonly string[]) => {
      asked.push(`teams:${ids.join(',')}`);
      return teams.filter((id) => ids.includes(id)).map(team);
    },
  };
}

describe('readGameShown: as the game page refuses (T-988, review of step 2.217 part 2)', () => {
  it('shows a game in the store with both its teams, by two small reads', async () => {
    const s = store(game, [home, away]);
    expect(await readGameShown(s, { gameId })).toBe(true);
    expect(s.asked).toEqual([`game:${gameId}`, `teams:${home},${away}`]);
  });

  it('refuses a game not in the store (missing, not public, another league)', async () => {
    expect(await readGameShown(store(game, [home, away]), { gameId: home })).toBe(false);
    expect(await readGameShown(store(undefined, [home, away]), { gameId })).toBe(false);
  });

  it('refuses a game in the bin, and one whose home or away team is not there', async () => {
    expect(await readGameShown(store({ ...game, binned: true }, [home, away]), { gameId })).toBe(
      false,
    );
    expect(await readGameShown(store(game, [away]), { gameId })).toBe(false);
    expect(await readGameShown(store(game, [home]), { gameId })).toBe(false);
    expect(await readGameShown(store(game, []), { gameId })).toBe(false);
  });
});
