// The worker's beat in the database (step 2.209 part 2, T-680): at most once in 15 s,
// never two at once, a failure told once in fixed words and retried 15 s later, a 3 s
// time limit on each beat, nothing after stop and at most 5 s to stop.
import { createLogger, memorySink } from '@srleagues/observability';
import { describe, expect, it } from 'vitest';
import {
  beatTimeLimitMs,
  createDatabaseBeat,
  databaseBeatEveryMs,
  stopWaitMs,
} from './database-beat.ts';

function logged() {
  const { sink, lines } = memorySink();
  const logger = createLogger({ sink, now: () => 0, base: { app: 'worker' } });
  return { logger, msgs: () => lines.map((line) => (JSON.parse(line) as { msg: string }).msg) };
}

const settled = () => new Promise<void>((resolve) => setImmediate(resolve));
/** A wait that never ends: the beat's own answer decides. */
const never = () => new Promise<void>(() => {});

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

  it('tells a failed beat once, waits 15 s after it too, and tells it is back', async () => {
    let failing = true;
    let tried = 0;
    let clock = 0;
    const { logger, msgs } = logged();
    const beat = createDatabaseBeat({
      record: async () => {
        tried += 1;
        if (failing) throw new Error('postgres://app:secret-password@db.internal/league');
      },
      logger,
      now: () => clock,
      wait: never,
    });
    beat.beat();
    await settled();
    // Looks every second for the next 14.999 s: no second try.
    for (let i = 0; i < 3; i += 1) {
      clock += 4_999;
      beat.beat();
      await settled();
    }
    expect(tried).toBe(1);
    clock += 3;
    beat.beat();
    await settled();
    expect(tried).toBe(2);
    expect(msgs()).toEqual(['worker.beat_not_recorded']);
    failing = false;
    clock += databaseBeatEveryMs;
    beat.beat();
    await settled();
    expect(msgs()).toEqual(['worker.beat_not_recorded', 'worker.beat_recorded_again']);
  });

  it('counts a beat that takes over 3 s as failed, and beats again 15 s later', async () => {
    expect(beatTimeLimitMs).toBe(3_000);
    const waits: { ms: number; end: () => void }[] = [];
    let tried = 0;
    let clock = 0;
    const { logger, msgs } = logged();
    const beat = createDatabaseBeat({
      // A beat on a dead connection: it never answers.
      record: () => {
        tried += 1;
        return new Promise<void>(() => {});
      },
      logger,
      now: () => clock,
      wait: (ms) => new Promise<void>((resolve) => waits.push({ ms, end: resolve })),
    });
    beat.beat();
    expect(waits.map((w) => w.ms)).toEqual([beatTimeLimitMs]);
    waits[0]?.end();
    await settled();
    expect(msgs()).toEqual(['worker.beat_not_recorded']);
    clock += databaseBeatEveryMs;
    beat.beat();
    expect(tried).toBe(2);
  });

  it('stops within 5 s while a beat hangs', async () => {
    expect(stopWaitMs).toBe(5_000);
    const waits: { ms: number; end: () => void }[] = [];
    const { logger } = logged();
    const beat = createDatabaseBeat({
      record: () => new Promise<void>(() => {}),
      logger,
      now: () => 0,
      wait: (ms) => new Promise<void>((resolve) => waits.push({ ms, end: resolve })),
    });
    beat.beat();
    let stopped = false;
    const stopping = beat.stop().then(() => {
      stopped = true;
    });
    await settled();
    expect(stopped).toBe(false);
    const stopWait = waits.find((w) => w.ms === stopWaitMs);
    expect(stopWait).toBeDefined();
    stopWait?.end();
    await stopping;
    expect(stopped).toBe(true);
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
