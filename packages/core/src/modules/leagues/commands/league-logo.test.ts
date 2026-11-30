// setLeagueLogo and removeLeagueLogo on a stand-in store (step 2.274).
import { describe, expect, it } from 'vitest';
import { testDeps } from '../../../command/testing/memory-transaction.ts';
import { madeUpPng, madeUpSvg, memoryLogos } from '../logo-png.test-helper.ts';
import { leagueId, memoryLeagues, ownerId } from '../memory-leagues.test-helper.ts';
import { removeLeagueLogo } from './remove-league-logo.ts';
import { setLeagueLogo } from './set-league-logo.ts';

const owner = { leagueId, accountId: ownerId, requestId: 'request-1' };
const stranger = { ...owner, accountId: '01900000-0000-7000-8000-0000000000ff' };

function setUp() {
  const leagues = memoryLeagues();
  const logos = memoryLogos();
  return { ...leagues, kept: logos.kept, deps: testDeps(logos.withLogos(leagues.transaction)) };
}

describe('setLeagueLogo and removeLeagueLogo', () => {
  it("keeps the league's crest, replaces it, and removes it", async () => {
    const { deps, kept, db } = setUp();
    expect(await setLeagueLogo(owner, { png: madeUpPng(64, 64) }, deps)).toMatchObject({
      ok: true,
    });
    expect(await setLeagueLogo(owner, { png: madeUpPng(32, 16) }, deps)).toMatchObject({
      ok: true,
    });
    expect(kept).toEqual([expect.objectContaining({ teamId: null, width: 32, height: 16 })]);
    expect(await removeLeagueLogo(owner, {}, deps)).toEqual({ ok: true, value: { removed: true } });
    expect(await removeLeagueLogo(owner, {}, deps)).toEqual({
      ok: true,
      value: { removed: false },
    });
    expect(kept).toEqual([]);
    expect(db.state.activity.map((a) => a.action)).toEqual([
      'leagues.set_logo',
      'leagues.set_logo',
      'leagues.remove_logo',
    ]);
  });

  it('refuses an SVG and a picture past 256 pixels', async () => {
    const { deps, kept } = setUp();
    expect(await setLeagueLogo(owner, { png: madeUpSvg }, deps)).toEqual({
      ok: false,
      error: { code: 'logo-not-png' },
    });
    expect(await setLeagueLogo(owner, { png: madeUpPng(300, 20) }, deps)).toEqual({
      ok: false,
      error: { code: 'logo-wrong-size' },
    });
    expect(kept).toEqual([]);
  });

  it('refuses someone who is not the owner or an admin, and a read-only league (U-9)', async () => {
    const { deps, db, kept } = setUp();
    expect(await setLeagueLogo(stranger, { png: madeUpPng(8, 8) }, deps)).toMatchObject({
      error: { code: 'not-allowed' },
    });
    expect(await removeLeagueLogo(stranger, {}, deps)).toMatchObject({
      error: { code: 'not-allowed' },
    });
    for (const status of ['archived', 'suspended'] as const) {
      if (db.state.league !== undefined) db.state.league = { ...db.state.league, status };
      expect(await setLeagueLogo(owner, { png: madeUpPng(8, 8) }, deps)).toMatchObject({
        ok: false,
      });
    }
    expect(kept).toEqual([]);
  });
});
