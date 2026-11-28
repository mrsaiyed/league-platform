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

/** Whether a built file is one a browser is sent and reads as text. */
export const isShippedText = (file) => /\.(?:js|mjs|css|json|html|txt|map)$/.test(file);

/**
 * Every finding in `files`, a list of { file, text } (paths relative to the static folder).
 * Returns a list of { file, what, shown }.
 */
export function scanShipped(files) {
  const findings = [];
  for (const { file, text } of files) {
    for (const { value } of MADE_UP_SECRETS) {
      if (text.includes(value))
        findings.push({ file, what: 'a made-up secret value of the test setup', shown: value });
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
  `FAILED: apps/web/.next/static/${file} holds ${what} ("${shown}"): every visitor's browser is sent this file. A secret is read only on the server (T-30); find what put it in browser code.`;
