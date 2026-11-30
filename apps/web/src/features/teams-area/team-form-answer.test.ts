import { describe, expect, it } from 'vitest';
import { teamFormRefusal } from './team-form-answer.ts';

describe("a refused form of a team's page names the box it is about (step 2.155)", () => {
  it('marks the name a second team already has, and names it', () => {
    const refusal = teamFormRefusal('details', 'teams.update_team', 'team-name-taken', {});
    expect(refusal.wrong).toEqual(['name']);
    expect(refusal.said).toBe('Name: Another team of this season already has that name.');
  });

  it('marks a box the input check refused, by its path', () => {
    const refusal = teamFormRefusal('details', 'teams.update_team', 'invalid-input', {}, [
      { path: 'color' },
    ]);
    expect(refusal.wrong).toEqual(['color']);
    expect(refusal.said.startsWith('Color: ')).toBe(true);
  });

  it('says a full or a locked roster beside the button, marking no box (step 2.138)', () => {
    for (const [form, command] of [
      ['newPlayer', 'teams.add_new_person'],
      ['fromList', 'teams.add_to_roster'],
      ['entry', 'teams.change_roster_entry'],
    ] as const) {
      const full = teamFormRefusal(form, command, 'roster-full', {});
      expect(full.wrong).toEqual([]);
      expect(full.said).toMatch(/^This roster is at the season’s largest size/);
      const locked = teamFormRefusal(form, command, 'roster-locked', {});
      expect(locked.wrong).toEqual([]);
      expect(locked.said).toMatch(/^Rosters in this season are locked/);
    }
  });

  it("marks a new player's number worn, or one not of the roster's shape", () => {
    const taken = teamFormRefusal('newPlayer', 'teams.add_new_person', 'jersey-taken', {});
    expect(taken.wrong).toEqual(['jerseyNumber']);
    const shape = teamFormRefusal('newPlayer', 'teams.add_new_person', 'invalid-input', {
      jerseyNumber: '123',
    });
    expect(shape.wrong).toEqual(['jerseyNumber']);
    expect(shape.said).toBe(
      'Jersey number (0 to 99, or 00): A jersey number is a whole number from 0 to 99, or 00. Leave it empty for no number.',
    );
  });

  it('names the rule of every box the input check refused, never only "not valid" (step 2.170)', () => {
    const cases = [
      ['newPlayer', 'teams.add_new_person', 'firstName', 'First name: A name is needed'],
      ['fromList', 'teams.add_to_roster', 'personId', 'Person: Choose a person'],
      ['fromList', 'teams.add_to_roster', 'role', 'Role: Choose one of the roles'],
      ['entry', 'teams.change_roster_entry', 'jerseyNumber', 'Number: A jersey number is'],
      ['details', 'teams.update_team', 'name', "Name: The team's name is needed"],
      ['stats', 'teams.set_team_stats_visibility', 'statsVisibility', 'Who sees'],
    ] as const;
    for (const [form, command, box, start] of cases) {
      const refusal = teamFormRefusal(form, command, 'invalid-input', {}, [{ path: box }]);
      expect(refusal.wrong).toEqual([box]);
      expect(refusal.said.startsWith(start)).toBe(true);
      expect(refusal.said).not.toContain('not valid');
    }
  });

  it('says a taken name naming the team, on the box it is about (step 2.170)', () => {
    const refusal = teamFormRefusal(
      'details',
      'teams.update_team',
      'team-short-name-taken',
      {},
      [],
      {
        box: 'name',
        why: 'Another team this season is already called Lions.',
      },
    );
    expect(refusal).toEqual({
      wrong: ['name'],
      said: 'Name: Another team this season is already called Lions.',
    });
  });

  it('marks no box for a refusal about none, and says it as the command does', () => {
    const refusal = teamFormRefusal('details', 'teams.update_team', 'team-not-found', {});
    expect(refusal.wrong).toEqual([]);
    expect(refusal.said).toBe('That team is not there.');
  });

  it("marks a roster line's number worn, or one not of the roster's shape", () => {
    const taken = teamFormRefusal('entry', 'teams.change_roster_entry', 'jersey-taken', {});
    expect(taken.wrong).toEqual(['jerseyNumber']);
    expect(taken.said.startsWith('Number: ')).toBe(true);
    const shape = teamFormRefusal('entry', 'teams.change_roster_entry', 'invalid-input', {
      jerseyNumber: 'x7',
    });
    expect(shape.wrong).toEqual(['jerseyNumber']);
  });

  it('marks the person chosen from the league list when they cannot be added', () => {
    const on = teamFormRefusal('fromList', 'teams.add_to_roster', 'already-on-team', {});
    expect(on.wrong).toEqual(['personId']);
    const worn = teamFormRefusal('fromList', 'teams.add_to_roster', 'jersey-taken', {});
    expect(worn.wrong).toEqual(['jerseyNumber']);
  });

  it('marks no box of who sees the numbers when the team changed meanwhile', () => {
    const refusal = teamFormRefusal(
      'stats',
      'teams.set_team_stats_visibility',
      'changed-since-read',
      {},
    );
    expect(refusal.wrong).toEqual([]);
    // The screen keeps what was typed, "Saved now" beside it: the sentence says so.
    expect(refusal.said).toContain('What you typed is kept');
    expect(refusal.said).not.toContain('The page now shows the latest');
  });

  it('says a roster line changed meanwhile as the screen shows it', () => {
    const refusal = teamFormRefusal('entry', 'teams.change_roster_entry', 'changed-since-read', {});
    expect(refusal.said).toContain('What you typed is kept');
  });

  it('keeps "Team details" own sentence for a team changed meanwhile', () => {
    const refusal = teamFormRefusal('details', 'teams.update_team', 'changed-since-read', {});
    expect(refusal.said).toContain('What you typed is kept');
  });
});
