// Step 2.284: the old site's log of a game read into the platform's plays, by person id.
import { describe, expect, it } from 'vitest';
import { readOldSitePlays } from './old-site-plays.ts';

const H1 = '00000000-0000-4000-8000-0000000000a1';
const H2 = '00000000-0000-4000-8000-0000000000a2';
const A1 = '00000000-0000-4000-8000-0000000000b1';
const STRANGER = '00000000-0000-4000-8000-0000000000c9';
const PERSON: Record<string, string> = {
  [H1]: 'person-h1',
  [H2]: 'person-h2',
  [A1]: 'person-a1',
};
const personOf = (id: string) => PERSON[id] ?? null;

/** Ten plays, a start before them and a line-up among them, as the old tracker kept them. */
const tenPlays = (): unknown[] => [
  { at: 1000, input: { type: 'start' } },
  { at: 2000, input: { type: 'score', side: 'home', playerId: H1, points: 2 } },
  { at: 3000, input: { type: 'score', side: 'away', playerId: A1, points: 3 } },
  { at: 4000, input: { type: 'foul', side: 'home', playerId: H2 } },
  { at: 5000, input: { type: 'turnover', side: 'away', playerId: A1 } },
  { at: 6000, input: { type: 'score', side: 'home', playerId: H2, points: 1 } },
  { at: 8000, input: { type: 'lineup', side: 'home', playerIds: [H1] } },
  { at: 9000, input: { type: 'timeout', side: 'away', seconds: 60 } },
  { at: 11000, input: { type: 'foul', side: 'away', playerId: A1 } },
  { at: 12000, input: { type: 'score', side: 'home', playerId: H1, points: 3 } },
  { at: 13000, input: { type: 'sub', side: 'home', inId: H2, outId: H1 } },
];

const names = { [H1]: 'Snapshot Fullname', [H2]: 'Other Snapshot', [A1]: 'Away Snapshot' };

describe('the old site’s play-by-play of a game', () => {
  it('reads a log of 10 plays into 10 plays naming platform people, never the snapshot', () => {
    const read = readOldSitePlays({ version: 1, events: tenPlays(), names }, personOf);
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(read.unreadable).toEqual([]);
    expect(read.plays).toHaveLength(10);
    expect(read.unreadable).toEqual([]);
    expect(read.unmatched).toBe(0);
    expect(read.plays[0]).toMatchObject({ type: 'score', playerId: 'person-h1', points: 2 });
    expect(read.plays[9]).toMatchObject({ type: 'sub', inId: 'person-h2', outId: 'person-h1' });
    const kept = JSON.stringify(read.plays);
    for (const id of [H1, H2, A1]) expect(kept).not.toContain(id);
    expect(kept).not.toContain('Snapshot');
  });

  it('leaves out an unreadable play, names its place, and brings the other 9', () => {
    const events = tenPlays();
    events[4] = { at: 5000, input: { type: 'turnover', side: 'away', playerId: 'not-an-id' } };
    const read = readOldSitePlays({ version: 1, events, names }, personOf);
    expect(read.ok && read.plays.length).toBe(9);
    expect(read.ok && read.unreadable).toEqual([5]);
  });

  it('keeps a player it cannot match as no one, and counts them', () => {
    const events = tenPlays();
    events[1] = { at: 2000, input: { type: 'score', side: 'home', playerId: STRANGER, points: 2 } };
    const read = readOldSitePlays({ version: 1, events, names }, personOf);
    expect(read.ok && read.plays[0]).toMatchObject({ type: 'score', playerId: null });
    expect(read.ok && read.unmatched).toBe(1);
  });

  it('follows the old tracker’s undo, and reads a stored row’s shape too', () => {
    const events: unknown[] = [
      ...tenPlays(),
      { seq: 99, commandId: H1, command: { input: { type: 'undo' } }, acceptedAt: '2026-01-01' },
    ];
    const read = readOldSitePlays({ version: 1, events }, personOf);
    expect(read.ok && read.plays.length).toBe(9);
  });

  it('refuses a log that is not one', () => {
    expect(readOldSitePlays({ version: 2, events: [] }, personOf)).toEqual({
      ok: false,
      problem: 'log-unreadable',
    });
    expect(readOldSitePlays('x', personOf).ok).toBe(false);
  });
});
