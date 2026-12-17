// The activity log stores a message key per entry (T-226, record 014): core writes
// `activity.<command name>`, and the page turns it into words from the message
// files (T-187). Only the app sees both packages, so the check that every key core
// writes has its words, and every role has a name, lives here.
import {
  activitySummaryKey,
  callerOnlyCommands,
  commands,
  declaredSettings,
  roles,
} from '@srleagues/core';
import { en } from '@srleagues/site';
import { describe, expect, it } from 'vitest';

/** Commands that write no activity entry: those that only read, and the few named below. */
const reads = new Set([
  'access.list_access',
  'access.list_activity',
  'access.my_access',
  'access.read_invitation',
  // The activity log's own screen, by person, kind and time (step 2.77): a read.
  'access.search_activity',
  'leagues.list_divisions',
  'leagues.list_bin',
  'leagues.list_bin_part',
  'people.get_person',
  'people.list_people',
  'games.list_postponed_games',
  'games.list_my_games',
  // The games list's "Needs a result" and "Earlier games" (step 2.156): reads.
  'games.list_games_needing_result',
  'games.list_later_games',
  'games.list_earlier_games',
  // Which of a public page's games the person may score (step 2.153): a read.
  'games.list_scoring_offers',
  'leagues.get_season',
  // What Admin → League settings draws, checked in core (step 2.227): a read.
  'leagues.read_league_settings',
  // Whether the league's set-up is offered, and its answers so far (step 2.269): a read.
  'leagues.read_setup',
  // What Edit site draws from (step 2.308): a read.
  'leagues.read_site_draft',
  // Edit site's History, the site's published versions (step 2.324): a read.
  'leagues.list_site_releases',
  // The admin home's search box (step 2.129, T-869): a read.
  'leagues.search_by_name',
  'leagues.preview_season_rules',
  'scheduling.list_venues',
  // How many games each venue and court has, for the venues screen (step 2.49): a read.
  'scheduling.count_place_games',
  // A season's playoff bracket as Admin → Schedule draws it (step 2.304): a read.
  'scheduling.get_bracket',
  'scheduling.get_schedule_draft',
  'imports.get_fixture_import',
  // The people-and-teams import's preview and result (step 2.75): a read.
  'imports.get_people_import',
  // The season's past fixtures imports with their undo (step 2.166): a read.
  'imports.list_fixture_imports',
  'scheduling.preview_schedule_publish',
  'teams.list_roster',
  'teams.list_table_players',
  // What a team has of games, said before it is removed (A-17): a read.
  'teams.check_divisions',
  'teams.count_team_games',
  // Divisions suggested by distance (step 2.358): a read; Use these divisions is logged.
  'teams.suggest_divisions',
  // One team with its own season, for a team's page (step 2.293): a read.
  'teams.get_team',
  // Where the season's schools are (step 2.354): a read.
  'teams.list_school_places',
  // The season's travel for the schedule maker (step 2.360): a read.
  'teams.read_season_travel',
  'games.get_box_score_sheet',
  // The grid of a tracked game, to correct it (step 2.65): a read.
  'games.read_tracked_box_score',
  // Holding a game to score (T-116): the tracker opens, renews every half minute and
  // leaves, which would flood the log. Only taking over a game from someone is logged.
  'games.open_scoring_session',
  'games.renew_scoring_session',
  'games.release_scoring_session',
  // The engine's state for the tracker to load (T-253): a read.
  'games.read_tracker_state',
  // Removing a draft league made by mistake (step 2.150): its entry goes in the
  // platform's own log, since the league and its log are gone (record 063).
  'leagues.remove_draft',
  // Starting a league of one's own (step 2.289, T-923): its entry is `leagues.create`, as for
  // a league our staff make, so it has that entry's words.
  'leagues.start',
  // The rosters stored on the scorekeeper's device when it opens a game (T-258): a read.
  'games.read_tracker_rosters',
  // Whether the device may offer Reopen, before the tap (step 2.120): a read.
  'games.read_own_result_offer',
  'games.read_own_result_offers',
  // Whether "Put the sheet back as it was" is offered, before the tap (step 2.229): a read.
  'games.read_sheet_put_back_offer',
  'games.read_reopen_offer',
  // Every rule of one game, at the tracker's start and in the games area (step 2.119): a read.
  'games.read_game_format',
  // A season's standings adjustments and the games' scorekeepers, for their admin
  // screens (step 2.56): reads.
  'standings.list_adjustments',
  'games.list_scorekeepers',
  // League settings → Export's list of the account's own exports (step 2.132): a read.
  'exports.list_mine',
  // The league's open offer, for the hand-over and leave screens (step 2.133 part 3): a read.
  'access.read_ownership_offer',
  // League settings → Awards, the awards and the names kept as notes (step 2.282): a read.
  'content.read_awards',
  // League settings → Awards, a season's awards given and the pickers (step 2.305): a read.
  'content.read_season_awards',
  // League settings → Your site, the current season's sponsors (step 2.283): a read.
  'content.read_sponsors',
]);
// The tracker's taps (step 2.29) are not copied into the activity log: every one is
// already kept as a game event with who sent it, and a game sends hundreds. The players
// its batch adds, changes or takes off at the scorer's table are (record 058), under the
// batch's own command, so `games.apply_tracker_commands` has words.

/** Entries the nightly worker writes itself, not through a registered command (T-51). */
const workerActions = ['leagues.empty_bin'];

describe('activity log messages', () => {
  it('has English words for every command that writes an entry, and no others', () => {
    const writes = [...commands.keys(), ...callerOnlyCommands.keys()].filter(
      (name) => !reads.has(name),
    );
    const keys = Object.keys(en).filter((key) => key.startsWith('activity.'));
    const written = [...writes, ...workerActions].map(activitySummaryKey);
    expect(written.filter((key) => !Object.hasOwn(en, key))).toEqual([]);
    expect(keys.filter((key) => !written.includes(key))).toEqual([]);
  });

  it('has words for plays sent after a takeover, and change words only for commands that write (step 2.148)', () => {
    const sent = 'games.apply_tracker_commands.sent-after-takeover';
    expect(Object.hasOwn(en, `activityChange.${sent}`)).toBe(true);
    expect(Object.hasOwn(en, `activityChangeNamed.${sent}`)).toBe(true);
    const writes = new Set(
      [...commands.keys(), ...callerOnlyCommands.keys()].filter((name) => !reads.has(name)),
    );
    const changeKeys = Object.keys(en).filter((key) => /^activityChange(Named)?\./.test(key));
    const commandOf = (key: string) => key.split('.').slice(1, 3).join('.');
    expect(changeKeys.filter((key) => !writes.has(commandOf(key)))).toEqual([]);
  });

  it('has words for the label of every declared setting (T-98, T-187)', () => {
    for (const setting of declaredSettings.all()) {
      expect(Object.hasOwn(en, setting.label), setting.label).toBe(true);
    }
  });

  it('has plain words for refusing a duplicate jersey number (step 2.19)', () => {
    for (const command of ['add_to_roster', 'change_roster_entry'] as const) {
      expect(en[`error.teams.${command}.jersey-taken`]).toMatch(/already wears that number/);
    }
  });

  it('names every role, and the owner', () => {
    for (const role of ['owner', ...roles]) expect(Object.hasOwn(en, `role.${role}`)).toBe(true);
  });
});
