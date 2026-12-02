// Step 2.183 on the made-up world: rounds are listed in the grid in the order of their
// dates, not their numbers (S-61), a removed round is put back in one tap with its own
// number, name and date, and the answer to "Remove this round" names it.
import { getScheduleDraft, type CommandContext, type ScheduleDraftView } from '@srleagues/core';
import { describe, expect, it } from 'vitest';
import { standInLeagues, standInPeople } from '../../server/stand-in-cast.ts';
import { standInSchedule } from '../../server/stand-in-schedule.ts';
import { standInSeasonIds } from '../../server/stand-in-world-seed.ts';
import { testWorld } from '../../server/stand-in-world.test-helper.ts';
import { buildGrid } from './build-grid.ts';
import { answerParams, savedDetailOf } from './grid-answer.ts';
import { runScheduleAction, type ScheduleActionKind } from './run-schedule-action.ts';

const leagueId = standInLeagues.live.id;
const seasonId = standInSeasonIds.adultNext;
const context: CommandContext = {
  leagueId,
  accountId: standInPeople.owner.accountId,
  requestId: 'request-1',
};
const roundId = (n: number) => `01900000-0000-7000-8000-0000000b9${String(n).padStart(3, '0')}`;
const weeks = [
  { roundId: roundId(1), label: 'Week 1', date: '2026-11-15' },
  { roundId: roundId(2), label: 'Week 2', date: '2026-11-22' },
  { roundId: roundId(3), label: 'Week 3', date: '2026-11-29' },
];

function setup() {
  const ports = standInSchedule(testWorld());
  const read = async (): Promise<ScheduleDraftView> => {
    const got = await getScheduleDraft(context, { seasonId }, ports.deps);
    if (!got.ok) throw new Error('could not read the draft');
    return got.value;
  };
  const press = async (kind: ScheduleActionKind, fields: Record<string, string>) => {
    const view = await read();
    const form = new FormData();
    const all = {
      seasonId,
      basedOnRevision: view.latestRevision === null ? '' : String(view.latestRevision),
      version: view.draft === null ? '' : String(view.draft.version),
      draftId: view.draft?.id ?? '',
      ...fields,
    };
    for (const [k, v] of Object.entries(all)) form.set(k, v);
    return runScheduleAction(kind, form, context, ports.deps);
  };
  return { ports, read, press };
}

const gridOf = (view: ScheduleDraftView) => buildGrid(view, [], []);
const order = (view: ScheduleDraftView) =>
  gridOf(view).rounds.map((r) => `${String(r.number)} ${r.label ?? ''} ${r.date ?? ''}`);

async function threeWeeks() {
  const world = setup();
  for (const week of weeks) {
    expect(await world.press('add-round', week)).toMatchObject({ kind: 'saved' });
  }
  return world;
}

describe('rounds in the order of their dates (step 2.183)', () => {
  it('puts a removed round back in one tap, between the others, with its own number', async () => {
    const { read, press } = await threeWeeks();
    const removed = await press('remove-round', { roundId: roundId(2), afterRoundId: roundId(1) });
    expect(removed).toEqual({
      kind: 'saved',
      detail: { what: 'round-removed', afterRoundId: roundId(1), roundId: roundId(2) },
    });
    // The answer carries which round, so the page can name it and offer "Put it back".
    const params = answerParams(removed);
    expect(savedDetailOf({ done: 'saved', ...params.query })).toEqual({
      what: 'round-removed',
      afterRoundId: roundId(1),
      roundId: roundId(2),
    });
    expect(order(await read())).toEqual(['1 Week 1 2026-11-15', '3 Week 3 2026-11-29']);
    expect(await press('put-back-round', { roundId: roundId(2) })).toEqual({
      kind: 'saved',
      detail: { what: 'round-put-back', roundId: roundId(2) },
    });
    expect(order(await read())).toEqual([
      '1 Week 1 2026-11-15',
      '2 Week 2 2026-11-22',
      '3 Week 3 2026-11-29',
    ]);
    // Tapped again (a double tap, or a page from before): answered as the first, nothing added.
    const version = (await read()).draft?.version;
    expect(await press('put-back-round', { roundId: roundId(2) })).toEqual({
      kind: 'saved',
      detail: { what: 'round-put-back', roundId: roundId(2) },
    });
    expect((await read()).draft?.version).toBe(version);
  });

  it('lists a round added later between the rounds its date falls between', async () => {
    const { read, press } = await threeWeeks();
    const extra = { roundId: roundId(4), label: 'Extra week', date: '2026-11-25' };
    expect(await press('add-round', extra)).toMatchObject({ kind: 'saved' });
    expect(order(await read())).toEqual([
      '1 Week 1 2026-11-15',
      '2 Week 2 2026-11-22',
      '4 Extra week 2026-11-25',
      '3 Week 3 2026-11-29',
    ]);
  });

  it('refuses to put back a round the draft does not remove, and saves nothing', async () => {
    const { read, press } = await threeWeeks();
    const version = (await read()).draft?.version;
    expect(await press('put-back-round', { roundId: roundId(9) })).toEqual({
      kind: 'refused',
      code: 'nothing-to-put-back',
    });
    expect((await read()).draft?.version).toBe(version);
  });
});
