// The line before the "Player pages" switch (step 2.131 fix round): on or off now, and
// whether that is the league's starting setting or the admin's own choice.
import { playerPages, type Audience, type LeagueSettingRow } from '@srleagues/core';
import { en } from '@srleagues/site';
import { describe, expect, it } from 'vitest';
import { joinNotes, playerPagesNote } from './player-pages-note.ts';

const row = (value: string, source: 'league' | 'default'): LeagueSettingRow => ({
  key: playerPages.key,
  label: `setting.${playerPages.key}.label`,
  default: 'byAudience',
  field: { kind: 'other' },
  confirm: [],
  value,
  source,
  version: source === 'league' ? 1 : null,
  savedAt: null,
});

const said = (pagesOn: boolean, audience: Audience, rows: readonly LeagueSettingRow[]) =>
  (playerPagesNote({ pagesOn, audience, rows }).rows?.[playerPages.key]?.before ?? []).map(
    (line) => en[line.key],
  );

describe('the "Player pages" line (step 2.131 fix round)', () => {
  it("says what is in force: the league's starting setting, by who plays in it", () => {
    const start = [row('byAudience', 'default')];
    expect(said(true, 'adult', start)).toEqual([
      'Now: on, the starting setting for an adult league.',
    ]);
    expect(said(false, 'youth', start)).toEqual([
      'Now: off, the starting setting for a youth league.',
    ]);
    expect(said(false, 'mixed', start)).toEqual([
      'Now: off, the starting setting for a league with both adults and young players.',
    ]);
    expect(said(true, 'adult', [])).toEqual(said(true, 'adult', start));
  });

  it("says the admin's own choice as theirs, in any league", () => {
    expect(said(true, 'youth', [row('on', 'league')])).toEqual([
      'Now: on, as set for this league.',
    ]);
    expect(said(false, 'adult', [row('off', 'league')])).toEqual([
      'Now: off, as set for this league.',
    ]);
  });

  it("joins with the privacy notes, keeping both settings' lines", () => {
    const joined = joinNotes(
      {
        area: { privacy: [{ key: 'adminSettings.privacy.onePerson' }] },
        rows: { a: { offered: false } },
      },
      playerPagesNote({ pagesOn: true, audience: 'adult', rows: [] }),
    );
    expect(joined.area?.['privacy']).toHaveLength(1);
    expect(joined.rows?.['a']?.offered).toBe(false);
    expect(joined.rows?.[playerPages.key]?.before).toHaveLength(1);
  });
});
