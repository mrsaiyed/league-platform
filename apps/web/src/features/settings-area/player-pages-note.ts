// What the "Player pages" switch says before its form (step 2.131 fix round): whether the
// league's player pages are on now, and why: the league's starting setting for who plays in
// it, or the admin's own choice. Words in the message files (T-187); this file only
// chooses which, from facts the page reads (readPlayerPages, the league's audience).
import {
  playerPages,
  type Audience,
  type LeagueSettingRow,
  type PlayerPagesState,
} from '@srleagues/core';
import type { Line, SettingNotes } from './privacy-notes.ts';

export function playerPagesNote(input: {
  /** Whether the league's player pages are on now, and by whose choice (readPlayerPages). */
  readonly pages: PlayerPagesState;
  readonly audience: Audience;
  readonly rows: readonly LeagueSettingRow[];
}): SettingNotes {
  const row = input.rows.find((r) => r.key === playerPages.key);
  const starting = row === undefined || row.value === 'byAudience';
  const line: Line = starting
    ? {
        // S-199: on by the start is on for adults only: a child has no page until "On".
        key:
          input.pages !== 'off'
            ? 'adminSettings.playerPages.now.onAdult'
            : input.audience === 'mixed'
              ? 'adminSettings.playerPages.now.offMixed'
              : 'adminSettings.playerPages.now.offYouth',
      }
    : {
        key:
          input.pages !== 'off'
            ? 'adminSettings.playerPages.now.onOwn'
            : 'adminSettings.playerPages.now.offOwn',
      };
  return { rows: { [playerPages.key]: { before: [line] } } };
}

/** Two sets of notes as one: each setting's lines, the first's before the second's. */
export function joinNotes(a: SettingNotes, b: SettingNotes): SettingNotes {
  const rows: Record<string, { before?: readonly Line[]; offered?: boolean }> = { ...a.rows };
  for (const [key, note] of Object.entries(b.rows ?? {})) {
    const had = rows[key];
    rows[key] = {
      ...had,
      ...note,
      before: [...(had?.before ?? []), ...(note.before ?? [])],
    };
  }
  return { ...a, area: { ...a.area, ...b.area }, rows };
}
