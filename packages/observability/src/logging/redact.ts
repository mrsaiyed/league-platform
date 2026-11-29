// T-86: no personal content in logs or error reports. Two nets, because neither is
// enough alone: values under a sensitive key are replaced whatever they hold, and
// text that looks like an email address, a credential, a code, a phone number or a
// long secret is scrubbed wherever it appears. Free-text names cannot be recognised,
// so a field that could hold one must never be passed in; the key list refuses the
// usual ones.

export const REDACTED = '[redacted]';

/** Words (a key is split at capitals, _ and -) that mark a value as never kept. */
const sensitiveWords = new Set([
  'email',
  'emails',
  'name',
  'names',
  'password',
  'passwd',
  'passcode',
  'secret',
  'secrets',
  'token',
  'tokens',
  'authorization',
  'auth',
  'cookie',
  'cookies',
  'session',
  'code',
  'otp',
  'pin',
  'answer',
  'answers',
  'body',
  'message',
  'text',
  'phone',
  'mobile',
  'address',
  'credential',
  'credentials',
  'birthday',
  'birthdate',
  // A date of birth however it is spelt (birthDate, birth_date, dateOfBirth), whether a
  // person is a child (is_minor) and what they asked to be shown as (visibility): the
  // people table's private columns, each in every casing (step 2.50; the 2.108 audit,
  // D-L4; packages/database's people-columns-masked.test.ts holds the list to the table).
  'birth',
  'dob',
  'minor',
  'visibility',
  'input',
  'form',
  'comment',
  'bio',
  // A visitor's internet address, and the headers and payloads that carry one or a cookie
  // (step 2.209, T-86): a request's headers or body are never kept, whatever they hold.
  'ip',
  'ips',
  'addr',
  'forwarded',
  'headers',
  'header',
  'payload',
]);

/** Single lower-case keys that join two words and so cannot be split. */
const sensitiveCompounds = new Set([
  'apikey',
  'accesskey',
  'privatekey',
  'secretkey',
  'firstname',
  'lastname',
  'fullname',
  'username',
  'displayname',
  'nickname',
  'surname',
  'givenname',
  'familyname',
  'jwt',
  'sessionid',
  'ipaddress',
  'remoteaddr',
  'clientip',
  'xforwardedfor',
  'rawbody',
  'setcookie',
]);

/** Keys the word list would catch but that hold fixed words or counts and are already scrubbed. */
const safeKeys = new Set([
  'errormessage',
  'errorcode',
  'errorname',
  'statuscode',
  'jobname',
  'commandname',
  'requestid',
  'msg',
  'command',
  'module',
]);

// Step 2.209 (T-86, T-653): what text can carry. Names are not recognised: whole kinds of
// text that can carry a value are removed instead. In every piece of text: a database's
// `=(...)` group (`Key (league_id, display_name)=(l1, Amina Khan)`), everything after `?`
// in a URL or path or a `?a=b` query, a cookie header to the end of its line, credentials
// after `password=` and the like, and internet addresses, v4 and v6. In an error's own
// words (redactErrorText) also every quoted string, since drivers and parsers quote the
// value they choke on (`invalid input syntax for type uuid: "Amina Khan"`). A bare name in
// free text still passes: code must never put one in a message.
const cookieLineShape = /\b((?:set-)?cookie\b\s*[:=]\s*)[^\n]+/gi;
const assignmentShape =
  /\b((?:password|passwd|pwd|secret|token|api[_-]?key|access[_-]?token|refresh[_-]?token|session(?:[_-]?id)?|authorization)\b["']?\s*[:=]\s*)("[^"]*"|'[^']*'|[^\s,;&)}\]]+)/gi;
const groupValueShape = /=\([^)\n]*(?:\)|$)/gm;
const queryShape = /([^\s?"'`<>]*)\?([^\s"'`<>]+)/g;
const doubleQuotedShape = /"[^"\n]*(?:"|$)/gm;
const backtickShape = /`[^`\n]*(?:`|$)/gm;
// A single quote opens only where no letter or digit stands before it, so "don't" and
// "players' list" are kept; an apostrophe inside ('O'Brien') does not close it.
const singleQuotedShape = /(?<![\p{L}\p{N}])'(?:[^'\n]|'(?=[\p{L}\p{N}]))*(?:'|$)/gmu;
const ipv4Shape =
  /(?<![\w.])(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)(?![\w]|\.\d)/g;
const ipv6Shape =
  /(?<![\w:])(?=[0-9a-f:]*[0-9a-f])(?:(?:[0-9a-f]{1,4}:){7}[0-9a-f]{1,4}|(?:[0-9a-f]{1,4}:){0,7}:(?::?[0-9a-f]{1,4}){0,7})(?![\w:])/gi;
const emailShape = /[^\s@<>()"',;:/]+@[^\s@<>()"',;:/]+\.[a-z]{2,}/gi;
// scheme://anything@host: user:password, a bare token, with or without a TLD.
const urlCredentialShape = /(\b[a-z][a-z0-9+.-]*:\/\/)[^\s/@]+@/gi;
const bearerShape = /\b(?:bearer|basic)\s+[a-z0-9._~+/=-]{8,}/gi;
const jwtShape = /\beyJ[a-z0-9_-]{5,}\.[a-z0-9_-]{5,}\.[a-z0-9_-]*/gi;
const prefixedKeyShape = /\b(?:sk|pk|rk|sbp|ghp|gho|xox[a-z])[_-][a-z0-9_-]{12,}/gi;
const codeShape = /\b((?:code|otp|pin|passcode)\b(?:\s+is)?\s*[:=#-]?\s*)\d{4,8}\b/gi;
const phoneShapes = [
  /(?<![\w-])\+\d{1,3}[\s.-]?\(?\d{2,4}\)?[\s.-]?\d{3}[\s.-]?\d{3,4}(?![\w-])/g,
  /(?<![\w-])\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}(?![\w-])/g,
];
// Long unbroken runs of letters and digits: digests, base64, random secrets. A run is
// treated as a secret only if it mixes letters and digits, so words, paths and
// kebab-case names survive; ids and trace ids (UUID, 32 hex) are kept.
const longRunShape = /[a-z0-9_+=-]{32,}/gi;
const uuidShape = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const traceIdShape = /^[0-9a-f]{32}$/i;

const maxStringLength = 2000;
/** Text past this is not scanned at all (the scrubber's work is bounded). */
const scanLimit = maxStringLength * 4;
const maxArrayLength = 50;
const maxKeys = 100;
const maxDepth = 6;

function words(key: string): string[] {
  return key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

function isSensitiveKey(key: string): boolean {
  const flat = key.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (safeKeys.has(flat)) return false;
  if (sensitiveCompounds.has(flat)) return true;
  if (['apikey', 'accesskey', 'privatekey', 'secretkey'].some((part) => flat.includes(part))) {
    return true;
  }
  return words(key).some((word) => sensitiveWords.has(word));
}

function isSecretRun(run: string): boolean {
  if (uuidShape.test(run) || traceIdShape.test(run)) return false;
  return /\d/.test(run) && /[a-z]/i.test(run);
}

/**
 * Scrubs, then cuts to length (T-653): a value the cut would split is scrubbed whole
 * first. Very long text is first bounded for the scrubber's sake, and the word that bound
 * split is dropped whole, so no half of a value reaches the rules.
 */
function scrubThenCut(text: string, scrub: (text: string) => string): string {
  let input = text;
  let cut = false;
  if (input.length > scanLimit) {
    input = input.slice(0, scanLimit);
    const lastSpace = input.search(/\s\S*$/);
    input = lastSpace >= 0 ? input.slice(0, lastSpace) : '';
    cut = true;
  }
  let out = scrub(input);
  if (out.length > maxStringLength) {
    out = out.slice(0, maxStringLength);
    cut = true;
  }
  return cut ? `${out}[truncated]` : out;
}

function scrubShapes(text: string): string {
  if (uuidShape.test(text)) return text;
  let out = text
    .replace(groupValueShape, '=(…)')
    .replace(queryShape, (whole: string, before: string, after: string) =>
      before.includes('/') || after.includes('=') ? `${before}?…` : whole,
    )
    .replace(urlCredentialShape, `$1${REDACTED}@`)
    .replace(cookieLineShape, `$1${REDACTED}`)
    .replace(assignmentShape, `$1${REDACTED}`)
    .replace(emailShape, REDACTED)
    .replace(jwtShape, REDACTED)
    .replace(bearerShape, REDACTED)
    .replace(prefixedKeyShape, REDACTED)
    .replace(codeShape, `$1${REDACTED}`);
  out = out.replace(ipv4Shape, REDACTED).replace(ipv6Shape, REDACTED);
  for (const shape of phoneShapes) out = out.replace(shape, REDACTED);
  return out.replace(longRunShape, (run) => (isSecretRun(run) ? REDACTED : run));
}

function scrubQuoted(text: string): string {
  return scrubShapes(
    text
      .replace(doubleQuotedShape, '"…"')
      .replace(backtickShape, '`…`')
      .replace(singleQuotedShape, "'…'"),
  );
}

/** Scrubs personal-looking and secret-looking shapes out of one piece of text. */
export function redactText(text: string): string {
  return scrubThenCut(text, scrubShapes);
}

/**
 * An error's own words (its message and stack, T-653): `redactText`, and first every
 * quoted string becomes `"…"`, whatever it held.
 */
export function redactErrorText(text: string): string {
  return scrubThenCut(text, scrubQuoted);
}

/**
 * A copy of `value` that is safe to write: sensitive keys masked, text scrubbed,
 * errors reduced to their name and scrubbed message, binary data and long lists cut,
 * depth and cycles bounded. Functions and symbols are dropped; it never throws, and a
 * field that cannot be read becomes "[unreadable]" without losing its neighbours.
 */
export function redact(value: unknown, depth = 0, seen: WeakSet<object> = new WeakSet()): unknown {
  try {
    if (value === null || value === undefined) return null;
    if (typeof value === 'string') return redactText(value);
    if (typeof value === 'number') return Number.isFinite(value) ? value : String(value);
    if (typeof value === 'boolean') return value;
    if (typeof value === 'bigint') return value.toString();
    if (typeof value !== 'object') return undefined;
    if (ArrayBuffer.isView(value) || value instanceof ArrayBuffer) return '[binary]';
    if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString();
    if (seen.has(value)) return '[circular]';
    if (depth >= maxDepth) return '[too deep]';
    seen.add(value);
    if (value instanceof Error) {
      return {
        name: redactErrorText(String(value.name)),
        message: redactErrorText(String(value.message)),
      };
    }
    if (Array.isArray(value)) {
      const items = value
        .slice(0, maxArrayLength)
        .map((item) => redact(item, depth + 1, seen) ?? null);
      if (value.length > maxArrayLength) items.push(`[${value.length - maxArrayLength} more]`);
      return items;
    }
    const out: Record<string, unknown> = {};
    const keys = Object.keys(value);
    for (const key of keys.slice(0, maxKeys)) {
      try {
        const inner = (value as Record<string, unknown>)[key];
        if (inner === undefined || typeof inner === 'function' || typeof inner === 'symbol') {
          continue;
        }
        out[key] = isSensitiveKey(key) ? REDACTED : redact(inner, depth + 1, seen);
      } catch {
        out[key] = '[unreadable]';
      }
    }
    if (keys.length > maxKeys) out['[more keys]'] = keys.length - maxKeys;
    return out;
  } catch {
    return '[unreadable]';
  }
}
