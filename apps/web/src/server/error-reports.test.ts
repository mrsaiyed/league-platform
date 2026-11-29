// Step 2.209, the done test for the web app: an error thrown on the server reaches the
// local error adapter through Next.js's onRequestError, with no name, address or token, and
// nothing of the request but its method and the route's pattern.
import {
  createLogger,
  errorReporterFor,
  memoryErrorReporter,
  memorySink,
} from '@srleagues/observability';
import { afterEach, describe, expect, it } from 'vitest';
import { onRequestError } from '../instrumentation.ts';
import { reportRequestError, setWebErrorReporter, webErrorReporter } from './error-reports.ts';

const planted = [
  'Amina',
  'Khan',
  'amina.khan@example.test',
  'madeUpToken123',
  'madeUpSession',
  '198.51.100.4',
  '/made-up-league/admin',
  'secret-answer',
];

const thrown = () =>
  Object.assign(
    new Error(
      'save for "Amina Khan" <amina.khan@example.test> failed: token=madeUpToken123 from 198.51.100.4',
    ),
    { digest: '2817264019', body: '{"answer":"secret-answer"}' },
  );

const request = {
  path: '/made-up-league/admin?token=madeUpToken123',
  method: 'POST',
  headers: {
    cookie: 'sid=madeUpSession',
    'x-forwarded-for': '198.51.100.4',
    authorization: 'Bearer madeUpToken123',
  },
};

const context = {
  routerKind: 'App Router',
  routePath: '/[league]/admin',
  routeType: 'action',
  renderSource: 'react-server-components',
  revalidateReason: undefined,
  renderType: 'dynamic',
} as const;

afterEach(() => setWebErrorReporter(errorReporterFor('off', createLogger({ sink: () => {} }))));

describe('server errors reach the error reporter (step 2.209)', () => {
  it('a thrown error reaches the local adapter with no name, address or token', async () => {
    const { reporter, reports } = memoryErrorReporter();
    setWebErrorReporter(reporter);
    await onRequestError(thrown(), request, context);
    expect(reports).toHaveLength(1);
    expect(reports[0]?.context).toEqual({
      tags: {
        program: 'web',
        method: 'POST',
        routerKind: 'App Router',
        routePath: '/[league]/admin',
        routeType: 'action',
        digest: '2817264019',
      },
    });
    const sent = JSON.stringify(reports);
    for (const secret of planted) expect(sent).not.toContain(secret);
  });

  it('with ERROR_REPORTS=log, one scrubbed error line', () => {
    const memory = memorySink();
    setWebErrorReporter(errorReporterFor('log', createLogger({ sink: memory.sink })));
    reportRequestError(thrown(), request, context);
    expect(memory.lines).toHaveLength(1);
    for (const secret of planted) expect(memory.lines[0]).not.toContain(secret);
  });

  it('before the app has started, reports go nowhere and nothing throws', () => {
    delete (globalThis as { __srleaguesWebErrorReporter?: unknown }).__srleaguesWebErrorReporter;
    expect(() => webErrorReporter().capture(thrown())).not.toThrow();
    expect(() => reportRequestError(thrown(), request, context)).not.toThrow();
  });
});
