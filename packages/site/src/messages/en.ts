// English interface text (T-187). Components ask for a key; they never hold the words.
// The keys live in files by area in ./en/, each in alphabetical order (step 2.188,
// record 072), and this file joins them into the one object `en`. A new key goes in its
// area's file in its alphabetical place; every other language must then have it too.
// Which file a key goes in, by the start of the key:
//   account.ts: account, access, code, confirm, device, email, forgot, password, problem, role,
//     signIn, signUp
//   activity.ts: activity
//   admin.ts: admin
//   admin-access.ts: adminAccess, invitation
//   admin-delete.ts: adminDelete
//   admin-divisions.ts: adminDivisions
//   admin-export.ts: adminExport
//   admin-games.ts: admin.games, admin.boxScore, admin.myGames
//   admin-import.ts: admin.import
//   admin-people.ts: adminPeople
//   admin-scorekeepers.ts: adminScorekeepers
//   admin-settings.ts: adminSettings, seasonSettings, setting
//   admin-standings.ts: adminStandings
//   admin-teams.ts: adminTeams
//   admin-venues.ts: adminVenues
//   error.ts: error
//   error-scheduling.ts: error.scheduling
//   game.ts: game, stat
//   league-setup.ts: leagueSetup
//   legal.ts: legal
//   player.ts: player
//   schedule.ts: schedule
//   schedule-admin.ts: schedule.admin
//   site-editor.ts: siteEditor
//   site.ts: common, display, footer, front, home, nav, page, shell, site, standIn, standings,
//     stats, team, teams
//   tracker.ts: tracker
//   travel.ts: travel (only through the travel-words helpers, ../travel-words.ts)
//   tracker-states.ts: tracker.refusal, tracker.notStarted, tracker.readOnly, tracker.reopen
//   word.ts: word (only through the word() helper, ../word.ts)
// A new area of its own gets a file here, joined below in alphabetical order.
import { enAccount } from './en/account.ts';
import { enActivity } from './en/activity.ts';
import { enAdmin } from './en/admin.ts';
import { enAdminAccess } from './en/admin-access.ts';
import { enAdminDelete } from './en/admin-delete.ts';
import { enAdminDivisions } from './en/admin-divisions.ts';
import { enAdminExport } from './en/admin-export.ts';
import { enAdminGames } from './en/admin-games.ts';
import { enAdminImport } from './en/admin-import.ts';
import { enAdminPeople } from './en/admin-people.ts';
import { enAdminScorekeepers } from './en/admin-scorekeepers.ts';
import { enAdminSettings } from './en/admin-settings.ts';
import { enAdminStandings } from './en/admin-standings.ts';
import { enAdminTeams } from './en/admin-teams.ts';
import { enAdminVenues } from './en/admin-venues.ts';
import { enError } from './en/error.ts';
import { enErrorScheduling } from './en/error-scheduling.ts';
import { enGame } from './en/game.ts';
import { enLeagueSetup } from './en/league-setup.ts';
import { enLegal } from './en/legal.ts';
import { enPlayer } from './en/player.ts';
import { enSchedule } from './en/schedule.ts';
import { enScheduleAdmin } from './en/schedule-admin.ts';
import { enSite } from './en/site.ts';
import { enSiteEditor } from './en/site-editor.ts';
import { enTracker } from './en/tracker.ts';
import { enTrackerStates } from './en/tracker-states.ts';
import { enTravel } from './en/travel.ts';
import { enWord } from './en/word.ts';

export const en = {
  ...enAccount,
  ...enActivity,
  ...enAdmin,
  ...enAdminAccess,
  ...enAdminDelete,
  ...enAdminDivisions,
  ...enAdminExport,
  ...enAdminGames,
  ...enAdminImport,
  ...enAdminPeople,
  ...enAdminScorekeepers,
  ...enAdminSettings,
  ...enAdminStandings,
  ...enAdminTeams,
  ...enAdminVenues,
  ...enError,
  ...enErrorScheduling,
  ...enGame,
  ...enLeagueSetup,
  ...enLegal,
  ...enPlayer,
  ...enSchedule,
  ...enScheduleAdmin,
  ...enSite,
  ...enSiteEditor,
  ...enTracker,
  ...enTrackerStates,
  ...enTravel,
  ...enWord,
} as const;

export type MessageKey = keyof typeof en;
