import { describe, expect, it } from 'vitest';
import { done, refused } from './answer.ts';
import {
  editedEntryOf,
  partOfAnchor,
  partOfAnswer,
  teamPartOf,
  teamPartQuery,
} from './team-parts.ts';

const entry = '01900000-0000-7000-8000-0000000e0002';
const leftCommands = ['teams.mark_team_left', 'teams.undo_team_left'];

describe("a team's page in parts (step 2.184)", () => {
  it('opens on the roster, and on another part only when the address names it', () => {
    expect(teamPartOf({})).toBe('roster');
    expect(teamPartOf({ part: 'add' })).toBe('add');
    expect(teamPartOf({ part: 'details' })).toBe('details');
    expect(teamPartOf({ part: 'numbers' })).toBe('numbers');
    expect(teamPartOf({ part: 'remove' })).toBe('remove');
    expect(teamPartOf({ part: ['remove', 'details'] })).toBe('remove');
    expect(teamPartOf({ part: 'people' })).toBe('roster');
    expect(teamPartOf({ part: '' })).toBe('roster');
  });

  it("puts the part in the address, and nothing for the roster, the page's own", () => {
    expect(teamPartQuery('roster')).toEqual({});
    expect(teamPartQuery('add')).toEqual({ part: 'add' });
    expect(teamPartQuery('details')).toEqual({ part: 'details' });
    expect(teamPartQuery('remove')).toEqual({ part: 'remove' });
  });

  it('knows the part of each place a save comes back to', () => {
    expect(partOfAnchor('team-details')).toBe('details');
    expect(partOfAnchor('#team-logo')).toBe('details');
    expect(partOfAnchor('left-league')).toBe('details');
    expect(partOfAnchor('team-stats')).toBe('numbers');
    expect(partOfAnchor('#team-roster-shown')).toBe('numbers');
    expect(partOfAnchor('#remove-team')).toBe('remove');
    expect(partOfAnchor(`#entry-${entry}`)).toBe('roster');
    expect(partOfAnchor('add-player')).toBe('add');
    expect(partOfAnchor('#from-league-list')).toBe('add');
    expect(partOfAnchor('')).toBe('roster');
  });

  it('brings the leaving panel’s answers back to that panel, in the details', () => {
    expect(partOfAnswer(done('teamLeft'), '', leftCommands)).toEqual({
      part: 'details',
      anchor: '#left-league',
    });
    expect(partOfAnswer(done('teamBack'), '', leftCommands).part).toBe('details');
    expect(
      partOfAnswer(refused('teams.undo_team_left', 'changed-since-read'), '', leftCommands),
    ).toEqual({ part: 'details', anchor: '#left-league' });
    // Every other answer goes where its own place is.
    expect(partOfAnswer(done('moved', { entry }), `#entry-${entry}`, leftCommands)).toEqual({
      part: 'roster',
      anchor: `#entry-${entry}`,
    });
    expect(
      partOfAnswer(refused('teams.remove_team', 'has-games'), '#remove-team', leftCommands),
    ).toEqual({ part: 'remove', anchor: '#remove-team' });
    expect(partOfAnswer(refused('teams.move_entry', 'stale'), '', leftCommands)).toEqual({
      part: 'roster',
      anchor: '',
    });
  });

  it("opens a roster line for editing only when it is one of the team's own", () => {
    const other = '01900000-0000-7000-8000-0000000e0003';
    expect(editedEntryOf({ edit: entry }, [entry, other])).toBe(entry);
    expect(editedEntryOf({ edit: entry.toUpperCase() }, [entry])).toBe(entry);
    expect(editedEntryOf({ edit: entry }, [other])).toBeUndefined();
    expect(editedEntryOf({}, [entry])).toBeUndefined();
  });
});
