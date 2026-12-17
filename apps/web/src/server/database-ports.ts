// The web app's ports on a database (step 2.93, record 055): what every request
// needs, read from the database through packages/database. startup.ts makes them,
// on the made-up database in local work (LOCAL_DATA=made-up-database) and, once
// every area has moved, on PostgreSQL in staging and production.
//
// Moved so far: finding a league by its short name or id, who the signed-in person
// is (identify, below), what they hold in a league (accessOf) and the leagues they
// belong to (leaguesOfAccount, step 2.127); and, in part 2, the public schedule
// (database-public-schedule.ts) and the standings with the seasons a visitor may pick
// (database-public-stats.ts) and the members' start page the league home reads first
// (database-public-teams.ts); in part 3 (record 070) the statistics, a team's roster, a
// member's teams and each league's name (database-league-sites.ts); in part 4 League
// settings and Season settings (database-admin-settings.ts) and Admin → Schedule, the
// grid with its drafts, rounds and publishing and its list of seasons
// (database-schedule-admin.ts); in part 6 (record 076) Admin → Games and "My games to
// score" (database-games.ts) and the tracker with its game page and snapshot
// (database-tracker.ts); in part 5 Admin → Teams, its teams, rosters and the league list
// of people (database-admin-teams.ts). Every other area
// still runs on the stand-in only: here each one refuses with NotOnTheDatabaseYet
// the first time it is used, so its page shows the error page rather than made-up
// data that is not in the database. Each moves in a part of its own.
//
// packages/database is handed in, not imported: Node.js loads it when the app starts
// (container.ts), so Next.js never bundles it.
import { emailCallbacks } from '@srleagues/providers';
import { emailStatusHandler } from './email-status.ts';
import {
  fail,
  isLeagueIdFormat,
  ok,
  readSiteFacts,
  type AccessTx,
  type NameSearchTx,
  type OwnershipTx,
  type ExportCommandsTx,
  type RestoreGameTx,
  type CommandDeps,
  type Result,
  recordEmailOutcome,
} from '@srleagues/core';
import type * as DatabaseModule from '@srleagues/database';
import type { DatabaseHandle } from '@srleagues/database';
import type { BotCheck, LivePublisher, SignInService } from '@srleagues/providers';
import { randomUUID } from 'node:crypto';
import { accessOfVia } from './access-of.ts';
import { sportsSeenBy } from './sports-seen-by.ts';
import type { OwnershipPorts } from './admin-access.ts';
import { peopleDepsOf } from './admin-people.ts';
import type { AccountRefusal } from './context.ts';
import { databaseAdminAccess, type AdminAccessQueries } from './database-admin-access.ts';
import { databaseAdminSettings, type AdminSettingsQueries } from './database-admin-settings.ts';
import { databaseAdminTeams, type AdminTeamsQueries } from './database-admin-teams.ts';
import { databaseFixtureImport, type FixtureImportQueries } from './database-fixture-import.ts';
import { coreEventHandlers } from './database-event-handlers.ts';
import {
  databaseGames,
  databaseGamesDeps,
  databaseScorekeepersDeps,
  databaseStandingsDeps,
  type GamesQueries,
} from './database-games.ts';
import {
  databaseLeagueSites,
  type DesignReport,
  type LeagueSitesQueries,
} from './database-league-sites.ts';
import { databasePublicSchedule, type PublicScheduleQueries } from './database-public-schedule.ts';
import { databasePublicStats, type PublicStatsQueries } from './database-public-stats.ts';
import { databaseLogos, type LogosQueries } from './database-logos.ts';
import { databaseAwards, type AwardsQueries } from './database-awards.ts';
import { databaseFormAnswers, type FormAnswerQueries } from './database-form-answers.ts';
import { shareFormAnswers } from './form-answer-store.ts';
import { databaseSponsors, type SponsorsQueries } from './database-sponsors.ts';
import { databasePublicTeams, type PublicTeamsQueries } from './database-public-teams.ts';
import { databaseScheduleAdmin, type ScheduleAdminQueries } from './database-schedule-admin.ts';
import type { ScheduleAdminPorts } from './schedule-admin.ts';
import { databaseTracker, type TrackerQueries } from './database-tracker.ts';
import { createPlayPublisher } from './publish-plays.ts';
import type { LocalTools } from './local-tools.ts';
import type { SendQueuedInvitations } from './made-up-invitation-mail.ts';
import type { WebPorts } from './ports.ts';
import { sharedRenewal } from './sign-in/renew-session.ts';
import type { SignInMail } from './sign-in/sign-in-mail.ts';
import { answersOnlyHere } from './this-computer.ts';

export { NotOnTheDatabaseYet } from './not-on-the-database-yet.ts';

/** What these ports use of packages/database. */
export type DatabaseQueries = FormAnswerQueries &
  Pick<
    typeof DatabaseModule,
    | 'withTransaction'
    | 'commandTransaction'
    | 'emailDeliveriesStore'
    | 'exportsStore'
    | 'findLogoFile'
    | 'listLogos'
    | 'findLeagueByShortName'
    | 'heldDeletedLeague'
    | 'findCurrentLeague'
    | 'databaseAnswers'
    | 'workerHealthFigures'
    | 'findAccountOfSignIn'
    | 'createOwnProfile'
    | 'readOwnName'
    | 'renameOwnProfile'
    | 'emailFreeForOwnAccount'
    | 'ownAccountStore'
    | 'changeOwnEmail'
    | 'accountForSignIn'
    | 'isSignInLinkConflict'
    | 'isSignInAccountDeleted'
    | 'isSignInRefusal'
    | 'listMyLeagues'
    | 'listPrograms'
    | 'listProgramsSeenByAccount'
    | 'accessStore'
    | 'ownershipStore'
    | 'onceMoreOnDeadlock'
    | 'activityLogStore'
    | 'jobsStore'
    | 'binStore'
    | 'nameSearchStore'
  > &
  AdminAccessQueries &
  AdminSettingsQueries &
  AdminTeamsQueries &
  FixtureImportQueries &
  LogosQueries &
  AwardsQueries &
  SponsorsQueries &
  GamesQueries &
  PublicScheduleQueries &
  PublicStatsQueries &
  PublicTeamsQueries &
  LeagueSitesQueries &
  ScheduleAdminQueries &
  TrackerQueries;

export type DatabasePortsOptions = {
  readonly database: DatabaseQueries;
  readonly db: DatabaseHandle;
  /** The sign-in service: its `accountId` is the service's own user id (record 052). */
  readonly signIn: SignInService;
  /**
   * Whether signing in is open (step 2.212, sign-in-gate.ts): while it is not, every
   * session is answered `sign-in-unavailable` and nobody is signed in. Left out, it is.
   */
  readonly signInOpen?: () => boolean;
  readonly signInMail: SignInMail;
  /** The bot check in front of sign-in and sign-up (record 081). */
  readonly botCheck: BotCheck;
  /** Where the access module's T-196 lines go. */
  readonly log: CommandDeps<AccessTx>['log'];
  /**
   * Where a sign-in that needs putting right by hand is reported: a fixed message and
   * the sign-in user's id, never an address or a token (T-86).
   */
  readonly warn: (message: string, fields: { readonly signInUserId: string }) => void;
  /**
   * Where a league's published design that cannot be drawn is reported: a fixed message,
   * the league's id and the release's number only (record 073).
   */
  readonly reportDesign?: DesignReport;
  readonly now?: () => Date;
  /**
   * Whether this is the test copy (APP_ENV staging, step 2.205): given true by startup.ts
   * there only. Absent, false: production, and the made-up database of local work and tests.
   */
  readonly testCopy?: boolean;
  /** Where a sign-in form's post is sent on to besides our own address (WebPorts). */
  readonly formTargets?: readonly string[];
  /**
   * The real service's live updates (step 2.124, T-991): given by startup.ts only where its
   * public key is set. Saved plays are then published there (T-117), and pages listen there
   * (WebPorts' liveListening). Absent: nothing is published, and pages ask again every 5 s.
   */
  readonly liveService?: {
    readonly url: string;
    readonly publishableKey: string;
    readonly publisher: LivePublisher;
    /** Where a message that did not go out is reported: its reason only. */
    readonly warn: (message: string, fields: { readonly reason: string }) => void;
  };
  /**
   * The kept emails and "be this made-up person" (step 2.96): given only on the made-up
   * database (startup.ts), with the site's address (PUBLIC_BASE_URL). Ports that carry them
   * answer only requests made on this computer (answersOnlyHere, as the stand-in's do), so
   * no other computer on the network can read a code or press "Be …". A real database has
   * none, so both pages answer "not found" and its ports answer every request.
   */
  readonly localTools?: {
    readonly tools: LocalTools;
    readonly publicBaseUrl: string;
  } | null;
  /**
   * The worker's turn for invitation emails (step 2.97, made-up-invitation-mail.ts): given
   * only on the made-up database, whose jobs no worker can reach. Left out, the worker
   * sends them.
   */
  readonly sendQueuedInvitations?: SendQueuedInvitations | null;
  /**
   * The worker's turn for a generated schedule (step 2.360, made-up-generation.ts): given
   * only on the made-up database. Left out, the worker generates it.
   */
  readonly generateQueued?: ScheduleAdminPorts['generateQueued'];
  /**
   * The worker's turn for exports (step 2.132, made-up-export-build.ts): given only on the
   * made-up database. Left out, the worker builds them.
   */
  readonly buildQueuedExports?: ((leagueId: string, exportId: string) => Promise<void>) | null;
  /**
   * The worker's turn for an uploaded import (step 2.75 fix 2, made-up-import-read.ts):
   * given only on the made-up database. Left out, the worker reads it.
   */
  readonly readQueuedImports?: ((leagueId: string, importId: string) => Promise<void>) | null;
  /** The email service's signing secret for its callbacks (step 2.137); left out, none are taken. */
  readonly emailCallbackSecret?: string | null;
};

/** How often one sign-in user's account problem is logged again: once an hour (T-86). */
const warnEveryMs = 60 * 60 * 1000;
/** The most users remembered as logged; past it, the memory starts again. */
const mostWarned = 10_000;

const linkConflict =
  'A sign-in user cannot be linked: the account for its address belongs to another sign-in user. Put it right by hand (records 052 and 055).';
const addressRefused =
  'A sign-in user cannot be linked or given an account: the database refuses its address (records 052 and 055).';
const unseenCharacter =
  'A sign-in user cannot be linked or given an account: its address holds a space, a control or an unseen character (record 055, T-987).';

/**
 * What an address may never hold to be linked or given an account (T-987): a space or
 * separator, a control character, or one that is not seen (format, private use, not
 * assigned) or one Unicode says may be shown as nothing at all (a combining grapheme
 * joiner, a variation selector, a Hangul filler), as before for plain ASCII; any other
 * character is allowed (step 2.218).
 */
const unseen = /[\p{C}\p{Z}\p{Default_Ignorable_Code_Point}]/u;

/** Lower-cases A to Z only, so no other character is folded into ASCII. */
const asciiLowerCase = (text: string) =>
  text.replace(/[A-Z]/g, (letter) => String.fromCharCode(letter.charCodeAt(0) + 32));

export function databasePorts(options: DatabasePortsOptions): WebPorts {
  const { database, db, signIn } = options;
  const now = options.now ?? (() => new Date());
  const deps: CommandDeps<AccessTx> = {
    transaction: database.commandTransaction(db, (scope) => ({
      jobs: database.jobsStore(scope),
      activity: database.activityLogStore(scope),
      access: database.accessStore(scope),
      standings: database.standingsStore(scope),
      games: database.gamesStore(scope),
    })),
    // Core's handlers, from the one place every database port takes them.
    events: coreEventHandlers<AccessTx>(),
    log: options.log,
    now: () => performance.now(),
  };
  // Handing the league over and leaving it (step 2.133 part 3): the same stores and the
  // league row's owner and offer.
  // A deadlock the database broke is run once more (T-720).
  const ownershipDeps: OwnershipPorts = {
    onceMoreOnDeadlock: database.onceMoreOnDeadlock,
    transaction: database.commandTransaction(db, (scope) => ({
      jobs: database.jobsStore(scope),
      activity: database.activityLogStore(scope),
      access: database.accessStore(scope),
      ownership: database.ownershipStore(scope),
      standings: database.standingsStore(scope),
      games: database.gamesStore(scope),
    })),
    events: coreEventHandlers<OwnershipTx>(),
    log: options.log,
    now: () => performance.now(),
  };

  // Which of our accounts the service's user is (record 052, T-256). The service has
  // already proved this session, and a session is only ever made after it proved the
  // mailbox (a right code, Google, or a right password), so the first time a user is
  // seen, accountForSignIn may link or make their account, provided the service also
  // says the address is confirmed (record 055). This is its only call: the email is
  // the one the service holds for the session, never one from the request.
  // When that address's account is linked to another sign-in user (put right by hand,
  // record 052), the answer is a refusal, never another person's account; so is any
  // other refusal of the database for linking or making the account (an address on
  // .invalid, one the accounts' email format refuses), and an address holding a space,
  // a control or an unseen character (below). Each is logged with the sign-in user's id only, once an hour
  // per user (T-86), for whoever puts it right, and the person is told so plainly on
  // the account page, where they can still sign out (record 055). A fault, such as
  // the database not being reached, is still an error.
  const warned = new Map<string, number>();
  const warnOnce = (message: string, signInUserId: string) => {
    const at = now().getTime();
    const last = warned.get(`${message}\n${signInUserId}`);
    if (last !== undefined && at - last < warnEveryMs) return;
    if (warned.size >= mostWarned) warned.clear();
    warned.set(`${message}\n${signInUserId}`, at);
    options.warn(message, { signInUserId });
  };
  const accountOfSignIn = async (
    signInId: string,
    email: string,
    emailConfirmed: boolean,
  ): Promise<Result<string, AccountRefusal>> => {
    const linked = await database.withTransaction(db, {}, (scope) =>
      database.findAccountOfSignIn(scope, signInId),
    );
    if (linked !== undefined) return ok(linked);
    // Linking hands the address's account over, so only for an address the service
    // holds as proved; nor is an account made for one it does not.
    if (!emailConfirmed) return fail({ code: 'account-problem', problem: 'address-not-confirmed' });
    // toLowerCase() and a Unicode lower() fold some other characters into ASCII (the
    // Kelvin sign into k), so two mailboxes could meet in one account. The address is
    // lower-cased A to Z only, and the database compares it the same way (0067,
    // step 2.218): an address that is not plain ASCII gets an account of its own and is
    // never linked to another mailbox's (record 055).
    const address = asciiLowerCase(email);
    if (unseen.test(address)) {
      warnOnce(unseenCharacter, signInId);
      return fail({ code: 'account-problem', problem: 'address-refused' });
    }
    try {
      return ok(
        await database.withTransaction(db, {}, (scope) =>
          database.accountForSignIn(scope, signInId, address),
        ),
      );
    } catch (error) {
      // Erased, its sign-in user waiting to be removed (T-699): nothing is made.
      if (database.isSignInAccountDeleted(error)) {
        return fail({ code: 'account-problem', problem: 'account-deleted' });
      }
      if (database.isSignInLinkConflict(error)) {
        warnOnce(linkConflict, signInId);
        return fail({ code: 'account-problem', problem: 'sign-in-link-conflict' });
      }
      if (!database.isSignInRefusal(error)) throw error;
      warnOnce(addressRefused, signInId);
      return fail({ code: 'account-problem', problem: 'address-refused' });
    }
  };

  const readOwnName = (accountId: string) =>
    database.withTransaction(db, { accountId }, (scope) => database.readOwnName(scope));
  // The name gate (R-21, step 2.128, T-445): every way in identifies the session here, so an
  // account that has not given its name is refused with `name-needed` everywhere at once,
  // and the account page asks it. Accounts made before this step are asked at their next
  // sign-in the same way; no name is ever made up for them.
  const signInOpen = options.signInOpen ?? (() => true);
  const identify: WebPorts['identify'] = async (accessToken) => {
    // Step 2.212: the cookies are kept, and the person told plainly on the account page.
    if (!signInOpen()) return fail({ code: 'account-problem', problem: 'sign-in-unavailable' });
    const who = await signIn.identify({ accessToken });
    if (!who.ok) return who;
    const { accountId, email, emailConfirmed } = who.value;
    const account = await accountOfSignIn(accountId, email, emailConfirmed);
    if (!account.ok) return account;
    if ((await readOwnName(account.value)) === undefined) {
      return fail({ code: 'account-problem', problem: 'name-needed' });
    }
    return ok({ ...who.value, accountId: account.value });
  };
  const ownName: WebPorts['ownName'] = {
    accountOf: async (accessToken) => {
      if (!signInOpen()) return undefined;
      const who = await signIn.identify({ accessToken });
      if (!who.ok) return undefined;
      const { accountId, email, emailConfirmed } = who.value;
      const account = await accountOfSignIn(accountId, email, emailConfirmed);
      return account.ok ? account.value : undefined;
    },
    read: readOwnName,
    store: {
      // The own profile and the display name the Admins page shows, in one transaction.
      create: (accountId, name) =>
        database.withTransaction(db, { accountId }, async (scope) => {
          const made = await database.createOwnProfile(scope, { ...name, birthDate: null });
          if (made === 'already-has-one') return made;
          await database.renameOwnProfile(scope, name);
          return 'made';
        }),
      rename: (accountId, name) =>
        database.withTransaction(db, { accountId }, (scope) =>
          database.renameOwnProfile(scope, name),
        ),
    },
  };

  const accessOf = accessOfVia(deps);
  // The games commands' one transaction, the tracker's too (database-games.ts).
  const clock = { now: () => now().getTime() };
  const gamesDeps = databaseGamesDeps(database, db, { log: options.log, clock });
  const live = options.liveService;
  const tracker = databaseTracker(database, db, gamesDeps, clock, live?.publisher);
  // Admin → Teams' transaction, whose people store Admin → People's commands run on too
  // (step 2.50): one people store, so a person added on People is the one Teams puts on
  // a roster; with the same event handlers.
  // League settings → Export (step 2.132): the exports commands' own transaction, with the
  // server's clock (exports.ts).
  const exportsDeps: CommandDeps<ExportCommandsTx> = {
    transaction: database.commandTransaction(db, (scope) => ({
      jobs: database.jobsStore(scope),
      activity: database.activityLogStore(scope),
      access: database.accessStore(scope),
      exports: database.exportsStore(scope),
      // Core's event handlers read these two whatever the command (the handlers test).
      standings: database.standingsStore(scope),
      games: database.gamesStore(scope),
      clock,
    })),
    events: coreEventHandlers<ExportCommandsTx>(),
    log: options.log,
    now: () => performance.now(),
  };
  const adminTeams = databaseAdminTeams(database, db, options.log, accessOf);
  // A form's one-time answers, where every copy of the app reads them (step 2.251, T-986).
  shareFormAnswers(databaseFormAnswers(database, db));

  return {
    findLeague: (shortName) =>
      database.withTransaction(db, {}, (scope) => database.findLeagueByShortName(scope, shortName)),
    heldDeletedLeague: (leagueId, accountId) =>
      isLeagueIdFormat(leagueId)
        ? database.withTransaction(db, { leagueId }, (scope) =>
            database.heldDeletedLeague(scope, accountId),
          )
        : Promise.resolve(false),
    findLeagueById: async (leagueId) => {
      // Not a UUID is no league, asked of no database (where it could not be cast).
      if (!isLeagueIdFormat(leagueId.toLowerCase())) return undefined;
      const found = await database.withTransaction(db, { leagueId }, (scope) =>
        database.findCurrentLeague(scope),
      );
      return found === undefined
        ? undefined
        : { id: found.id, slug: found.slug, status: found.status };
    },
    newRequestId: () => randomUUID(),
    identify,
    ownName,
    // T-458: the account set only; neither says whose an address is.
    ownEmail: {
      isFree: (accountId, email) =>
        database.withTransaction(db, { accountId }, (scope) =>
          database.emailFreeForOwnAccount(scope, email),
        ),
      change: (accountId, email) =>
        database.withTransaction(db, { accountId }, (scope) =>
          database.changeOwnEmail(scope, email),
        ),
    },
    // O-11, S-150: the account set only (my_owned_leagues, erase_account; 0041).
    ownAccount: database.ownAccountStore(db),
    onceMoreOnDeadlock: database.onceMoreOnDeadlock,
    signIn,
    signInMail: options.signInMail,
    botCheck: options.botCheck,
    renewSession: sharedRenewal((refreshToken) => signIn.renew({ refreshToken }), now),
    accessOf,
    // The one read across leagues (record 066): in a transaction set to the session's
    // account and no league, through my_leagues(), which answers for that account only.
    leaguesOfAccount: (accountId) =>
      database.withTransaction(db, { accountId }, (scope) => database.listMyLeagues(scope)),
    // One league's programs, in that league's transaction as the account (step 2.292), only
    // when the account belongs there or the league is public anyway (the look of 2.292,
    // finding 1: the port is fenced, not only its caller); a role held for some programs
    // only learns those programs' sports (sportsSeenBy).
    sportsOfLeague: async (leagueId, accountId) =>
      sportsSeenBy(
        await database.withTransaction(db, { leagueId, accountId }, (scope) =>
          database.listProgramsSeenByAccount(scope),
        ),
        await accessOf({ leagueId, accountId, requestId: randomUUID() }),
      ),
    leagueSites: databaseLeagueSites(database, db, {
      ...(options.reportDesign === undefined ? {} : { report: options.reportDesign }),
      now: () => now().getTime(),
    }),
    // The notice and "do not index" (step 2.60), as no one, in one snapshot of the league.
    siteFactsOf: (leagueId) =>
      database.withTransaction(
        db,
        { leagueId },
        (scope) => readSiteFacts(database.leaguesStore(scope)),
        { snapshot: 'page' },
      ),
    localTools: options.localTools?.tools ?? null,
    publicStats: databasePublicStats(database, db),
    games: databaseGames(
      database,
      db,
      gamesDeps,
      databaseStandingsDeps(database, db, { log: options.log }),
      databaseScorekeepersDeps(database, db, { log: options.log }),
    ),
    // Fixtures and people imports (step 2.75 fix 2): their own transaction; on the made-up
    // database the app reads an upload itself (readQueuedImports).
    fixtureImport: databaseFixtureImport(
      database,
      db,
      options.log,
      options.readQueuedImports ?? null,
    ),
    publicSchedule: databasePublicSchedule(database, db, now),
    // Its seasonsOf lists only what mayListSeason allows the holder, read again for the
    // league it lists (part 4).
    scheduleAdmin: databaseScheduleAdmin(
      database,
      db,
      options.log,
      accessOf,
      options.generateQueued ?? null,
    ),
    publicTeams: databasePublicTeams(database, db),
    logos: databaseLogos(database, db, options.log),
    awards: databaseAwards(database, db, options.log),
    sponsors: databaseSponsors(database, db, options.log),
    exports: {
      deps: exportsDeps,
      buildQueued: options.buildQueuedExports ?? null,
      onTheDatabase: true,
    },
    adminAccess: databaseAdminAccess(
      database,
      db,
      deps,
      ownershipDeps,
      options.sendQueuedInvitations ?? null,
    ),
    // The people commands and reads, on Admin → Teams' own transaction (step 2.50): every
    // one is a league transaction set to the session's league and account (T-23, T-28),
    // and a person's private fields are read only for people.read_sensitive (T-76).
    // Putting a removed person back (A-5): the bin's command on the bin's own store, as
    // the worker's purge has it; restoring a person sets off no handler.
    // The admin home's search box (step 2.129, T-869): a read, so it sets off no handler;
    // given core's handlers all the same, from the one place, as every port that runs commands.
    adminSearch: {
      deps: {
        transaction: database.commandTransaction(db, (scope) => ({
          jobs: database.jobsStore(scope),
          search: database.nameSearchStore(scope),
          access: database.accessStore(scope),
          activity: database.activityLogStore(scope),
          // The stores core's handlers use, as every port given them holds.
          standings: database.standingsStore(scope),
          games: database.gamesStore(scope),
        })),
        events: coreEventHandlers<NameSearchTx>(),
        log: options.log,
        now: () => performance.now(),
      },
    },
    adminPeople: {
      deps: peopleDepsOf(adminTeams.deps),
      putBack: {
        transaction: database.commandTransaction(db, (scope) => ({
          jobs: database.jobsStore(scope),
          bin: database.binStore(scope),
          access: database.accessStore(scope),
          activity: database.activityLogStore(scope),
          // The stores core's handlers use, so the port is given them from the one place
          // (database-event-handlers.ts) though restoring a person sets none of them off.
          standings: database.standingsStore(scope),
          games: database.gamesStore(scope),
          // Bringing a game back writes a schedule revision and counts who it reaches (A-19).
          scheduling: database.schedulingStore(scope),
        })),
        events: coreEventHandlers<RestoreGameTx>(),
        log: options.log,
        now: () => performance.now(),
      },
    },
    // Its commands run with core's event handlers, never an empty list (part 5).
    adminTeams,
    adminSettings: databaseAdminSettings(database, db, options.log),
    tracker,
    // With the real service (step 2.124), each saved batch is published there; without it
    // nothing listens, so nothing is published and a watcher's page asks for the snapshot again.
    publishPlays:
      live === undefined ? async () => {} : createPlayPublisher({ ...tracker, warn: live.warn }),
    liveFeed: null,
    liveListening:
      live === undefined ? null : { url: live.url, publishableKey: live.publishableKey },
    // The email service's callbacks, each proved by its signature (step 2.137).
    emailStatus:
      options.emailCallbackSecret === undefined || options.emailCallbackSecret === null
        ? null
        : emailStatusHandler({
            checker: emailCallbacks({ secret: options.emailCallbackSecret }),
            record: (callback) =>
              database.commandTransaction(db, (scope) => ({
                jobs: database.jobsStore(scope),
                emailDeliveries: database.emailDeliveriesStore(scope),
              }))({ leagueId: callback.leagueId, accountId: null, requestId: randomUUID() }, (tx) =>
                recordEmailOutcome(tx, callback),
              ),
          }),
    madeUpWorld: false,
    testCopy: options.testCopy ?? false,
    formTargets: options.formTargets ?? [],
    // The health check asks the database itself (health.ts).
    databaseCheck: () => database.databaseAnswers(db),
    // The worker's beat and the waiting jobs, through one owner-run function (0040).
    workerFigures: () => database.workerHealthFigures(db),
    signInOpen,
    // Carrying the local tools, only requests made on this computer (step 2.96).
    answers:
      options.localTools === undefined || options.localTools === null
        ? () => true
        : answersOnlyHere(options.localTools.publicBaseUrl),
  };
}
