// Which error reporter a program gets, from its ERROR_REPORTS setting (step 2.209, record
// T-651). Left unset it is `off`: nothing is sent anywhere and nothing breaks; the program's
// own log lines are unchanged. `log` writes each report, scrubbed (T-86), as one error-level
// line, where the host's log alerts can find it. Sentry is not wired yet: its account is the
// founder's, and its adapter (sentry-adapter.ts) waits for the client the app passes in.
import type { Logger } from '../logging/logger.ts';
import { createErrorReporter, type ErrorReporter } from './error-reporter.ts';
import { loggerErrorReporter } from './local-adapter.ts';

/** The values ERROR_REPORTS takes, in both programs. */
export const errorReportChoices = ['off', 'log'] as const;

export type ErrorReportChoice = (typeof errorReportChoices)[number];

/** A reporter that keeps nothing: what `off` gives. */
export const silentErrorReporter = (): ErrorReporter => createErrorReporter(() => {});

export function errorReporterFor(choice: ErrorReportChoice, logger: Logger): ErrorReporter {
  return choice === 'log' ? loggerErrorReporter(logger) : silentErrorReporter();
}
