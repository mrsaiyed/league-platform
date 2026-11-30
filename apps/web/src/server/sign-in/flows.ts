// What each sign-in form does (step 1.14, P6 §2 and §5, T4 §3), as plain functions
// of the form's fields, the browser's cookies and the ports, so they are tested
// without a server (flows.test.ts). actions.ts calls them from Next.js and sends
// the browser where they answer.
//
// The rules they keep beyond the sign-in service's own:
// - T-68: what the browser is told and where it is sent never depends on whether an
//   account exists. Asking for a code always goes on to "enter your code"; a wrong
//   address and a wrong password are one problem.
// - T-69, T-70: the session lives in cookies the page cannot read; signing in again
//   on a device ends the session it had before.
// - T-70: a sign-in on a device the account has not used before emails the account;
//   a changed password emails it too (T-85) and has ended every other session.
// - A place to go after signing in is only ever a path on this site (safeReturnPath).
// - T4 §6: the bot check (record 081) stands in front of signing in with a password and
//   of asking for a code (sign-up and the forgotten password). A form it refuses goes
//   back to its screen before the sign-in service hears of it, so nothing is counted,
//   sent or set, and the answer is the same whether or not an account exists (T-68).
//   Only when our server cannot reach the check's service does password sign-in go on,
//   on the attempt limits alone (record 081, Q2: a game night must not hang on an outside
//   service; the check's own error-level line says so). Asking for a code stays closed
//   then, because it emails any address typed.
// - Step 2.205: on the test copy only, asking for a code (sign-up, the forgotten password,
//   a new code) takes only a made-up address, refused by its form before the bot check and
//   the sign-in service are asked (notTakenHere). Signing in with a password is untouched.
//   Google is off there too (googleOff): its account would bring a real Gmail address.
import { signInEmail } from '@srleagues/contracts';
import { platformUrl } from '@srleagues/core';
import {
  isMadeUpAddress,
  type BotCheck,
  type BotCheckAction,
  type BotCheckRefusal,
  type BotCheckWidget,
  type SessionTokens,
  type SignInService,
} from '@srleagues/providers';
import {
  clearSessionCookies,
  cookieNames,
  readFlow,
  readGoogleFlow,
  setSessionCookies,
  writeFlow,
  writeGoogleFlow,
  writeTypedEmail,
  type CookieJar,
} from './cookies.ts';
import { deviceOf, safeReturnPath, type Visit } from './device.ts';
import type { KnownDevices } from './known-device.ts';
import { screenUrl, withNotice, type Problem } from './problems.ts';
import type { SignInMail } from './sign-in-mail.ts';
import { SignInNotAvailable } from './sign-in-gate.ts';

export type FlowDeps = {
  readonly signIn: SignInService;
  readonly mail: SignInMail;
  /** The bot check in front of sign-in and asking for a code (T4 §6, record 081). */
  readonly botCheck: BotCheck;
  /** Whether the site is on HTTPS (PUBLIC_BASE_URL), so cookies are Secure. */
  readonly secureCookies: boolean;
  /** PUBLIC_BASE_URL, for Google's return address. */
  readonly siteOrigin: string;
  /**
   * Whether this is the test copy (the ports' `testCopy`, step 2.205): asking for a code
   * then takes only a made-up address, and refuses any other before anything is asked.
   */
  readonly testCopy: boolean;
  readonly now: () => Date;
  /**
   * Whether "Continue with Google" is set up here (GOOGLE_SIGN_IN, record 091). When it
   * is not, the screens draw no button and a hand-sent post is answered as a failed try.
   * Left out, it is.
   */
  readonly google?: boolean;
  /** Which devices have signed in to an address before (T-504, T-505). */
  readonly knownDevices: KnownDevices;
};

/** Where to send the browser next: one of our paths, or Google's address. */
export type FlowAnswer = { readonly to: string };

/**
 * Step 2.212 (T-576): a flow run while signing in is shut (sign-in-gate.ts) is answered on
 * its screen with "signing in is not available right now", whatever it had reached; no
 * cookie is set, since the shut service never answered. Any other failure is not ours to
 * word and goes on as before. A form of the account page gives `next`, its way back. Every
 * action and route that reaches the sign-in service goes through it (a list test,
 * signed-in-actions-shut.test.ts, fails on one that does not).
 */
export async function unlessSignInShut<T = FlowAnswer>(
  screen: 'signin' | 'signup',
  flow: () => Promise<T>,
  next?: string,
): Promise<T | FlowAnswer> {
  try {
    return await flow();
  } catch (error) {
    if (error instanceof SignInNotAvailable) {
      return {
        to: screenUrl(screen, {
          problem: 'signInUnavailable',
          ...(next === undefined ? {} : { next }),
        }),
      };
    }
    throw error;
  }
}

type Fields = Readonly<Record<string, string | undefined>>;

const goTo = (to: string): FlowAnswer => ({ to });
// Checked again here: a place to go may come back from a cookie, which the browser can change.
const afterSignIn = (next: string | null) => goTo(safeReturnPath(next) ?? platformUrl('account'));

/** A cookie's value; an empty one counts as none. */
const cookie = (jar: CookieJar, name: string): string | undefined => {
  const value = jar.get(name);
  return value === undefined || value === '' ? undefined : value;
};
const tooMany = (retryAfterSeconds: number): { problem: Problem; wait: number } => ({
  problem: 'tooManyAttempts',
  wait: retryAfterSeconds,
});

/**
 * The bot check's verdict on a form (record 081): undefined when it passed, else the
 * problem its screen shows. The answer is what the page's widget put in the form.
 */
async function botCheckProblem(
  action: BotCheckAction,
  fields: Fields,
  visit: Visit,
  deps: FlowDeps,
): Promise<Problem | undefined> {
  const verdict = await deps.botCheck.verify({
    answer: fields[deps.botCheck.widget.field] ?? '',
    action,
  });
  if (verdict.passed) return undefined;
  if (verdict.refusal === 'unreachable' && action === 'sign-in') return undefined;
  return botCheckProblems[verdict.refusal];
}

/** Each refusal of the check, as its screen says it (record 081: C2, F4). */
const botCheckProblems = {
  failed: 'botCheckFailed',
  missing: 'botCheckFailed',
  'did-not-load': 'botCheckDidNotLoad',
  unreachable: 'botCheckUnreachable',
  unavailable: 'botCheckUnavailable',
} as const satisfies Record<BotCheckRefusal, Problem>;

/**
 * The fields a form drawn with this bot check holds before anyone types: the stand-in's
 * answer (local work and tests), or nothing (Turnstile's answer is the browser's to add).
 * For flows run on the server as a form would be ("be this made-up person").
 */
export function botCheckFieldsDrawn(widget: BotCheckWidget): Readonly<Record<string, string>> {
  return widget.kind === 'stand-in' ? { [widget.field]: widget.passingAnswer } : {};
}

/** Sign-up (`sign-up`) or the forgotten-password route (`reset`): email a code (T-67). */
export async function askForCode(
  purpose: 'sign-up' | 'reset',
  fields: Fields,
  visit: Visit,
  deps: FlowDeps,
): Promise<FlowAnswer> {
  const page = purpose === 'sign-up' ? 'signup' : 'forgotPassword';
  const next = safeReturnPath(fields['next']);
  const address = fields['email'] ?? '';
  const notHere = notTakenHere(address, deps);
  if (notHere !== undefined) return goTo(screenUrl(page, { problem: notHere, next }));
  const refused = await botCheckProblem(purpose, fields, visit, deps);
  if (refused !== undefined) return goTo(screenUrl(page, { problem: refused, next }));
  return sendCode(purpose, address, next, page, visit, deps);
}

/**
 * The test copy's rule (step 2.205, T-13, T-201): it takes only an address on a name kept
 * for made-up mail (isMadeUpAddress), judged by the address's form alone, before the bot
 * check or the sign-in service is asked, so a stranger's address is never sent or stored
 * there. isMadeUpAddress takes only an address in the form the service reads
 * (signInEmail), tested as typed, so the gate is exactly the one rule the kept emails and
 * migration 0023 share (made-up-address-cases.json). A refused one that is not an address
 * is today's invalidEmail, asked of no one. The refusal is the same whether or not an
 * account exists (T-68). Undefined where the address is taken, and always off the test copy.
 */
function notTakenHere(address: string, deps: FlowDeps): Problem | undefined {
  if (!deps.testCopy || isMadeUpAddress(address)) return undefined;
  return signInEmail.safeParse(address).success ? 'onlyMadeUpAddresses' : 'invalidEmail';
}

/**
 * "Send a new code" on the code screen (T-67): a new code to the address being proved, for
 * the same purpose, behind the same bot check as asking for the first one (T4 §6). Its
 * refusals are shown on the code screen; with no flow under way, sign-up starts again.
 */
export async function resendCode(
  fields: Fields,
  visit: Visit,
  deps: FlowDeps,
): Promise<FlowAnswer> {
  const flow = readFlow(visit.jar);
  if (flow === undefined) return goTo(screenUrl('signup', { problem: 'codeExpired' }));
  // The flow's address was taken once; asked again, so no cookie can carry another past it.
  const notHere = notTakenHere(flow.email, deps);
  if (notHere !== undefined) return goTo(screenUrl('enterCode', { problem: notHere }));
  const refused = await botCheckProblem(flow.purpose, fields, visit, deps);
  if (refused !== undefined) return goTo(screenUrl('enterCode', { problem: refused }));
  return sendCode(flow.purpose, flow.email, flow.next, 'enterCode', visit, deps);
}

/** Asks the service for a code once the bot check has passed; refusals go back to `page`. */
async function sendCode(
  purpose: 'sign-up' | 'reset',
  address: string,
  next: string | null,
  page: 'enterCode' | 'forgotPassword' | 'signup',
  visit: Visit,
  deps: FlowDeps,
): Promise<FlowAnswer> {
  const input = {
    email: address,
    networkAddress: visit.networkAddress,
    knownDevice: vouched(address, visit, deps),
  };
  const asked =
    purpose === 'sign-up'
      ? await deps.signIn.startSignUp(input)
      : await deps.signIn.startReset(input);
  if (!asked.ok) {
    const error = asked.error;
    if (error.code === 'too-many-attempts') {
      return goTo(screenUrl(page, { ...tooMany(error.retryAfterSeconds), next }));
    }
    const problem: Problem = error.code === 'invalid-email' ? 'invalidEmail' : 'codeNotSent';
    return goTo(screenUrl(page, { problem, next }));
  }
  // The service accepted the address, so it is one; kept as the service keeps it.
  const email = signInEmail.parse(input.email);
  writeFlow(
    visit.jar,
    { purpose, email, minutes: asked.value.codeValidMinutes, next },
    deps.secureCookies,
  );
  // Asked again from the code screen, the person stays there and is told so (step 2.163, M24).
  if (page === 'enterCode') return goTo(screenUrl('enterCode', { notice: 'codeSentAgain' }));
  return goTo(platformUrl('enterCode'));
}

/**
 * This device's id when it has signed in to `address` before (T-504): read, never made,
 * so asking for a code or typing one sets no device cookie.
 */
function vouched(address: string, visit: Visit, deps: FlowDeps): string | undefined {
  const deviceId = visit.jar.get(cookieNames.device);
  return deviceId === undefined ? undefined : deps.knownDevices.vouch(visit.jar, address, deviceId);
}

/** The 6-digit code from the email. */
export async function enterCode(fields: Fields, visit: Visit, deps: FlowDeps): Promise<FlowAnswer> {
  const flow = readFlow(visit.jar);
  if (flow === undefined) return goTo(screenUrl('signup', { problem: 'codeExpired' }));
  const checked = await deps.signIn.verifyCode({
    email: flow.email,
    code: fields['code'] ?? '',
    networkAddress: visit.networkAddress,
    knownDevice: vouched(flow.email, visit, deps),
  });
  if (!checked.ok) {
    const error = checked.error;
    if (error.code === 'too-many-attempts') {
      return goTo(
        error.retryAfterSeconds === undefined
          ? screenUrl('enterCode', { problem: 'codeUsedUp' })
          : screenUrl('enterCode', tooMany(error.retryAfterSeconds)),
      );
    }
    const problem: Problem = error.code === 'code-wrong' ? 'codeWrong' : 'codeExpired';
    return goTo(screenUrl('enterCode', { problem }));
  }
  // Whether the address already had an account is known only now, to whoever holds the
  // mailbox (R-31): the password screen says what saving will do.
  writeFlow(
    visit.jar,
    { ...flow, proof: checked.value.proof, existing: checked.value.accountExists },
    deps.secureCookies,
  );
  return goTo(platformUrl('choosePassword'));
}

/** The new password: creates the account or replaces its password, and signs in. */
export async function choosePassword(
  fields: Fields,
  visit: Visit,
  deps: FlowDeps,
): Promise<FlowAnswer> {
  const flow = readFlow(visit.jar);
  if (flow?.proof === undefined) return goTo(screenUrl('signup', { problem: 'proofInvalid' }));
  const device = deviceOf(visit, deps.secureCookies);
  const set = await deps.signIn.setPassword({
    proof: flow.proof,
    password: fields['password'] ?? '',
    device,
  });
  if (!set.ok) {
    switch (set.error.code) {
      case 'proof-invalid':
        visit.jar.delete(cookieNames.flow);
        return goTo(
          screenUrl(flow.purpose === 'sign-up' ? 'signup' : 'forgotPassword', {
            problem: 'proofInvalid',
          }),
        );
      case 'password-too-short':
        return goTo(screenUrl('choosePassword', { problem: 'passwordTooShort' }));
      case 'password-too-long':
        return goTo(screenUrl('choosePassword', { problem: 'passwordTooLong' }));
      case 'password-leaked':
        return goTo(screenUrl('choosePassword', { problem: 'passwordLeaked' }));
    }
  }
  await startSession(visit.jar, set.value.session, deps);
  deps.knownDevices.remember(visit.jar, flow.email, device.deviceId, deps.secureCookies);
  // A changed password has ended every other session: the account hears of it (T-85),
  // at the address the service holds for it, never one read from a cookie. A new
  // account has nothing to warn about.
  if (set.value.outcome === 'password-changed') {
    const who = await deps.signIn.identify({ accessToken: set.value.session.accessToken });
    if (who.ok) await deps.mail.passwordChanged(who.value.email, deps.now());
  }
  return afterSignIn(flow.next);
}

/** Email and password. */
export async function signInWithPassword(
  fields: Fields,
  visit: Visit,
  deps: FlowDeps,
): Promise<FlowAnswer> {
  const next = safeReturnPath(fields['next']);
  // Before the device cookie too: a refused form sets nothing.
  const refused = await botCheckProblem('sign-in', fields, visit, deps);
  if (refused !== undefined) return goTo(screenUrl('signin', { problem: refused, next }));
  const device = deviceOf(visit, deps.secureCookies);
  const typed = fields['email'] ?? '';
  const signed = await deps.signIn.signIn({
    email: typed,
    password: fields['password'] ?? '',
    device,
    knownDevice: deps.knownDevices.vouch(visit.jar, typed, device.deviceId),
  });
  if (!signed.ok) {
    const error = signed.error;
    // The address typed is kept for the screen to fill in again (M28), whatever the
    // answer and whether or not it has an account (T-68): never in the address bar.
    writeTypedEmail(visit.jar, fields['email'] ?? '', deps.secureCookies);
    return goTo(
      error.code === 'too-many-attempts'
        ? screenUrl('signin', { ...tooMany(error.retryAfterSeconds), next })
        : screenUrl('signin', { problem: 'wrongEmailOrPassword', next }),
    );
  }
  await startSession(visit.jar, signed.value.session, deps);
  deps.knownDevices.remember(visit.jar, typed, device.deviceId, deps.secureCookies);
  // To the address the service holds for the account, never the one typed (T-70).
  if (signed.value.newDevice) {
    const who = await deps.signIn.identify({ accessToken: signed.value.session.accessToken });
    if (who.ok) await deps.mail.newDevice(who.value.email, device.label, deps.now());
  }
  return afterSignIn(next);
}

/**
 * "Continue with Google": off to Google, which sends the browser back to googleReturn. Not
 * on the test copy (step 2.205, T-13, T-201): an account made there would hold a real
 * Gmail address, so it is refused before the sign-in service is asked (its screens do not
 * show the button there either).
 */
export async function startGoogle(
  fields: Fields,
  visit: Visit,
  deps: FlowDeps,
): Promise<FlowAnswer> {
  const next = safeReturnPath(fields['next']);
  if (deps.testCopy) return goTo(screenUrl('signin', { problem: 'googleOff', next }));
  if (deps.google === false) return goTo(screenUrl('signin', { problem: 'googleFailed', next }));
  const started = await deps.signIn.startExternalSignIn({
    provider: 'google',
    returnAddress: deps.siteOrigin + platformUrl('googleReturn'),
  });
  if (!started.ok) return goTo(screenUrl('signin', { problem: 'googleFailed', next }));
  writeGoogleFlow(visit.jar, { verifier: started.value.verifier, next }, deps.secureCookies);
  return goTo(started.value.redirectTo);
}

/** Google sent the browser back with a code. On the test copy, never taken (startGoogle). */
export async function finishGoogle(
  code: string,
  visit: Visit,
  deps: FlowDeps,
): Promise<FlowAnswer> {
  const flow = readGoogleFlow(visit.jar);
  visit.jar.delete(cookieNames.google);
  if (deps.testCopy) return goTo(screenUrl('signin', { problem: 'googleOff' }));
  if (flow === undefined || code === '') {
    return goTo(screenUrl('signin', { problem: 'googleFailed' }));
  }
  const device = deviceOf(visit, deps.secureCookies);
  const done = await deps.signIn.completeExternalSignIn({
    provider: 'google',
    code,
    verifier: flow.verifier,
    device,
  });
  if (!done.ok) return goTo(screenUrl('signin', { problem: 'googleFailed', next: flow.next }));
  await startSession(visit.jar, done.value.session, deps);
  const who = await deps.signIn.identify({ accessToken: done.value.session.accessToken });
  if (who.ok) {
    deps.knownDevices.remember(visit.jar, who.value.email, device.deviceId, deps.secureCookies);
    if (done.value.newDevice && done.value.outcome === 'signed-in') {
      await deps.mail.newDevice(who.value.email, device.label, deps.now());
    }
  }
  return afterSignIn(flow.next);
}

/** The password again before a sensitive action (T-70). */
export async function confirmPassword(
  fields: Fields,
  visit: Visit,
  deps: FlowDeps,
): Promise<FlowAnswer> {
  const next = safeReturnPath(fields['next']);
  const accessToken = cookie(visit.jar, cookieNames.session);
  if (accessToken === undefined) {
    return goTo(screenUrl('signin', { problem: 'signInAgain', next }));
  }
  const confirmed = await deps.signIn.confirmPassword({
    accessToken,
    password: fields['password'] ?? '',
    networkAddress: visit.networkAddress,
  });
  if (confirmed.ok) return afterSignIn(next);
  const error = confirmed.error;
  switch (error.code) {
    case 'wrong-password':
      return goTo(screenUrl('confirmPassword', { problem: 'wrongPassword', next }));
    case 'no-password':
      return goTo(screenUrl('confirmPassword', { problem: 'noPassword', next }));
    case 'too-many-attempts':
      return goTo(screenUrl('confirmPassword', { ...tooMany(error.retryAfterSeconds), next }));
    case 'access-expired':
    case 'session-ended':
      // Ended on the server too, as signing out does: the renewing token must not outlive it.
      await endSessionIn(visit.jar, deps);
      return goTo(screenUrl('signin', { problem: 'signInAgain', next }));
  }
}

/** What a password typed on a dangerous action's own form came to (T-625). */
export type TypedPasswordCheck =
  | { readonly kind: 'confirmed' }
  | { readonly kind: 'wrong-password' }
  | { readonly kind: 'no-password' }
  | { readonly kind: 'too-many-attempts'; readonly retryAfterSeconds: number }
  | { readonly kind: 'sign-in-again' };

/**
 * The password typed on the form of a dangerous action itself, such as deleting a league
 * (T-625): checked exactly as the password-again screen checks it (T-70), its wrong
 * guesses counted the same, and a session that has ended is ended on this device too.
 */
export async function checkTypedPassword(
  password: string,
  visit: Visit,
  deps: FlowDeps,
): Promise<TypedPasswordCheck> {
  const accessToken = cookie(visit.jar, cookieNames.session);
  if (accessToken === undefined) return { kind: 'sign-in-again' };
  const confirmed = await deps.signIn.confirmPassword({
    accessToken,
    password,
    networkAddress: visit.networkAddress,
  });
  if (confirmed.ok) return { kind: 'confirmed' };
  const error = confirmed.error;
  switch (error.code) {
    case 'wrong-password':
    case 'no-password':
      return { kind: error.code };
    case 'too-many-attempts':
      return { kind: 'too-many-attempts', retryAfterSeconds: error.retryAfterSeconds };
    case 'access-expired':
    case 'session-ended':
      await endSessionIn(visit.jar, deps);
      return { kind: 'sign-in-again' };
  }
}

/**
 * Signs this device out. Harmless with no session. The person is left where they were
 * (R-30), told "You are signed out.": on the page the form names (`next`, checked again
 * here), or our front page when it names none. A staff page (`staff`: the admin, the
 * scoring page) asks a signed-out person to sign in (U-15), so it becomes the sign-in
 * screen, which says so and brings them back to it.
 */
export async function signOut(fields: Fields, visit: Visit, deps: FlowDeps): Promise<FlowAnswer> {
  await endSessionIn(visit.jar, deps);
  const next = safeReturnPath(fields['next']);
  if (next !== null && fields['staff'] === 'yes') {
    return goTo(screenUrl('signin', { notice: 'signedOut', next }));
  }
  return goTo(withNotice(next ?? platformUrl('home'), 'signedOut'));
}

/**
 * Ends every session of the account, this one too (T-71), and leaves the person on our
 * front page, saying so. When this device's own session had already ended (signed out
 * from elsewhere, or by a changed password), this device is signed out and the person
 * is told just that (M30): nothing is claimed about the others. Only when the service
 * could not do it for a session that was alive are they told it failed, and never that
 * it worked.
 */
export async function signOutEverywhere(visit: Visit, deps: FlowDeps): Promise<FlowAnswer> {
  const accessToken = cookie(visit.jar, cookieNames.session);
  const ended =
    accessToken === undefined
      ? undefined
      : await deps.signIn.signOutEverywhere({ accessToken, keepThisSession: false });
  await endSessionIn(visit.jar, deps);
  if (ended === undefined || (!ended.ok && ended.error.code === 'session-ended')) {
    return goTo(screenUrl('home', { notice: 'alreadySignedOut' }));
  }
  if (!ended.ok) {
    return goTo(
      screenUrl('signin', { problem: 'signOutEverywhereFailed', next: platformUrl('account') }),
    );
  }
  return goTo(screenUrl('home', { notice: 'signedOutEverywhere' }));
}

/** Puts a new session in the cookies, ending the one this device had before. */
async function startSession(jar: CookieJar, session: SessionTokens, deps: FlowDeps) {
  await endSessionIn(jar, deps);
  setSessionCookies(jar, session, deps.secureCookies, deps.now());
}

/**
 * Ends this device's session, if any, and forgets any sign-up or reset under way and any
 * address typed into a refused sign-in, so a shared device keeps no one's address.
 */
export async function endSessionIn(jar: CookieJar, deps: FlowDeps) {
  const refreshToken = cookie(jar, cookieNames.renew);
  const accessToken = cookie(jar, cookieNames.session);
  try {
    if (refreshToken !== undefined) await deps.signIn.signOut({ refreshToken });
    else if (accessToken !== undefined) await deps.signIn.signOut({ accessToken });
  } catch (error) {
    // Step 2.212 (T-576 amended): while signing in is shut the service's side is skipped,
    // and our cookies are cleared all the same. Any other failure goes on as before.
    if (!(error instanceof SignInNotAvailable)) throw error;
  }
  clearSessionCookies(jar);
  jar.delete(cookieNames.flow);
  jar.delete(cookieNames.typed);
}
