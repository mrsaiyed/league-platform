// Which queue errors mean the database is out of reach (step 2.209, record T-654). Only
// these are told as a lost database; any other queue error (a maintenance query that
// failed, a missing table, a bug) is told as itself.

/** Node's network codes for a connection refused, reset, cut, timed out or not found. */
const networkCodes = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'ECONNABORTED',
  'ETIMEDOUT',
  'EPIPE',
  'ENOTFOUND',
  'EAI_AGAIN',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'ENETDOWN',
]);

/**
 * Postgres's codes for a lost or refused connection: class 08 (connection exception),
 * 57P01 to 57P03 (the server shut down, crashed or cannot take connections yet) and 53300
 * (too many connections).
 */
const postgresCodes = new Set([
  '08000',
  '08001',
  '08003',
  '08004',
  '08006',
  '08007',
  '57P01',
  '57P02',
  '57P03',
  '53300',
]);

/** What the pg driver and pg-boss write when a connection drops or never comes. */
const lostWords =
  /\b(?:ECONNREFUSED|ECONNRESET|ETIMEDOUT|connection (?:refused|reset|terminated|ended|timeout)|terminated unexpectedly|timed? ?out|timeout|server closed the connection|the database system is (?:starting up|shutting down))\b/i;

function readCode(error: object): string | undefined {
  const code = (error as { code?: unknown }).code;
  return typeof code === 'string' ? code : undefined;
}

/** True when `error` (or its cause, or one of an AggregateError's errors) is a lost connection. */
export function looksLikeLostConnection(error: unknown, depth = 0): boolean {
  if (typeof error !== 'object' || error === null || depth > 3) return false;
  const code = readCode(error);
  if (code !== undefined && (networkCodes.has(code) || postgresCodes.has(code))) return true;
  const message = (error as { message?: unknown }).message;
  if (typeof message === 'string' && lostWords.test(message)) return true;
  const inner: unknown[] = [(error as { cause?: unknown }).cause];
  if (error instanceof AggregateError) inner.push(...(error.errors as unknown[]));
  return inner.some((each) => looksLikeLostConnection(each, depth + 1));
}
