// T-654: only a lost connection is told as a lost database.
import { describe, expect, it } from 'vitest';
import { looksLikeLostConnection } from './lost-connection.ts';

const withCode = (message: string, code: string) => Object.assign(new Error(message), { code });

describe('looksLikeLostConnection (T-654)', () => {
  it.each([
    ['a refused connection', withCode('connect ECONNREFUSED 127.0.0.1:5432', 'ECONNREFUSED')],
    ['a reset', withCode('read ECONNRESET', 'ECONNRESET')],
    ['a cut connection', new Error('Connection terminated unexpectedly')],
    ['a timeout', new Error('timeout exceeded when trying to connect')],
    [
      'a shut-down server',
      withCode('terminating connection due to administrator command', '57P01'),
    ],
    ['a connection failure', withCode('could not connect', '08006')],
    ['too many connections', withCode('sorry, too many clients already', '53300')],
    ['a cause', new Error('poll failed', { cause: withCode('x', 'ECONNREFUSED') })],
    ['an AggregateError', new AggregateError([withCode('x', 'ECONNREFUSED')], 'all failed')],
  ])('counts %s', (_, error) => {
    expect(looksLikeLostConnection(error)).toBe(true);
  });

  it.each([
    ['a maintenance error', withCode('relation "pgboss.job" does not exist', '42P01')],
    ['a permission error', withCode('permission denied for table job', '42501')],
    ['a plain bug', new TypeError('cannot read properties of undefined')],
    ['a string', 'ECONNREFUSED'],
  ])('does not count %s', (_, error) => {
    expect(looksLikeLostConnection(error)).toBe(false);
  });
});
