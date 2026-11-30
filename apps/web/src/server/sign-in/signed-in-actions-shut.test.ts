// Step 2.212 (M2, made hard to pass by accident at the close): every file under
// apps/web/src that names the ports' sign-in service (`signIn`), their renewal
// (`renewSession`) or the flows' deps (`flowDeps()`), so that while signing in is shut it says
// so in plain words instead of ending on an error page. Actions, routes, pages, `.ts` and
// `.tsx` alike: such a file passes only if every such name in its code is inside an
// `unlessSignInShut(...)` call, or the file is on the short reviewed list below with its
// reason. A new file that names them anywhere else fails here.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const webSource = join(import.meta.dirname, '..', '..');

/** Reviewed by hand: each names the service, but not as an entry a person reaches unwrapped. */
const reviewed: Readonly<Record<string, string>> = {
  'server/ports.ts': 'declares the ports; calls nothing',
  'server/database-ports.ts':
    'builds the ports around the gated service; calls it only to identify',
  'server/stand-in-ports.ts': 'builds the stand-in ports (made-up people, never shut)',
  'server/made-up-database-people.ts': "the stand-in's made-up mail, not the service",
  'server/startup.ts': 'puts the gate around the service at start',
  'server/sign-in/sign-in-gate.ts': 'the gate itself: refuses every call while shut',
  'server/health.ts': 'a field of the health answer named signIn, not the service',
  'server/sign-in/next-visit.ts': 'flowDeps itself: hands the ports on; every caller is checked',
  'server/sign-in/flows.ts': 'the flows, reached only through the checked actions and route',
  'server/sign-in/change-own-password.ts': "a command: the service is its caller's, checked",
  'server/sign-in/start-own-email-change.ts': "a command: the service is its caller's, checked",
  'server/sign-in/confirm-own-email-change.ts': "a command: the service is its caller's, checked",
  'server/sign-in/delete-own-account.ts':
    "the account's deletion: the service is its caller's, checked",
  'features/tracker/tracker-opening.tsx': 'a link named signIn, not the service',
  'proxy.ts': "the renewal: renewIfDue's catch keeps the cookies and serves a visitor",
  'app/(platform)/account/page.tsx':
    'answers the problem screen while shut before it lists sessions',
};

function filesUnder(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) return filesUnder(path);
    return /\.tsx?$/.test(entry.name) && !/\.test(-helper)?\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

/**
 * `text` with comments and the insides of strings blanked (same length, so places match):
 * a message key such as 'signIn.submit' is not the service. Template text is blanked, the
 * code in its `${...}` is kept.
 */
function codeOnly(text: string): string {
  const out = [...text];
  const blank = (from: number, to: number) => {
    for (let k = from; k < to; k += 1) if (out[k] !== '\n') out[k] = ' ';
  };
  const templates: number[] = []; // brace depth at each open `${`
  let depth = 0;
  let i = 0;
  const inTemplate = (start: number): number => {
    // From just after a backtick or a closing `}` of `${`, to the end of the text part.
    let j = start;
    while (j < text.length && text[j] !== '`' && !(text[j] === '$' && text[j + 1] === '{')) {
      j += text[j] === '\\' ? 2 : 1;
    }
    blank(start, Math.min(j, text.length));
    if (text[j] === '$') {
      templates.push(depth);
      depth += 1;
      return j + 2;
    }
    return j + 1;
  };
  while (i < text.length) {
    const c = text[i];
    if (c === '/' && text[i + 1] === '/') {
      const end = text.indexOf('\n', i);
      const to = end === -1 ? text.length : end;
      blank(i, to);
      i = to;
    } else if (c === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      const to = end === -1 ? text.length : end + 2;
      blank(i, to);
      i = to;
    } else if (c === "'" || c === '"') {
      let j = i + 1;
      while (j < text.length && text[j] !== c && text[j] !== '\n') j += text[j] === '\\' ? 2 : 1;
      blank(i + 1, j);
      i = j + 1;
    } else if (c === '`') {
      i = inTemplate(i + 1);
    } else if (c === '{') {
      depth += 1;
      i += 1;
    } else if (c === '}') {
      depth -= 1;
      if (templates.length > 0 && templates[templates.length - 1] === depth) {
        templates.pop();
        i = inTemplate(i + 1);
      } else i += 1;
    } else i += 1;
  }
  return out.join('');
}

/** Where `code` names the service, the renewal, or calls the flows' deps. */
const namings = (code: string): number[] =>
  [...code.matchAll(/\b(?:signIn|renewSession)\b|\bflowDeps\s*\(/g)].map((m) => m.index);

/** The spans of the arguments of every `unlessSignInShut(...)` call in `code`. */
function wrappedSpans(code: string): [number, number][] {
  return [...code.matchAll(/\bunlessSignInShut\s*(?:<[^>]*>)?\s*\(/g)].map((m) => {
    const open = m.index + m[0].length;
    let level = 1;
    let j = open;
    while (j < code.length && level > 0) {
      if (code[j] === '(') level += 1;
      else if (code[j] === ')') level -= 1;
      j += 1;
    }
    return [open, j];
  });
}

/** Each file that names them, and whether every naming is inside `unlessSignInShut`. */
function namingFiles(root: string): { at: string; wrapped: boolean }[] {
  return filesUnder(root).flatMap((path) => {
    const code = codeOnly(readFileSync(path, 'utf8'));
    const at = namings(code);
    if (at.length === 0) return [];
    const spans = wrappedSpans(code);
    return [
      {
        at: relative(root, path).replaceAll('\\', '/'),
        wrapped: at.every((p) => spans.some(([from, to]) => p >= from && p < to)),
      },
    ];
  });
}

const found = namingFiles(webSource);

describe('every file that reaches the sign-in service (step 2.212)', () => {
  it('finds the wrapped ones known today, so the search itself is not broken', () => {
    const wrapped = found.filter((f) => f.wrapped).map((f) => f.at);
    for (const known of [
      'server/sign-in/actions.ts',
      'server/sign-in/password-actions.ts',
      'server/sign-in/email-actions.ts',
      'server/sign-in/local-actions.ts',
      'app/(platform)/signin/google/route.ts',
      'features/access-area/invitation-actions.ts',
    ]) {
      expect(wrapped).toContain(known);
    }
  });

  it('names every reviewed file, so the list holds nothing stale', () => {
    const at = found.map((f) => f.at);
    for (const path of Object.keys(reviewed)) expect(at).toContain(path);
  });

  it('wraps each in unlessSignInShut, unless it is on the reviewed list', () => {
    expect(found.filter((f) => !f.wrapped && !(f.at in reviewed)).map((f) => f.at)).toEqual([]);
  });

  it('looks past strings and comments, and into the code of a template', () => {
    expect(namings(codeOnly("t('signIn.submit'); // ports.signIn\n/* renewSession */"))).toEqual(
      [],
    );
    expect(namings(codeOnly('const a = `x ${ports.signIn.y()} z`;'))).toHaveLength(1);
    const half = codeOnly(
      "await unlessSignInShut('signin', async () => ({ to: '/' }));\nawait (await flowDeps()).x();",
    );
    expect(namings(half)).toHaveLength(1);
    expect(wrappedSpans(half)).toHaveLength(1);
  });
});
