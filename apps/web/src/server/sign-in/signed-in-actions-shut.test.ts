// Step 2.212 (M2): every server action and route that reaches the sign-in service goes
// through unlessSignInShut, so that while signing in is shut it says so in plain words
// instead of ending on an error page. Found by reading the files, not by a list kept by
// hand: a new action or route that reaches the service unwrapped fails here.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const webSource = join(import.meta.dirname, '..', '..');

function filesUnder(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) return filesUnder(path);
    return /\.tsx?$/.test(entry.name) && !/\.test(-helper)?\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

/** A server action file or a route. */
function isEntry(path: string, text: string): boolean {
  return text.startsWith("'use server'") || /[\\/]route\.ts$/.test(path);
}

/** Whether `text` calls the sign-in service: through the flows' deps or the service itself. */
const callsSignIn = (text: string): boolean =>
  /\bflowDeps\(\)/.test(text) || /\.signIn\.\w+\(/.test(text);

/** Each top-level function of `text`, by name, with its text up to the next one. */
function functionsOf(text: string): { name: string; exported: boolean; body: string }[] {
  const starts = [...text.matchAll(/^(export )?(?:async )?function (\w+)/gm)];
  return starts.map((match, i) => ({
    name: match[2] ?? '',
    exported: match[1] !== undefined,
    body: text.slice(match.index, starts[i + 1]?.index ?? text.length),
  }));
}

/**
 * The exported functions that reach the sign-in service, themselves or through a function
 * of the same file they call (as an action that wraps its own helper does).
 */
function reachingExports(text: string): { name: string; body: string }[] {
  const all = functionsOf(text);
  const reaching = new Set(all.filter((f) => callsSignIn(f.body)).map((f) => f.name));
  return all.filter(
    (f) =>
      f.exported &&
      (reaching.has(f.name) || [...reaching].some((name) => f.body.includes(`${name}(`))),
  );
}

const found = filesUnder(webSource)
  .map((path) => ({ path, text: readFileSync(path, 'utf8') }))
  .filter(({ path, text }) => isEntry(path, text) && callsSignIn(text))
  .flatMap(({ path, text }) =>
    reachingExports(text).map(({ name, body }) => ({
      at: `${relative(webSource, path).replaceAll('\\', '/')} ${name}`,
      wrapped: body.includes('unlessSignInShut('),
    })),
  );

describe('every action and route that reaches the sign-in service (step 2.212)', () => {
  it('finds the ones known today, so the search itself is not broken', () => {
    const at = found.map((f) => f.at);
    for (const known of [
      'server/sign-in/actions.ts signUpAction',
      'server/sign-in/actions.ts signOutAction',
      'server/sign-in/password-actions.ts changePasswordAction',
      'server/sign-in/email-actions.ts changeEmailAction',
      'app/(platform)/signin/google/route.ts GET',
      'features/access-area/invitation-actions.ts useAnotherAccountAction',
      'server/sign-in/local-actions.ts beMadeUpPersonAction',
    ]) {
      expect(at).toContain(known);
    }
  });

  it('wraps each in unlessSignInShut', () => {
    expect(found.filter((f) => !f.wrapped).map((f) => f.at)).toEqual([]);
  });
});
