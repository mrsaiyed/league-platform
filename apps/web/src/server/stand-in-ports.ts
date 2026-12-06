// THE WEB APP'S LOCAL STAND-IN. FOR LOCAL WORK AND TESTS ONLY, NEVER FOR PRODUCTION.
//
// Made-up leagues and people held in this process's memory (T-201), so the shell can
// be opened and tested with no database and no sign-in service. container.ts uses it
// only when APP_ENV is local or test, and it refuses to be made for any other, or
// for a site address that is not this computer or a test name (PUBLIC_BASE_URL on
// localhost, 127.0.0.1, [::1], *.localhost or *.test), so a wrong APP_ENV on a real
// server still cannot hand out its made-up sign-ins.
//
// Being someone: the sign-in screens (step 1.14) run on the sign-in stand-in of
// packages/providers, in this process's memory, its emails caught by the email
// capture instead of sent (T-140). Beside it, the made-up people below are
// "signed in" when the browser's session cookie holds their made-up token, so the
// shell's checks can be someone who holds roles in the made-up leagues; nothing
// about that works outside this file. Since step 2.127 the made-up owner, scheduler,
// scorekeeper and coach, and the made-up member, also sign in through the form with a
// made-up password (stand-in-sign-ins.ts), so the product can be walked by tapping.
//
// Who holds what is read through the access module's own query (myAccess) on an
// in-memory transaction that cannot change it. Everything else a league holds is the
// one made-up world (stand-in-world.ts, seeded by stand-in-world-seed.ts), which every
// area reads and writes through the product's own commands; it is made again each time
// the server starts.
import {
  fail,
  myLeagues,
  ok,
  systemClock,
  type AccessTx,
  type OwnershipTx,
  readSiteFacts,
  type Clock,
  type CommandDeps,
  type EmailSender,
  type Grant,
  type Role,
  type Scope,
} from '@srleagues/core';
import {
  captureEmail,
  createLocalBotCheck,
  createMadeUpTurnstileBotCheck,
  createLocalLiveHub,
  createLocalSignInStandIn,
  type SessionIdentity,
} from '@srleagues/providers';
import { randomUUID } from 'node:crypto';
import { noAwards } from './awards.ts';
import { noSponsors } from './sponsors.ts';
// In alphabetical order by file, a new one in its place, never at the end (step 2.188). A
// new area's stand-in is wired in standInPorts beside the areas like it, not at the end.
import { accessOfVia } from './access-of.ts';
import type { OwnershipPorts } from './admin-access.ts';
import type { FoundLeague, LeagueById } from './context.ts';
import { keepingSender, readKeptEmails, type KeptEmail } from './kept-emails.ts';
import { liveListenAuthorize } from './live-listen.ts';
import type { CodeWatch } from './local-tools.ts';
import { runsOnMadeUpData } from './made-up-mode.ts';
import { namePolicyOf, namesShownOf } from './name-policy-of.ts';
import type { WebPorts } from './ports.ts';
import { createPlayPublisher } from './publish-plays.ts';
import { sharedRenewal } from './sign-in/renew-session.ts';
import { createSignInMail } from './sign-in/sign-in-mail.ts';
import { standInAdminAccess, standInOwnNames } from './stand-in-admin-access.ts';
import { standInAdminSettings } from './stand-in-admin-settings.ts';
import { standInAnswersTo, standInNamesOf, standInStatusOf } from './stand-in-league-states.ts';
import { standInAdminTeams } from './stand-in-admin-teams.ts';
import {
  castId,
  standInDraftProgramId,
  standInLeagues,
  standInPeople,
  standInSeedCast,
} from './stand-in-cast.ts';
import type { PicturedDesignKey } from './stand-in-designs.ts';
import { standInExports } from './stand-in-exports.ts';
import { standInFixtureImport } from './stand-in-fixture-import.ts';
import { standInGames } from './stand-in-games.ts';
import { standInLeagueSitesIn } from './stand-in-league-sites.ts';
import { standInMyLeagues } from './stand-in-my-leagues.ts';
import { standInPublicSchedule } from './stand-in-public-schedule.ts';
import { standInPublicStats } from './stand-in-public-stats.ts';
import { standInPublicTeams } from './stand-in-public-teams.ts';
import { standInSchedule } from './stand-in-schedule.ts';
import {
  madeUpAccountOf,
  standInMemberAccountId,
  standInStaffSignIns,
} from './stand-in-sign-ins.ts';
import { madeUpLeagues, standInOwlsTeamId } from './stand-in-world-seed.ts';
import { madeUpWorld } from './stand-in-world.ts';
import { binTeamOfFirstLeague } from './stand-in-world-binned-team.ts';
import { withScoringNames } from './stand-in-world-scoring-names.ts';
import { addUndatedGame } from './stand-in-world-undated-game.ts';
import { addSideAsTeamGame, playSideAsTeamGame } from './stand-in-world-side-as-team.ts';
import { addWalkUp } from './stand-in-world-walk-up.ts';
import { leaveWithoutCurrentSeason } from './stand-in-world-no-current-season.ts';
import { lockStandInLeague } from './stand-in-world-locked-league.ts';
import { startNotSetUp } from './stand-in-world-standings.ts';
import { answersOnlyHere, isLocalOrTestHost } from './this-computer.ts';
import type { TrackerPorts } from './tracker-ports.ts';

export { standInDraftProgramId, standInLeagues, standInPeople } from './stand-in-cast.ts';
type MadeUpPerson = { readonly accountId: string; readonly token: string };

/** How long "be this made-up person" waits for the code it asked for to be captured. */
const codeWaitMs = 5000;

const id = castId;

const { owner, scheduler, coach, scorekeeper } = standInPeople;

const grantOf = (
  n: number,
  accountId: string,
  role: Role,
  leagueId: string,
  scope: Scope = { type: 'league' },
) => ({
  leagueId,
  grant: {
    id: id(0xd0 + n),
    accountId,
    role,
    scope,
    grantedByAccountId: owner.accountId,
    revokedAt: null,
  } satisfies Grant,
});

/** Who holds what, beside each league's owner. */
const grants = [
  grantOf(1, scheduler.accountId, 'scheduler', standInLeagues.live.id),
  grantOf(2, scheduler.accountId, 'scheduler', standInLeagues.draft.id),
  grantOf(3, coach.accountId, 'coach', standInLeagues.live.id),
  grantOf(4, coach.accountId, 'coach', standInLeagues.draft.id),
  grantOf(5, scorekeeper.accountId, 'scorekeeper', standInLeagues.live.id),
  grantOf(6, scorekeeper.accountId, 'scorekeeper', standInLeagues.draft.id),
  grantOf(7, standInPeople.admin.accountId, 'admin', standInLeagues.draft.id),
  grantOf(8, standInPeople.registrar.accountId, 'registrar', standInLeagues.draft.id),
  grantOf(9, standInPeople.editor.accountId, 'editor', standInLeagues.draft.id),
  grantOf(10, standInPeople.clubAdmin.accountId, 'club_admin', standInLeagues.draft.id),
  grantOf(11, standInPeople.programScheduler.accountId, 'scheduler', standInLeagues.draft.id, {
    type: 'program',
    id: standInDraftProgramId,
  }),
  grantOf(12, standInPeople.otherAdmin.accountId, 'admin', standInLeagues.empty.id),
  // A scorekeeper still holding the role in an archived league is told it is archived,
  // not "no access" (step 2.33).
  grantOf(13, scorekeeper.accountId, 'scorekeeper', standInLeagues.archived.id),
  // A scheduler with a long address, in the first league only (step 2.157).
  grantOf(14, standInPeople.longAddress.accountId, 'scheduler', standInLeagues.live.id),
  // The Owls' coach, by a role on that one team (stand-in-world-seed.ts, adultTeams).
  grantOf(15, standInPeople.teamCoach.accountId, 'coach', standInLeagues.live.id, {
    type: 'team',
    id: standInOwlsTeamId,
  }),
  // An admin of one program of the draft league (step 2.227, T-474).
  grantOf(16, standInPeople.programAdmin.accountId, 'admin', standInLeagues.draft.id, {
    type: 'program',
    id: standInDraftProgramId,
  }),
  // The made-up person with no name yet (step 2.128), an admin of the empty league only.
  grantOf(17, standInPeople.unnamed.accountId, 'admin', standInLeagues.empty.id),
  // A second scorekeeper of the live league only (step 2.344): takes a game over.
  grantOf(18, standInPeople.secondScorekeeper.accountId, 'scorekeeper', standInLeagues.live.id),
];

const leagues: readonly (typeof standInLeagues)[keyof typeof standInLeagues][] =
  Object.values(standInLeagues);

const signedInAt = new Date('2026-11-01T10:00:00Z');

function identityOf(person: MadeUpPerson): SessionIdentity {
  return {
    accountId: person.accountId,
    email: `${person.token}@example.test`,
    emailConfirmed: true,
    sessionId: `session-${person.token}`,
    hasPassword: true,
    passwordEnteredAt: signedInAt,
    lastSignInAt: signedInAt,
  };
}

const notInTheShell = (what: string) => async (): Promise<never> => {
  throw new Error(`The web app's stand-in cannot ${what}: it only reads.`);
};

/** An access transaction over the made-up data, for one league; it only reads. */
function accessTx(leagueId: string): AccessTx {
  const found = leagues.find((l) => l.id === leagueId && !l.inBin);
  return {
    jobs: { enqueue: notInTheShell('record jobs') },
    activity: { record: notInTheShell('write the activity log'), list: async () => [] },
    access: {
      ownerAccountId: async () => found?.ownerAccountId,
      leagueStatus: async () => (found === undefined ? undefined : standInStatusOf(found)),
      activeGrantsOf: async (accountId) =>
        found === undefined
          ? []
          : grants
              .filter((g) => g.leagueId === found.id && g.grant.accountId === accountId)
              .map((g) => g.grant),
      programExists: async () => false,
      hasPendingInvitation: async () => false,
      createInvitation: notInTheShell('invite'),
      findInvitation: async () => undefined,
      findInvitationByTokenHash: async () => undefined,
      renewInvitation: notInTheShell('re-send invitations'),
      replaceInvitationLink: notInTheShell('make invitation links'),
      cancelInvitation: notInTheShell('cancel invitations'),
      erasePerson: notInTheShell('erase people'),
      acceptInvitation: notInTheShell('accept invitations'),
      createGrant: notInTheShell('give access'),
      findGrant: async () => undefined,
      revokeGrant: notInTheShell('remove access'),
      endScoringOf: notInTheShell('leave a league'),
      endOwnershipOfferTo: notInTheShell('end an offer of a league'),
      listGrants: async () =>
        found === undefined
          ? []
          : grants.filter((g) => g.leagueId === found.id).map((g) => g.grant),
      listOpenInvitations: async () => [],
      listUndeliveredInvitations: async () => [],
      liftEmailBlock: async () => false,
    },
  };
}

/** The stand-in's access transaction with the owner and no open offer; it only reads. */
function ownershipTx(leagueId: string): OwnershipTx {
  const tx = accessTx(leagueId);
  const read = async () => {
    const owner = await tx.access.ownerAccountId();
    return owner === undefined ? undefined : { ownerAccountId: owner, offer: null };
  };
  return {
    ...tx,
    ownership: {
      lockOwnership: read,
      readOwnership: read,
      lockAccounts: async () => (await read())?.ownerAccountId,
      offerOwnership: notInTheShell('hand a league over'),
      endOwnershipOffer: notInTheShell('end an offer of a league'),
      handOver: notInTheShell('hand a league over'),
    },
  };
}

/**
 * LOCAL_LIVE_SERVICE=on (step 2.116, T-996): a made-up real service for live updates, on a
 * name that can never be reached (.test). Only a browser test answers it, in the browser.
 */
export const madeUpLiveService = {
  url: 'https://live-service.example.test',
  publishableKey: 'sb_publishable_madeUpStandInPublicKey',
} as const;

export type StandInOptions = {
  /** APP_ENV: the stand-in refuses to be made for anything but local or test. */
  readonly appEnv: string;
  /** LOCAL_LIVE_SERVICE=on: pages carry madeUpLiveService's mark (step 2.116). */
  readonly liveService?: boolean;
  /** PUBLIC_BASE_URL: the stand-in refuses any host but this computer's or a test name. */
  readonly publicBaseUrl: string;
  /** Where the access module's T-196 lines go. */
  readonly log: CommandDeps<AccessTx>['log'];
  /** EMAIL_FROM, the sign-in emails' sending address. */
  readonly emailFrom: string;
  /** Where a sign-in email that could not be sent is reported: its kind only (T-86). */
  readonly warn?: (message: string, fields: { readonly kind: string }) => void;
  /**
   * LOCAL_DESIGN (local work and tests only): the first made-up league drawn under this
   * design, so every page can be pictured in every color set (scripts/shots.mjs).
   */
  readonly localDesign?: PicturedDesignKey | undefined;
  /** LOCAL_BOT_CHECK: the hidden-field stand-in (the default), or the made-up Turnstile. */
  readonly localBotCheck?: 'made-up-turnstile' | 'stand-in' | undefined;
  /**
   * LOCAL_NOW: the moment the one made-up world's clock starts at (step 2.179), so a test
   * runs as if at that hour; the world is seeded then and its clock runs on from there.
   * Only the world reads it; sign-in and sessions keep this computer's clock.
   */
  readonly worldStartsAt?: string;
  /**
   * LOCAL_BINNED_TEAM (step 2.180): the short name of a team of the first made-up league's
   * current season, put in the bin as the world is made, with its games and results.
   */
  readonly binnedTeam?: string;
  /**
   * LOCAL_NO_CURRENT_SEASON (step 2.130): the short name of a made-up league left with no
   * current season as the world is made, its seasons kept.
   */
  readonly noCurrentSeason?: string;
  /**
   * LOCAL_LOCKED_LEAGUE (step 2.167 fix 2): "<short name>:archived" or ":suspended", a
   * made-up live league put in that state as the server starts, its seasons kept.
   */
  readonly lockedLeague?: string;
  /**
   * LOCAL_UNDATED_GAME (step 2.129 fix 1): the short name of a made-up league given one
   * game with no date in a round of its current season as the world is made.
   */
  readonly undatedGame?: string;
  /**
   * LOCAL_WALK_UP (step 2.129 part 2): the short name of a made-up league given one walk-up
   * player with no age recorded, added at a scorer's table, as its world is made.
   */
  readonly walkUp?: string;
  /**
   * LOCAL_SIDE_AS_TEAM (step 2.342): the short name of a made-up league given one tracked
   * game ended with its away side kept as a team, as the transfer brings one.
   */
  readonly sideAsTeam?: string;
  /**
   * LOCAL_NOT_SET_UP (step 2.269): the short name of a made-up league that starts "not set
   * up", or several with commas between (step 2.277), so its owner is offered the set-up;
   * every other made-up league arrives set up.
   */
  readonly notSetUp?: string;
  /**
   * LOCAL_SCORING_NAMES (step 2.226): the short name of a made-up league made a youth
   * league, its game under way given a removed child (#12) and an adult shown as initials.
   */
  readonly scoringNames?: string;
  /**
   * The working folder's `.local/captured-email` (kept-emails.ts, step 2.96): once the app
   * has started, a copy of each email to a made-up address is written there for the kept
   * emails' page. Left out (the unit tests), nothing is written.
   */
  readonly keptEmailsFolder?: string | null;
};

/** A clock that reads `startsAt` now and runs on from it as this computer's does. */
function clockStartingAt(startsAt: string): Clock {
  const offset = Date.parse(startsAt) - Date.now();
  return { now: () => Date.now() + offset };
}

/**
 * A made-up member who signs in with a password on the sign-in stand-in, made when
 * the app starts (signUpMadeUpMember), so checks can compare an address that has an
 * account with one that has none (T-68). Its password is written here, on the stand-in and
 * on the made-up database alike, so in local work and tests the server listens on this
 * computer's loopback address only, whatever LOCAL_DATA says (scripts/web-listen.mjs).
 */
export const standInMember = {
  /** Their name on "be this made-up person" (step 2.96), on the stand-in and the made-up database. */
  name: 'Morgan Member',
  email: 'member@example.test',
  password: 'made-up member password',
} as const;

/** The made-up people who sign in with a password, for "be this made-up person" (step 2.96). */
function madeUpSignInChoices() {
  return [
    ...Object.entries(standInStaffSignIns).map(([key, made]) => ({
      key,
      name: made.name,
      email: made.email,
      password: made.password,
      accountId: standInPeople[made.person].accountId,
    })),
    {
      key: 'member',
      name: standInMember.name,
      email: standInMember.email,
      password: standInMember.password,
      accountId: standInMemberAccountId,
    },
  ];
}

export type StandInPorts = WebPorts & {
  /** Gives standInMember an account, through the sign-in service's own steps. */
  readonly signUpMadeUpMember: () => Promise<void>;
  /**
   * Gives the made-up staff who sign in with a password (stand-in-sign-ins.ts) their
   * accounts on the sign-in stand-in, through the same steps. The stand-in only.
   */
  readonly signUpMadeUpStaff: () => Promise<void>;
  /** Plays LOCAL_SIDE_AS_TEAM's game through the tracker's door (step 2.342); else nothing. */
  readonly playSideAsTeamGame: () => Promise<void>;
  /** From now on emails to made-up addresses are written to the kept emails' folder. */
  readonly startKeeping: () => void;
};

/** The sign-in stand-in and its emails, for the stand-in and for the made-up database. */
export type StandInSignIn = Pick<
  StandInPorts,
  'botCheck' | 'signIn' | 'signInMail' | 'signUpMadeUpMember'
> & {
  /** Gives one made-up address an account with this password, through the service's steps. */
  readonly signUpMadeUp: (email: string, password: string) => Promise<void>;
  /** The newest kept emails in the folder, newest first (the kept emails' page). */
  readonly keptEmails: () => Promise<readonly KeptEmail[]>;
  /**
   * Waits for the next email to `email`, captured in memory and kept, and the code in it,
   * from now on ("be this made-up person" on the made-up database, and the made-up people's
   * sign-ups).
   */
  readonly watchForCode: (email: string) => CodeWatch;
  /** From now on emails to made-up addresses are written to the folder (after startup). */
  readonly startKeeping: () => void;
  /**
   * The same capture the sign-in emails go to, which keeps a copy of each email to a
   * made-up address once started: the made-up database's invitation emails go here too
   * (step 2.97, made-up-invitation-mail.ts).
   */
  readonly mail: EmailSender;
};

/**
 * The sign-in screens' stand-in (record 031), with the same refusals as the stand-in
 * itself: local work and tests only, on this computer or a test name. The made-up
 * database (record 055) signs people in with it too.
 */
export function standInSignIn(options: StandInOptions): StandInSignIn {
  if (!runsOnMadeUpData(options.appEnv)) {
    throw new Error(
      `The web app's made-up stand-in is for local work and tests only, not "${options.appEnv}".`,
    );
  }
  if (!isLocalOrTestHost(options.publicBaseUrl)) {
    throw new Error(
      "The web app's made-up stand-in is for local work and tests only: PUBLIC_BASE_URL " +
        'must be on localhost, 127.0.0.1, [::1], or a name ending in .localhost or .test.',
    );
  }
  const now = () => new Date();
  const outbox = captureEmail({ now });
  // A copy of each email to a made-up address in the working folder, once started (step 2.96).
  const folder = options.keptEmailsFolder ?? null;
  const keeping = keepingSender(outbox, folder, {
    now,
    onNotKept: () => options.warn?.('email not kept', { kind: 'kept-email' }),
  });
  // Who waits for the next email to an address (watchForCode): told as each one is captured
  // and kept, so a code given is already on the kept emails page (step 2.234, GitHub).
  const waiting = new Set<{ readonly address: string; readonly arrived: (text: string) => void }>();
  const telling: EmailSender = {
    send: async (message) => {
      const sent = await keeping.sender.send(message);
      const address = message.to.trim().toLowerCase();
      for (const waiter of waiting) if (waiter.address === address) waiter.arrived(message.text);
      return sent;
    },
  };
  const signInMail = createSignInMail({
    sender: telling,
    fromAddress: options.emailFrom,
    siteOrigin: options.publicBaseUrl,
    onNoticeFailed: (kind) => options.warn?.('sign-in email not sent', { kind }),
    now,
  });
  const { service: signIn } = createLocalSignInStandIn({
    environment: options.appEnv === 'local' ? 'development' : 'test',
    // The sign-in stand-in also refuses NODE_ENV "production", but Next.js's built
    // server always sets that, the test server of npm run test:web included. The
    // guards above (APP_ENV local or test, and a site address on this computer or a
    // test name) are this app's, so the stand-in is told the APP_ENV (record 031).
    nodeEnv: options.appEnv,
    codeSender: signInMail.codeSender,
    returnOrigins: [options.publicBaseUrl],
    now,
  });
  // The code email is handed over without waiting (sign-in-mail.ts), so it may reach the
  // capture a moment after the ask returns: only an email captured after the watch was
  // made is taken, so an earlier email's code is never given (review of step 2.96, L9).
  const watchForCode = (email: string): CodeWatch => {
    const address = email.trim().toLowerCase();
    let settle: (text: string | undefined) => void = () => {};
    const next = new Promise<string | undefined>((resolve) => {
      settle = resolve;
    });
    const waiter = { address, arrived: (text: string) => settle(text) };
    waiting.add(waiter);
    const stop = () => {
      waiting.delete(waiter);
      settle(undefined);
    };
    return {
      stop,
      code: async () => {
        const timer = setTimeout(stop, codeWaitMs);
        const text = await next;
        clearTimeout(timer);
        waiting.delete(waiter);
        return /\b(\d{6})\b/.exec(text ?? '')?.[1];
      },
    };
  };
  const signUpMadeUp = async (email: string, password: string) => {
    const here = '127.0.0.1';
    const watch = watchForCode(email);
    const asked = await signIn.startSignUp({ email, networkAddress: here });
    if (!asked.ok) watch.stop();
    const code = await watch.code();
    if (!asked.ok || code === undefined) throw new Error('A made-up person got no code.');
    const proved = await signIn.verifyCode({ email, code, networkAddress: here });
    if (!proved.ok) throw new Error('A made-up person could not be proved.');
    const set = await signIn.setPassword({
      proof: proved.value.proof,
      password,
      device: { deviceId: 'made-up-person-device', label: 'made-up', networkAddress: here },
    });
    if (!set.ok) throw new Error('A made-up person could not choose a password.');
    await signIn.signOut({ accessToken: set.value.session.accessToken });
  };
  return {
    // The bot check's stand-in (record 081): it too refuses anything but local work and tests.
    botCheck:
      options.localBotCheck === 'made-up-turnstile'
        ? createMadeUpTurnstileBotCheck({ appEnv: options.appEnv })
        : createLocalBotCheck({ appEnv: options.appEnv }),
    signIn,
    signInMail,
    signUpMadeUp,
    signUpMadeUpMember: () => signUpMadeUp(standInMember.email, standInMember.password),
    keptEmails: async () => (folder === null ? [] : readKeptEmails(folder, options.publicBaseUrl)),
    watchForCode,
    startKeeping: keeping.startKeeping,
    mail: telling,
  };
}

export function standInPorts(options: StandInOptions): StandInPorts {
  const made = standInSignIn(options);
  const { botCheck, signIn, signInMail, signUpMadeUpMember, signUpMadeUp } = made;
  const people: readonly MadeUpPerson[] = Object.values(standInPeople);
  const now = () => new Date();
  const deps: CommandDeps<AccessTx> = {
    transaction: (context, work) => work(accessTx(context.leagueId)),
    events: [],
    log: options.log,
    now: () => performance.now(),
  };
  // Handing a league over (step 2.133 part 3): the stand-in reads the owner and that no
  // offer is open; it changes nothing (handing over runs on the made-up database).
  const ownershipDeps: OwnershipPorts = {
    ...deps,
    // Nothing here waits on a lock, so nothing meets a deadlock: run once.
    onceMoreOnDeadlock: (run) => run(),
    transaction: (context, work) => work(ownershipTx(context.leagueId)),
    events: [],
  };
  const findLeagueById = async (leagueId: string): Promise<LeagueById | undefined> => {
    const found = leagues.find((l) => l.id === leagueId && !l.inBin);
    return found === undefined
      ? undefined
      : { id: found.id, slug: standInNamesOf(found).slug, status: standInStatusOf(found) };
  };
  // The made-up world's own names (R-21, step 2.128): the made-up people, and the made-up
  // member (standInMember.name), have answered before (T-446), but for one
  // (standInPeople.unnamed), so the gate below asks only them and someone who signs up
  // through the form.
  const ownNames = standInOwnNames();
  const madeUpIds = new Set([
    ...Object.values(standInPeople)
      .filter((p) => p !== standInPeople.unnamed)
      .map((p) => p.accountId),
    standInMemberAccountId,
  ]);
  const identifyAccount: WebPorts['identify'] = async (accessToken) => {
    const person = people.find((p) => p.token === accessToken);
    if (person !== undefined) return ok(identityOf(person));
    const who = await signIn.identify({ accessToken });
    if (!who.ok) return who;
    // A made-up person who signed in through the form is their made-up account, by the
    // address the sign-in stand-in proved (stand-in-sign-ins.ts).
    const madeUp = madeUpAccountOf(who.value.email, standInMember.email, standInPeople);
    return madeUp === undefined ? who : ok({ ...who.value, accountId: madeUp });
  };
  const identify: WebPorts['identify'] = async (accessToken) => {
    const who = await identifyAccount(accessToken);
    if (!who.ok || madeUpIds.has(who.value.accountId)) return who;
    if (ownNames.names.has(who.value.accountId)) return who;
    return fail({ code: 'account-problem', problem: 'name-needed' });
  };
  const ownName: WebPorts['ownName'] = {
    accountOf: async (accessToken) => {
      const who = await identifyAccount(accessToken);
      return who.ok ? who.value.accountId : undefined;
    },
    read: async (accountId) => ownNames.names.get(accountId),
    store: ownNames,
  };
  const accessOf = accessOfVia(deps);
  // The one made-up world: every area below reads and writes the same rows (step 2.152).
  const clock =
    options.worldStartsAt === undefined ? systemClock : clockStartingAt(options.worldStartsAt);
  const worldLeagues = madeUpLeagues(standInSeedCast, new Date(clock.now()));
  if (options.binnedTeam !== undefined) binTeamOfFirstLeague(worldLeagues, options.binnedTeam);
  if (options.noCurrentSeason !== undefined) {
    leaveWithoutCurrentSeason(worldLeagues, options.noCurrentSeason);
  }
  if (options.lockedLeague !== undefined) {
    lockStandInLeague(Object.values(standInLeagues), options.lockedLeague);
  }
  for (const slug of options.notSetUp?.split(',') ?? []) startNotSetUp(worldLeagues, slug);
  if (options.undatedGame !== undefined) addUndatedGame(worldLeagues, options.undatedGame);
  if (options.walkUp !== undefined) addWalkUp(worldLeagues, options.walkUp);
  const sideAsTeamGame =
    options.sideAsTeam === undefined ? null : addSideAsTeamGame(worldLeagues, options.sideAsTeam);
  if (options.scoringNames !== undefined) {
    withScoringNames(worldLeagues, options.scoringNames, new Date(clock.now()).toISOString());
  }
  const world = madeUpWorld({
    leagues: worldLeagues,
    accessOf: (leagueId) => accessTx(leagueId).access,
    listGrantsOf: (leagueId) => accessTx(leagueId).access.listGrants,
    log: options.log,
    clock,
  });
  // The League settings screen's settings: every area reads them from the same world, and
  // the Privacy settings read who plays there and whether anyone is recorded as a child
  // from its rows too (record 065), so they never say something the public pages do not.
  const adminSettings = standInAdminSettings(world);
  const namePolicy = namePolicyOf(adminSettings.deps);
  // Who plays in each made-up league and how it shows names, read by every page that
  // shows a name (R-15).
  const namesShown = namesShownOf(namePolicy, world.audienceOf);
  const games = standInGames(world, {
    namesShownOf: namesShown,
    people: {
      [owner.accountId]: 'Olive Owner',
      [scheduler.accountId]: 'Sky Scheduler',
      [scorekeeper.accountId]: 'Sam Scorekeeper',
      [standInPeople.admin.accountId]: 'Avery Admin',
    },
  });
  // One live hub for this process (record 021): the tracker's endpoints publish to it,
  // and GET /api/v1/live lets a page listen, only to a league it may open.
  const hub = createLocalLiveHub({
    authorize: liveListenAuthorize({
      identify,
      findLeagueById,
      accessOf,
      newRequestId: () => randomUUID(),
    }),
  });
  const tracker: TrackerPorts = { ...games.tracker, publisher: hub };
  const leaguesOf = standInMyLeagues({
    leagues,
    accessOf: (leagueId) => accessTx(leagueId).access,
    // Roster places are the world's rows: the made-up coach is the person on a team of
    // each seeded league there (standInSeedCast.memberAccountId).
    world,
    // The made-up member who signs in with a password is no person in the world's rows.
    // They play in both public leagues, and in the draft league, which they may not see
    // before it is published (U-9).
    placesBeyondTheWorld: {
      [standInMemberAccountId]: [
        standInLeagues.live.id,
        standInLeagues.other.id,
        standInLeagues.draft.id,
      ],
    },
  });
  return {
    findLeague: async (shortName): Promise<FoundLeague | undefined> => {
      // A short name given up in League settings forwards as a former one does (step 2.125).
      const found = leagues.find((l) => standInAnswersTo(l, shortName));
      if (found === undefined) return undefined;
      const { slug } = standInNamesOf(found);
      return {
        leagueId: found.id,
        slug,
        status: standInStatusOf(found),
        inBin: found.inBin,
        forwarded: slug !== shortName,
      };
    },
    findLeagueById,
    // The stand-in's leagues are never deleted by an owner (step 2.133).
    heldDeletedLeague: async () => false,
    newRequestId: () => randomUUID(),
    identify,
    ownName,
    // The stand-in keeps no addresses of its own: the sign-in stand-in holds every one, and
    // itself answers a taken one as a free one (T-455, T-458).
    ownEmail: { isFree: async () => true, change: async () => 'changed' },
    // The stand-in's leagues have no owner among its accounts, and it keeps no account
    // records of its own: the sign-in stand-in holds them, and removeUser forgets them.
    ownAccount: {
      ownedLeagues: async () => ({ running: [], restorable: [] }),
      erase: async () => ({ kind: 'erased', endedRestore: [] }),
    },
    onceMoreOnDeadlock: (run) => run(),
    signIn,
    signInMail,
    botCheck,
    renewSession: sharedRenewal((refreshToken) => signIn.renew({ refreshToken }), now),
    accessOf,
    leaguesOfAccount: leaguesOf,
    // Every made-up league is a basketball league: the stand-in keeps no programs (step 2.292).
    sportsOfLeague: async (leagueId) =>
      leagues.some((l) => l.id === leagueId && !l.inBin) ? ['basketball'] : [],
    games,
    tracker,
    publishPlays: createPlayPublisher({
      ...tracker,
      warn: (message, fields) => options.warn?.(message, { kind: fields.reason }),
    }),
    liveFeed: (request) => hub.serve(request),
    // Pages listen to the local hub above; with LOCAL_LIVE_SERVICE=on they carry a made-up
    // real service's mark instead, which only a browser test answers (step 2.116, T-996).
    liveListening: options.liveService === true ? madeUpLiveService : null,
    emailStatus: null,
    madeUpWorld: true,
    // Local work and tests, never the test copy (step 2.205).
    testCopy: false,
    // The made-up world in memory: no database for the health check to ask.
    databaseCheck: null,
    // No worker beats beside the made-up world: the health answer says 'none'.
    workerFigures: null,
    // The made-up owner's cookie is in the code and the world takes writes. Other computers
    // cannot connect at all: the server listens on the loopback address alone
    // (scripts/web-listen.mjs). This keeps out what can still arrive on this computer
    // (review 2, M1): a request for another name, or one passed on by another server
    // (this-computer.ts). The local tools below need it too (step 2.96).
    answers: answersOnlyHere(options.publicBaseUrl),
    fixtureImport: standInFixtureImport(world),
    leagueSites: standInLeagueSitesIn(options.localDesign),
    // The notice and "do not index" (step 2.60), read as no one from the saved settings.
    siteFactsOf: (leagueId) =>
      adminSettings.deps.transaction({ leagueId, accountId: null, requestId: 'site-facts' }, (tx) =>
        readSiteFacts(tx.leagues),
      ),
    // The kept emails and "be this made-up person" (step 2.96): the made-up people who sign
    // in with a password, each with the leagues they may see, read as the front page reads
    // them (core's myLeagues over the same rows).
    localTools: {
      keptEmails: made.keptEmails,
      watchForCode: made.watchForCode,
      madeUpPeople: async () =>
        Promise.all(
          madeUpSignInChoices().map(async (choice) => ({
            key: choice.key,
            name: choice.name,
            email: choice.email,
            places: (await myLeagues(choice.accountId, () => leaguesOf(choice.accountId))).map(
              (league) => ({
                slug: league.slug,
                name: league.name,
                memberships: league.memberships,
              }),
            ),
          })),
        ),
      madeUpSignInOf: (key) => {
        const choice = madeUpSignInChoices().find((c) => c.key === key);
        return choice === undefined
          ? undefined
          : { kind: 'password', email: choice.email, password: choice.password };
      },
    },
    publicStats: standInPublicStats(world, namePolicy),
    // Exports are made on the database only (step 2.132): the stand-in holds none.
    exports: standInExports(accessTx, clock, options.log),
    adminAccess: standInAdminAccess(deps, ownershipDeps, world, ownNames),
    // The same made-up world's people, whom Admin → Teams puts on rosters (step 2.50).
    adminPeople: { deps: world.deps, putBack: world.deps },
    // The same made-up world's names, for the admin home's search box (step 2.129).
    adminSearch: { deps: world.deps },
    adminTeams: standInAdminTeams(world, accessOf),
    adminSettings,
    publicSchedule: standInPublicSchedule(world),
    scheduleAdmin: standInSchedule(world),
    publicTeams: standInPublicTeams(world),
    // The made-up stand-in keeps no logos (step 2.274): the pages draw initials and color.
    logos: {
      deps: null,
      logoFile: async () => undefined,
      logosOf: async () => [],
      crestOf: async () => undefined,
    },
    // The made-up stand-in keeps no awards (step 2.282): the awards page is "not found".
    awards: noAwards,
    // Nor sponsors (step 2.283): the sponsors page is "not found".
    sponsors: noSponsors,
    signUpMadeUpMember,
    startKeeping: made.startKeeping,
    signUpMadeUpStaff: async () => {
      for (const person of Object.values(standInStaffSignIns)) {
        await signUpMadeUp(person.email, person.password);
      }
    },
    playSideAsTeamGame: async () => {
      if (sideAsTeamGame !== null) {
        await playSideAsTeamGame(games.deps, owner.accountId, sideAsTeamGame);
      }
    },
  };
}
