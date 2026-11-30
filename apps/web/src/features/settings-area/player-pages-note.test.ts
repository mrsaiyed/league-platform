// The line before the "Player pages" switch (step 2.131 fix round): on or off now, and
// whether that is the league's starting setting or the admin's own choice.
import {
  playerPages,
  type Audience,
  type LeagueSettingRow,
  type PlayerPagesState,
} from '@srleagues/core';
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

const said = (pages: PlayerPagesState, audience: Audience, rows: readonly LeagueSettingRow[]) =>
  (playerPagesNote({ pages, audience, rows }).rows?.[playerPages.key]?.before ?? []).map(
    (line) => en[line.key],
  );

describe('the "Player pages" line (step 2.131 fix round)', () => {
  it("says what is in force: the league's starting setting, by who plays in it", () => {
    const start = [row('byAudience', 'default')];
    expect(said('onByStart', 'adult', start)).toEqual([
      'Now: on for adults only, the starting setting for an adult league. A player shown as a child has no page and no link until you choose On.',
    ]);
    expect(said('off', 'youth', start)).toEqual([
      'Now: off, the starting setting for a youth league.',
    ]);
    expect(said('off', 'mixed', start)).toEqual([
      'Now: off, the starting setting for a league with both adults and young players.',
    ]);
    expect(said('onByStart', 'adult', [])).toEqual(said('onByStart', 'adult', start));
  });

  it("says the admin's own choice as theirs, in any league", () => {
    expect(said('onByChoice', 'youth', [row('on', 'league')])).toEqual([
      'Now: on, as set for this league.',
    ]);
    expect(said('off', 'adult', [row('off', 'league')])).toEqual([
      'Now: off, as set for this league.',
    ]);
  });

  it("joins with the privacy notes, keeping both settings' lines", () => {
    const joined = joinNotes(
      {
        area: { privacy: [{ key: 'adminSettings.privacy.onePerson' }] },
        rows: { a: { offered: false } },
      },
      playerPagesNote({ pages: 'onByStart', audience: 'adult', rows: [] }),
    );
    expect(joined.area?.['privacy']).toHaveLength(1);
    expect(joined.rows?.['a']?.offered).toBe(false);
    expect(joined.rows?.[playerPages.key]?.before).toHaveLength(1);
  });
});
