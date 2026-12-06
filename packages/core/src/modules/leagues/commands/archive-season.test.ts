// Archiving a season (step 2.130; O-12, T-376, S-99, S-100), with its test beside it
// (step 2.334, T-1032): the same-version rule, a hidden season refused, "already archived"
// as a quiet success, the current mark left as it is, and who may.
import { describe, expect, it } from 'vitest';
import { memoryLeagues, ownerId, staffId } from '../memory-leagues.test-helper.ts';
import { archiveSeason } from './archive-season.ts';

const id = (n: number) => `01900000-0000-7000-8000-0000000000c${n}`;
const seasons = [
  {
    id: id(1),
    programId: 'program-default',
    slug: 'one',
    isCurrent: true,
    status: 'active' as const,
  },
  {
    id: id(2),
    programId: 'program-default',
    slug: 'two',
    isCurrent: false,
    status: 'draft' as const,
  },
  {
    id: id(3),
    programId: 'program-default',
    slug: 'three',
    isCurrent: false,
    status: 'completed' as const,
  },
];

describe('leagues.archive_season', () => {
  it('archives a shown season, keeps its current mark, bumps the version and logs it', async () => {
    const { db, deps, as } = memoryLeagues({ seasons });
    expect(await archiveSeason(as(ownerId), { seasonId: id(1), version: 1 }, deps)).toEqual({
      ok: true,
      value: { seasonId: id(1), version: 2 },
    });
    expect(db.state.seasons[0]).toMatchObject({ status: 'completed', isCurrent: true, version: 2 });
    expect(db.state.activity.map((a) => [a.action, a.targetId])).toEqual([
      ['leagues.archive_season', id(1)],
    ]);
  });

  it('answers an archived season as done, without a second write or log', async () => {
    const { db, deps, as } = memoryLeagues({ seasons });
    expect(await archiveSeason(as(ownerId), { seasonId: id(3), version: 1 }, deps)).toEqual({
      ok: true,
      value: { seasonId: id(3), version: 1 },
    });
    expect(db.state.seasons[2]).toMatchObject({ status: 'completed' });
    expect(db.state.activity).toEqual([]);
  });

  it('refuses a hidden season, a missing one and a changed version, writing nothing', async () => {
    const { db, deps, as } = memoryLeagues({ seasons });
    expect(await archiveSeason(as(ownerId), { seasonId: id(2), version: 1 }, deps)).toEqual({
      ok: false,
      error: { code: 'season-hidden' },
    });
    expect(await archiveSeason(as(ownerId), { seasonId: id(9), version: 1 }, deps)).toMatchObject({
      ok: false,
      error: { code: 'season-not-found' },
    });
    expect(await archiveSeason(as(ownerId), { seasonId: id(1), version: 5 }, deps)).toEqual({
      ok: false,
      error: { code: 'changed-since-read' },
    });
    expect(db.state.seasons.map((s) => s.status)).toEqual(['active', 'draft', 'completed']);
    expect(db.state.activity).toEqual([]);
  });

  it('refuses someone with no admin role', async () => {
    const { db, deps, as } = memoryLeagues({ seasons });
    expect(await archiveSeason(as(staffId), { seasonId: id(1), version: 1 }, deps)).toMatchObject({
      ok: false,
      error: { code: 'not-allowed' },
    });
    expect(db.state.seasons[0]).toMatchObject({ status: 'active' });
  });
});
