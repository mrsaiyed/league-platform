# 109 — Logs and error reports of our own

Date: 2026-12-05. Written in step 2.100 for the choices step 1.20 made and never recorded (stage 1 audit, finding R11); records T-1009. Later changes: T-651 (step 2.209, the `ERROR_REPORTS` setting). Decided by a builder (technical), for the lead to read at landing.

## What

- **One package, `packages/observability`, used only through its `index.ts`.** It holds the logger and the error reporter. It may import only `packages/contracts`; `packages/database`, `packages/providers` and the two apps may import it (`scripts/structure/config.mjs`, T2 §2).
- **No logging library.** The logger (`src/logging/logger.ts`) writes one JSON object per line to the process output, which the host collects: a level (`debug`, `info`, `warn`, `error`), the time, the message, fields, and the request ID carried by a child logger (T-196). It never throws: a broken sink loses the line and nothing else. A library such as pino would add a dependency (T-191) for about a hundred lines we can read whole.
- **Everything is scrubbed before it is written (T-86).** `src/logging/redact.ts` has two nets: a value under a sensitive key (email, name, password, token and the like) is replaced whatever it holds, and text that looks like an email address, a credential, a code, a phone number or a long secret is scrubbed wherever it appears. Free-text names cannot be recognised, so a field that could hold one is never passed in.
- **The error reporter is an interface with adapters.** `src/errors/error-reporter.ts` scrubs and groups each report by a fingerprint (T8 §7); the local adapter writes a report as one error-level log line; the Sentry adapter is written against the small part of Sentry's client it needs, so it imports no vendor library, and the app passes the real client in. Since T-651 a program picks `off` (the default) or `log` with `ERROR_REPORTS`.

## Why

- Logs and error reports are where personal details leak most easily, so the scrubbing sits in the one place every line passes through, not at each caller.
- Sentry needs the founder's account (T-201: no vendor account from here), so it stays behind the interface until then, as every outside service does (T-14).

## Not done yet

- **The Sentry adapter is unverified**: it has never run against Sentry. When the real client is wired, it must be configured with `sendDefaultPii` off and `beforeSend` and `beforeBreadcrumb` running the same scrubbing, or the vendor's own collection breaks T-86 (the note at the top of `sentry-adapter.ts`).
- Metrics helpers, named in the first T2 tree, were not built; nothing needs them yet.
