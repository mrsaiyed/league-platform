import { describe, expect, it } from 'vitest';
import {
  defaultNamePolicy,
  findPrivateFields,
  privateValuesOf,
  publicViewer,
} from '../people/index.ts';
import {
  publicRosterLine,
  publicTeam,
  rosterNotShared,
  rosterShared,
  type RosterLineSource,
} from './public-team.ts';

const display = { viewer: publicViewer('L1'), policy: defaultNamePolicy };
const source = (extra: Partial<RosterLineSource> = {}): RosterLineSource => ({
  entryId: 'e1',
  jerseyNumber: '7',
  role: 'player',
  leftOn: null,
  firstName: 'Mariam',
  lastName: 'Okafor',
  isMinor: null,
  nameRequest: 'none',
  personBinned: false,
  ...extra,
});

describe('publicRosterLine', () => {
  it('shows a youth league player by first name and last initial', () => {
    const line = publicRosterLine(source(), 'youth', display);
    expect(line.name).toEqual({ shown: true, text: 'Mariam O.' });
    const scan = findPrivateFields(line, {
      privateValues: privateValuesOf(
        { firstName: 'Mariam', lastName: 'Okafor', nameRequest: 'none' },
        line.name,
      ),
    });
    expect(scan).toEqual([]);
  });

  it('shows an adult by full name', () => {
    expect(publicRosterLine(source(), 'adult', display).name).toEqual({
      shown: true,
      text: 'Mariam Okafor',
    });
  });

  it('marks a former player and keeps the number', () => {
    const line = publicRosterLine(source({ leftOn: '2026-11-01' }), 'adult', display);
    expect(line).toMatchObject({ former: true, leftOn: '2026-11-01', jerseyNumber: '7' });
  });

  it('gives a nameless entry to someone who asked to be removed or is in the bin', () => {
    expect(publicRosterLine(source({ nameRequest: 'removed' }), 'adult', display).name).toEqual({
      shown: false,
      why: 'removed',
    });
    expect(publicRosterLine(source({ personBinned: true }), 'adult', display).name.shown).toBe(
      false,
    );
  });

  // S-134, S-398 (step 2.346): the number column follows why the name is missing.
  it('keeps the number of a child the league hides by number, and of a name never recorded', () => {
    const hidden = { ...display, policy: { ...defaultNamePolicy, names: 'hidden' as const } };
    const child = publicRosterLine(source({ isMinor: true }), 'youth', hidden);
    expect(child).toMatchObject({ name: { shown: false, why: 'hidden' }, jerseyNumber: '7' });
    const nameless = publicRosterLine(source({ firstName: '', lastName: '' }), 'youth', display);
    expect(nameless).toMatchObject({ name: { shown: false, why: 'no_name' }, jerseyNumber: '7' });
  });

  it('shows no number for a child a guardian had taken off, or anyone in the bin', () => {
    const removed = publicRosterLine(
      source({ isMinor: true, nameRequest: 'removed' }),
      'youth',
      display,
    );
    expect(removed).toMatchObject({ name: { shown: false, why: 'removed' }, jerseyNumber: null });
    const binned = publicRosterLine(source({ personBinned: true }), 'adult', display);
    expect(binned.jerseyNumber).toBeNull();
    // A shown name keeps its number.
    expect(publicRosterLine(source({ isMinor: true }), 'youth', display).jerseyNumber).toBe('7');
  });
});

describe('publicTeam', () => {
  const team = {
    leagueId: 'L1',
    id: 't1',
    slug: 'x',
    name: 'X',
    color: null,
    division: null,
    rosterVisibility: 'shown',
  };
  it('shows team totals only for a staff-only team, and for a level it does not know', () => {
    expect(publicTeam({ ...team, statsVisibility: 'staff' }, display.viewer).statsShown).toBe(
      'team_totals',
    );
    expect(publicTeam({ ...team, statsVisibility: 'members' }, display.viewer).statsShown).toBe(
      'team_totals',
    );
    expect(publicTeam({ ...team, statsVisibility: 'everyone' }, display.viewer).statsShown).toBe(
      'player_lines',
    );
  });

  it("sends a staff-only team's people only to its staff and the league's admins (S-259)", () => {
    const staffOnly = { ...team, statsVisibility: 'everyone', rosterVisibility: 'staff' };
    const visitor = publicViewer('L1');
    const otherCoach = { leagueId: 'L1', leagueAdmin: false, staffOfTeamIds: ['t2'] };
    const ownCoach = { leagueId: 'L1', leagueAdmin: false, staffOfTeamIds: ['t1'] };
    const admin = { leagueId: 'L1', leagueAdmin: true, staffOfTeamIds: [] };
    const adminElsewhere = { leagueId: 'L2', leagueAdmin: true, staffOfTeamIds: ['t1'] };
    for (const viewer of [visitor, otherCoach, adminElsewhere]) {
      const shown = publicTeam(staffOnly, viewer);
      expect(shown.rosterShared).toBe(false);
      // Its numbers' lines carry names: not sent either, whatever S-22 says.
      expect(shown.statsShown).toBe('team_totals');
    }
    for (const viewer of [ownCoach, admin]) {
      const shown = publicTeam(staffOnly, viewer);
      expect(shown.rosterShared).toBe(true);
      expect(shown.statsShown).toBe('player_lines');
    }
    // A shown roster is unchanged; a value not known is read as staff only.
    expect(publicTeam({ ...team, statsVisibility: 'everyone' }, visitor).rosterShared).toBe(true);
    expect(
      publicTeam({ ...team, statsVisibility: 'everyone', rosterVisibility: 'Shown' }, visitor)
        .rosterShared,
    ).toBe(false);
    expect(rosterShared({ leagueId: 'L1', teamId: 't1', rosterVisibility: 'staff' }, admin)).toBe(
      true,
    );
    expect(rosterNotShared).toEqual({ shared: false, lines: [] });
  });
});
