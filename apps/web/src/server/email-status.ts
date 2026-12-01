// POST /api/v1/email/status: the email service calling us back (step 2.137, T7 §2
// `email.status`, N-10, T-865). Nothing in a message is believed until its signature
// proves it (providers' emailCallbacks); a forged or unsigned one is refused with 401 and
// records nothing. A proved one about something we do not record is answered 200, so the
// service does not send it again; a proved outcome is recorded in the transaction of the
// league its signed tags name, with no account, and answered 200 whether it was new or the
// same again. One for no delivery we know answers 503, so the service sends it again: the
// job writes its delivery row just after the send, and a callback can arrive first (fix 1,
// L1); the service stops after its own last try. A fault answers 500, so the service tries
// again (recording is safe to repeat). No answer carries anything from the message.
import type { EmailCallback, EmailCallbackChecker, EmailOutcomeRecorded } from '@srleagues/core';

export type EmailStatusDeps = {
  readonly checker: EmailCallbackChecker;
  readonly record: (callback: EmailCallback) => Promise<EmailOutcomeRecorded>;
};

/** The longest message taken: the service's are a few hundred bytes. */
const mostBytes = 64 * 1024;

function answer(status: number, error?: string): Response {
  return Response.json(error === undefined ? { ok: true } : { error }, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

export function emailStatusHandler(deps: EmailStatusDeps): (request: Request) => Promise<Response> {
  return async (request) => {
    if (request.method !== 'POST') return answer(405, 'method-not-allowed');
    const length = Number(request.headers.get('content-length') ?? '0');
    if (length > mostBytes) return answer(413, 'too-large');
    const body = await request.text();
    if (new TextEncoder().encode(body).length > mostBytes) return answer(413, 'too-large');
    const checked = deps.checker.check(body, request.headers);
    if (checked.kind === 'refused') return answer(401, 'not-signed');
    if (checked.kind === 'ignored') return answer(200);
    let recorded: EmailOutcomeRecorded;
    try {
      recorded = await deps.record(checked.callback);
    } catch {
      return answer(500, 'not-recorded');
    }
    return recorded === 'unknown' ? answer(503, 'not-known-yet') : answer(200);
  };
}
