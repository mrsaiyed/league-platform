// The parts of scripts/shipped-pages-scan.mjs that can be tested by themselves
// (tests/shipped-pages-scan.test.mjs): what in the built web app's browser files
// (apps/web/.next/static) would be a secret sent to every visitor (T-30, T4 §12, step 2.99,
// T-538).
//
// Two kinds of finding: one of the made-up secret values the test setup gives the web app
// or holds in its own environment (MADE_UP_SECRETS, each with the file that sets it, which
// tests/shipped-pages-scan.test.mjs proves still sets it), and any of the committed-secret
// scan's shapes (scripts/secret-scan-rules.mjs), which no browser file may hold at all.
import { SHAPES } from './secret-scan-rules.mjs';

/**
 * The made-up secret values, or the fixed start of each where a test adds a run's own
 * ending, with the file that sets them. A public value (the Turnstile site key, made to be
 * seen) is not here.
 */
export const MADE_UP_SECRETS = [
  { value: 'postgres://shell-made-up:shell-made-up@', setIn: 'scripts/check-web-shell.mjs' },
  { value: 're_shell_made_up', setIn: 'scripts/check-web-shell.mjs' },
  { value: 'sk_shell_made_up', setIn: 'scripts/check-web-shell.mjs' },
  { value: 'whsec_shell_made_up', setIn: 'scripts/check-web-shell.mjs' },
  { value: 'shell-made-up-session-secret', setIn: 'scripts/check-web-shell.mjs' },
  { value: 'made-up-supabase-secret-key', setIn: 'tests/browser/test-copy-test.mjs' },
  { value: 'made-up-resend-key', setIn: 'tests/browser/test-copy-test.mjs' },
  { value: 'made-up-turnstile-secret', setIn: 'tests/browser/test-copy-test.mjs' },
  { value: 'sb_secret_fake_for_tests_only', setIn: 'apps/web/src/server/online-email.test.ts' },
];

/**
 * T-540: the settings the extra build (scripts/secret-env-build.mjs) has in its environment,
 * each a made-up value of its own, so a setting the build itself writes into browser code is
 * caught too, not only a value written into code. Every secret setting the web app reads is
 * here (tests/shipped-pages-scan.test.mjs reads apps/web/src to prove it); the public ones
 * (TURNSTILE_SITE_KEY, made to be seen) are not.
 */
export const BUILD_ENV_SECRETS = [
  {
    name: 'PLATFORM_DATABASE_URL',
    value: 'postgres://build-env-made-up:build-env-made-up-password@localhost:1/nowhere',
  },
  {
    name: 'DATABASE_URL',
    value: 'postgres://build-env-made-up-db:build-env-db-password@localhost:1/x',
  },
  { name: 'SUPABASE_SECRET_KEY', value: 'build-env-made-up-supabase-secret-key' },
  { name: 'RESEND_API_KEY', value: 'build-env-made-up-resend-key' },
  { name: 'EMAIL_CALLBACK_SECRET', value: 'build-env-made-up-email-callback-secret' },
  { name: 'STRIPE_SECRET_KEY', value: 'build-env-made-up-stripe-secret-key' },
  { name: 'STRIPE_WEBHOOK_SECRET', value: 'build-env-made-up-stripe-webhook-secret' },
  { name: 'SESSION_SECRET', value: 'build-env-made-up-session-secret-0123456789abcdef' },
  { name: 'TURNSTILE_SECRET_KEY', value: 'build-env-made-up-turnstile-secret-key' },
];

/** The setting names that are public by design and so not in BUILD_ENV_SECRETS. */
export const PUBLIC_SETTINGS = ['TURNSTILE_SITE_KEY', 'SUPABASE_PUBLISHABLE_KEY'];

/**
 * Whether a built file, its path relative to apps/web/.next, is one a browser is sent and
 * reads as text: the browser files under static/, the pages prerendered at build time under
 * server/app/ (html, the .rsc data a page change fetches, and .body answers), and every .rsc
 * outside the build's cache (M4). An answer made at request time is in no build output, so
 * no build scan can cover a setting a server component hands a client component then.
 */
export const isShippedText = (file) =>
  (file.startsWith('static/') && /\.(?:js|mjs|css|json|html|txt|map|rsc)$/.test(file)) ||
  (file.startsWith('server/app/') && /\.(?:html|rsc|body)$/.test(file)) ||
  (!file.startsWith('cache/') && file.endsWith('.rsc'));

/**
 * Every finding in `files`, a list of { file, text } (paths relative to apps/web/.next);
 * `buildEnv` is BUILD_ENV_SECRETS when the build had them in its environment (T-540).
 * Returns a list of { file, what, shown }.
 */
export function scanShipped(files, buildEnv = []) {
  const findings = [];
  for (const { file, text } of files) {
    for (const { value } of MADE_UP_SECRETS) {
      if (text.includes(value))
        findings.push({ file, what: 'a made-up secret value of the test setup', shown: value });
    }
    for (const { name, value } of buildEnv) {
      if (text.includes(value))
        findings.push({
          file,
          what: `the build's made-up ${name} setting`,
          shown: value.slice(0, 24),
        });
    }
    for (const { what, re } of SHAPES) {
      for (const match of text.matchAll(re))
        findings.push({ file, what, shown: `${match[0].slice(0, 12)}…` });
    }
  }
  return findings;
}

/** The sentence for a finding. */
export const findingLine = ({ file, what, shown }) =>
  `FAILED: apps/web/.next/${file} holds ${what} ("${shown}"): every visitor's browser is sent this file. A secret is read only on the server (T-30); find what put it in browser code.`;
