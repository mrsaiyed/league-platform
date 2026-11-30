// Step 2.212 (T-576): the sign-in service in front of which the website may start while
// that service cannot answer. Start-up asks whether it confirms email addresses (step
// 2.115); when the answer is that it could not be reached or did not answer in time, the
// website starts all the same and serves visitors, and the service is wrapped here, shut:
// every call but the question itself throws SignInNotAvailable, so nobody is signed in,
// signed up or identified until the service has plainly answered "on". The question is
// asked again every 30 seconds (the timer is injected, so tests run a clock of their own)
// until it answers "on"; then the gate opens for as long as the process runs, with no
// restart. Any other answer keeps it shut and is reported by its kind, never with the
// service's own words.
import type { EmailConfirmation, SignInService } from '@srleagues/providers';

/** Thrown by every call through a shut gate; the flows turn it into plain words. */
export class SignInNotAvailable extends Error {
  constructor() {
    super('signing in is not available right now');
    this.name = 'SignInNotAvailable';
  }
}

/** How often the question is asked again while the gate is shut (T-576). */
export const askAgainMilliseconds = 30_000;

/** Runs `run` after `milliseconds`; the real one is setTimeout, never keeping the process up. */
export type Schedule = (run: () => void, milliseconds: number) => void;

export const realSchedule: Schedule = (run, milliseconds) => {
  setTimeout(run, milliseconds).unref();
};

export type SignInGate = {
  /** The service as the app uses it: shut until `open()` is true. */
  readonly signIn: SignInService;
  /** Whether the service has answered "on" (only then is anyone signed in). */
  readonly open: () => boolean;
};

export type SignInGateOptions = {
  readonly schedule?: Schedule;
  /** Each later answer that is not "on" (start-up already said why it started shut). */
  readonly stillShut?: (kind: string) => void;
  /** Once, when the service answers "on". */
  readonly opened?: () => void;
  /**
   * Once, the first time `stillShut` or `opened` throws; left out, `console.error` with
   * fixed words. The re-asking goes on whatever they do.
   */
  readonly reportFailed?: () => void;
};

/** Said once when a report of the gate's own throws (fixed words, nothing of the error). */
export const gateReportFailedLine = 'sign-in gate: a report failed; asking again all the same';

const reportFailedToConsole = (): void => {
  console.error(gateReportFailedLine);
};

function kindOf(answer: EmailConfirmation | undefined): string {
  if (answer === undefined) return 'question-failed';
  if (answer === 'off' || answer === 'on') return answer;
  return answer.unknown;
}

/**
 * Wraps `service` shut, and asks it again every 30 seconds until it answers "on". Only an
 * answer of "on" from the service's own question opens it: nothing else can.
 */
export function shutSignInUntilOn(
  service: SignInService,
  options: SignInGateOptions = {},
): SignInGate {
  const schedule = options.schedule ?? realSchedule;
  let isOpen = false;
  let reportFailed = false;

  const ask = async (): Promise<void> => {
    let answer: EmailConfirmation | undefined;
    try {
      answer = await service.emailConfirmation();
    } catch {
      answer = undefined;
    }
    if (answer === 'on') isOpen = true;
    try {
      if (isOpen) options.opened?.();
      else options.stillShut?.(kindOf(answer));
    } catch {
      // Step 2.212 (L2): a failing report never stops the re-asking nor ends the process.
      // Said once, by kind only; the callback's own words are never repeated.
      if (!reportFailed) {
        reportFailed = true;
        (options.reportFailed ?? reportFailedToConsole)();
      }
    } finally {
      if (!isOpen) schedule(() => void ask(), askAgainMilliseconds);
    }
  };
  schedule(() => void ask(), askAgainMilliseconds);

  // Every call of the service, each refused while shut. Listed by name so that a call the
  // service gains later is a type error here until it is listed too.
  const guarded = <K extends Exclude<keyof SignInService, 'emailConfirmation'>>(
    name: K,
  ): SignInService[K] =>
    ((...input: Parameters<SignInService[K]>) => {
      if (!isOpen) return Promise.reject(new SignInNotAvailable());
      return (service[name] as (...args: Parameters<SignInService[K]>) => unknown)(...input);
    }) as SignInService[K];

  const signIn: SignInService = {
    startSignUp: guarded('startSignUp'),
    startReset: guarded('startReset'),
    verifyCode: guarded('verifyCode'),
    setPassword: guarded('setPassword'),
    signIn: guarded('signIn'),
    startExternalSignIn: guarded('startExternalSignIn'),
    completeExternalSignIn: guarded('completeExternalSignIn'),
    identify: guarded('identify'),
    renew: guarded('renew'),
    confirmPassword: guarded('confirmPassword'),
    changePassword: guarded('changePassword'),
    startEmailChange: guarded('startEmailChange'),
    confirmEmailChange: guarded('confirmEmailChange'),
    signOut: guarded('signOut'),
    signOutEverywhere: guarded('signOutEverywhere'),
    removeUser: guarded('removeUser'),
    listSessions: guarded('listSessions'),
    emailConfirmation: () => service.emailConfirmation(),
  };
  return { signIn, open: () => isOpen };
}
