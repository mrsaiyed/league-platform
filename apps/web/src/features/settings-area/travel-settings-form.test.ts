// The travel settings' forms (step 2.356, T-1100, S-408, S-410): the distance is a whole
// number with its limits; the school nights are one box a day, Monday to Thursday first,
// sent as a list of days; a box that is not a day is passed on for the command to refuse.
import { declaredSettings, describeSetting, type LeagueSettingRow } from '@srleagues/core';
import { createTranslator } from '@srleagues/site';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { dayBox, dayOrder, daysOf, valueOf } from './form-input.ts';
import { SettingForms, valueText, type Say } from './setting-fields.tsx';
import { settingPlaces } from './settings-sections.ts';

const t = createTranslator('en');
const say: Say = (key, params) => t(key as Parameters<typeof t>[0], params);

function rowsOf(): LeagueSettingRow[] {
  return ['travel.longTripMiles', 'travel.schoolNights'].map((key) => {
    const setting = declaredSettings.get(key);
    if (setting === undefined) throw new Error(`${key} is not declared`);
    return {
      ...describeSetting(setting),
      value: setting.default,
      source: 'default',
      version: null,
      savedAt: null,
    };
  });
}

describe('the travel settings forms', () => {
  it('draw the distance as a whole number from 5 to 300 and the nights as seven boxes, Monday first', () => {
    const rows = rowsOf();
    expect(rows.map((r) => r.key)).toEqual(['travel.longTripMiles', 'travel.schoolNights']);
    const html = renderToStaticMarkup(
      createElement(SettingForms, {
        rows: rows,
        league: 'made-up',
        address: '/made-up/admin/season',
        say: say,
        short: (row) => ({ name: say(row.label.replace(/\.label$/, '.name')) }),
      }),
    );
    expect(html).toContain('A long trip is over (miles)');
    expect(html).toContain('No long trips on school nights');
    expect(html).toContain('value="30"');
    expect(html).toMatch(/min="5"/);
    expect(html).toMatch(/max="300"/);
    const boxes = [...html.matchAll(/name="(day\d)"/g)].map((m) => m[1]);
    expect(boxes).toEqual(['day1', 'day2', 'day3', 'day4', 'day5', 'day6', 'day0']);
    expect(html.indexOf(' Monday<')).toBeLessThan(html.indexOf(' Friday<'));
    expect(html).not.toContain('checked');
  });

  it('draw the saved nights ticked', () => {
    const [, nights] = rowsOf();
    const html = renderToStaticMarkup(
      createElement(SettingForms, {
        rows: [{ ...nights!, value: [2, 4] }],
        league: 'made-up',
        address: '/made-up/admin/season',
        say: say,
      }),
    );
    expect(html.match(/checked=""/g)).toHaveLength(2);
    expect(valueText({ ...nights!, value: [4, 2] }, [4, 2], say)).toBe('Tuesday, Thursday');
    expect(valueText(nights!, [], say)).toBe('No nights');
  });

  it('turn the boxes into the list of days, and pass a box that is no day on to be refused', () => {
    expect(daysOf({})).toEqual([]);
    expect(daysOf({ [dayBox(4)]: 'yes', [dayBox(1)]: 'yes', version: '' })).toEqual([1, 4]);
    expect(daysOf({ day9: 'yes', day2: 'yes' })).toEqual([2, 9]);
    expect(dayOrder.slice(0, 4)).toEqual([1, 2, 3, 4]);
    expect(valueOf({ kind: 'days' }, 'x')).toBeUndefined();
  });

  it('are placed under Season, each with its few words', () => {
    for (const key of ['travel.longTripMiles', 'travel.schoolNights']) {
      expect(settingPlaces[key]?.section).toBe('season');
      expect(declaredSettings.get(key)).toBeDefined();
    }
  });
});
