// What happens once, when the web server starts, before it serves anyone (T-30,
// T-60). instrumentation.ts calls it through container.ts; so does the first
// request if the server skipped that. Any problem stops the start.
//
// 1. Every setting is read and checked (config.ts); a missing one stops it.
// 2. Local work and tests (APP_ENV local or test) never open a database address
//    (T-201). They run on the made-up stand-in, or with LOCAL_DATA=made-up-database
//    on the made-up database in memory, every migration and the seed leagues with
//    their seasons under way (record 055, step 2.93 part 2): its login role is checked
//    as a hosted one is, people sign in on the sign-in stand-in, and the one area not yet
//    moved onto the database: since step 2.75 fix 2, none (database-ports.ts).
// 3. Staging and production open PLATFORM_DATABASE_URL (never the tracker's
//    DATABASE_URL, R8), over SSL with the server's certificate checked unless the
//    database is on this computer (PLATFORM_DATABASE_SSL, record 082), refuse a
//    database that holds fewer changes than the migrations folder shipped with this
//    version (step 2.211, checkMigrationLevel; the made-up database is asked too), and
//    check the login role it uses (checkLoginRole, T-60): a superuser, a role that bypasses
//    row-level security, or the tables' owner stops the start, and so does a hole in
//    the league fence itself (step 2.238: a league table not forced, a policy no
//    migration made, an unreviewed security-definer function, a table no migration
//    made); so does a login that
//    cannot act as sign_in_store, the sign-in store's role (record 052). They then make
//    the real sign-in service, Supabase's adapter with the store in our own database,
//    and ask it first whether it confirms email addresses: the start stops unless it
//    plainly says it does (requireEmailConfirmation, step 2.115), except that a service
//    that cannot be reached or does not answer in time starts it with signing in shut until
//    it answers "on" (step 2.212, sign-in-gate.ts). Staging then serves on
//    the database (databasePorts), with every email captured, never sent (T-140).
//    Production stops there, with a plain reason (record 082): nothing is opened to
//    production in this stage.
import { readLocalSourceExport } from './local-source-export.ts';
import type { CommandLogLine } from '@srleagues/core';
import type * as DatabaseModule from '@srleagues/database';
import type { DatabaseHandle } from '@srleagues/database';
import {
  botCheckFor,
  signInFormOrigins,
  supabaseRealtimePublisher,
  type BotCheck,
  type EmailConfirmation,
  type EmailConfirmationQuestion,
  type EmailConfirmationUnknown,
  type SignInCodeSender,
  type SignInService,
  type SupabaseSignInStore,
} from '@srleagues/providers';
import {
  describeSourceTransfer,
  exportsBuildJob,
  importsRunJob,
  scheduleGenerateJob,
  leagueUrl,
  platformUrl,
} from '@srleagues/core';
import {
  simulatedAssociationExample,
  simulatedLeagueExample,
  type Config,
} from './config-schema.ts';
import { databasePorts, type DatabaseQueries } from './database-ports.ts';
import { madeUpExportBuild } from './made-up-export-build.ts';
import { madeUpGeneration } from './made-up-generation.ts';
import { madeUpImportRead } from './made-up-import-read.ts';
import { madeUpInvitationMail } from './made-up-invitation-mail.ts';
import { madeUpDatabaseTools, type SeedLeagueFacts } from './made-up-database-people.ts';
import { runsOnMadeUpData } from './made-up-mode.ts';
import type { WebPorts } from './ports.ts';
import { onlineEmailSender } from './online-email.ts';
import { createSignInMail } from './sign-in/sign-in-mail.ts';
import {
  gateReportFailedLine,
  realSchedule,
  shutSignInUntilOn,
  type Schedule,
  type SignInGate,
} from './sign-in/sign-in-gate.ts';
import {
  standInMember,
  standInPorts,
  standInSignIn,
  type StandInOptions,
} from './stand-in-ports.ts';

export class StartupError extends Error {
  constructor(message: string) {
    super(`The web app cannot start: ${message}`);
    this.name = 'StartupError';
  }
}

/**
 * What startup uses of packages/database: opening it (or the made-up one), checking
 * its login role, and what the database ports read.
 */
type ConnectCause = ReturnType<typeof DatabaseModule.connectCauseOf>;

/**
 * Why the database could not be used, in one plain sentence each and what to set (record
 * 082, the lead's correction of 2026-11-17 02:17): the certificate, the login, or the
 * database not reached. Told by the error's kind only; never its message, which may hold
 * the address and its password.
 */
const databaseRefusals: Readonly<Record<ConnectCause, string>> = {
  certificate:
    'the database’s certificate was not accepted: set PLATFORM_DATABASE_CA to the database’s own certificate (its PEM text, or the path of a file holding it; for Supabase, the one on the project’s database settings page), then start the app again.',
  ssl: 'the database would not take an encrypted connection: check that PLATFORM_DATABASE_URL is the hosted database’s address (PLATFORM_DATABASE_SSL=off is allowed only for a database on this computer), then start the app again.',
  login:
    'the database refused the password or login: check the app’s own login and its password in PLATFORM_DATABASE_URL, then start the app again.',
  database:
    'the database named at the end of PLATFORM_DATABASE_URL does not exist there: check its name in the address, then start the app again.',
  host: 'the database could not be reached: its host in PLATFORM_DATABASE_URL was not found; check the address, then start the app again.',
  network:
    'the database could not be reached: check the address and port in PLATFORM_DATABASE_URL and that the database is running, then start the app again.',
  timeout:
    'the database could not be reached: it did not answer in time; check the address and port in PLATFORM_DATABASE_URL and that the database is running, then start the app again.',
  refused:
    'the database answered but refused the start: check the login name and the database name in PLATFORM_DATABASE_URL, then start the app again.',
  unknown:
    'the database could not be reached: check PLATFORM_DATABASE_URL and that the database is running, then start the app again.',
};

/**
 * The sentence for a database that refused the start-up, by its kind; when the server
 * answered, with its 5-character code (not a secret), never its words.
 */
export const databaseRefusal = (cause: ConnectCause, code: string | null = null): string =>
  cause === 'refused' && code !== null
    ? databaseRefusals[cause].replace(': check', ` (code ${code}): check`)
    : databaseRefusals[cause];

export type DatabasePackage = Pick<
  typeof DatabaseModule,
  | 'createDatabase'
  | 'connectCauseOf'
  | 'serverCodeOf'
  | 'checkLoginRole'
  | 'checkMigrationLevel'
  | 'migrationLevelRefusal'
  | 'checkSignInStoreLogin'
  | 'createDatabaseSignInStore'
  | 'demoLeague'
  | 'keepEmail'
  | 'keepFailureOf'
  | 'madeUpDatabase'
  | 'seedLeagues'
  | 'simulatedOwner'
  | 'associationOn'
  | 'associationOptionsFrom'
  | 'transferredLeague'
  | 'simulationDefaults'
  | 'simulationOptionsFrom'
  | 'tableQueue'
> &
  DatabaseQueries;

/** Where the real sign-in service is, from SUPABASE_URL and SUPABASE_SECRET_KEY (T-30). */
export type RealSignInSettings = { readonly projectUrl: string; readonly secretKey: string };

/** What the real sign-in service is made with in staging and production (record 018). */
export type RealSignInWiring = RealSignInSettings & {
  /** What Supabase does not keep, in our own database (createDatabaseSignInStore, record 052). */
  readonly store: SupabaseSignInStore;
  /** Where its codes go: our own email service (T4 §3), captured outside production. */
  readonly codeSender: SignInCodeSender;
  /** Our own origin, the one place Google may send the browser back to (PUBLIC_BASE_URL). */
  readonly returnOrigins: readonly string[];
  /** Plain http, only to a sign-in service on this computer (a local fake in a test). */
  readonly allowLocalHttp: boolean;
};

export type StartupDeps = {
  /** Loads packages/database; only staging and production ask for it. */
  readonly database: () => Promise<DatabasePackage>;
  /**
   * The real sign-in service (Supabase's adapter, container.ts); only staging and
   * production ask for it. Start-up asks it first whether it confirms email addresses
   * (step 2.115), and only then serves anyone through it.
   */
  readonly realSignIn: (wiring: RealSignInWiring) => SignInService;
  /** Where the access module's T-196 lines go. */
  readonly log: (line: CommandLogLine) => void;
  /**
   * Where problems that are not one request's are reported: a sign-in email that could
   * not be sent (its kind only), a sign-in to put right by hand (the sign-in user's id
   * only). Never an address, a token or a secret (T-86).
   */
  readonly warn?: (message: string, fields: Readonly<Record<string, string>>) => void;
  /**
   * Where a problem that wants someone told at once is reported, at error level: today the
   * bot check that could not be asked (botCheckAlarmLine). The same rule as warn: no address,
   * no token, no secret.
   */
  readonly alarm?: (message: string, fields: Readonly<Record<string, string>>) => void;
  /**
   * Local work and tests only: the working folder's `.local/captured-email`, where a copy
   * of each email to a made-up address is written once the app has started (step 2.96,
   * kept-emails.ts). Left out, nothing is written.
   */
  readonly keptEmailsFolder?: string | null;
  /**
   * Local work and tests only: a line for the person at the terminal that started the app
   * (the simulated league's, step 2.236). Left out, nothing is said.
   */
  readonly say?: (line: string) => void;
  /**
   * Local work and tests only: writes a text file on this computer, replacing one of that
   * name (the transfer's report beside the export, step 2.301). Left out, nothing is written.
   */
  readonly writeTextFile?: (file: string, text: string) => void;
  /**
   * When the sign-in service is asked again while signing in is shut (step 2.212); left out,
   * a real timer. Tests give a clock of their own.
   */
  readonly signInSchedule?: Schedule;
  /**
   * The migrations folder this version was shipped with (step 2.211); left out, the
   * repository's own `supabase/migrations`. Tests give a folder one file ahead or behind.
   */
  readonly migrationsFolder?: string;
};

/**
 * Step 2.211 (T-48, T-156): stops the start, in one sentence, when the database holds
 * fewer changes than the shipped migrations folder; level or ahead goes on. Asked first of
 * the database, so a database behind is never met by a later check's missing table.
 */
async function requireMigrationLevel(
  database: Pick<DatabasePackage, 'checkMigrationLevel' | 'migrationLevelRefusal'>,
  db: DatabaseHandle,
  folder: string | undefined,
): Promise<void> {
  const level = await database.checkMigrationLevel(db, folder);
  const refusal = database.migrationLevelRefusal(level, 'start the app again');
  if (refusal !== null) throw new StartupError(refusal);
}

/** `LOCAL_SIMULATED_LEAGUE=on`: a small league, the size of a town's. */
const simulatedLeagueOn = { teams: 8, divisions: 1, rounds: 7, tracked: 2, seed: 1 } as const;

/** Above this many teams the start takes about a minute, and the line before it says so. */
const simulatedLeagueSlowAbove = 30;

export async function startWebApp(config: Config, deps: StartupDeps): Promise<WebPorts> {
  if (runsOnMadeUpData(config.APP_ENV)) {
    const options: StandInOptions = {
      appEnv: config.APP_ENV,
      publicBaseUrl: config.PUBLIC_BASE_URL,
      log: deps.log,
      ...(deps.warn === undefined ? {} : { warn: deps.warn }),
      emailFrom: config.EMAIL_FROM,
      localDesign: config.LOCAL_DESIGN,
      localBotCheck: config.LOCAL_BOT_CHECK,
      ...(config.LOCAL_NOW === undefined ? {} : { worldStartsAt: config.LOCAL_NOW }),
      ...(config.LOCAL_BINNED_TEAM === undefined ? {} : { binnedTeam: config.LOCAL_BINNED_TEAM }),
      ...(config.LOCAL_NO_CURRENT_SEASON === undefined
        ? {}
        : { noCurrentSeason: config.LOCAL_NO_CURRENT_SEASON }),
      ...(config.LOCAL_LOCKED_LEAGUE === undefined
        ? {}
        : { lockedLeague: config.LOCAL_LOCKED_LEAGUE }),
      ...(config.LOCAL_UNDATED_GAME === undefined
        ? {}
        : { undatedGame: config.LOCAL_UNDATED_GAME }),
      ...(config.LOCAL_WALK_UP === undefined ? {} : { walkUp: config.LOCAL_WALK_UP }),
      ...(config.LOCAL_SIDE_AS_TEAM === undefined ? {} : { sideAsTeam: config.LOCAL_SIDE_AS_TEAM }),
      ...(config.LOCAL_LIVE_SERVICE === 'on' ? { liveService: true } : {}),
      ...(config.LOCAL_NOT_SET_UP === undefined ? {} : { notSetUp: config.LOCAL_NOT_SET_UP }),
      ...(config.LOCAL_SCORING_NAMES === undefined
        ? {}
        : { scoringNames: config.LOCAL_SCORING_NAMES }),
      keptEmailsFolder: deps.keptEmailsFolder ?? null,
    };
    if (config.LOCAL_DATA === 'made-up-database') {
      return onMadeUpDatabase(options, deps, {
        demoLeague: config.LOCAL_DEMO_LEAGUE === 'on',
        exportDelayMs: config.LOCAL_EXPORT_DELAY_MS,
        simulatedLeague:
          config.LOCAL_SIMULATED_LEAGUE === 'off' ? undefined : config.LOCAL_SIMULATED_LEAGUE,
        simulatedAssociation:
          config.LOCAL_SIMULATED_ASSOCIATION === 'off'
            ? undefined
            : config.LOCAL_SIMULATED_ASSOCIATION,
        sourceExport: config.LOCAL_SOURCE_EXPORT,
        forfeitNumbers: config.LOCAL_FORFEIT_NUMBERS,
        schools: config.LOCAL_SCHOOLS,
      });
    }
    const ports = standInPorts(options);
    await ports.signUpMadeUpMember();
    await ports.signUpMadeUpStaff();
    await ports.playSideAsTeamGame();
    // The made-up people's own sign-ups above are not kept; every email from here on is.
    ports.startKeeping();
    return ports;
  }
  // loadConfig requires these here; checked again so the type says so.
  const url = config.PLATFORM_DATABASE_URL;
  if (url === undefined) {
    throw new StartupError(`PLATFORM_DATABASE_URL is needed when APP_ENV is ${config.APP_ENV}.`);
  }
  const projectUrl = config.SUPABASE_URL;
  const secretKey = config.SUPABASE_SECRET_KEY;
  if (projectUrl === undefined || secretKey === undefined) {
    throw new StartupError(
      `SUPABASE_URL and SUPABASE_SECRET_KEY are needed when APP_ENV is ${config.APP_ENV}.`,
    );
  }
  // The bot check (record 081), made here once for staging and production and handed to
  // the database ports below: the one place it is wired online (step 2.93's last part).
  const botCheck = hostedBotCheck(config, deps);
  emailCallbackCheck(config, deps);
  const database = await deps.database();
  const db = database.createDatabase({
    kind: 'postgres',
    url,
    ssl: config.PLATFORM_DATABASE_SSL,
    ...(config.PLATFORM_DATABASE_CA === undefined ? {} : { ca: config.PLATFORM_DATABASE_CA }),
    // A connection that drops while idle is replaced by the pool; said by its kind only.
    onIdleError: () => deps.warn?.('database connection dropped while idle', { kind: 'database' }),
  });
  try {
    try {
      await requireMigrationLevel(database, db, deps.migrationsFolder);
    } catch (error) {
      if (error instanceof StartupError) throw error;
      throw new StartupError(
        databaseRefusal(database.connectCauseOf(error), database.serverCodeOf(error)),
      );
    }
    let problems: string[];
    try {
      // The website's own check (T-60): since step 2.112 (T-490) it also refuses a login
      // that is a member of queue_owner, directly or through another role, or may otherwise
      // use the pgboss schema, so the website can never read or change a queued job.
      problems = await database.checkLoginRole(db);
    } catch (error) {
      // The driver's message may hold the address; only its kind is told (record 082).
      throw new StartupError(
        databaseRefusal(database.connectCauseOf(error), database.serverCodeOf(error)),
      );
    }
    if (problems.length > 0) {
      throw new StartupError(
        `the database login role is not fit for the app (T-60): ${problems.join('; ')}.`,
      );
    }
    let storeProblems: string[];
    try {
      storeProblems = await database.checkSignInStoreLogin(db);
    } catch (error) {
      throw new StartupError(
        databaseRefusal(database.connectCauseOf(error), database.serverCodeOf(error)),
      );
    }
    if (storeProblems.length > 0) {
      throw new StartupError(
        `the database login cannot reach the sign-in store (record 052): ${storeProblems.join('; ')}. As the migration login, run "grant sign_in_store to <the app’s login>;" once, then start the app again.`,
      );
    }
    const now = () => new Date();
    // Outside production every email is captured, never sent (T-140): staging's are kept
    // in its own database too, made-up addresses only, for scripts/read-kept-emails.mjs
    // (step 2.204, record 098). Production sends and keeps nothing.
    const signInMail = createSignInMail({
      sender: onlineEmailSender(
        { appEnv: config.APP_ENV, resendApiKey: config.RESEND_API_KEY },
        database,
        db,
        (kind) => deps.warn?.('email not kept', { kind }),
      ),
      fromAddress: config.EMAIL_FROM,
      siteOrigin: config.PUBLIC_BASE_URL,
      onNoticeFailed: (kind) => deps.warn?.('sign-in email not sent', { kind }),
      now,
    });
    const signIn = realSignIn(deps, {
      projectUrl,
      secretKey,
      store: database.createDatabaseSignInStore({ db, now }),
      codeSender: signInMail.codeSender,
      returnOrigins: [config.PUBLIC_BASE_URL],
      allowLocalHttp: onThisComputer(projectUrl),
    });
    // Step 2.115, first of all that touches sign-in: `account_for_sign_in` links an account
    // made in advance to whoever presents its address, which is safe only if the service
    // confirms addresses. Asked of the very adapter the app then signs people in with.
    // Step 2.212 (T-576): a service that cannot be reached or does not answer in time no
    // longer stops the start; the website serves visitors with signing in shut until the
    // service answers "on" (sign-in-gate.ts). Every other answer still stops it.
    const confirmed = await requireEmailConfirmation(signIn, deps.signInSchedule);
    if (config.APP_ENV === 'production') throw new StartupError(productionNotOpen);
    const gate = confirmed === 'on' ? null : signInShutUntilOn(signIn, confirmed.kind, deps);
    // Open for as long as the process runs.
    return databasePorts({
      database,
      db,
      emailCallbackSecret: config.EMAIL_CALLBACK_SECRET ?? null,
      signIn: gate === null ? signIn : gate.signIn,
      signInOpen: gate === null ? () => true : gate.open,
      signInMail,
      botCheck,
      log: deps.log,
      warn: (message, fields) => deps.warn?.(message, fields),
      // A real database carries no local tools: both local pages answer "not found".
      localTools: null,
      // Only staging gets here (production stopped above), and says so (step 2.205).
      testCopy: config.APP_ENV === 'staging',
      // A form's post goes on to the sign-in service and Google only where "Continue with
      // Google" leaves at all: set up, and not the test copy (startGoogle, T-983).
      formTargets:
        config.GOOGLE_SIGN_IN === 'on' && config.APP_ENV !== 'staging'
          ? signInFormOrigins(projectUrl)
          : [],
      reportDesign: (message, fields) => deps.warn?.(message, fields),
      // Live updates on the real service (step 2.124, T-991), only once its public key is set:
      // published with the secret key, listened to with the public one.
      ...(config.SUPABASE_PUBLISHABLE_KEY === undefined
        ? {}
        : {
            liveService: {
              url: projectUrl,
              publishableKey: config.SUPABASE_PUBLISHABLE_KEY,
              publisher: supabaseRealtimePublisher({ url: projectUrl, secretKey }),
              warn: (message: string, fields: { readonly reason: string }) =>
                deps.warn?.(message, { kind: fields.reason }),
            },
          }),
    });
  } catch (error) {
    await db.close();
    throw error;
  }
}

/**
 * Why production stops after every check has passed (record 082): this stage opens only
 * the test copy (T-270). Said in fixed words.
 */
const productionNotOpen =
  'every check passed, but "production" does not serve anyone yet: only the test copy ("staging") is opened in this stage (record 082), because fixture import does not run on the database yet and youth leagues’ pages are not yet marked "do not index" there (step 2.60).';

/** Whether an address's host is this computer's own name (localhost or a loopback address). */
function onThisComputer(address: string): boolean {
  try {
    return ['localhost', '127.0.0.1', '[::1]'].includes(new URL(address).hostname);
  } catch {
    return false;
  }
}

/**
 * Said once at start-up, at error level, when email is really sent (RESEND_API_KEY) but the
 * email service's callbacks cannot be believed (no EMAIL_CALLBACK_SECRET): the callback
 * address then answers not-found and no bounce or complaint is ever recorded or blocked
 * (step 2.137 fix 2, M5). Never a refusal to start: that would stop the test copy's deploys.
 * Names the settings only, never a value.
 */
export const emailCallbackOffLine =
  'Email callbacks are off: RESEND_API_KEY is set but EMAIL_CALLBACK_SECRET is not, so no bounce or complaint is recorded and no address is ever blocked.';

/** Says emailCallbackOffLine once when the email service's callbacks cannot be taken. */
export function emailCallbackCheck(
  config: Pick<Config, 'RESEND_API_KEY' | 'EMAIL_CALLBACK_SECRET'>,
  deps: Pick<StartupDeps, 'alarm'>,
): void {
  if (config.RESEND_API_KEY !== undefined && config.EMAIL_CALLBACK_SECRET === undefined) {
    deps.alarm?.(emailCallbackOffLine, {});
  }
}

/** Said once at start-up when staging runs without Turnstile's keys (T-270, record 081). */
export const botCheckOffLine =
  'The bot check is off: TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY are not set, so sign-in and sign-up are not checked for bots (staging only: production refuses to start without them).';

/**
 * The one error-level line, of a fixed shape, when the bot check could not be asked or
 * refused our key (record 081, Q2): its fields are `kind` only (key-refused, no-answer,
 * unexpected-answer), never an address, an answer or a key, so an alarm can be set on it. With
 * no-answer, password sign-in has gone on on the attempt limits alone and asking for a code
 * was refused.
 */
export const botCheckAlarmLine = 'bot check not asked';

/**
 * Staging's and production's bot check (botCheckFor): Turnstile, or in staging with neither
 * key the check switched off, said in one plain line. A problem Turnstile reports is warned
 * of by its kind only. The settings check has already refused one key without the other.
 */
export function hostedBotCheck(
  config: Config,
  deps: Pick<StartupDeps, 'alarm' | 'warn'>,
  /** Tests only: a stand-in for the network. */
  fetch?: typeof globalThis.fetch,
): BotCheck {
  let check: BotCheck;
  try {
    check = botCheckFor({
      appEnv: config.APP_ENV,
      siteHostname: new URL(config.PUBLIC_BASE_URL).hostname,
      turnstileSiteKey: config.TURNSTILE_SITE_KEY,
      turnstileSecretKey: config.TURNSTILE_SECRET_KEY,
      onProblem: (kind) => deps.alarm?.(botCheckAlarmLine, { kind }),
      ...(fetch === undefined ? {} : { fetch }),
    });
  } catch (error) {
    // botCheckFor's words name settings only, never a value.
    throw new StartupError(
      error instanceof Error ? error.message : 'the bot check could not be set up.',
    );
  }
  if (check.widget.kind === 'off') deps.warn?.(botCheckOffLine, {});
  return check;
}

/** The real sign-in service; a fault in its settings is said in fixed words, never with a value. */
function realSignIn(deps: StartupDeps, wiring: RealSignInWiring): SignInService {
  try {
    return deps.realSignIn(wiring);
  } catch {
    throw new StartupError(
      'the sign-in service could not be set up from SUPABASE_URL and SUPABASE_SECRET_KEY: the address must be the project’s https address and the key its secret key.',
    );
  }
}

const turnItOn =
  'turn on "Confirm email" in the Supabase project’s dashboard (Authentication, then Sign In / Providers, then Email), then start the app again';

const refusedOff = `the sign-in service does not confirm email addresses, so anyone could take over an account made in advance by typing its address: ${turnItOn}.`;

/** Why the service could not say, in fixed words of ours: never the service's own. */
const unknownBecause: Readonly<Record<EmailConfirmationUnknown, string>> = {
  'no-answer-in-time': 'it did not answer in time',
  'no-connection': 'it could not be reached',
  'key-refused': 'it refused the key',
  'setting-missing': 'it answered without the setting',
  'unexpected-answer': 'it gave an unexpected answer',
};

/**
 * The refusal for an answer that is not `on` or `off`. Only a word looked up in the
 * fixed list above, and a status that is a whole number in the range of HTTP's, can
 * reach the sentence: whatever else an adapter put in its answer stays out.
 */
function refusedUnknown(answer: unknown): string {
  let reason = 'the question itself failed';
  if (typeof answer === 'object' && answer !== null) {
    const { unknown, status } = answer as { readonly unknown?: unknown; readonly status?: unknown };
    if (typeof unknown === 'string' && Object.hasOwn(unknownBecause, unknown)) {
      reason = unknownBecause[unknown as EmailConfirmationUnknown];
      if (
        typeof status === 'number' &&
        Number.isInteger(status) &&
        status >= 100 &&
        status <= 599
      ) {
        reason += `, status ${status}`;
      }
    }
  }
  return `the sign-in service could not say whether it confirms email addresses (${reason}), and the app never starts without that: check that SUPABASE_URL and SUPABASE_SECRET_KEY are the project’s and that it can be reached, and ${turnItOn}.`;
}

/**
 * Step 2.115: the start stops unless the sign-in service plainly says it confirms
 * email addresses before a sign-in counts. `off` and `unknown` stop it alike, each
 * with one sentence saying what to turn on and where; `unknown`'s says why, in a
 * fixed kind (a throw is one too). Nothing is logged, and the message names no key,
 * address or person.
 */
export async function requireEmailConfirmation(
  signIn: EmailConfirmationQuestion,
  schedule: Schedule = realSchedule,
): Promise<'on' | { readonly kind: string }> {
  let answer: EmailConfirmation | undefined;
  try {
    answer = await withinStartupLimit(signIn.emailConfirmation(), schedule);
  } catch {
    answer = undefined;
  }
  if (answer === 'on') return 'on';
  // Step 2.212 (T-576): only these say the service is down rather than set wrong.
  if (serviceIsDown(answer)) return { kind: answer.unknown };
  throw new StartupError(answer === 'off' ? refusedOff : refusedUnknown(answer));
}

/**
 * Step 2.212 (T-577): the start-up question waits at most 3 seconds, so a wake request and
 * the host's health check are not held for the adapter's own, longer limit; a re-ask
 * follows anyway. The per-request calls keep the adapter's limit.
 */
export const startupQuestionMilliseconds = 3_000;

function withinStartupLimit(
  question: Promise<EmailConfirmation>,
  schedule: Schedule,
): Promise<EmailConfirmation> {
  return Promise.race([
    question,
    new Promise<EmailConfirmation>((resolve) => {
      schedule(() => resolve({ unknown: 'no-answer-in-time' }), startupQuestionMilliseconds);
    }),
  ]);
}

/** The kinds of "unknown" that mean the service could not answer, not that it answered wrong. */
const serviceDown: ReadonlySet<EmailConfirmationUnknown> = new Set<EmailConfirmationUnknown>([
  'no-answer-in-time',
  'no-connection',
]);

/**
 * Step 2.212 (T-576 amended): every answer from 500 to 599 is the service down, or down behind
 * a gateway in front of it (a gateway's own 520 to 530 included), as no answer is. Any other
 * status stays an unexpected answer and stops.
 */
const isDownStatus = (status: number): boolean => status >= 500 && status <= 599;

function serviceIsDown(
  answer: EmailConfirmation | undefined,
): answer is { readonly unknown: EmailConfirmationUnknown; readonly status?: number } {
  if (typeof answer !== 'object' || answer === null) return false;
  if (serviceDown.has(answer.unknown)) return true;
  return (
    answer.unknown === 'unexpected-answer' &&
    answer.status !== undefined &&
    isDownStatus(answer.status)
  );
}

/** Said once at a shut start, then again only when a later answer's kind changes. */
export const signInShutLine = 'sign-in service not answering: signing in is shut';
export const signInOpenedLine = 'sign-in service answered: signing in is open';

/**
 * The website started while the sign-in service could not answer (step 2.212): signing in
 * stays shut until the service answers "on", asked every 30 seconds. Reported by kind only.
 */
function signInShutUntilOn(
  signIn: SignInService,
  startKind: string,
  deps: Pick<StartupDeps, 'alarm' | 'warn' | 'signInSchedule'>,
): SignInGate {
  // The start's own kind, so the first re-ask with the same answer raises no second alarm.
  let lastKind = startKind;
  deps.alarm?.(signInShutLine, { kind: lastKind });
  return shutSignInUntilOn(signIn, {
    ...(deps.signInSchedule === undefined ? {} : { schedule: deps.signInSchedule }),
    stillShut: (kind) => {
      if (kind === lastKind) return;
      lastKind = kind;
      deps.alarm?.(signInShutLine, { kind });
    },
    opened: () => deps.warn?.(signInOpenedLine, { kind: 'on' }),
    reportFailed: () => {
      // The alarm itself may be what failed; the warn line is the other way out.
      try {
        deps.warn?.(gateReportFailedLine, { kind: 'report-failed' });
      } catch {
        console.error(gateReportFailedLine);
      }
    },
  });
}

/**
 * Whom "be this made-up person" lists on the made-up database (step 2.96): the seed
 * leagues' owners and staff, and the demo-shaped league's owner and one scorekeeper (step
 * 2.59), who can score a game of its tracked school.
 */
export function madeUpPeopleLeagues(
  database: Pick<DatabasePackage, 'demoLeague' | 'seedLeagues'>,
): SeedLeagueFacts[] {
  const demo = database.demoLeague;
  const scorer = demo.members.find((member) => member.role === 'scorekeeper');
  return [
    ...database.seedLeagues,
    {
      slug: demo.slug,
      name: demo.name,
      owner: demo.owner,
      members: scorer === undefined ? [] : [scorer],
    },
  ];
}

/**
 * LOCAL_SIMULATED_LEAGUE's size (step 2.236), read by the simulate command's own reader:
 * `on` is a small league; otherwise the command's words over the command's own defaults.
 */
export function simulatedLeagueSize(
  database: Pick<DatabasePackage, 'simulationDefaults' | 'simulationOptionsFrom'>,
  value: string,
): ReturnType<DatabasePackage['simulationOptionsFrom']> {
  if (value === 'on') return database.simulationOptionsFrom([], simulatedLeagueOn);
  return database.simulationOptionsFrom(value.split(/\s+/), database.simulationDefaults);
}

/**
 * LOCAL_SIMULATED_ASSOCIATION's size (step 2.294): `on` is the association's own size (6
 * leagues of 28 schools in 4 districts, 3 rounds played); otherwise its words over that.
 */
export function simulatedAssociationSize(
  database: Pick<DatabasePackage, 'associationOn' | 'associationOptionsFrom'>,
  value: string,
): ReturnType<DatabasePackage['associationOptionsFrom']> {
  if (value === 'on') return database.associationOptionsFrom([], database.associationOn);
  return database.associationOptionsFrom(value.split(/\s+/), database.associationOn);
}

/**
 * A start with the association's length, said before it starts (step 2.294 fix 1): the rest
 * of the made-up database, then a cost per game (put on the schedule and scored), per
 * tracked game (scored play by play, two programs) and per person (a team's players are
 * written in one go). Measured on a loaded 4-core machine, where a start took from 1 to
 * 3 times its quiet length, so the words give a range.
 */
const startCostMs = { base: 10_000, perGame: 60, perTrackedGame: 400, perPerson: 6 } as const;

export function associationStartGuess(size: {
  readonly schools: number;
  readonly leagues: number;
  readonly districts: number;
  readonly rounds: number;
  readonly tracked: number;
}): string {
  const perDistrict = Math.floor(size.schools / size.districts);
  // The first league plays two programs: one season more than leagues.
  const seasons = size.leagues + 1;
  const games = seasons * size.districts * Math.floor(perDistrict / 2) * size.rounds;
  const tracked = 2 * size.tracked;
  const people = seasons * size.schools * 5;
  const seconds =
    (startCostMs.base +
      games * startCostMs.perGame +
      tracked * startCostMs.perTrackedGame +
      people * startCostMs.perPerson) /
    1000;
  if (seconds < 30) return 'some seconds';
  const low = Math.max(1, Math.round(seconds / 60));
  return `about ${low} to ${low + 1} minutes`;
}

type MadeUpChoices = {
  /** LOCAL_DEMO_LEAGUE=on: the seed's demo-shaped league too (step 2.59). */
  readonly demoLeague: boolean;
  /** LOCAL_EXPORT_DELAY_MS: how long the app waits before building an export (step 2.132). */
  readonly exportDelayMs: number;
  /** LOCAL_SIMULATED_LEAGUE, when set: a simulated league of that size (step 2.236). */
  readonly simulatedLeague: string | undefined;
  /** LOCAL_SIMULATED_ASSOCIATION, when set: a simulated association of that size (2.294). */
  readonly simulatedAssociation?: string | undefined;
  /** LOCAL_SOURCE_EXPORT, when set: the export brought into a draft league (step 2.260). */
  readonly sourceExport?: string | undefined;
  /** LOCAL_FORFEIT_NUMBERS: how the export's ruled forfeits count (S-300; as the old site). */
  readonly forfeitNumbers?: 'as-old-site' | 'not-counted' | undefined;
  /** LOCAL_SCHOOLS: made-up schools, each with a team, in each current season (2.354). */
  readonly schools?: number | undefined;
};

/** Local work and tests on the made-up database in memory (record 055). */
async function onMadeUpDatabase(
  options: StandInOptions,
  deps: StartupDeps,
  {
    demoLeague,
    exportDelayMs,
    simulatedLeague,
    simulatedAssociation,
    sourceExport,
    forfeitNumbers,
    schools,
  }: MadeUpChoices,
): Promise<WebPorts> {
  // The sign-in stand-in first: it refuses a site address that is not local or a test name.
  const signIn = standInSignIn(options);
  const database = await deps.database();
  const size =
    simulatedLeague === undefined ? undefined : simulatedLeagueSize(database, simulatedLeague);
  if (typeof size === 'string') {
    throw new StartupError(
      `LOCAL_SIMULATED_LEAGUE="${simulatedLeague}" cannot be read: ${size} For example ${simulatedLeagueExample}`,
    );
  }
  if (size !== undefined) {
    const slow = size.teams > simulatedLeagueSlowAbove ? 'about a minute' : 'some seconds';
    deps.say?.(
      `Playing a simulated league at start: ${size.teams} teams in ${size.divisions} division(s), ${size.rounds} rounds, ${size.tracked} tracked, seed ${size.seed}. This takes ${slow}.`,
    );
  }
  const association =
    simulatedAssociation === undefined
      ? undefined
      : simulatedAssociationSize(database, simulatedAssociation);
  if (typeof association === 'string') {
    throw new StartupError(
      `LOCAL_SIMULATED_ASSOCIATION="${simulatedAssociation}" cannot be read: ${association} For example ${simulatedAssociationExample}`,
    );
  }
  if (association !== undefined) {
    deps.say?.(
      `Playing a simulated association at start: ${association.leagues} school leagues of ${association.schools} schools in ${association.districts} districts, ${association.rounds} ${association.rounds === 1 ? 'round' : 'rounds'} played, seed ${association.seed}. This takes ${associationStartGuess(association)}.`,
    );
  }
  // The export is read before anything is made, so a wrong path stops the start at once.
  const exported = sourceExport === undefined ? undefined : readLocalSourceExport(sourceExport);
  if (exported !== undefined && !exported.ok) throw new StartupError(exported.sentence);
  if (exported !== undefined) {
    deps.say?.(
      `Bringing the export at ${exported.from} into a draft league, through the same transfer as npm run transfer:source. This takes some seconds.`,
    );
  }
  const started = performance.now();
  // Each seed league's season under way, with its venue and one game scored live, so the
  // public pages have something to show; with LOCAL_DEMO_LEAGUE=on only, the seed's
  // demo-shaped league with its whole season played (step 2.59), which takes some seconds;
  // with LOCAL_SIMULATED_LEAGUE only, a simulated season played through the same code as
  // `npm run simulate` (step 2.236), and checked by its seven checks.
  const made = await database.madeUpDatabase({
    underWay: true,
    tracked: true,
    demo: demoLeague,
    ...(schools === undefined ? {} : { schools }),
    ...(size === undefined ? {} : { simulate: size }),
    ...(association === undefined ? {} : { association }),
    ...(exported === undefined
      ? {}
      : {
          sourceExport: {
            data: exported.data,
            waiting: exported.waiting,
            forfeitNumbers: forfeitNumbers ?? 'as-old-site',
          },
        }),
  });
  const transferred = made.transferred;
  // The transfer's report, said again once everything else of the start is done (step 2.301).
  let transferReport: readonly string[] = [];
  let transferReportFile: string | undefined;
  if (transferred !== undefined && !transferred.ok) {
    await made.close();
    throw new StartupError(
      `the export could not be brought into a draft league (${transferred.problem}). Nothing was kept: the made-up database lives only while the app runs.`,
    );
  }
  if (transferred !== undefined && transferred.ok) {
    const base = options.publicBaseUrl.replace(/\/$/, '');
    const { plan, done } = transferred.outcome;
    const ready = `Transferred league ready (a draft only its owner sees): ${database.transferredLeague.name} at ${base}${leagueUrl(database.transferredLeague, 'home')}. Sign in as its owner at ${base}/signin/made-up-people.`;
    transferReport = [...describeSourceTransfer(plan, done, false), ready];
    for (const line of transferReport) deps.say?.(line);
    // The report also goes to a file beside the export (step 2.301), so it can be read again
    // after the window has scrolled on; a file that cannot be written does not stop the start.
    if (exported !== undefined && exported.ok && deps.writeTextFile !== undefined) {
      try {
        deps.writeTextFile(exported.reportFile, `${transferReport.join('\n')}\n`);
        transferReportFile = exported.reportFile;
        deps.say?.(`The transfer's report is also in ${exported.reportFile}.`);
      } catch (error) {
        deps.say?.(
          `The transfer's report could not be written to ${exported.reportFile} (${error instanceof Error ? error.message : 'unknown'}); it is only in this window.`,
        );
      }
    }
  }
  const simulated = made.simulated;
  const report = made.simulatedReport;
  if (simulated !== undefined && report !== undefined) {
    const failed = report.checks.filter((check) => !check.ok);
    if (failed.length > 0) {
      await made.close();
      throw new StartupError(
        `the simulated league failed its own checks: ${failed.map((check) => `${check.name} (${check.detail})`).join('; ')}.`,
      );
    }
    const address = `${options.publicBaseUrl.replace(/\/$/, '')}${leagueUrl(simulated.plan, 'home')}`;
    const seconds = ((performance.now() - started) / 1000).toFixed(1);
    deps.say?.(
      `Simulated league ready: ${simulated.plan.name}, ${simulated.plan.games.length} games, all ${report.checks.length} checks hold, at ${address} (start took ${seconds} s). Sign in as its owner at ${options.publicBaseUrl.replace(/\/$/, '')}/signin/made-up-people.`,
    );
  }
  const playedAssociation = made.association;
  if (playedAssociation !== undefined) {
    const failed = playedAssociation.reports.flatMap((report, k) =>
      report.checks
        .filter((check) => !check.ok)
        .map(
          (check) =>
            `${playedAssociation.played[k]?.plan.slug ?? '?'} ${check.name} (${check.detail})`,
        ),
    );
    if (failed.length > 0) {
      await made.close();
      throw new StartupError(
        `the simulated association failed its own checks: ${failed.join('; ')}.`,
      );
    }
    const base = options.publicBaseUrl.replace(/\/$/, '');
    const leagues = new Set(playedAssociation.played.map((p) => p.plan.slug)).size;
    const games = playedAssociation.played.reduce((s, p) => s + p.plan.games.length, 0);
    const seconds = ((performance.now() - started) / 1000).toFixed(1);
    deps.say?.(
      `Simulated association ready: ${leagues} leagues, ${games} games, every league's checks hold (start took ${seconds} s). Sign in as "${playedAssociation.played[0]?.plan.owner.displayName ?? ''}" at ${base}/signin/made-up-people; your leagues are on ${base}${platformUrl('account')}.`,
    );
  }
  const db = database.createDatabase(made.source);
  try {
    await requireMigrationLevel(database, db, deps.migrationsFolder);
    const problems = await database.checkLoginRole(db);
    if (problems.length > 0) {
      throw new StartupError(
        `the database login role is not fit for the app (T-60): ${problems.join('; ')}.`,
      );
    }
    await signIn.signUpMadeUpMember();
  } catch (error) {
    await db.close();
    await made.close();
    throw error;
  }
  signIn.startKeeping();
  // The site is ready: the transfer's report once more, last, so the lines the start printed
  // after it (the other leagues, Next.js's own) do not leave it out of sight (step 2.301).
  if (transferReport.length > 0) {
    deps.say?.(
      transferReportFile === undefined
        ? "The site is ready. The transfer's report again:"
        : `The site is ready. The transfer's report again (also in ${transferReportFile}):`,
    );
    for (const line of transferReport) deps.say?.(line);
  }
  // No worker can reach a database in this process's memory, so the app builds an export
  // itself (step 2.132): the one just asked for, after LOCAL_EXPORT_DELAY_MS.
  const exportBuild = madeUpExportBuild({
    transaction: database.commandTransaction(db, (scope) => ({
      jobs: database.jobsStore(scope),
      exports: database.exportsStore(scope),
    })),
    now: () => new Date(),
    delayMs: exportDelayMs,
    onError: (error) =>
      deps.warn?.('made_up_export_build_failed', {
        error: error instanceof Error ? error.name : 'unknown',
      }),
  });
  // Nor can it read an uploaded import: the app reads it right after the upload (step 2.75
  // fix 2), as the worker's `imports.run` does.
  const importRead = madeUpImportRead({
    transaction: database.commandTransaction(db, (scope) => ({
      jobs: database.jobsStore(scope),
      imports: database.importsStore(scope),
      scheduling: database.schedulingStore(scope),
      access: database.accessStore(scope),
      activity: database.activityLogStore(scope),
    })),
  });
  // Nor can it generate a schedule: the app does it right after Generate (step 2.360).
  const generation = madeUpGeneration({
    transaction: database.commandTransaction(db, (scope) => ({
      jobs: database.jobsStore(scope),
      scheduling: database.schedulingStore(scope),
      access: database.accessStore(scope),
      activity: database.activityLogStore(scope),
    })),
  });
  // Open for as long as the process runs; it holds nothing that must be kept.
  return databasePorts({
    database,
    db,
    signIn: signIn.signIn,
    signInMail: signIn.signInMail,
    botCheck: signIn.botCheck,
    log: options.log,
    warn: (message, fields) => deps.warn?.(message, fields),
    // The kept emails, and the seed leagues' people to sign in as by a code (step 2.96).
    // With them the ports answer only requests made on this computer, as the stand-in's.
    localTools: {
      tools: madeUpDatabaseTools(
        [
          ...(demoLeague ? madeUpPeopleLeagues(database) : database.seedLeagues),
          // The simulated league's owner, who acts for it (simulate-league.ts, step 2.236).
          // The transferred league's owner, who sees the draft (step 2.260), and its editor
          // (2.299 part 3, the editor's League settings).
          ...(transferred === undefined
            ? []
            : [
                {
                  slug: database.transferredLeague.slug,
                  name: database.transferredLeague.name,
                  owner: database.transferredLeague.owner,
                  members: [{ ...database.transferredLeague.editor, role: 'editor' as const }],
                },
              ]),
          // The simulated association's owner, of every one of its leagues (step 2.294).
          ...(playedAssociation === undefined
            ? []
            : playedAssociation.played
                .filter((p, k, all) => all.findIndex((q) => q.plan.slug === p.plan.slug) === k)
                .map((p) => ({
                  slug: p.plan.slug,
                  name: p.plan.name,
                  owner: p.plan.owner,
                  members: [],
                }))),
          ...(simulated === undefined
            ? []
            : [
                {
                  slug: simulated.plan.slug,
                  name: simulated.plan.name,
                  owner: database.simulatedOwner,
                  members: [],
                },
              ]),
        ],
        standInMember,
        signIn,
      ),
      publicBaseUrl: options.publicBaseUrl,
    },
    reportDesign: (message, fields) => deps.warn?.(message, fields),
    // No worker can reach a database in this process's memory, so the app sends the
    // invitation emails itself, to the made-up capture (step 2.97, record 086).
    // Nor can it build an export: the app does the worker's turn there too (step 2.132).
    buildQueuedExports: exportBuild.build,
    readQueuedImports: importRead.read,
    generateQueued: generation.generate,
    sendQueuedInvitations: madeUpInvitationMail({
      transaction: database.commandTransaction(db, (scope) => ({
        jobs: database.jobsStore(scope),
        leagues: database.leaguesStore(scope),
        access: database.accessStore(scope),
        activity: database.activityLogStore(scope),
      })),
      email: signIn.mail,
      siteOrigin: options.publicBaseUrl,
      sendingAddress: options.emailFrom,
      runDue: database.tableQueue(db).runDue,
      // An export's job it meets is built, never failed for want of a handler (S-144).
      // An import's job too (step 2.75 fix 2): found read, it does nothing.
      // A generation's job too (step 2.360): found done, it does nothing.
      alsoHandles: {
        [exportsBuildJob]: exportBuild.handler,
        [importsRunJob]: importRead.handler,
        [scheduleGenerateJob]: generation.handler,
      },
    }),
  });
}
