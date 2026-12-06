import {
  getFixtureImport,
  getScheduleDraft,
  listFixtureImports,
  publishSchedule,
  type AccessReader,
  type CommandContext,
} from '@srleagues/core';
import { describe, expect, it } from 'vitest';
import { standInFixtureImport } from '../../server/stand-in-fixture-import.ts';
import { testWorld } from '../../server/stand-in-world.test-helper.ts';
import { importNotice, importSaid } from './import-notice.ts';
import {
  recordSeasonScores,
  scoreCountsOf,
  scoreCountsText,
  scoreLines,
  scoresLeftLine,
} from './imported-scores.ts';
import { runImportAction } from './run-import-action.ts';

const leagueId = '01900000-0000-7000-8000-000000000001';
const owner = '01900000-0000-7000-8000-0000000000a1';
const access: AccessReader = {
  ownerAccountId: async () => owner,
  leagueStatus: async () => 'live',
  activeGrantsOf: async () => [],
};

/** Two other schools' final scores, and one game with none. */
const file = {
  name: 'other-schools.csv',
  text: [
    'Date,Time,Home,Away,Venue,Court,Home score,Away score',
    '2027-01-09,18:00,Lions,Tigers,Central Gym,Court 1,,',
    '2027-01-09,19:30,Hawks,Bears,Central Gym,Court 2,61,60',
    '2027-01-16,19:30,Bears,Lions,Central Gym,Court 2,52,47',
  ].join('\n'),
};

async function applied() {
  const world = testWorld(() => access);
  const ports = standInFixtureImport(world);
  const as: CommandContext = { leagueId, accountId: owner, requestId: 'r1' };
  const seasonId = (await ports.currentSeasonOf(leagueId))?.id ?? '';
  const up = await runImportAction('upload', { text: {}, file }, as, ports.deps, seasonId);
  if (!up.ok) throw new Error(up.code);
  const read = await getFixtureImport(as, { importId: up.importId }, ports.deps);
  if (!read.ok) throw new Error(read.error.code);
  const apply = await runImportAction(
    'apply',
    { text: { importId: up.importId, version: String(read.value.version) } },
    as,
    ports.deps,
    seasonId,
  );
  if (!apply.ok) throw new Error(apply.code);
  const publish = async () => {
    const draft = await getScheduleDraft(as, { seasonId }, world.deps);
    if (!draft.ok || draft.value.draft === null) throw new Error('no draft');
    const done = await publishSchedule(
      as,
      {
        seasonId,
        basedOnRevision: draft.value.latestRevision,
        draftId: draft.value.draft.id,
        version: draft.value.draft.version,
      },
      world.deps,
    );
    if (!done.ok) throw new Error(done.error.code);
  };
  return { ports, as, seasonId, importId: up.importId, publish };
}

describe("an import's final scores from the website (step 2.336)", () => {
  it('waits before the publish, records both after it, and nothing twice', async () => {
    const { ports, as, seasonId, importId, publish } = await applied();
    const waiting = await runImportAction(
      'record-scores',
      { text: { importId } },
      as,
      ports.deps,
      seasonId,
    );
    expect(waiting).toMatchObject({
      ok: true,
      scores: { recorded: 0, waiting: 2, refused: 0, leftAlone: 0, postponed: 0 },
    });
    const listed = await listFixtureImports(as, { seasonId }, ports.deps);
    expect(listed.ok && listed.value[0]?.scoresWaiting).toBe(2);

    await publish();
    expect(await recordSeasonScores(as, seasonId, ports.deps)).toEqual({
      recorded: 2,
      waiting: 0,
      refused: 0,
      leftAlone: 0,
      postponed: 0,
    });
    // Nothing waits any more: a second run has nothing to do and says nothing.
    expect(await recordSeasonScores(as, seasonId, ports.deps)).toBeUndefined();
    const after = await listFixtureImports(as, { seasonId }, ports.deps);
    expect(after.ok && after.value[0]?.scoresWaiting).toBe(0);
    const button = await runImportAction(
      'record-scores',
      { text: { importId } },
      as,
      ports.deps,
      seasonId,
    );
    expect(button).toMatchObject({ ok: true, scores: { recorded: 0, waiting: 0 } });
  });

  it('is told nothing, and records nothing, for someone who may not import', async () => {
    const { ports, seasonId, publish } = await applied();
    await publish();
    const stranger: CommandContext = {
      leagueId,
      accountId: '01900000-0000-7000-8000-0000000000a9',
      requestId: 'r2',
    };
    expect(await recordSeasonScores(stranger, seasonId, ports.deps)).toBeUndefined();
  });

  it('says a failure instead of throwing, so a publish is never undone', async () => {
    const as: CommandContext = { leagueId, accountId: owner, requestId: 'r3' };
    const broken = {
      transaction: async () => {
        throw new Error('the database went away');
      },
      events: [],
      log: () => {},
      now: () => 0,
    };
    expect(await recordSeasonScores(as, '01900000-0000-7000-8000-0000000000f1', broken)).toBe(
      'failed',
    );
  });

  it('carries the counts as fixed words and says them in words', () => {
    const counts = { recorded: 2, waiting: 1, refused: 1, leftAlone: 0, postponed: 3 };
    expect(scoreCountsText(counts)).toBe('2-1-1-0-3');
    expect(scoreCountsOf('2-1-1-0-3')).toEqual(counts);
    for (const bad of ['2-1-1-0', '2-1-1-0-3-4', 'a-1-1-0-3', '', undefined, '123456-0-0-0-0']) {
      expect(scoreCountsOf(bad)).toBeUndefined();
    }
    expect(scoreLines(counts)).toEqual([
      '2 final scores were recorded.',
      '1 is waiting: its game is not published yet.',
      "1 was not recorded: it is a tie, and this season's rules do not allow ties.",
      '3 are waiting: their games were postponed.',
    ]);
    expect(scoreLines({ recorded: 0, waiting: 0, refused: 0, leftAlone: 0, postponed: 0 })).toEqual(
      ['There were no final scores left to record.'],
    );
  });

  it("the import page's notice reads the counts back, and nothing else", () => {
    const scores = { recorded: 2, waiting: 0, refused: 0, leftAlone: 1, postponed: 0 };
    const said = importSaid({ ok: true, scores }, 'record-scores');
    expect(said).toBe('done.record-scores.2-0-0-1-0');
    const notice = (words: string) =>
      importNotice({ screen: 'import', thing: 'i1', said: words }, 'i1');
    expect(notice(said)).toEqual({
      key: 'admin.import.done.record-scores',
      problem: false,
      scores,
    });
    expect(notice('done.record-scores.lots')).toBeUndefined();
    expect(notice('done.record-scores')).toEqual({
      key: 'admin.import.done.record-scores',
      problem: false,
    });
  });
});

// Step 2.346 (from 2.336's note): one refused or failed import neither stops the rest nor
// leaves the person without the reason.
describe("a season's import scores, when one is refused or fails (step 2.346)", () => {
  const scheduler = '01900000-0000-7000-8000-0000000000b2';
  const later = {
    name: 'later-weeks.csv',
    text: [
      'Date,Time,Home,Away,Venue,Court,Home score,Away score',
      '2027-01-23,18:00,Lions,Hawks,Central Gym,Court 1,58,49',
    ].join('\n'),
  };

  /**
   * Two applied imports carrying three scores, published, recorded by a scheduler whose
   * record of import `n` (in the order tried) the test refuses or breaks: `refuse` takes
   * the scheduler's grant away inside that transaction only, so the command itself says
   * `not-allowed`, as for one who may import but not score; `fail` throws in it.
   */
  async function twoImports(
    refuse: readonly number[],
    fail: readonly number[] = [],
    meanwhile: Readonly<Record<number, 'gone' | 'changed'>> = {},
  ) {
    let granted = true;
    const grant = {
      id: '01900000-0000-7000-8000-0000000000c1',
      accountId: scheduler,
      role: 'scheduler' as const,
      scope: { type: 'league' as const },
      grantedByAccountId: owner,
      revokedAt: null,
    };
    const reader: AccessReader = {
      ...access,
      activeGrantsOf: async (account) => (granted && account === scheduler ? [grant] : []),
    };
    const world = testWorld(() => reader);
    const ports = standInFixtureImport(world);
    const as: CommandContext = { leagueId, accountId: scheduler, requestId: 'r5' };
    const seasonId = (await ports.currentSeasonOf(leagueId))?.id ?? '';
    for (const one of [file, later]) {
      const up = await runImportAction('upload', { text: {}, file: one }, as, ports.deps, seasonId);
      if (!up.ok) throw new Error(up.code);
      const read = await getFixtureImport(as, { importId: up.importId }, ports.deps);
      if (!read.ok) throw new Error(read.error.code);
      const apply = await runImportAction(
        'apply',
        { text: { importId: up.importId, version: String(read.value.version) } },
        as,
        ports.deps,
        seasonId,
      );
      if (!apply.ok) throw new Error(apply.code);
    }
    const draft = await getScheduleDraft(as, { seasonId }, world.deps);
    if (!draft.ok || draft.value.draft === null) throw new Error('no draft');
    const published = await publishSchedule(
      as,
      {
        seasonId,
        basedOnRevision: draft.value.latestRevision,
        draftId: draft.value.draft.id,
        version: draft.value.draft.version,
      },
      world.deps,
    );
    if (!published.ok) throw new Error(published.error.code);
    // Transaction 1 lists the imports; 2 and 3 record them, one each.
    let count = 0;
    const deps: typeof ports.deps = {
      ...ports.deps,
      transaction: async (context, work) => {
        count += 1;
        const n = count - 1;
        if (fail.includes(n)) throw new Error('the database went away');
        granted = !refuse.includes(n);
        try {
          const what = meanwhile[n];
          return await ports.deps.transaction(context, (tx) =>
            work(
              what === undefined
                ? tx
                : {
                    ...tx,
                    imports: {
                      ...tx.imports,
                      ...(what === 'gone'
                        ? { find: async () => undefined }
                        : { save: async () => undefined }),
                    },
                  },
            ),
          );
        } finally {
          granted = true;
        }
      },
    };
    const waiting = async () => {
      const listed = await listFixtureImports(as, { seasonId }, ports.deps);
      return listed.ok ? listed.value.map((p) => p.scoresWaiting).sort() : [];
    };
    return { ports, as, seasonId, deps, waiting, tried: () => count - 1 };
  }

  it('says why when every import is refused, and records none', async () => {
    const { seasonId, deps, as, waiting, tried } = await twoImports([1, 2]);
    expect(await recordSeasonScores(as, seasonId, deps)).toBe('not-allowed');
    expect(tried()).toBe(2);
    expect(await waiting()).toEqual([1, 2]);
  });

  it('records the rest after a refused import, and says why one was left', async () => {
    const { seasonId, deps, as, waiting, tried } = await twoImports([1]);
    const outcome = await recordSeasonScores(as, seasonId, deps);
    expect(tried()).toBe(2);
    expect(outcome).toMatchObject({ left: 'not-allowed' });
    const recorded = typeof outcome === 'object' ? outcome.recorded : -1;
    expect(recorded === 1 || recorded === 2).toBe(true);
    expect((await waiting()).filter((n) => n > 0)).toHaveLength(1);
  });

  it('records the rest after an import that failed, and says some were left', async () => {
    const { seasonId, deps, as, waiting, tried } = await twoImports([], [1]);
    const outcome = await recordSeasonScores(as, seasonId, deps);
    expect(tried()).toBe(2);
    expect(outcome).toMatchObject({ left: 'failed' });
    expect((await waiting()).filter((n) => n > 0)).toHaveLength(1);
  });

  it('says nothing of an import gone meanwhile, and words a changed one truthfully', async () => {
    // Record 1 finds its import gone (undone since the list): nothing is left, nothing said.
    const gone = await twoImports([], [], { 1: 'gone' });
    const quiet = await recordSeasonScores(gone.as, gone.seasonId, gone.deps);
    expect(gone.tried()).toBe(2);
    expect(quiet).not.toHaveProperty('left');
    expect(typeof quiet === 'object' && quiet.recorded > 0).toBe(true);
    // Record 1's save finds the import changed by someone else: said as such.
    const changed = await twoImports([], [], { 1: 'changed' });
    expect(await recordSeasonScores(changed.as, changed.seasonId, changed.deps)).toMatchObject({
      left: 'changed',
    });
    expect(scoresLeftLine('changed')).toMatch(/changed while/);
    for (const left of ['failed', 'changed'] as const) {
      expect(scoresLeftLine(left)).not.toMatch(/just now|Record them from/);
    }
    expect(scoreCountsOf('1-0-0-0-0-changed')).toMatchObject({ left: 'changed' });
  });

  it("the import page's button says the scores need both permissions", async () => {
    // Transaction 0 here reads the import (refused there, "not allowed to import" is true);
    // 1 is the record itself, refused as for one who may import but not score.
    const button = async (refuse: readonly number[]) => {
      const { ports, as, seasonId, deps } = await twoImports(refuse);
      const listed = await listFixtureImports(as, { seasonId }, ports.deps);
      const importId = listed.ok ? (listed.value[0]?.id ?? '') : '';
      const result = await runImportAction(
        'record-scores',
        { text: { importId } },
        as,
        deps,
        seasonId,
      );
      return { importId, result };
    };
    expect((await button([])).result).toMatchObject({ ok: true });
    const { importId, result: refused } = await button([1]);
    expect(refused).toMatchObject({ ok: false, code: 'scores-not-allowed' });
    const notice = importNotice(
      { screen: 'import', thing: importId, said: importSaid(refused, 'record-scores') },
      importId,
    );
    expect(notice).toMatchObject({ key: 'admin.import.error.scores-not-allowed', problem: true });
  });

  it('carries why some were left in the fixed words, and says it', () => {
    const counts = { recorded: 2, waiting: 0, refused: 0, leftAlone: 0, postponed: 0 };
    expect(scoreCountsText({ ...counts, left: 'not-allowed' })).toBe('2-0-0-0-0-not-allowed');
    expect(scoreCountsOf('2-0-0-0-0-not-allowed')).toEqual({ ...counts, left: 'not-allowed' });
    expect(scoreCountsOf('2-0-0-0-0-failed')).toEqual({ ...counts, left: 'failed' });
    expect(scoreCountsOf('2-0-0-0-0-other')).toBeUndefined();
    expect(scoreLines({ ...counts, left: 'not-allowed' })).toEqual([
      '2 final scores were recorded.',
      scoresLeftLine('not-allowed'),
    ]);
    expect(scoresLeftLine('not-allowed')).toMatch(/permission to score games/);
    expect(scoreLines({ ...counts, recorded: 0, left: 'failed' })).toEqual([
      scoresLeftLine('failed'),
    ]);
  });
});
