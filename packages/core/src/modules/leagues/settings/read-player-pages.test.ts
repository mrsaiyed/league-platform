import { describe, expect, it } from 'vitest';
import { setSetting } from '../commands/set-setting.ts';
import type { Audience } from '../league-values.ts';
import { memoryLeagues, ownerId, staffId } from '../memory-leagues.test-helper.ts';
import type { StoredSettingRow } from '../ports.ts';
import { playerPages } from './declarations.ts';
import { settingDocument } from './lookup-setting.ts';
import { readPlayerPages, type PlayerPagesStore } from './read-player-pages.ts';

function store(audience: Audience, value?: unknown, damaged = false): PlayerPagesStore {
  return {
    settingRows: async () => {
      if (value === undefined && !damaged) return [];
      const row: StoredSettingRow = {
        level: 'league',
        document: damaged
          ? { version: 1, value: 'sometimes' }
          : settingDocument(playerPages, value),
        version: 1,
      };
      return [row];
    },
    leagueAudience: async () => audience,
  };
}

describe('the player pages switch (step 2.131, A-15, T-757)', () => {
  it('is a league setting that starts by the league audience', () => {
    expect(playerPages.key).toBe('site.playerPages');
    expect(playerPages.default).toBe('byAudience');
    expect(playerPages.levels).toEqual(['league']);
    expect(playerPages.permission).toBe('league.settings');
    expect(playerPages.type.safeParse('sometimes').success).toBe(false);
  });

  it('starts off in a league of under-18s and on in an adult league', async () => {
    expect(await readPlayerPages(store('youth'))).toBe('off');
    expect(await readPlayerPages(store('mixed'))).toBe('off');
    expect(await readPlayerPages(store('adult'))).toBe('onByStart');
  });

  it("follows the admin's on or off whatever the audience", async () => {
    expect(await readPlayerPages(store('youth', 'on'))).toBe('onByChoice');
    expect(await readPlayerPages(store('adult', 'on'))).toBe('onByChoice');
    expect(await readPlayerPages(store('adult', 'off'))).toBe('off');
    // S-199: the starting setting saved as a choice is still the start, not the admin's on.
    expect(await readPlayerPages(store('adult', 'byAudience'))).toBe('onByStart');
    expect(await readPlayerPages(store('youth', 'byAudience'))).toBe('off');
  });

  it('reads a stored value it cannot read as off, even in an adult league', async () => {
    expect(await readPlayerPages(store('adult', undefined, true))).toBe('off');
  });
});

describe("the admin's switch (setSetting on site.playerPages)", () => {
  const read = (m: ReturnType<typeof memoryLeagues>) =>
    m.deps.transaction(m.as(ownerId), (tx) => readPlayerPages(tx.leagues));
  const at = (value: unknown, version: number | null) => ({
    level: 'league',
    key: playerPages.key,
    value,
    version,
  });

  it('lets the owner switch a youth league on, and off again', async () => {
    const m = memoryLeagues({ audience: 'youth' });
    expect(await read(m)).toBe('off');
    expect(await setSetting(m.as(ownerId), at('on', null), m.deps)).toMatchObject({ ok: true });
    expect(await read(m)).toBe('onByChoice');
    expect(await setSetting(m.as(ownerId), at('off', 1), m.deps)).toMatchObject({ ok: true });
    expect(await read(m)).toBe('off');
  });

  it('refuses a value it does not know, and saves nothing', async () => {
    const m = memoryLeagues({ audience: 'adult' });
    const refused = await setSetting(m.as(ownerId), at('sometimes', null), m.deps);
    expect(refused.ok).toBe(false);
    expect(await read(m)).toBe('onByStart');
  });

  it('refuses a member without the settings permission', async () => {
    const m = memoryLeagues({ audience: 'adult' });
    const refused = await setSetting(m.as(staffId), at('off', null), m.deps);
    expect(refused).toMatchObject({ ok: false });
    expect(await read(m)).toBe('onByStart');
  });

  it('switches toward off even in an archived league, never toward on', async () => {
    const m = memoryLeagues({ audience: 'adult' });
    if (m.db.state.league !== undefined)
      m.db.state.league = { ...m.db.state.league, status: 'archived' };
    expect(await setSetting(m.as(ownerId), at('on', null), m.deps)).toMatchObject({ ok: false });
    expect(await setSetting(m.as(ownerId), at('off', null), m.deps)).toMatchObject({ ok: true });
    expect(await read(m)).toBe('off');
  });
});
