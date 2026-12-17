// T-1094 (step 2.353, S-405): where a team is, a venue's ZIP code and a school's place are
// staff only. Only the queries listed here may name a place column; every public read of a
// team or venue (the public pages' data) is thereby held to its other columns. A new query
// that names one fails here until it is shown to be staff only and added by hand.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const placeColumns =
  /\b(place_text|place_lat|place_lon|place_none|postal_code|home_venue_id|club_id)\b/u;

/** The staff-only queries that read or write a place, each behind `teams.manage` or `venues.manage`. */
const staffOnly = [
  'copy-season-setup.ts', // carries a team over (leagues.start_season, staff)
  'find-club.ts', // teams.set_club_place
  'insert-venue.ts', // scheduling.create_venue
  'list-team-places.ts', // teams.get_team and the place commands
  'set-club-place.ts', // teams.set_club_place
  'set-team-club.ts', // teams.set_team_club (fix 1, S-428)
  'set-team-place.ts', // teams.set_team_place
  'update-venue.ts', // scheduling.update_venue
  'venue-summary.ts', // the ZIP code only, for Schedule → Venues (venues.manage)
];

describe('place columns are read only by staff queries (T-1094)', () => {
  const folder = import.meta.dirname;
  const files = readdirSync(folder).filter((f) => f.endsWith('.ts') && !f.includes('.test'));
  it('finds the staff queries it lists (the scan works)', () => {
    for (const file of staffOnly) {
      expect(placeColumns.test(readFileSync(join(folder, file), 'utf8')), file).toBe(true);
    }
  });
  it('finds no other query naming a place column', () => {
    const naming = files.filter((f) => placeColumns.test(readFileSync(join(folder, f), 'utf8')));
    expect(naming.sort()).toEqual([...staffOnly].sort());
  });
});
