// The two-league seed (T-65), apart from the PGlite database it is opened on (two-leagues.
// test-helper.ts) and without vitest, so a script run by Node can seed the same leagues on a real PostgreSQL as the
// tables' owner (npm run check:real-database, step 2.208). two-leagues.test-helper.ts
// opens it on PGlite; two-leagues.test.ts holds it to a row in every league table.
import { sourceTransferId } from '@srleagues/core';
import { basketball } from '@srleagues/sports';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { DatabaseHandle } from '../db/database-handle.ts';
import { one, unique, type SeedSession, type Sql } from './seed-sql.ts';

/** A league and its default program (the same shape as the schema tests' MadeLeague). */
type MadeLeague = { leagueId: string; ownerId: string; defaultProgramId: string };

/** One league of the pair, and the records a case can aim at. */
export type LeagueRecords = MadeLeague & {
  /** A word in every text written for this league and no other. */
  marker: string;
  slug: string;
  /** A program besides the default one, with a short name only this league uses. */
  programId: string;
  programSlug: string;
  seasonId: string;
  seasonSlug: string;
  /** An account holding a role in this league only, and its own profile. */
  memberId: string;
  memberProfileId: string;
  /** A short name the league used to have (it still forwards). */
  formerSlug: string;
  /** The member's grant (editor, whole league). */
  memberGrantId: string;
  /** A pending invitation, and the token of its link (only its hash is stored). */
  invitationId: string;
  invitationEmail: string;
  invitationToken: string;
  /** A job a worker holds, and the lease it holds it by. */
  jobId: string;
  jobLeaseToken: string;
  /** A top-level division of the season (it has one sub-division). */
  divisionId: string;
  subDivisionId: string;
  /** A venue and its court, and a venue with no court. */
  venueId: string;
  courtId: string;
  emptyVenueId: string;
  /** A team of the season in the division, with one person on its roster. */
  teamId: string;
  /** The team's short name, so a case can ask for it without reading it through a fence. */
  teamSlug: string;
  /** A school (a club, step 2.353) with a place, the team in it. */
  clubId: string;
  personId: string;
  /** A person who left the team (so not on a roster now): the child of the shared account. */
  formerPlayerId: string;
  /** That person's roster entry on the team, with its leaving date. */
  formerRosterEntryId: string;
  rosterEntryId: string;
  /** The season's regular-season stage and its first round. */
  stageId: string;
  roundId: string;
  /** A second round of the season, with no games in it (step 2.160). */
  emptyRoundId: string;
  /**
   * A third round whose only game is in the bin (step 2.181): removing it clears that
   * game's round (S-60), so a query that forgot its league would change this league's game.
   */
  binnedRoundId: string;
  binnedGameId: string;
  /** A second team of the season, the team's opponent. */
  opponentId: string;
  /** The schedule's first published revision, and a draft based on it. */
  scheduleRevisionId: string;
  scheduleDraftId: string;
  /** A final game (team at home), corrected once, at the venue's court. */
  gameId: string;
  /** A game still to play, with the member assigned to score it. */
  upcomingGameId: string;
  gameAssignmentId: string;
  /** The final game's three events (a basket, a turnover charged to the away team, the end), its state, the player's line in it, and a session scoring the upcoming game. */
  gameEventIds: string[];
  /** The command ids of those events, as the tracker sent them. */
  gameCommandIds: string[];
  gameStateId: string;
  playerGameStatsId: string;
  scoringSessionId: string;
  /** When that session began (ms): what taking the game over from it names. */
  scoringSessionSince: number;
  /** A session the upcoming game was taken from, kept by the server (0027, T-335). */
  lostScoringSessionId: string;
  /** A player added at the final game's scorer's table, waiting for the admin's review (S-6). */
  walkUpRosterEntryId: string;
  /** That walk-up's person. */
  walkUpPersonId: string;
  /** The team's standings row, an adjustment to it, and the player's season totals. */
  standingsRowId: string;
  standingsAdjustmentId: string;
  /** An adjustment to it in the bin (step 2.91). */
  binnedAdjustmentId: string;
  /** Two teams of the season with no games: level after every tiebreaker (S-89). */
  levelTeamIds: readonly [string, string];
  /** A coin flip ordering those two teams (S-89). */
  standingsCoinFlipId: string;
  seasonPlayerTotalsId: string;
  /** A fixtures import, applied, with what it created: the draft's one change and a score waiting for the upcoming game. */
  importId: string;
  /** A fixtures import read and ready to apply: one game between the team and its opponent. */
  readyImportId: string;
  /** A fixtures import still waiting to be read, holding the uploaded text. */
  readingImportId: string;
  /** A ready export (0036), its file holding the league's marker. */
  exportId: string;
  /** The team's logo and the league's own (0046), each file holding the league's marker. */
  teamLogoId: string;
  leagueLogoId: string;
  /** An award the league gives and two given on its first round (0055): to its person, and a kept note, both holding the league's marker. */
  awardTypeId: string;
  awardId: string;
  /** The award given to nobody matched, its kept note holding the league's marker. */
  noteAwardId: string;
  /** A sponsor of the season, on its division (0056), its name holding the league's marker. */
  sponsorId: string;
  /** The sponsor's logo (0065), its file holding the league's marker. */
  sponsorLogoId: string;
  /** The pending invitation's email as sent (0049): its job's id and the email service's id for it, holding the league's marker. */
  deliveryJobId: string;
  deliveryMessageId: string;
  /** The league's first published site release, and its site pointed at it (0020). */
  siteReleaseId: string;
  siteId: string;
};

export type TwoLeagues = {
  /** As the tables' owner (PGlite's superuser, or the owner on the door, T-685). */
  pglite: SeedSession;
  db: DatabaseHandle;
  a: LeagueRecords;
  b: LeagueRecords;
  /** An account with a role in both leagues. */
  sharedAccountId: string;
  close: () => Promise<void>;
};

/** The source key the seeded award given to the league's person is worked out from (T-921). */
export const twoLeaguesAwardKey = 'two-leagues/1/mvp';

/** The source key the seeded sponsor is worked out from (T-935). */
export const twoLeaguesSponsorKey = 'two-leagues-sponsor';

const id = async (db: Sql, text: string, params: unknown[]) =>
  (await one<{ id: string }>(db, `${text} returning id`, params)).id;

/** When each league's seeded scoring session began; its lease runs two minutes from then. */
const seededSessionSince = Date.UTC(2026, 11, 13, 18, 0, 0);

/**
 * The harness's clock (T-116 leases): fixed half a minute into the seeded sessions'
 * leases, so whether a lease has run out never depends on when the tests run.
 */
export const harnessNow = seededSessionSince + 30_000;

/** An account with its own (self) profile. */
export async function person(db: Sql, email: string, first: string, last: string) {
  const accountId = await id(db, 'insert into accounts (email, display_name) values ($1, $2)', [
    email,
    `${first} ${last}`,
  ]);
  const profileId = await profile(db, accountId, first, last, 'self');
  return { accountId, profileId };
}

export async function profile(
  db: Sql,
  accountId: string,
  first: string,
  last: string,
  relation: string,
) {
  const profileId = await id(db, 'insert into profiles (first_name, last_name) values ($1, $2)', [
    first,
    last,
  ]);
  await db.query(
    'insert into profile_access (account_id, profile_id, relation) values ($1, $2, $3)',
    [accountId, profileId, relation],
  );
  return profileId;
}

export async function seededLeague(
  pglite: SeedSession,
  m: string,
  sharedAccountId: string,
  sharedChildProfileId: string,
) {
  const owner = await person(pglite, `${unique(m)}-owner@example.test`, m, 'Owner');
  const ownerId = owner.accountId;
  const slug = unique(m);
  // The league and its default program in one transaction, as the leagues command will.
  const { leagueId, defaultProgramId } = await pglite.transaction(async (tx) => {
    const leagueId = await id(
      tx,
      `insert into leagues (slug, name, time_zone, audience, listed, owner_account_id, contact_email)
       values ($1, $2, 'America/Chicago', 'adult', true, $3, $4)`,
      [slug, `League ${m}`, ownerId, `${m}-contact@example.test`],
    );
    const defaultProgramId = await id(
      tx,
      `insert into programs (league_id, slug, name, sport_key, is_default)
       values ($1, 'main', $2, 'basketball', true)`,
      [leagueId, `Main ${m}`],
    );
    return { leagueId, defaultProgramId };
  });
  const programSlug = unique(`${m}-program`);
  const programId = await id(
    pglite,
    // Basketball, as the default program (step 2.291, T-934): a sport with no tracker takes
    // the final score only, and this program's games are scored live and as box scores.
    `insert into programs (league_id, slug, name, sport_key) values ($1, $2, $3, 'basketball')`,
    [leagueId, programSlug, `Program ${m}`],
  );
  const seasonSlug = unique(`${m}-season`);
  const seasonId = await id(
    pglite,
    // Shown to visitors, as a season that runs is (a hidden one cannot be archived, T-388).
    `insert into seasons (league_id, program_id, slug, name, status)
     values ($1, $2, $3, $4, 'active')`,
    [leagueId, programId, seasonSlug, `Season ${m}`],
  );
  const member = await person(pglite, `${unique(m)}-member@example.test`, m, 'Member');
  const formerSlug = unique(`${m}-former`);
  const rows: [string, unknown[]][] = [
    [
      `insert into league_slug_history (league_id, old_slug, expires_at)
       values ($1, $2, now() + interval '1 year')`,
      [leagueId, formerSlug],
    ],
    [
      'insert into league_features (league_id, feature_key, enabled) values ($1, $2, true)',
      [leagueId, `${m}_feature`],
    ],
    [
      `insert into role_grants (league_id, account_id, role, granted_by_account_id)
       values ($1, $2, 'editor', $3)`,
      [leagueId, sharedAccountId, ownerId],
    ],
    [
      `insert into activity_log (league_id, actor_account_id, action, summary)
       values ($1, $2, 'league.renamed', $3)`,
      [leagueId, ownerId, `Renamed ${m}`],
    ],
    [
      // The database starts a visit at its own clock (a trigger), not the harness's
      // (fixClock), and a visit lasts at most an hour from then: so the real clock here.
      `insert into support_access_log (league_id, staff_account_id, reason, ended_at)
       values ($1, $2, $3, pg_catalog.now() + interval '1 hour')`,
      [leagueId, ownerId, `Asked for help with ${m}`],
    ],
    [
      `insert into command_receipts (league_id, command_id, command, account_id, result)
       values ($1, $2, 'leagues.rename', $3, $4)`,
      [leagueId, randomUUID(), ownerId, JSON.stringify({ ok: true, marker: m })],
    ],
  ];
  for (const [text, params] of rows) await pglite.query(text, params);
  const memberGrantId = await id(
    pglite,
    // Dated before the harness's fixed clock (harnessNow): a grant ended "now" in the harness
    // must not end before it began (role_grants_revoked_after_granted). Left to the column's
    // default, it took the real time and failed once the real clock passed harnessNow.
    `insert into role_grants (league_id, account_id, role, granted_by_account_id, created_at, updated_at)
     values ($1, $2, 'editor', $3, '2026-11-01T00:00:00Z', '2026-11-01T00:00:00Z')`,
    [leagueId, member.accountId, ownerId],
  );
  const invitationToken = randomBytes(32).toString('base64url');
  const invitationEmail = `${unique(m)}-invitee@example.test`;
  const invitationId = await id(
    pglite,
    `insert into invitations (league_id, email, role, token_hash, invited_by_account_id, expires_at)
     values ($1, $2, 'scheduler', $3, $4, now() + interval '7 days')`,
    [
      leagueId,
      invitationEmail,
      createHash('sha256').update(invitationToken).digest('hex'),
      ownerId,
    ],
  );
  // The season's structure: a division with a sub-division, a venue with a court,
  // and a setting value at each level.
  const divisionId = await id(
    pglite,
    'insert into divisions (league_id, season_id, name, color) values ($1, $2, $3, $4)',
    [leagueId, seasonId, `Division ${m}`, '#c8a84b'],
  );
  const subDivisionId = await id(
    pglite,
    `insert into divisions (league_id, season_id, parent_division_id, name)
     values ($1, $2, $3, $4)`,
    [leagueId, seasonId, divisionId, `Sub-division ${m}`],
  );
  const venueId = await id(
    pglite,
    'insert into venues (league_id, name, address) values ($1, $2, $3)',
    [leagueId, `Venue ${m}`, `1 ${m} Street`],
  );
  const courtId = await id(
    pglite,
    'insert into courts (league_id, venue_id, name) values ($1, $2, $3)',
    [leagueId, venueId, `Court ${m}`],
  );
  const emptyVenueId = await id(
    pglite,
    'insert into venues (league_id, name, address) values ($1, $2, $3)',
    [leagueId, `Empty venue ${m}`, `2 ${m} Street`],
  );
  for (const [level, programPlace, seasonPlace] of [
    ['league', null, null],
    ['program', programId, null],
    ['season', null, seasonId],
  ] as const) {
    await pglite.query(
      `insert into setting_values (league_id, level, program_id, season_id, key, value)
       values ($1, $2, $3, $4, 'members.startPage', $5)`,
      [leagueId, level, programPlace, seasonPlace, JSON.stringify({ version: 1, value: m })],
    );
  }
  // A school with its place (step 2.353, S-415), the team in it: a made-up ZIP and point.
  const clubId = await id(
    pglite,
    `insert into clubs (league_id, slug, name, place_text, place_lat, place_lon)
     values ($1, $2, $3, '76501', 31.129, -96.6831)`,
    [leagueId, unique(`${m}-school`), `School ${m}`],
  );
  // A team in the division with a player on its roster, the member as its coach and
  // an invitation to captain it. The shared account's child is a person in both
  // leagues, each league's own record of them (R-3).
  const teamSlug = unique(`${m}-team`);
  const teamId = await id(
    pglite,
    `insert into teams (league_id, season_id, division_id, slug, name, color, stats_visibility, club_id)
     values ($1, $2, $3, $4, $5, '#1a2b3c', 'staff', $6)`,
    [leagueId, seasonId, divisionId, teamSlug, `Team ${m}`, clubId],
  );
  const personId = await id(
    pglite,
    `insert into people (league_id, first_name, last_name, public_name, contact_email, birth_date, is_minor)
     values ($1, $2, 'Player', $3, $4, '2011-04-05', true)`,
    [leagueId, m, `Number ${m}`, `${unique(m)}-parent@example.test`],
  );
  const rosterEntryId = await id(
    pglite,
    `insert into roster_entries (league_id, team_id, person_id, jersey_number, role, joined_on)
     values ($1, $2, $3, '23', 'captain', '2026-11-01')`,
    [leagueId, teamId, personId],
  );
  const childPersonId = await id(
    pglite,
    `insert into people (league_id, profile_id, first_name, last_name) values ($1, $2, $3, 'Child')`,
    [leagueId, sharedChildProfileId, m],
  );
  const formerRosterEntryId = await id(
    pglite,
    `insert into roster_entries (league_id, team_id, person_id, jersey_number, left_on)
     values ($1, $2, $3, '23', '2026-11-30')`,
    [leagueId, teamId, childPersonId],
  );
  await pglite.query(
    `insert into role_grants (league_id, account_id, role, scope_type, scope_id, granted_by_account_id)
     values ($1, $2, 'coach', 'team', $3, $4)`,
    [leagueId, member.accountId, teamId, ownerId],
  );
  await pglite.query(
    `insert into invitations
       (league_id, email, role, scope_type, scope_id, token_hash, invited_by_account_id, expires_at)
     values ($1, $2, 'captain', 'team', $3, $4, $5, now() + interval '7 days')`,
    [
      leagueId,
      `${unique(m)}-captain@example.test`,
      teamId,
      createHash('sha256').update(randomBytes(32)).digest('hex'),
      ownerId,
    ],
  );
  // The season's schedule: its regular-season stage, a round, a second team, one
  // published revision with a draft on top of it, a game decided and then corrected
  // (with its correction), a game still to play with the member assigned to score it.
  const stageId = await id(
    pglite,
    'insert into stages (league_id, season_id, name) values ($1, $2, $3)',
    [leagueId, seasonId, `Regular season ${m}`],
  );
  const roundId = await id(
    pglite,
    `insert into rounds (league_id, season_id, number, label, date)
     values ($1, $2, 1, $3, '2026-12-06')`,
    [leagueId, seasonId, `Week 1 ${m}`],
  );
  const emptyRoundId = await id(
    pglite,
    `insert into rounds (league_id, season_id, number, label, date)
     values ($1, $2, 2, $3, '2026-12-13')`,
    [leagueId, seasonId, `Week 2 ${m}`],
  );
  const opponentId = await id(
    pglite,
    `insert into teams (league_id, season_id, division_id, slug, name, stats_visibility)
     values ($1, $2, $3, $4, $5, 'everyone')`,
    [leagueId, seasonId, divisionId, unique(`${m}-opponent`), `Opponent ${m}`],
  );
  const scheduleRevisionId = await id(
    pglite,
    `insert into schedule_revisions (league_id, season_id, number, published_by_account_id, summary)
     values ($1, $2, 1, $3, '{"version": 1, "gamesAdded": 2}')`,
    [leagueId, seasonId, ownerId],
  );
  const scheduleDraftId = await id(
    pglite,
    `insert into schedule_drafts (league_id, season_id, based_on_revision, changes)
     values ($1, $2, 1, $3)`,
    [
      leagueId,
      seasonId,
      JSON.stringify({
        version: 1,
        changes: [{ kind: 'rename-round', roundId, label: `Week 1 ${m}` }],
      }),
    ],
  );
  const gameId = await id(
    pglite,
    `insert into games (league_id, season_id, stage_id, division_id, round_id, game_number,
       home_team_id, away_team_id, starts_at, venue_id, court_id, status, capture_mode,
       home_score, away_score, format, finalized_at, external_ref)
     values ($1, $2, $3, $4, $5, 1, $6, $7, '2026-12-06T18:00:00Z', $8, $9, 'final', 'live',
       52, 48, '{"version": 1, "periods": 2}', '2026-12-06T19:30:00Z', $10)`,
    [
      leagueId,
      seasonId,
      stageId,
      divisionId,
      roundId,
      teamId,
      opponentId,
      venueId,
      courtId,
      `${m}-fixture-1`,
    ],
  );
  await pglite.query(
    `insert into game_corrections (league_id, game_id, account_id, reason, before, after)
     values ($1, $2, $3, $4, '{"version": 1, "homeScore": 50}', '{"version": 1, "homeScore": 52}')`,
    [leagueId, gameId, ownerId, `A basket for ${m} was missed`],
  );
  const upcomingGameId = await id(
    pglite,
    `insert into games (league_id, season_id, stage_id, round_id, game_number, home_team_id,
       away_team_id, starts_at, venue_id, capture_mode)
     values ($1, $2, $3, $4, 2, $5, $6, '2026-12-13T18:00:00Z', $7, 'final')`,
    [leagueId, seasonId, stageId, roundId, opponentId, teamId, venueId],
  );
  // A round whose one game a publication removed: in the bin, never played (S-60).
  const binnedRoundId = await id(
    pglite,
    `insert into rounds (league_id, season_id, number, label, date)
     values ($1, $2, 3, $3, '2026-12-20')`,
    [leagueId, seasonId, `Week 3 ${m}`],
  );
  const binnedGameId = await id(
    pglite,
    `insert into games (league_id, season_id, stage_id, round_id, game_number, home_team_id,
       away_team_id, starts_at, venue_id, capture_mode, deleted_at)
     values ($1, $2, $3, $4, 3, $5, $6, '2026-12-20T18:00:00Z', $7, 'final',
       '2026-12-01T00:00:00Z')`,
    [leagueId, seasonId, stageId, binnedRoundId, teamId, opponentId, venueId],
  );
  const gameAssignmentId = await id(
    pglite,
    'insert into game_assignments (league_id, game_id, account_id) values ($1, $2, $3)',
    [leagueId, upcomingGameId, member.accountId],
  );
  // The live game: the final game's events (a basket, then the end), the engine's
  // state they give and the player's line; a session scoring the upcoming game; a
  // walk-up player added at the final game's table.
  const gameEventIds: string[] = [];
  const gameCommandIds: string[] = [];
  let trackedState = basketball.newGame();
  const taps: readonly basketball.Command[] = [
    { type: 'score', side: 'home', playerId: personId, points: 2 },
    // A turnover charged to the away team itself (step 2.196): a season's team totals
    // count it, so each league has one the other must never reach.
    { type: 'team-turnover', side: 'away' },
    { type: 'end' },
  ];
  for (const [i, command] of taps.entries()) {
    const commandId = randomUUID();
    gameCommandIds.push(commandId);
    const at = Date.UTC(2026, 11, 6, 18, 5, 0);
    trackedState = basketball.apply(trackedState, command, { id: commandId, now: at });
    const { type, ...payload } = command;
    gameEventIds.push(
      await id(
        pglite,
        `insert into game_events (league_id, game_id, seq, command_id, type, payload, tapped_at, account_id)
         values ($1, $2, $3, $4, $5, $6, '2026-12-06T18:05:00Z', $7)`,
        [leagueId, gameId, i + 1, commandId, type, JSON.stringify(payload), member.accountId],
      ),
    );
  }
  const gameStateId = await id(
    pglite,
    'insert into game_states (league_id, game_id, seq, state) values ($1, $2, $3, $4)',
    [leagueId, gameId, taps.length, JSON.stringify(trackedState)],
  );
  const playerGameStatsId = await id(
    pglite,
    `insert into player_game_stats
       (league_id, game_id, team_id, person_id, jersey_number, played, seconds_played, stats)
     values ($1, $2, $3, $4, '23', true, 1200, '{"points": 2, "fg2": 1}')`,
    [leagueId, gameId, teamId, personId],
  );
  // Begun and held at set moments, so a takeover can name it and, by the harness's
  // fixed clock (harnessNow), its lease has not run out, whatever the time of day.
  const scoringSessionSince = seededSessionSince;
  const scoringSessionId = await id(
    pglite,
    `insert into scoring_sessions (league_id, game_id, account_id, device_id, created_at, held_until)
     values ($1, $2, $3, $4, $5, $6)`,
    [
      leagueId,
      upcomingGameId,
      member.accountId,
      `${m}-tablet`,
      new Date(scoringSessionSince).toISOString(),
      new Date(scoringSessionSince + 120_000).toISOString(),
    ],
  );
  const lostScoringSessionId = await id(
    pglite,
    `insert into scoring_sessions (league_id, game_id, account_id, device_id, created_at, held_until, heard_seq, lost_at)
     values ($1, $2, $3, $4, $5, $6, 2, $6)`,
    [
      leagueId,
      upcomingGameId,
      member.accountId,
      `${m}-old-tablet`,
      new Date(scoringSessionSince - 600_000).toISOString(),
      new Date(scoringSessionSince - 480_000).toISOString(),
    ],
  );
  const walkUpPersonId = await id(
    pglite,
    `insert into people (league_id, first_name, last_name) values ($1, $2, 'Walk-up')`,
    [leagueId, m],
  );
  const walkUpRosterEntryId = await id(
    pglite,
    `insert into roster_entries (league_id, team_id, person_id, jersey_number, added_at_game_id, needs_review)
     values ($1, $2, $3, '7', $4, true)`,
    [leagueId, teamId, walkUpPersonId, gameId],
  );
  // The calculated tables: the team's standings row with an adjustment, and the
  // player's season totals.
  const standingsRowId = await id(
    pglite,
    `insert into standings_rows (league_id, season_id, division_id, team_id, rank, seed,
       games_played, wins, points_for, points_against, streak_result, streak_length)
     values ($1, $2, $3, $4, 1, 1, 1, 1, 52, 48, 'won', 1)`,
    [leagueId, seasonId, divisionId, teamId],
  );
  const standingsAdjustmentId = await id(
    pglite,
    `insert into standings_adjustments (league_id, season_id, team_id, points, reason, account_id)
     values ($1, $2, $3, -1, $4, $5)`,
    [leagueId, seasonId, teamId, `Late roster for ${m}`, ownerId],
  );
  const binnedAdjustmentId = await id(
    pglite,
    `insert into standings_adjustments (league_id, season_id, team_id, wins, reason, account_id,
       deleted_at)
     values ($1, $2, $3, 1, $4, $5, now())`,
    [leagueId, seasonId, teamId, `Won by ruling for ${m}`, ownerId],
  );
  const levelTeam = (n: number) =>
    id(
      pglite,
      `insert into teams (league_id, season_id, division_id, slug, name, stats_visibility)
       values ($1, $2, $3, $4, $5, 'everyone')`,
      [leagueId, seasonId, divisionId, unique(`${m}-level-${n}`), `Level ${n} ${m}`],
    );
  const levelTeamIds = [await levelTeam(1), await levelTeam(2)] as const;
  const standingsCoinFlipId = await id(
    pglite,
    `insert into standings_coin_flips (league_id, season_id, team_ids, method, note, account_id)
     values ($1, $2, array[$3::uuid, $4::uuid], 'by-hand', $5, $6)`,
    [leagueId, seasonId, levelTeamIds[0], levelTeamIds[1], `Flipped for ${m}`, ownerId],
  );
  const seasonPlayerTotalsId = await id(
    pglite,
    `insert into season_player_totals (league_id, season_id, person_id, games_played,
       seconds_played, seconds_games, stats)
     values ($1, $2, $3, 1, 1200, 1, $4)`,
    [
      leagueId,
      seasonId,
      personId,
      JSON.stringify({ version: 1, stats: { points: { total: 2, gamesRecorded: 1 } } }),
    ],
  );
  const importId = await id(
    pglite,
    `insert into imports (league_id, season_id, kind, status, account_id, file_name, report,
       created, applied_at)
     values ($1, $2, 'fixtures', 'applied', $3, $4, $5, $6, now())`,
    [
      leagueId,
      seasonId,
      ownerId,
      `${m}-fixtures.csv`,
      JSON.stringify(readyReport(teamId, opponentId, venueId)),
      JSON.stringify({
        version: 1,
        draftId: scheduleDraftId,
        draftStarted: false,
        changesBefore: 1,
        changesAdded: 0,
        draftVersion: 1,
        gameIds: [],
        scores: [{ gameId: upcomingGameId, home: 50, away: 40, recorded: false }],
      }),
    ],
  );
  const readyImportId = await id(
    pglite,
    `insert into imports (league_id, season_id, kind, status, account_id, file_name, report)
     values ($1, $2, 'fixtures', 'ready', $3, $4, $5)`,
    [
      leagueId,
      seasonId,
      ownerId,
      `${m}-ready.csv`,
      JSON.stringify(readyReport(teamId, opponentId, venueId)),
    ],
  );
  const readingImportId = await id(
    pglite,
    `insert into imports (league_id, season_id, kind, status, account_id, file_name, report)
     values ($1, $2, 'fixtures', 'reading', $3, $4, $5)`,
    [
      leagueId,
      seasonId,
      ownerId,
      `${m}-reading.csv`,
      JSON.stringify({ version: 1, upload: 'Date,Home,Away' }),
    ],
  );
  const exportId = await id(
    pglite,
    `insert into exports (league_id, account_id, request_key, status, file_name, file,
       ready_at, expires_at)
     values ($1, $2, $3, 'ready', $4, convert_to($3, 'UTF8'), now(), now() + interval '24 hours')`,
    [leagueId, ownerId, `${m}-export`, `${m}-export.zip`],
  );
  // And one whose 24 hours ended an hour ago by the database's clock, so the expiry's read
  // (never ahead of that clock, 2.91 review L5) has the league's marker to leak.
  await pglite.query(
    `insert into exports (league_id, account_id, request_key, status, file_name, file,
       ready_at, expires_at)
     values ($1, $2, $3, 'ready', $4, convert_to($3, 'UTF8'), now() - interval '25 hours',
       now() - interval '1 hour')`,
    [leagueId, ownerId, `${m}-export-old`, `${m}-export-old.zip`],
  );
  // Its logos (0046): the team's and the league's, each a PNG signature followed by the
  // league's marker, so a read that met the other league's file would carry its marker.
  const logoPng = `decode('89504e470d0a1a0a', 'hex') || convert_to(rpad($3, 48, '.'), 'UTF8')`;
  const teamLogoId = await id(
    pglite,
    `insert into logos (league_id, team_id, png, width, height)
     values ($1, $2, ${logoPng}, 64, 64)`,
    [leagueId, teamId, `${m}-team-logo`],
  );
  const leagueLogoId = await id(
    pglite,
    `insert into logos (league_id, team_id, png, width, height)
     values ($1, $2, ${logoPng}, 32, 32)`,
    [leagueId, null, `${m}-league-logo`],
  );
  // Its awards (0055): one award type named with the league's marker, given on the first
  // round to its person and, as a kept note holding the marker, to nobody matched.
  // Their ids are worked out from the league as a transfer's are (T-921).
  const awardTypeId = await id(
    pglite,
    'insert into award_types (id, league_id, name, source_key) values ($1, $2, $3, $4)',
    [await sourceTransferId(leagueId, 'award-type', 'mvp'), leagueId, `${m}-award`, 'mvp'],
  );
  const awardId = await id(
    pglite,
    `insert into awards (id, league_id, season_id, round_id, award_type_id, person_id)
     values ($1, $2, $3, $4, $5, $6)`,
    [
      await sourceTransferId(leagueId, 'award', twoLeaguesAwardKey),
      leagueId,
      seasonId,
      roundId,
      awardTypeId,
      personId,
    ],
  );
  const noteAwardId = randomUUID();
  await id(
    pglite,
    `insert into awards (id, league_id, season_id, round_id, award_type_id, note, sort_order)
     values ($6, $1, $2, $3, $4, $5, 1)`,
    [leagueId, seasonId, roundId, awardTypeId, `${m}-award-note`, noteAwardId],
  );
  // Its sponsor (0056): of the season, on its division, named with the league's marker.
  const sponsorId = await id(
    pglite,
    `insert into sponsors (id, league_id, season_id, division_id, tier, name, link, source_key)
     values ($1, $2, $3, $4, 'Title sponsor', $5, $6, $7)`,
    [
      await sourceTransferId(leagueId, 'sponsor', twoLeaguesSponsorKey),
      leagueId,
      seasonId,
      divisionId,
      `${m}-sponsor`,
      `https://example.invalid/${m}`,
      twoLeaguesSponsorKey,
    ],
  );
  // Its sponsor's logo (0065), as the team's.
  const sponsorLogoId = await id(
    pglite,
    `insert into logos (league_id, sponsor_id, png, width, height)
     values ($1, $2, ${logoPng}, 16, 16)`,
    [leagueId, sponsorId, `${m}-sponsor-logo`],
  );
  // A form's one-time answer (0066): a notice left for its owner, as the web app keeps it.
  await pglite.query(
    `insert into form_answers (league_id, kind, holder, body, expires_at)
     values ($1, 'notice', $2, $3::jsonb, now() + interval '1 minute')`,
    [
      leagueId,
      'seed-notice-holder',
      JSON.stringify({ version: 1, value: { screen: 'teams', thing: teamId, said: 'saved' } }),
    ],
  );
  // And a doubled post's kept answer (0066), under a claim the isolation cases name.
  await pglite.query(
    `insert into form_answers (league_id, kind, holder, claim, body, expires_at)
     values ($1, 'request', 'seed-request', '01900000-0000-4000-8000-000000000251',
       '{"version": 1, "value": {"said": "saved"}}'::jsonb, now() + interval '10 minutes')`,
    [leagueId],
  );
  // And a notice past its time, which the next save in the league removes (0066).
  await pglite.query(
    `insert into form_answers (league_id, kind, holder, body, expires_at)
     values ($1, 'notice', 'seed-expired', '{"version": 1, "value": {"said": "old"}}'::jsonb,
       now() - interval '1 minute')`,
    [leagueId],
  );
  // Its season's bracket (0063): one slot, its team against the first seed, on its game.
  await pglite.query(
    `insert into bracket_slots (league_id, season_id, round, position, home_kind, home_team_id,
       away_kind, away_seed, game_id)
     values ($1, $2, 1, 1, 'team', $3, 'seed', 1, $4)`,
    [leagueId, seasonId, teamId, gameId],
  );
  // Its game's plays from the old site (0057): one play naming its person, marked.
  await pglite.query(
    `insert into old_site_plays (league_id, game_id, plays) values ($1, $2, $3::jsonb)`,
    [
      leagueId,
      gameId,
      JSON.stringify([
        { type: 'score', side: 'home', playerId: personId, points: 2, id: `${m}-play`, period: 1 },
      ]),
    ],
  );
  // Its invitation's email as sent (0049): one delivery row, its address kept as a key
  // only, the email service's id for it holding the league's marker.
  const deliveryJobId = randomUUID();
  const deliveryMessageId = `${m}-message`;
  await id(
    pglite,
    `insert into email_deliveries (league_id, job_id, kind, invitation_id, address_key, service_message_id)
     values ($1, $2, 'invitation', $3, $4, $5)`,
    [
      leagueId,
      deliveryJobId,
      invitationId,
      createHash('sha256').update(invitationEmail).digest('hex'),
      deliveryMessageId,
    ],
  );
  // The captain's invitation's email bounced (N-10): the Admins page's "could not be
  // delivered".
  await id(
    pglite,
    `insert into email_deliveries (league_id, job_id, kind, invitation_id, address_key, service_message_id, status)
     select $1, $2, 'invitation', id, $3, $4, 'bounced' from invitations
     where league_id = $1 and role = 'captain'`,
    [
      leagueId,
      randomUUID(),
      createHash('sha256').update(`${m}-captain`).digest('hex'),
      `${m}-bounced`,
    ],
  );
  // Its published design and its site (0020). The design is a starting design's with
  // the league's marker in a value of its own, so a read that met the other league's
  // release would carry its marker; each league's release is number 1.
  const design = JSON.stringify({ version: 1, base: 'light', mark: m });
  const siteReleaseId = await id(
    pglite,
    `insert into site_releases (league_id, number, starting_design, design, published_by_account_id)
     values ($1, 1, 'crest', $2::jsonb, $3)`,
    [leagueId, design, ownerId],
  );
  const siteId = await id(
    pglite,
    `insert into sites (league_id, starting_design, design_draft, published_release_id)
     values ($1, 'crest', $2::jsonb, $3)`,
    [leagueId, design, siteReleaseId],
  );
  // A job a worker holds. It carries ids only (T-131), so no marker: its ids are the league's.
  const jobLeaseToken = randomUUID();
  const jobId = await id(
    pglite,
    `insert into jobs (league_id, type, ids, dedupe_key, state, attempts, lease_token, lease_expires_at)
     values ($1, 'notify.event', $2, $3, 'running', 1, $4, now() + interval '1 hour')`,
    [leagueId, JSON.stringify({ seasonId }), seasonId, jobLeaseToken],
  );
  return {
    leagueId,
    ownerId,
    defaultProgramId,
    marker: m,
    slug,
    programId,
    programSlug,
    seasonId,
    seasonSlug,
    memberId: member.accountId,
    memberProfileId: member.profileId,
    formerSlug,
    memberGrantId,
    invitationId,
    invitationEmail,
    invitationToken,
    jobId,
    jobLeaseToken,
    divisionId,
    subDivisionId,
    venueId,
    courtId,
    emptyVenueId,
    teamId,
    teamSlug,
    clubId,
    personId,
    formerPlayerId: childPersonId,
    formerRosterEntryId,
    rosterEntryId,
    stageId,
    roundId,
    emptyRoundId,
    binnedRoundId,
    binnedGameId,
    opponentId,
    scheduleRevisionId,
    scheduleDraftId,
    gameId,
    upcomingGameId,
    gameAssignmentId,
    gameEventIds,
    gameCommandIds,
    gameStateId,
    playerGameStatsId,
    scoringSessionId,
    scoringSessionSince,
    lostScoringSessionId,
    walkUpRosterEntryId,
    walkUpPersonId,
    standingsRowId,
    standingsAdjustmentId,
    binnedAdjustmentId,
    levelTeamIds,
    standingsCoinFlipId,
    seasonPlayerTotalsId,
    importId,
    readyImportId,
    readingImportId,
    exportId,
    teamLogoId,
    leagueLogoId,
    awardTypeId,
    awardId,
    noteAwardId,
    sponsorId,
    sponsorLogoId,
    deliveryJobId,
    deliveryMessageId,
    siteReleaseId,
    siteId,
  };
}

/** The report of a read fixtures file with one game and one problem, in the shape core reads. */
function readyReport(homeTeamId: string, awayTeamId: string, venueId: string) {
  return {
    version: 1,
    fileProblem: null,
    fixtures: [
      {
        rowNumber: 2,
        date: '2027-01-09',
        time: '19:00',
        homeTeamId,
        awayTeamId,
        venueId,
        court: null,
        round: null,
        gameNumber: null,
        outsideReference: null,
        finalScore: null,
      },
    ],
    problems: [{ rowNumber: 3, message: 'Row 3: the date is empty.' }],
    omittedProblems: 0,
    problemsNote: null,
    warnings: [],
    rowsRead: 2,
    columnsFound: ['date', 'home team', 'away team'],
  };
}
