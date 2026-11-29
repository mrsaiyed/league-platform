// The made-up world keeps a walk-up one after the bin (S-136, step 2.254, T-523), as the
// database does (table-players-commands.test.ts): a player added at a scorer's table with
// no age, taken off at the table (to the bin, no place left) and brought back is still a
// child until an admin says, and an admin's answer still ends it.
import { describe, expect, it } from 'vitest';
import { worldBinStore } from './stand-in-world-bin.ts';
import { walkUpIn } from './stand-in-world-clock.ts';
import { worldLiveGames } from './stand-in-world-games.ts';
import { emptyLeagueWorld } from './stand-in-world-state.ts';

const walkUpId = '00000000-0000-4000-8000-000000000071';
const teamId = '00000000-0000-4000-8000-000000000072';
const gameId = '00000000-0000-4000-8000-000000000073';

describe('the made-up world’s walk-up after the bin (S-136)', () => {
  it('keeps a walk-up taken off at the table and brought back from the bin a walk-up', async () => {
    const s = emptyLeagueWorld(
      { id: 'league-1', slug: 'made-up', name: 'Made Up' },
      { audience: 'adult', timeZone: 'UTC' },
    );
    const games = worldLiveGames(s, () => new Date('2026-11-16T18:00:00Z'));
    const walkUp = () => {
      const person = s.people.find((p) => p.id === walkUpId);
      if (person === undefined) throw new Error('the walk-up is not in the world');
      return person;
    };
    expect(
      await games.addTablePlayer({
        personId: walkUpId,
        teamId,
        gameId,
        jerseyNumber: null,
        firstName: 'Wren',
        lastName: '',
        needsReview: false,
      }),
    ).toBe('added');
    expect(walkUpIn(walkUp(), s.roster)).toBe(true);
    const place = s.roster.find((e) => e.personId === walkUpId);
    if (place === undefined) throw new Error('no place at the table');
    expect(await games.removeTablePlayer(place.id, walkUpId, gameId, true)).toBe('removed');
    expect(s.roster).toEqual([]);
    expect(walkUp().binned).toBe(true);
    expect(await worldBinStore(s).restorePerson(walkUpId)).toBe(true);
    // Back from the bin with no place left: still a walk-up, a child until marked.
    expect(walkUp().binned).toBe(false);
    expect(walkUpIn(walkUp(), s.roster)).toBe(true);
    // An admin's answer still ends it: "An adult" is the tick off.
    s.people = s.people.map((p) =>
      p.id === walkUpId ? { ...p, sensitive: { ...p.sensitive, isMinor: false } } : p,
    );
    expect(walkUpIn(walkUp(), s.roster)).toBe(false);
  });
});
