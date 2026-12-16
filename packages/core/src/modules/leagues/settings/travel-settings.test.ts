// The two travel settings (step 2.356, T-1100, S-408, S-410), declared and used through the
// product's own commands on a stand-in store: both save, give back their start on clear, and
// refuse what is out of range; the activity log names them.
import { describe, expect, it } from 'vitest';
import { clearSetting } from '../commands/clear-setting.ts';
import { setSetting } from '../commands/set-setting.ts';
import { memoryLeagues, ownerId } from '../memory-leagues.test-helper.ts';
import { declaredSettings } from './declarations.ts';
import { describeSetting } from './describe-setting.ts';
import { listLeagueSettings } from './list-league-settings.ts';

const miles = 'travel.longTripMiles';
const nights = 'travel.schoolNights';

function setUp() {
  const m = memoryLeagues({});
  return { ...m, context: m.as(ownerId) };
}
const save = (key: string, value: unknown, version: number | null = null) => ({
  level: 'league',
  key,
  value,
  version,
});

describe('the travel settings', () => {
  it('are declared at the league level with the limits of T-1100', () => {
    const long = declaredSettings.get(miles);
    const school = declaredSettings.get(nights);
    expect(long).toMatchObject({ default: 30, levels: ['league'], permission: 'league.settings' });
    expect(school).toMatchObject({ default: [], levels: ['league'] });
    expect(describeSetting(long!).field).toEqual({
      kind: 'number',
      min: 5,
      max: 300,
      whole: true,
    });
    expect(describeSetting(school!).field).toEqual({ kind: 'days' });
  });

  it('start at 30 miles and no school nights', async () => {
    const { deps, context } = setUp();
    const rows = await deps.transaction(context, (tx) => listLeagueSettings(tx));
    expect(rows.find((r) => r.key === miles)).toMatchObject({ value: 30, source: 'default' });
    expect(rows.find((r) => r.key === nights)).toMatchObject({ value: [], source: 'default' });
  });

  it('save, are read back, and clear to the start', async () => {
    const { deps, context } = setUp();
    expect(await setSetting(context, save(miles, 45), deps)).toMatchObject({ ok: true });
    expect(await setSetting(context, save(nights, [1, 2, 3, 4]), deps)).toMatchObject({
      ok: true,
    });
    const rows = await deps.transaction(context, (tx) => listLeagueSettings(tx));
    expect(rows.find((r) => r.key === miles)).toMatchObject({ value: 45, source: 'league' });
    expect(rows.find((r) => r.key === nights)).toMatchObject({
      value: [1, 2, 3, 4],
      source: 'league',
    });
    for (const key of [miles, nights]) {
      expect(await clearSetting(context, { level: 'league', key, version: 1 }, deps)).toMatchObject(
        { ok: true },
      );
    }
    const back = await deps.transaction(context, (tx) => listLeagueSettings(tx));
    expect(back.find((r) => r.key === miles)).toMatchObject({ value: 30, source: 'default' });
    expect(back.find((r) => r.key === nights)).toMatchObject({ value: [], source: 'default' });
  });

  it('refuse a distance outside 5 to 300 or not whole, and a day that is not 0 to 6', async () => {
    const { db, deps, context } = setUp();
    for (const value of [4, 301, 0, -30, 30.5, '30', null, undefined]) {
      expect(await setSetting(context, save(miles, value), deps), String(value)).toEqual({
        ok: false,
        error: { code: 'invalid-value' },
      });
    }
    for (const value of [[7], [-1], [1, 1], [1.5], [0, 1, 2, 3, 4, 5, 6, 0], 'Monday', 3, null]) {
      expect(await setSetting(context, save(nights, value), deps), JSON.stringify(value)).toEqual({
        ok: false,
        error: { code: 'invalid-value' },
      });
    }
    expect(db.state.settings).toEqual([]);
    // The edges are kept.
    expect(await setSetting(context, save(miles, 5), deps)).toMatchObject({ ok: true });
    expect(await setSetting(context, save(miles, 300, 1), deps)).toMatchObject({ ok: true });
    expect(await setSetting(context, save(nights, [0, 1, 2, 3, 4, 5, 6]), deps)).toMatchObject({
      ok: true,
    });
  });

  it('are named in the activity log, the distance with its old and new value', async () => {
    const { db, deps, context } = setUp();
    await setSetting(context, save(miles, 45), deps);
    await setSetting(context, save(nights, [2]), deps);
    expect(db.state.activity[0]).toMatchObject({
      action: 'leagues.set_setting',
      details: { key: miles, label: 'setting.travel.longTripMiles.label', to: 45 },
    });
    expect(db.state.activity[1]).toMatchObject({
      action: 'leagues.set_setting',
      details: { key: nights, label: 'setting.travel.schoolNights.label' },
    });
  });
});
