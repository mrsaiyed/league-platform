// The web app's error reports (step 2.209, T8 §7, T-86). Next.js hands every error a
// page, a route or an action throws on the server to instrumentation.ts's onRequestError,
// which passes it here. The reporter is the one the app started with (container.ts, from
// ERROR_REPORTS); before it has started, or if it never did, reports go nowhere.
//
// Of the request only its method and the route's pattern (`/[league]/admin`, not the
// address asked for) are kept: the address may hold a token in its query, and the headers
// hold cookies, the visitor's internet address and sign-in material. Its body is never read.
// What is kept still passes the scrubber in front of the reporter (redact.ts).
import { silentErrorReporter, type ErrorReporter } from '@srleagues/observability';

const key = '__srleaguesWebErrorReporter';
type Holder = { [key]?: ErrorReporter };

/** Kept on globalThis, as webPorts is: Next.js may load this file more than once. */
export function setWebErrorReporter(reporter: ErrorReporter): void {
  (globalThis as Holder)[key] = reporter;
}

export function webErrorReporter(): ErrorReporter {
  return (globalThis as Holder)[key] ?? silentErrorReporter();
}

/** What is read of the request Next.js names: its method only. */
export type ReportedRequest = { readonly method: string };

/** What is read of Next.js's context: which kind of route, and its pattern. */
export type ReportedRoute = {
  readonly routerKind: string;
  readonly routePath: string;
  readonly routeType: string;
};

/** Hands one server error to the reporter. Never throws. */
export function reportRequestError(
  error: unknown,
  request: ReportedRequest,
  route: ReportedRoute,
  reporter: ErrorReporter = webErrorReporter(),
): void {
  try {
    const digest =
      typeof error === 'object' && error !== null && 'digest' in error
        ? String((error as { digest: unknown }).digest)
        : undefined;
    reporter.capture(error, {
      tags: {
        program: 'web',
        method: String(request.method),
        routerKind: String(route.routerKind),
        routePath: String(route.routePath),
        routeType: String(route.routeType),
        ...(digest === undefined ? {} : { digest }),
      },
    });
  } catch {
    // Reporting a fault must not cause one.
  }
}
