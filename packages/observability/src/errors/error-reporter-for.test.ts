import { describe, expect, it } from 'vitest';
import { createLogger, memorySink } from '../logging/logger.ts';
import { errorReporterFor } from './error-reporter-for.ts';

describe('errorReporterFor', () => {
  it('off sends and writes nothing, and never throws', () => {
    const memory = memorySink();
    const reporter = errorReporterFor('off', createLogger({ sink: memory.sink }));
    expect(() => reporter.capture(new Error('broke'))).not.toThrow();
    expect(memory.lines).toEqual([]);
  });

  it('log writes one scrubbed error line per report', () => {
    const memory = memorySink();
    const reporter = errorReporterFor('log', createLogger({ sink: memory.sink }));
    reporter.capture(new Error('mail to amina.khan@example.test failed'), { leagueId: 'l-1' });
    expect(memory.lines).toHaveLength(1);
    const line = memory.lines[0] ?? '';
    expect(line).toContain('"level":"error"');
    expect(line).toContain('l-1');
    expect(line).not.toContain('amina.khan@example.test');
  });
});
