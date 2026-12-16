// Each command and read of where teams and schools are, imported by its own file (T-1032);
// their behavior is proved against the database in team-place-commands.test.ts.
import { describe, expect, it } from 'vitest';
import { createClub } from './create-club.ts';
import { listSchoolPlaces } from './list-school-places.ts';
import { setClubPlace } from './set-club-place.ts';
import { setTeamClub } from './set-team-club.ts';
import { setTeamPlace } from './set-team-place.ts';

describe('where teams and schools are: the command files', () => {
  it('each is a command', () => {
    for (const command of [createClub, listSchoolPlaces, setClubPlace, setTeamClub, setTeamPlace]) {
      expect(typeof command).toBe('function');
    }
  });
});
