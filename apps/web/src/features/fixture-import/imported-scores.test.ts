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
