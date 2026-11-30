// T-86 (step 2.209): the scrubber in front of the reporter. Each kind of personal value is
// planted where an error can carry it (its message, its stack, the report's context, the
// error's own fields) and must reach no adapter. Names are not recognised (T-653): whole
// kinds of text that can carry one are removed, so a name is planted in the shapes drivers,
// parsers and addresses write it in: quoted, in a database's `=(...)` group, in a URL's
// query, and under a name key. A bare name in free text still passes (the last test).
import { describe, expect, it } from 'vitest';
import {
  createErrorReporter,
  type ErrorReport,
  type ErrorReportContext,
} from './error-reporter.ts';

const capture = (error: unknown, context?: ErrorReportContext): string => {
  const reports: ErrorReport[] = [];
  createErrorReporter((report) => void reports.push(report)).capture(error, context);
  expect(reports).toHaveLength(1);
  return JSON.stringify(reports[0]);
};

const withStack = (message: string, frame: string): Error => {
  const error = new Error(message);
  error.stack = `Error: ${message}\n    at ${frame} (/app/worker.ts:10:5)`;
  return error;
};

type Planted = {
  readonly kind: string;
  readonly secrets: readonly string[];
  readonly error: unknown;
  readonly context?: ErrorReportContext;
};

const planted: readonly Planted[] = [
  {
    kind: 'a name',
    secrets: ['Amina', 'Khan'],
    error: withStack(
      'mail to "Amina Khan" <a@example.test> failed; Key (full_name)=(Amina Khan) exists',
      'send firstName: "Amina Khan"',
    ),
    context: { tags: { name: 'Amina Khan', displayName: 'Amina', lastName: 'Khan' } },
  },
  {
    kind: 'an email address',
    secrets: ['amina.khan@example.test', 'coach@league.example'],
    error: withStack('no account for amina.khan@example.test', 'invite coach@league.example'),
    context: { tags: { to: 'coach@league.example', email: 'amina.khan@example.test' } },
  },
  {
    kind: 'a token',
    secrets: ['madeUpTokenValue', 'sk_test_madeup0123456789abcd', 'eyJmadeup.eyJpayload.sig'],
    error: withStack(
      'refused token=madeUpTokenValue key sk_test_madeup0123456789abcd',
      'auth Bearer eyJmadeup.eyJpayload.sig',
    ),
    context: { tags: { token: 'madeUpTokenValue', accessToken: 'madeUpTokenValue' } },
  },
  {
    kind: 'a cookie',
    secrets: ['sid=madeUpSession', 'theme=dark'],
    error: withStack('bad request, Cookie: sid=madeUpSession; theme=dark', 'set-cookie=theme=dark'),
    context: { tags: { cookie: 'sid=madeUpSession; theme=dark' } },
  },
  {
    kind: 'a password',
    secrets: ['hunter2madeup', 'madeUpPass'],
    error: withStack(
      'login failed: password=hunter2madeup at postgres://app:madeUpPass@db:5432/x',
      "check password: 'hunter2madeup'",
    ),
    context: { tags: { password: 'hunter2madeup' } },
  },
  {
    kind: 'an IP address',
    secrets: [
      '203.0.113.7',
      '198.51.100.24',
      '2001:db8::17',
      'fe80::1ff:fe23:4567:890a',
      'home-gw',
    ],
    error: withStack(
      'connect ECONNREFUSED 203.0.113.7:5432 from 2001:db8::17',
      'listen fe80::1ff:fe23:4567:890a',
    ),
    context: {
      tags: { clientIp: '198.51.100.24', 'x-forwarded-for': '198.51.100.24', ip: 'home-gw' },
    },
  },
  {
    kind: 'a request body',
    secrets: ['Amina', 'secret-answer', '198.51.100.24'],
    error: Object.assign(new Error('the save failed'), {
      body: '{"name":"Amina","answer":"secret-answer"}',
      request: { headers: { 'x-real-ip': '198.51.100.24' } },
    }),
    context: {
      tags: { body: '{"name":"Amina"}', requestBody: 'secret-answer', payload: 'secret-answer' },
    },
  },
];

// The review's planted strings (fix round 1), each where a driver or parser puts it.
const reviewPlanted: readonly { readonly kind: string; readonly message: string }[] = [
  {
    kind: 'a multi-column key',
    message:
      'duplicate key value violates unique constraint "people_league_name_key": Key (league_id, display_name)=(l1, Amina Khan) already exists.',
  },
  { kind: "Postgres's bad uuid", message: 'invalid input syntax for type uuid: "Amina Khan"' },
  {
    kind: "JSON.parse's echo",
    message: 'Unexpected token \'A\', "Amina Khan"... is not valid JSON',
  },
  { kind: 'a single-quoted value', message: "no team for player 'Amina Khan' in this season" },
  { kind: 'a backticked value', message: 'column `Amina Khan` does not exist' },
  {
    kind: 'a sign-in link',
    message: 'fetch failed: https://x.example.test/auth/confirm?token_hash=AminaKhan&type=email',
  },
  { kind: 'a callback path', message: 'GET /auth/callback?code=AminaKhan returned 500' },
  { kind: 'a bare query', message: 'redirect to callback?code=AminaKhan refused' },
];

describe('the scrubber in front of the error reporter (T-86)', () => {
  it.each(reviewPlanted)('removes the value in $kind (T-653)', ({ message }) => {
    const sent = capture(withStack(message, 'run'));
    expect(sent).not.toContain('Amina');
    expect(sent).not.toContain('Khan');
  });

  it('scrubs before it cuts: a value at the cut is never left half there (T-653)', () => {
    // The address straddles the 2000-character cut.
    const sent = capture(new Error(`${'x '.repeat(995)}amina.khan@example.test and more`));
    expect(sent).not.toContain('amina');
    expect(sent).toContain('[truncated]');
  });

  it('drops whole the word the scan bound splits, when scrubbing then shortens the text', () => {
    // A long quoted string shrinks to "…", so what lay past the bound would move into view.
    const text = `"${'q'.repeat(7000)}" ${'z '.repeat(495)}amina.khan@example.test ${'w '.repeat(50)}`;
    const sent = capture(new Error(text));
    expect(sent).not.toContain('amina');
    expect(sent).toContain('[truncated]');
  });

  it('keeps ordinary words after "name:" (the free name rule is dropped) and says plainly a bare name passes', () => {
    const sent = capture(new Error('job name: export failed; Amina Khan left'));
    expect(sent).toContain('name: export failed');
    // T-653: free text that is a bare name is not recognised. Code never writes one.
    expect(sent).toContain('Amina Khan left');
  });

  it.each(planted)('removes $kind wherever it is planted', ({ secrets, error, context }) => {
    const sent = capture(error, context);
    for (const secret of secrets) expect(sent).not.toContain(secret);
  });

  it('keeps what makes a report useful: ids, fixed words, the frame, a port and a version', () => {
    const sent = capture(withStack('job export.build failed: db not reached on port 5432', 'run'), {
      requestId: 'req-1',
      leagueId: '0b7e3c1a-1111-4222-8333-944455556666',
      tags: { jobType: 'export.build', node: 'v24.1.0' },
    });
    for (const kept of [
      'export.build',
      'port 5432',
      'req-1',
      '944455556666',
      'v24.1.0',
      'at run',
    ]) {
      expect(sent).toContain(kept);
    }
  });
});
