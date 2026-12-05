// The set-up's saves on the stand-in's world (step 2.269, S-227): each screen saves through
// the product's own commands and goes on; a refusal comes back to its own screen; a league
// with no current season gets one before its divisions; the type screen asks first instead
// of overwriting rules (S-227); a league already set up is never walked through again.
import {
  createSeason,
  getSeason,
  listDivisions,
  readLeagueSetup,
  saveSitePages,
  startingPagesOf,
} from '@srleagues/core';
import {
  defaultSeasonRules,
  leagueTypePreset,
  startingDesign,
  type PagesDocument,
  sportOf,
  withSportRules,
} from '@srleagues/contracts';
import { describe, expect, it } from 'vitest';
import { standInLeagues, standInPeople } from '../../server/stand-in-cast.ts';
import { startNotSetUp } from '../../server/stand-in-world-standings.ts';
import { testWorld, ownerOnly } from '../../server/stand-in-world.test-helper.ts';
import { runSetupStep, setupDivisionNames, typeShownNow } from './run-setup-step.ts';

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
  /** The versions the "what would change" form sends back, as read now. */
  const shown = async (): Promise<Record<string, string>> => {
    const now = await typeShownNow(context, deps);
    if (now === undefined) throw new Error('nothing read');
    return {
      leagueVersion: String(now.leagueVersion),
      seasonId: now.seasonId ?? '',
      seasonVersion: now.seasonVersion === null ? '' : String(now.seasonVersion),
    };
  };
  const confirm = async (type: string) =>
    run({ step: 'type', intent: 'save', type, confirmed: 'yes', ...(await shown()) });
  return { run, read, rules, shown, confirm, context, deps };
}

describe('the set-up saves (step 2.269)', () => {
  it('saves a kind with nothing to overwrite at once, and asks before changing it again', async () => {
    const { run, read, rules, confirm } = setup('still-waters', { notSetUp: true });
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
    expect(await confirm('youth')).toEqual({
      home: false,
      step: 'place',
      query: {},
    });
    expect((await read()).type).toBe('youth');
    expect(await rules()).toEqual(leagueTypePreset('youth').seasonRules);
    // "I'll set it all myself", said yes to, puts back the platform's plain starting values.
    await confirm('own');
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

  // Step 2.63 fix A (S-264): Back, a new number, and save again adds more, never refused.
  it('saved a second time, numbers the new divisions after those the season holds', async () => {
    const { run, read, context, deps } = setup('still-waters', { notSetUp: true, noSeason: true });
    const save = (count: string) =>
      run({ step: 'divisions', intent: 'save', divisions: count, teams: '12' });
    const next = { home: false, step: 'rules', query: {} };
    expect(await save('2')).toEqual(next);
    expect(await save('2')).toEqual(next);
    const seasonId = (await read()).currentSeasonId ?? '';
    const divisions = await listDivisions(context, { seasonId }, deps);
    expect(divisions.ok && divisions.value.map((d) => d.name)).toEqual([
      'Division 1',
      'Division 2',
      'Division 3',
      'Division 4',
    ]);
  });

  it('numbers after the highest number taken in the same words, skipping taken names', () => {
    const nameOf = (n: number) => `Conference ${n}`;
    expect(setupDivisionNames(2, [], nameOf)).toEqual(['Conference 1', 'Conference 2']);
    expect(setupDivisionNames(2, ['conference 3', 'East', 'Conference 1'], nameOf)).toEqual([
      'Conference 4',
      'Conference 5',
    ]);
    // "Conference 10b" and "Big Conference 9" are not numbered names: they move nothing.
    expect(
      setupDivisionNames(1, ['Conference 10b', 'Big Conference 9', 'Conference 2'], nameOf),
    ).toEqual(['Conference 3']);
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
    const { run, read, rules, confirm } = setup('still-waters');
    expect((await read()).offered).toBe(false);
    expect(await run({ step: 'type', intent: 'save', type: 'youth' })).toEqual({
      home: false,
      step: 'type',
      query: { ask: 'youth' },
    });
    expect(await rules()).toEqual(defaultSeasonRules());
    expect(await confirm('youth')).toEqual({
      home: false,
      step: 'type',
      query: { changed: 'youth' },
    });
    expect(await rules()).toEqual(leagueTypePreset('youth').seasonRules);
    expect(await run({ step: 'place', intent: 'save', name: 'Something Else', city: 'X' })).toEqual(
      { home: false, step: 'type', query: {} },
    );
  });

  it('refuses "Use these settings" once the settings changed since shown, and asks again (fix 1, M1)', async () => {
    const { run, read, rules, shown, confirm } = setup('still-waters', { notSetUp: true });
    await run({ step: 'type', intent: 'save', type: 'school' });
    const seen = await shown();
    // Someone else saves meanwhile: the season's version moves.
    await confirm('youth');
    expect(
      await run({ step: 'type', intent: 'save', type: 'own', confirmed: 'yes', ...seen }),
    ).toEqual({ home: false, step: 'type', query: { ask: 'own', problem: 'changed' } });
    expect((await read()).type).toBe('youth');
    expect(await rules()).toEqual(leagueTypePreset('youth').seasonRules);
    // A form with no versions at all is refused the same way, never saved on today's.
    expect(await run({ step: 'type', intent: 'save', type: 'own', confirmed: 'yes' })).toEqual({
      home: false,
      step: 'type',
      query: { ask: 'own', problem: 'changed' },
    });
    expect(await rules()).toEqual(leagueTypePreset('youth').seasonRules);
  });

  it('saves the kind, a new season and its rules in one go for a league with none (fix 1, M3)', async () => {
    const { run, read, rules } = setup('still-waters', { notSetUp: true, noSeason: true });
    expect((await read()).currentSeasonId).toBeNull();
    expect(await run({ step: 'type', intent: 'save', type: 'school' })).toEqual({
      home: false,
      step: 'place',
      query: {},
    });
    expect((await read()).type).toBe('school');
    expect(await rules()).toEqual(leagueTypePreset('school').seasonRules);
  });

  it('the divisions screen reuses the season a broken try made, in one save (fix 2)', async () => {
    const { read, context, deps } = setup('still-waters', { notSetUp: true, noSeason: true });
    const at = Date.UTC(2031, 9, 15);
    const earlier = await createSeason(context, { name: 'Fall 2031', slug: 'fall-2031' }, deps);
    expect(earlier.ok).toBe(true);
    const fields = { step: 'divisions', intent: 'save', divisions: '2', teams: '10' };
    expect(await runSetupStep(fields, context, deps, at)).toEqual({
      home: false,
      step: 'rules',
      query: {},
    });
    const after = await read();
    expect(earlier.ok && after.currentSeasonId).toBe(earlier.ok && earlier.value.seasonId);
    expect(after.plannedTeamCount).toBe(10);
  });

  it('"Skip the set-up" refused says so on its screen, never goes home as if done (fix 2, Low 1)', async () => {
    const { deps, context, read } = setup('still-waters', { notSetUp: true });
    const someone = Object.values(standInPeople).find((p) => p.accountId !== owner);
    if (someone === undefined) throw new Error('no other made-up person');
    const theirs = { ...context, accountId: someone.accountId };
    const went = await runSetupStep({ step: 'type', intent: 'skip-all' }, theirs, deps);
    expect(went).toMatchObject({
      home: false,
      step: 'type',
      query: { problem: expect.any(String) },
    });
    expect((await read()).offered).toBe(true);
  });
});

describe('the sport on the first screen (step 2.290)', () => {
  it('sets up a soccer league with draws on, 3-1-0 points and final score only', async () => {
    const { run, read, rules } = setup('still-waters', { notSetUp: true });
    expect((await read()).sport).toEqual({ key: 'basketball', name: null });
    expect(
      await run({ step: 'type', intent: 'save', type: 'recreational', sport: 'soccer' }),
    ).toEqual({ home: false, step: 'place', query: {} });
    expect((await read()).sport).toEqual({ key: 'soccer', name: null });
    const saved = await rules();
    expect(saved).toEqual(
      withSportRules(leagueTypePreset('recreational').seasonRules, sportOf('soccer')),
    );
    expect(saved?.recording).toBe('final-score');
    expect(saved?.allowTies).toBe(true);
    expect(saved?.standings).toMatchObject({ pointsPerWin: 3, pointsPerTie: 1, pointsPerLoss: 0 });
  });

  it('keeps the name typed for "Another sport", and refuses it with none, keeping what was typed', async () => {
    const { run, read } = setup('still-waters', { notSetUp: true });
    expect(await run({ step: 'type', intent: 'save', type: 'own', sport: 'other' })).toEqual({
      home: false,
      step: 'type',
      query: { problem: 'invalid-input', sport: 'other', sportName: '' },
    });
    expect((await read()).sport).toEqual({ key: 'basketball', name: null });
    await run({
      step: 'type',
      intent: 'save',
      type: 'own',
      sport: 'other',
      sportName: ' Cricket ',
    });
    expect((await read()).sport).toEqual({ key: 'other', name: 'Cricket' });
  });

  it('carries the sport through "what would change", and keeps basketball as it was', async () => {
    const { run, read, rules } = setup('still-waters', { notSetUp: true });
    await run({ step: 'type', intent: 'save', type: 'school', sport: 'basketball' });
    expect(await rules()).toEqual(leagueTypePreset('school').seasonRules);
    expect(
      await run({ step: 'type', intent: 'save', type: 'school', sport: 'volleyball' }),
    ).toEqual({ home: false, step: 'type', query: { ask: 'school', sport: 'volleyball' } });
    expect((await read()).sport).toEqual({ key: 'basketball', name: null });
  });
});

describe("the kind's starting pages (step 2.311)", () => {
  /** The stand-in keeps no site: these runs see one, its draft kept here, and its releases. */
  function withSite(slug: string, change: { notSetUp?: boolean } = {}) {
    const base = setup(slug, change);
    const site = {
      draft: { version: 1 } as unknown,
      version: 1,
      published: 0,
      startingDesign: 'crest',
      design: startingDesign('crest') as unknown,
    };
    const deps: typeof base.deps = {
      ...base.deps,
      transaction: (context, work) =>
        base.deps.transaction(context, (tx) =>
          work({
            ...tx,
            leagues: {
              ...tx.leagues,
              latestSiteRelease: async () => ({
                number: 1,
                startingDesign: 'crest',
                design: startingDesign('crest'),
              }),
              sitePagesDraft: async () => ({ pages: site.draft, version: site.version }),
              saveSitePagesDraft: async (pages, version) => {
                if (version !== site.version) return false;
                site.draft = pages;
                site.version += 1;
                return true;
              },
              siteDesignDraft: async () => ({
                design: site.design,
                startingDesign: site.startingDesign,
                version: site.version,
              }),
              saveSiteDesignDraft: async (draft, version) => {
                if (version !== site.version) return false;
                site.design = draft.design;
                site.startingDesign = draft.startingDesign;
                site.version += 1;
                return true;
              },
              publishSiteRelease: async () => {
                site.published += 1;
                return 'never';
              },
            },
          }),
        ),
    };
    const run = (fields: Record<string, string>) => runSetupStep(fields, base.context, deps);
    const home = () =>
      (site.draft as PagesDocument).pages?.home?.sections
        .filter((b) => b.hidden !== true)
        .map((b) => b.type);
    const confirm = async (type: string) =>
      run({ step: 'type', intent: 'save', type, confirmed: 'yes', ...(await base.shown()) });
    return { ...base, deps, run, confirm, site, home };
  }

  it('a league made as a school league has the association pages in its draft; another kind changes them', async () => {
    const { run, site, home, shown, read } = withSite('still-waters', { notSetUp: true });
    await run({ step: 'type', intent: 'save', type: 'school' });
    expect((await read()).type).toBe('school');
    expect(home()).toEqual([
      'banner',
      'upcoming',
      'standings',
      'schools',
      'bracket',
      'recent-results',
      'sponsors',
    ]);
    // And its own design in the draft design (part b, T-959), unpublished.
    expect(site).toMatchObject({
      startingDesign: 'association',
      design: startingDesign('association'),
    });
    // Chosen again before the set-up is done: the rec pages replace them.
    await run({
      step: 'type',
      intent: 'save',
      type: 'recreational',
      confirmed: 'yes',
      ...(await shown()),
    });
    expect((await read()).type).toBe('recreational');
    expect(home()?.[1]).toBe('headline-numbers');
    expect(site).toMatchObject({ startingDesign: 'crest', design: startingDesign('crest') });
    expect((site.draft as PagesDocument).pages?.awards).toEqual(
      startingPagesOf('recreational').awards,
    );
    expect(site.published).toBe(0);
    // "Skip the set-up" marks it set up (the stand-in's set-up rows are shared by the file).
    expect(await run({ step: 'type', intent: 'skip-all' })).toEqual({ home: true });
  });

  it('an edit made in Edit site saves, and is kept when another kind is chosen', async () => {
    const { run, site, deps, context, shown } = withSite('still-waters', { notSetUp: true });
    await run({ step: 'type', intent: 'save', type: 'school' });
    const home = (site.draft as PagesDocument).pages?.home;
    if (home === undefined) throw new Error('no home');
    const moved = { sections: [...home.sections.slice(1), ...home.sections.slice(0, 1)] };
    const pages = { version: 1 as const, pages: { home: moved } };
    const saved = await saveSitePages(context, { pages, draftVersion: site.version }, deps);
    expect(saved.ok).toBe(true);
    await run({
      step: 'type',
      intent: 'save',
      type: 'youth',
      confirmed: 'yes',
      ...(await shown()),
    });
    // Home is the owner's now and kept; the Awards page the draft did not hold is written.
    expect((site.draft as PagesDocument).pages?.home).toEqual(moved);
    expect((site.draft as PagesDocument).pages?.awards).toEqual(
      startingPagesOf('recreational').awards,
    );
    expect(site.published).toBe(0);
    expect(await run({ step: 'type', intent: 'skip-all' })).toEqual({ home: true });
  });

  it('a league already set up keeps its draft when its kind changes', async () => {
    const { site, confirm, read } = withSite('still-waters');
    expect((await read()).offered).toBe(false);
    await confirm('school');
    expect((await read()).type).toBe('school');
    expect(site.draft).toEqual({ version: 1 });
    expect(site.startingDesign).toBe('crest');
    expect(site.published).toBe(0);
  });
});
