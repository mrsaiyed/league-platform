// The commands' `fixedId` (T-608) is internal: the source transfer gives a row the id it
// worked out, and no website form can. The server actions build each command's input from
// named fields, so a posted `fixedId` is dropped; and no file of the website names the
// field at all, so no action can pass it on.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { newPersonInput as newPersonOfPeople } from '../features/people-area/person-input.ts';
import {
  addToRosterInput,
  newPersonInput as newPersonOfTeams,
  newTeamInput,
} from '../features/teams-area/form-input.ts';

const posted = {
  league: 'made-up',
  fixedId: '01900000-0000-7000-8000-0000000a0001',
  id: '01900000-0000-7000-8000-0000000a0002',
  name: 'Hawks',
  shortName: 'hawks',
  firstName: 'Ada',
  lastName: 'Lane',
  teamId: '01900000-0000-7000-8000-0000000a0003',
  role: 'player',
};

describe('fixedId is internal (T-608)', () => {
  it('is dropped by the inputs the server actions build from a posted form', () => {
    for (const input of [
      newTeamInput(posted, '01900000-0000-7000-8000-0000000000c1'),
      newPersonOfTeams(posted),
      newPersonOfPeople(posted),
      addToRosterInput(posted, '01900000-0000-7000-8000-0000000b0001'),
    ]) {
      expect(Object.keys(input)).not.toContain('fixedId');
      expect(Object.keys(input)).not.toContain('id');
    }
  });

  it('is named by no file of the website, so no server action can send it', () => {
    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
    const self = fileURLToPath(import.meta.url);
    const naming: string[] = [];
    const walk = (folder: string) => {
      for (const name of readdirSync(folder)) {
        const file = path.join(folder, name);
        if (statSync(file).isDirectory()) walk(file);
        else if (/\.(ts|tsx)$/.test(name) && file !== self) {
          if (readFileSync(file, 'utf8').includes('fixedId')) naming.push(file);
        }
      }
    };
    walk(root);
    expect(naming).toEqual([]);
  });

  // The transfers' own way onto a roster past the size and lock rules (T-744) is a command
  // of its own, not a flag: no file of the website names it, so no person's form reaches it.
  it("leaves the transfers' roster command to the transfers: no website file names it", () => {
    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
    const self = fileURLToPath(import.meta.url);
    const naming: string[] = [];
    const walk = (folder: string) => {
      for (const name of readdirSync(folder)) {
        const file = path.join(folder, name);
        if (statSync(file).isDirectory()) walk(file);
        else if (/\.(ts|tsx)$/.test(name) && file !== self) {
          const text = readFileSync(file, 'utf8');
          if (
            [
              'addHistoryToRoster',
              'add_history_to_roster',
              'markDayNotRecorded',
              'mark_day_not_recorded',
              'keepForfeitOldScore',
              'keep_forfeit_old_score',
              'keepRuledForfeit',
              'keep_ruled_forfeit',
              'keepRuledForfeitAdjustments',
              'keep_ruled_forfeit_adjustments',
              'keepSourceTransferRecord',
              'keep_source_transfer_record',
            ].some((n) => text.includes(n))
          )
            naming.push(file);
        }
      }
    };
    walk(root);
    expect(naming).toEqual([]);
  });
});
