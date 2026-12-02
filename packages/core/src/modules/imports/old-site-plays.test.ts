// Step 2.284: the old site's log of a game read into the platform's plays, by person id.
// The events are in the shape the old site's tracker writes (`{ version: 1, events, names }`,
// each event its own `{ type, teamId, playerId…, period, clock, elapsed, at }`).
import { describe, expect, it } from 'vitest';
import { oldSitePlaysMax, readOldSitePlays } from './old-site-plays.ts';

const H1 = '00000000-0000-4000-8000-0000000000a1';
const H2 = '00000000-0000-4000-8000-0000000000a2';
const A1 = '00000000-0000-4000-8000-0000000000b1';
const HOME = '00000000-0000-4000-8000-0000000000d1';
const AWAY = '00000000-0000-4000-8000-0000000000d2';
const STRANGER = '00000000-0000-4000-8000-0000000000c9';
const teams = { homeTeamId: HOME, awayTeamId: AWAY };
const PERSON: Record<string, string> = {
  [H1]: 'person-h1',
  [H2]: 'person-h2',
  [A1]: 'person-a1',
};
const personOf = (id: string) => PERSON[id] ?? null;

const stamp = (n: number) => ({ period: 1, clock: 1200 - n * 10, elapsed: n * 10, at: n * 1000 });
/** Ten plays, an arrow among them, as the old tracker saves them. */
const tenPlays = (): Record<string, unknown>[] => [
  { type: 'lineup', teamId: HOME, playerIds: [H1], ...stamp(1) },
  { type: 'arrow', teamId: AWAY, ...stamp(2) },
  { type: 'score', teamId: HOME, playerId: H1, points: 2, ...stamp(3) },
  { type: 'score', teamId: AWAY, playerId: A1, points: 3, ...stamp(4) },
  { type: 'foul', teamId: HOME, playerId: H2, ...stamp(5) },
  { type: 'unfoul', teamId: HOME, playerId: H2, ...stamp(6) },
  { type: 'score', teamId: HOME, playerId: H2, points: 1, ...stamp(7) },
  { type: 'timeout', teamId: AWAY, ...stamp(8) },
  { ...stamp(9), type: 'period', period: 2 },
  { type: 'score', teamId: HOME, playerId: H1, points: 3, ...stamp(10) },
  { type: 'sub', teamId: HOME, playerInId: H2, playerOutId: H1, ...stamp(11) },
];

const names = { [H1]: 'Snapshot Fullname', [H2]: 'Other Snapshot', [A1]: 'Away Snapshot' };

describe('the old site’s play-by-play of a game', () => {
  it('reads a log of 10 plays into 10 plays naming platform people, never the snapshot', () => {
    const read = readOldSitePlays({ version: 1, events: tenPlays(), names }, teams, personOf);
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(read.unreadable).toEqual([]);
    expect(read.unmatched).toBe(0);
    expect(read.plays).toHaveLength(10);
    expect(read.plays[0]).toMatchObject({ type: 'lineup', side: 'home', playerIds: ['person-h1'] });
    expect(read.plays[1]).toMatchObject({
      type: 'score',
      side: 'home',
      playerId: 'person-h1',
      points: 2,
      period: 1,
      clockMs: 1170000,
      at: 3000,
      id: 'old-3',
    });
    expect(read.plays[2]).toMatchObject({ type: 'score', side: 'away', playerId: 'person-a1' });
    expect(read.plays[7]).toMatchObject({ type: 'period', period: 2 });
    expect(read.plays[8]).toMatchObject({ type: 'score', points: 3, period: 2 });
    expect(read.plays[9]).toMatchObject({ type: 'sub', inId: 'person-h2', outId: 'person-h1' });
    const kept = JSON.stringify(read.plays);
    for (const id of [H1, H2, A1, HOME, AWAY]) expect(kept).not.toContain(id);
    expect(kept).not.toContain('Snapshot');
    expect(kept).not.toContain('arrow');
  });

  it('leaves out what the old tracker refused, names its place, and brings the rest', () => {
    const events = tenPlays();
    // A foul taken back with none to take, as the old tracker refused it.
    events[5] = { type: 'unfoul', teamId: HOME, playerId: H1, ...stamp(6) };
    const read = readOldSitePlays({ version: 1, events, names }, teams, personOf);
    expect(read.ok && read.plays.length).toBe(9);
    expect(read.ok && read.unreadable).toEqual([6]);
  });

  it('refuses a sub for someone not on the floor, a team not the game’s, and an unknown type', () => {
    const events = tenPlays();
    events[10] = { type: 'sub', teamId: HOME, playerInId: H1, playerOutId: H2, ...stamp(11) };
    events[3] = { type: 'score', teamId: STRANGER, playerId: A1, points: 3, ...stamp(4) };
    events[7] = { type: 'rebound', teamId: AWAY, playerId: A1, ...stamp(8) };
    const read = readOldSitePlays({ version: 1, events, names }, teams, personOf);
    expect(read.ok && read.unreadable).toEqual([4, 8, 11]);
    expect(read.ok && read.plays.length).toBe(7);
  });

  it('keeps a player it cannot match as no one, and counts them', () => {
    const events = tenPlays();
    events[2] = { type: 'score', teamId: HOME, playerId: STRANGER, points: 2, ...stamp(3) };
    const read = readOldSitePlays({ version: 1, events, names }, teams, personOf);
    expect(read.ok && read.plays[1]).toMatchObject({ type: 'score', playerId: null });
    expect(read.ok && read.unmatched).toBe(1);
  });

  it('asks for each player with the team of the event, and keeps no one when that team has no place for them', () => {
    const asked: string[] = [];
    const onHomeOnly = (id: string, teamId: string) => {
      asked.push(`${teamId}/${id}`);
      return teamId === HOME ? (PERSON[id] ?? null) : null;
    };
    const events = tenPlays();
    // H1, a home player, named in an away event.
    events[3] = { type: 'score', teamId: AWAY, playerId: H1, points: 3, ...stamp(4) };
    const read = readOldSitePlays({ version: 1, events, names }, teams, onHomeOnly);
    expect(asked).toContain(`${AWAY}/${H1}`);
    expect(asked).toContain(`${HOME}/${H1}`);
    expect(read.ok && read.plays[2]).toMatchObject({ type: 'score', side: 'away', playerId: null });
    expect(read.ok && read.plays[1]).toMatchObject({ type: 'score', playerId: 'person-h1' });
    expect(read.ok && read.unmatched).toBe(1);
  });

  it('counts the plays past the most a game keeps, and keeps none of them', () => {
    const many = Array.from({ length: oldSitePlaysMax + 7 }, (_, i) => ({
      type: 'timeout',
      teamId: HOME,
      ...stamp(i),
    }));
    const read = readOldSitePlays({ version: 1, events: many, names }, teams, personOf);
    expect(read.ok && read.plays.length).toBe(oldSitePlaysMax);
    expect(read.ok && read.overMax).toBe(7);
  });

  it('lists the first 20 places of unreadable plays and counts the rest', () => {
    const junk = Array.from({ length: 45 }, () => ({ type: 'rebound', teamId: HOME }));
    const read = readOldSitePlays({ version: 1, events: junk, names }, teams, personOf);
    expect(read.ok && read.unreadable).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    expect(read.ok && read.unreadableCount).toBe(45);
  });

  it('refuses a period above 20 as unreadable', () => {
    const events = tenPlays();
    events[8] = { ...stamp(9), type: 'period', period: 1e300 };
    const read = readOldSitePlays({ version: 1, events, names }, teams, personOf);
    expect(read.ok && read.unreadable).toEqual([9]);
    expect(read.ok && read.plays.some((p) => p['period'] === 1e300)).toBe(false);
  });

  it('refuses a log that is not the shape its writer saves', () => {
    expect(readOldSitePlays({ version: 2, events: [] }, teams, personOf)).toEqual({
      ok: false,
      problem: 'log-unreadable',
    });
    expect(readOldSitePlays({ version: 1 }, teams, personOf).ok).toBe(false);
    expect(readOldSitePlays('x', teams, personOf).ok).toBe(false);
  });
});
