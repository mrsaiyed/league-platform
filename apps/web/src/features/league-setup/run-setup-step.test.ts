// The set-up's saves on the stand-in's world (step 2.269, S-227): each screen saves through
// the product's own commands and goes on; a refusal comes back to its own screen; a league
// with no current season gets one before its divisions; the type screen asks first instead
// of overwriting rules (S-227); a league already set up is never walked through again.
import { getSeason, listDivisions, readLeagueSetup } from '@srleagues/core';
import { defaultSeasonRules, leagueTypePreset } from '@srleagues/contracts';
import { describe, expect, it } from 'vitest';
import { standInLeagues, standInPeople } from '../../server/stand-in-cast.ts';
import { startNotSetUp } from '../../server/stand-in-world-standings.ts';
import { testWorld, ownerOnly } from '../../server/stand-in-world.test-helper.ts';
import { runSetupStep } from './run-setup-step.ts';

const owner = standInPeople.owner.accountId;

function setup(slug: string, change: { notSetUp?: boolean; noSeason?: boolean } = {}) {
  const league = Object.values(standInLeagues).find((l) => l.slug === slug);
  if (league === undefined) throw new Error(`no made-up league ${slug}`);
  const world = testWorld(ownerOnly, undefined, (leagues) => {
    if (change.noSeason === true) {
      const found = leagues.find((l) => l.slug === slug);
      if (found !== undefined) found.currentSeasonId = null;
    }
    if (change.notSetUp === true) startNotSetUp(leagues, slug);
  });
  const context = { leagueId: league.id, accountId: owner, requestId: 'r1' };
  const deps = world.deps;
  const run = (fields: Record<string, string>) => runSetupStep(fields, context, deps);
  const read = async () => {
    const got = await readLeagueSetup(context, {}, deps);
    if (!got.ok) throw new Error(got.error.code);
    return got.value;
  };
  const rules = async () => {
    const seasonId = (await read()).currentSeasonId;
    if (seasonId === null) return undefined;
    const season = await getSeason(context, { seasonId }, deps);
    return season.ok ? season.value.rules : undefined;
  };
  return { run, read, rules, context, deps };
}

describe('the set-up saves (step 2.269)', () => {
  it('saves a kind with nothing to overwrite at once, and asks before changing it again', async () => {
    const { run, read, rules } = setup('still-waters', { notSetUp: true });
    expect(await rules()).toEqual(defaultSeasonRules());
    // The adult preset's rules are the platform's starting values themselves.
    expect(leagueTypePreset('recreational').seasonRules).toEqual(defaultSeasonRules());
    expect(await run({ step: 'type', intent: 'save', type: 'school' })).toEqual({
      home: false,
      step: 'place',
      query: {},
    });
    expect((await read()).type).toBe('school');
    expect(await rules()).toEqual(leagueTypePreset('school').seasonRules);
    // Its rules are no longer the plain starting values: another kind asks first, saves nothing.
    expect(await run({ step: 'type', intent: 'save', type: 'youth' })).toEqual({
      home: false,
      step: 'type',
      query: { ask: 'youth' },
    });
    expect((await read()).type).toBe('school');
    expect(await rules()).toEqual(leagueTypePreset('school').seasonRules);
    expect(await run({ step: 'type', intent: 'save', type: 'youth', confirmed: 'yes' })).toEqual({
      home: false,
      step: 'place',
      query: {},
    });
    expect((await read()).type).toBe('youth');
    expect(await rules()).toEqual(leagueTypePreset('youth').seasonRules);
    // "I'll set it all myself", said yes to, puts back the platform's plain starting values.
    await run({ step: 'type', intent: 'save', type: 'own', confirmed: 'yes' });
    expect(await rules()).toEqual(defaultSeasonRules());
    expect((await read()).offered).toBe(true);
  });

  it('asks first where games have been decided, even before the league is set up', async () => {
    const { run, read, rules } = setup('north-valley', { notSetUp: true });
    const before = await rules();
    expect(await run({ step: 'type', intent: 'save', type: 'youth' })).toEqual({
      home: false,
      step: 'type',
      query: { ask: 'youth' },
    });
    expect(await rules()).toEqual(before);
    expect((await read()).type).toBeNull();
  });

  it('brings a refusal back to its own screen, and skipping saves nothing', async () => {
    const { run, read } = setup('still-waters', { notSetUp: true });
    expect(await run({ step: 'who', intent: 'save', audience: 'kids' })).toEqual({
      home: false,
      step: 'who',
      query: { problem: 'invalid-input' },
    });
    expect(await run({ step: 'type', intent: 'save', type: 'nonsense' })).toEqual({
      home: false,
      step: 'type',
      query: { problem: 'invalid-input' },
    });
    expect(await run({ step: 'type', intent: 'skip', type: 'youth' })).toEqual({
      home: false,
      step: 'place',
      query: {},
    });
    expect((await read()).type).toBeNull();
  });

  it('makes a season first for a league with none, then its empty divisions', async () => {
    const { run, read, context, deps } = setup('still-waters', { notSetUp: true, noSeason: true });
    expect((await read()).currentSeasonId).toBeNull();
    expect(await run({ step: 'divisions', intent: 'save', divisions: '3', teams: '12' })).toEqual({
      home: false,
      step: 'rules',
      query: {},
    });
    const after = await read();
    expect(after.currentSeasonId).not.toBeNull();
    expect(after.plannedTeamCount).toBe(12);
    const divisions = await listDivisions(context, { seasonId: after.currentSeasonId ?? '' }, deps);
    expect(divisions.ok && divisions.value.map((d) => d.name)).toEqual([
      'Division 1',
      'Division 2',
      'Division 3',
    ]);
  });

  it('finishes on the last screen, and "Skip the set-up" marks it set up', async () => {
    const finished = setup('still-waters', { notSetUp: true });
    expect(await finished.run({ step: 'rules', intent: 'save' })).toEqual({ home: true });
    expect((await finished.read()).offered).toBe(false);
    const skipped = setup('harbor-city', { notSetUp: true });
    expect(await skipped.run({ step: 'place', intent: 'skip-all' })).toEqual({ home: true });
    expect((await skipped.read()).offered).toBe(false);
  });

  it('never walks a league already set up again; another kind asks, then saves on yes', async () => {
    const { run, read, rules } = setup('still-waters');
    expect((await read()).offered).toBe(false);
    expect(await run({ step: 'type', intent: 'save', type: 'youth' })).toEqual({
      home: false,
      step: 'type',
      query: { ask: 'youth' },
    });
    expect(await rules()).toEqual(defaultSeasonRules());
    expect(await run({ step: 'type', intent: 'save', type: 'youth', confirmed: 'yes' })).toEqual({
      home: false,
      step: 'type',
      query: { changed: 'youth' },
    });
    expect(await rules()).toEqual(leagueTypePreset('youth').seasonRules);
    expect(await run({ step: 'place', intent: 'save', name: 'Something Else', city: 'X' })).toEqual(
      { home: false, step: 'type', query: {} },
    );
  });
});
