// The fixed list "Start a league" offers (step 2.289 fix 1, T-923): current names only,
// UTC included, the common group inside the full list, every name a named zone this
// runtime knows. The database's own list (pg_timezone_names) is checked in
// packages/database/src/schema/offered-time-zones.test.ts.
import { describe, expect, it } from 'vitest';
import { allTimeZones, commonTimeZones, isOfferedTimeZone } from './time-zone-choices.ts';
import { namedTimeZone } from './time-zone.ts';

/** Old names the tz database keeps only as links ("backward"), some runtimes still give. */
const backward = [
  'Asia/Calcutta',
  'Europe/Kiev',
  'Asia/Saigon',
  'Asia/Katmandu',
  'Asia/Rangoon',
  'Asia/Ulan_Bator',
  'America/Buenos_Aires',
  'America/Godthab',
  'America/Indianapolis',
  'Atlantic/Faeroe',
  'Pacific/Truk',
  'Pacific/Ponape',
  'Pacific/Enderbury',
  'Europe/Uzhgorod',
  'US/Central',
];

describe('the time zones offered', () => {
  it('holds no old name kept only as a link, and the current ones', () => {
    expect(allTimeZones.filter((zone) => backward.includes(zone))).toEqual([]);
    expect(allTimeZones).toEqual(
      expect.arrayContaining(['UTC', 'Asia/Kolkata', 'Europe/Kyiv', 'Asia/Ho_Chi_Minh']),
    );
  });

  it('lists each once, the common group inside the full list, UTC in both', () => {
    expect(new Set(allTimeZones).size).toBe(allTimeZones.length);
    expect(commonTimeZones.filter((zone) => !allTimeZones.includes(zone))).toEqual([]);
    expect(commonTimeZones).toContain('UTC');
  });

  it('offers only names a league may keep', () => {
    expect(allTimeZones.filter((zone) => namedTimeZone(zone) === undefined)).toEqual([]);
    expect(isOfferedTimeZone('Asia/Kolkata')).toBe(true);
    expect(isOfferedTimeZone('Asia/Calcutta')).toBe(false);
    expect(isOfferedTimeZone('asia/kolkata')).toBe(false);
  });
});
