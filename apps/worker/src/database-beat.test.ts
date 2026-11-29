// The worker's beat in the database (step 2.209 part 2, T-680): at most once in 15 s,
// never two at once, a failure told once in fixed words, nothing after stop.
import { createLogger, memorySink } from '@srleagues/observability';
import { describe, expect, it } from 'vitest';
import { createDatabaseBeat, databaseBeatEveryMs } from './database-beat.ts';

function logged() {
  const { sink, lines } = memorySink();
  const logger = createLogger({ sink, now: () => 0, base: { app: 'worker' } });
  return { logger, msgs: () => lines.map((line) => (JSON.parse(line) as { msg: string }).msg) };
}

const settled = () => new Promise<void>((resolve) => setImmediate(resolve));

describe('createDatabaseBeat', () => {
  it('writes the first beat at once and then at most once in 15 seconds', async () => {
    expect(databaseBeatEveryMs).toBe(15_000);
    let clock = 1_000_000;
    let written = 0;
    const { logger } = logged();
    const beat = createDatabaseBeat({
      record: async () => {
        written += 1;
      },
      logger,
      now: () => clock,
    });
    beat.beat();
    await settled();
    expect(written).toBe(1);
    clock += 14_999;
    beat.beat();
    await settled();
    expect(written).toBe(1);
    clock += 1;
    beat.beat();
    await settled();
    expect(written).toBe(2);
  });

  it('never writes two at once', async () => {
    let release: () => void = () => {};
    let written = 0;
    let clock = 0;
    const { logger } = logged();
    const beat = createDatabaseBeat({
      record: () => {
        written += 1;
        return new Promise<void>((resolve) => {
          release = resolve;
        });
      },
      logger,
      now: () => clock,
    });
    beat.beat();
    clock += 60_000;
    beat.beat();
    expect(written).toBe(1);
    release();
    await settled();
    beat.beat();
    expect(written).toBe(2);
    release();
    await beat.stop();
  });

  it('tells a failed beat once, tries again at the next look, and tells it is back', async () => {
    let failing = true;
    let tried = 0;
    const { logger, msgs } = logged();
    const beat = createDatabaseBeat({
      record: async () => {
        tried += 1;
        if (failing) throw new Error('postgres://app:secret-password@db.internal/league');
      },
      logger,
      now: () => 0,
    });
    for (let i = 0; i < 3; i += 1) {
      beat.beat();
      await settled();
    }
    expect(tried).toBe(3);
    expect(msgs()).toEqual(['worker.beat_not_recorded']);
    failing = false;
    beat.beat();
    await settled();
    expect(msgs()).toEqual(['worker.beat_not_recorded', 'worker.beat_recorded_again']);
  });

  it('writes nothing once stopped, and waits for the beat being written', async () => {
    let release: () => void = () => {};
    let done = false;
    let written = 0;
    const { logger } = logged();
    const beat = createDatabaseBeat({
      record: () => {
        written += 1;
        return new Promise<void>((resolve) => {
          release = () => {
            done = true;
            resolve();
          };
        });
      },
      logger,
      now: () => 0,
    });
    beat.beat();
    const stopping = beat.stop();
    release();
    await stopping;
    expect(done).toBe(true);
    beat.beat();
    expect(written).toBe(1);
  });
});
