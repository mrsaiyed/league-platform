import { describe, expect, it } from 'vitest';
import type { PersonDisplayRecord } from '../read-ports.ts';
import { readPlayerShown } from './read-player-shown.ts';

const shown = '01900000-0000-7000-8000-0000000d0001';
const removed = '01900000-0000-7000-8000-0000000d0002';
const missing = '01900000-0000-7000-8000-0000000d0003';

const person = (id: string, visibility: string): PersonDisplayRecord => ({
  id,
  firstName: 'Sam',
  lastName: 'Player',
  isMinor: false,
  visibility,
});

function store() {
  const asked: string[][] = [];
  return {
    asked,
    people: async (ids: readonly string[]) => {
      asked.push([...ids]);
      return [person(shown, 'none'), person(removed, 'removed')].filter((p) => ids.includes(p.id));
    },
  };
}

describe('readPlayerShown', () => {
  it('says shown for a person of the league whose page the league shows', async () => {
    const s = store();
    expect(await readPlayerShown(s, { personId: shown, pages: 'onByChoice' })).toBe(true);
    expect(await readPlayerShown(s, { personId: shown, pages: 'onByStart' })).toBe(true);
    expect(s.asked).toEqual([[shown], [shown]]);
  });

  it('says not shown for a person not there or taken off public pages (R-17)', async () => {
    const s = store();
    expect(await readPlayerShown(s, { personId: missing, pages: 'onByChoice' })).toBe(false);
    expect(await readPlayerShown(s, { personId: removed, pages: 'onByChoice' })).toBe(false);
  });

  it('reads no one when the league shows no player pages', async () => {
    const s = store();
    expect(await readPlayerShown(s, { personId: shown, pages: 'off' })).toBe(false);
    expect(s.asked).toEqual([]);
  });
});
