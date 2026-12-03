// The set-up's saves (step 2.269, S-227), apart from the server action (actions.ts) so a
// test runs them on the stand-in's world. Each save runs the product's own commands,
// exactly as the admin could by hand (League settings, Season settings, Divisions): the
// league and the person come from the session, never from the form. "Skip" moves on and
// saves nothing; finishing or skipping the last screen marks the league set up. The type
// screen never overwrites game rules silently (S-227): when the current season's rules are
// not the platform's starting values, or a game has been decided, or the league is already
// set up, it saves nothing and answers with the screen that shows what would change.
import {
  chooseLeagueType,
  finishLeagueSetup,
  getSeason,
  leagueTypeChanges,
  listDivisions,
  makeSetupDivisions,
  placeLeagueTypePages,
  previewSeasonRules,
  readLeagueSettings,
  readLeagueSetup,
  seasonSlugOf,
  setLeagueAudience,
  setLeagueName,
  setLeagueProfile,
  suggestedSeason,
  type CommandContext,
  type CommandDeps,
  type LeaguesTx,
  type ProgramSport,
  type StandingsTx,
  typeAskNeeded,
} from '@srleagues/core';
import {
  isLeagueType,
  isSportKey,
  leagueTypePreset,
  sportNameMax,
  sportOf,
  withSportRules,
  type LeagueType,
} from '@srleagues/contracts';
import { t, wordingOfThisRequest } from '../../server/messages.ts';
import {
  countOf,
  nextSetupStep,
  setupIntents,
  setupLimits,
  setupStepOf,
  type SetupStep,
} from './setup-steps.ts';

type Context = CommandContext;
type Deps = CommandDeps<LeaguesTx & StandingsTx>;

/** What a save came to: nothing to say, or the refusal's code. */
type Saved = { readonly ok: true } | { readonly ok: false; readonly code: string };
const done: Saved = { ok: true };
const refused = (code: string): Saved => ({ ok: false, code });

/** The league as League settings reads it: its version, name and profile. */
async function leagueNow(context: Context, deps: Deps) {
  const read = await readLeagueSettings(context, {}, deps);
  return read.ok ? read.value : undefined;
}

/**
 * The season the set-up makes when the league has none (a league made with `league:make
 * --empty`): named for the part of the year in the league's own time zone. The command
 * that needs it makes it, or reuses one an earlier try made by this name, in its own
 * transaction (fix 1 and 2, M3).
 */
async function newSeasonOf(context: Context, deps: Deps, now: number) {
  const league = await leagueNow(context, deps);
  const zone = league?.profile?.timeZone ?? 'UTC';
  const suggestion = suggestedSeason(now, zone);
  const name = t(`leagueSetup.seasonName.${suggestion.part}`, {
    years: suggestion.years.join('–'),
  });
  return { name, slug: seasonSlugOf(name) };
}

/**
 * Whether choosing this kind must first show what would change (S-227): `typeAskNeeded`
 * decides it (fix 3, Low 4), from the same list the screen shows (`leagueTypeChanges`) and
 * what a decided game would move. A read that fails asks.
 */
/**
 * The sport the type screen sent (step 2.290): undefined when none was sent (the league's
 * sport is kept), 'invalid' when it cannot be used ("Another sport" with no name).
 */
export function sportOfFields(
  fields: Readonly<Record<string, string | undefined>>,
): ProgramSport | undefined | 'invalid' {
  const key = fields['sport'] ?? '';
  if (key === '') return undefined;
  if (!isSportKey(key)) return 'invalid';
  if (sportOf(key)?.typedName !== true) return { key, name: null };
  const name = (fields['sportName'] ?? '').trim();
  return name === '' || name.length > sportNameMax ? 'invalid' : { key, name };
}

export async function typeNeedsAsking(
  context: Context,
  deps: Deps,
  type: LeagueType,
  sport?: ProgramSport,
): Promise<boolean> {
  const setup = await readLeagueSetup(context, {}, deps);
  if (!setup.ok) return true;
  const sportKey = sport?.key ?? setup.value.sport?.key ?? '';
  const setUp = !setup.value.offered;
  const seasonId = setup.value.currentSeasonId;
  const season = seasonId === null ? undefined : await getSeason(context, { seasonId }, deps);
  if (season !== undefined && !season.ok) return true;
  const rules = season?.value.rules ?? null;
  const statKeys = season?.value.statKeys ?? [];
  const changes = leagueTypeChanges(
    { rules, statKeys, wording: wordingOfThisRequest() ?? {}, setUp },
    type,
    sportKey,
  );
  let gamesDecided = false;
  let moves = 0;
  if (seasonId !== null) {
    const after = withSportRules(leagueTypePreset(type).seasonRules, sportOf(sportKey));
    const preview = await previewSeasonRules(context, { seasonId, rules: after }, deps);
    if (!preview.ok) return true;
    gamesDecided = preview.value.gamesDecided;
    moves = gamesDecided ? preview.value.moves.length : 0;
  }
  return typeAskNeeded({ changes, setUp, rules, gamesDecided, moves });
}

/** What the "what would change" screen read and showed: the versions a save is checked against. */
export type TypeShown = {
  readonly leagueVersion: number;
  readonly seasonId: string | null;
  readonly seasonVersion: number | null;
};

/** The versions sent back by the "what would change" form, or undefined if any is missing. */
export function typeShownOf(
  fields: Readonly<Record<string, string | undefined>>,
): TypeShown | undefined {
  const number = (value: string | undefined) =>
    value !== undefined && /^[1-9][0-9]{0,9}$/.test(value) ? Number(value) : undefined;
  const leagueVersion = number(fields['leagueVersion']);
  const seasonId = fields['seasonId'] ?? '';
  const seasonVersion = number(fields['seasonVersion']);
  if (leagueVersion === undefined) return undefined;
  if (seasonId === '') return { leagueVersion, seasonId: null, seasonVersion: null };
  return seasonVersion === undefined ? undefined : { leagueVersion, seasonId, seasonVersion };
}

/** The versions as they are now: what a save with no "what would change" screen is checked against. */
export async function typeShownNow(context: Context, deps: Deps): Promise<TypeShown | undefined> {
  const league = await leagueNow(context, deps);
  const setup = await readLeagueSetup(context, {}, deps);
  if (league?.league === undefined || !setup.ok) return undefined;
  const seasonId = setup.value.currentSeasonId;
  if (seasonId === null)
    return { leagueVersion: league.league.version, seasonId, seasonVersion: null };
  const season = await getSeason(context, { seasonId }, deps);
  return season.ok
    ? { leagueVersion: league.league.version, seasonId, seasonVersion: season.value.version }
    : undefined;
}

/**
 * The type screen: the kind, its word for a group of teams, the current season (made first
 * for an empty league) and its game rules, in ONE command (fix 1, M3): together or not at
 * all. Checked against the versions the admin was shown (fix 1, M1).
 */
async function saveType(
  context: Context,
  deps: Deps,
  type: LeagueType,
  now: number,
  shown: TypeShown,
  confirmed: boolean,
  sport: ProgramSport | undefined,
): Promise<Saved> {
  const chosen = await chooseLeagueType(
    context,
    {
      type,
      ...shown,
      newSeason: await newSeasonOf(context, deps, now),
      confirmed,
      ...(sport === undefined ? {} : { sport }),
    },
    deps,
  );
  return chosen.ok ? done : refused(chosen.error.code);
}

/** The name and place screen: the league's name, then its city (the profile's other values kept). */
async function savePlace(context: Context, deps: Deps, name: string, city: string): Promise<Saved> {
  const league = await leagueNow(context, deps);
  if (league?.league === undefined || league.profile === undefined) {
    return refused('league-not-found');
  }
  let version = league.league.version;
  if (name.trim() !== '' && name.trim() !== league.league.name) {
    const named = await setLeagueName(context, { name, version }, deps);
    if (!named.ok) return refused(named.error.code);
    version = named.value.version;
  }
  if (city.trim() === (league.profile.city ?? '')) return done;
  const placed = await setLeagueProfile(
    context,
    {
      contactEmail: league.profile.contactEmail,
      city,
      timeZone: league.profile.timeZone,
      listed: league.profile.listed,
      version,
    },
    deps,
  );
  return placed.ok ? done : refused(placed.error.code);
}

async function saveWho(
  context: Context,
  deps: Deps,
  audience: string,
  confirmed: boolean,
): Promise<Saved> {
  if (audience !== 'adult' && audience !== 'youth' && audience !== 'mixed') {
    return refused('invalid-input');
  }
  const league = await leagueNow(context, deps);
  if (league?.league === undefined) return refused('league-not-found');
  const saved = await setLeagueAudience(
    context,
    { audience, confirmed, version: league.league.version },
    deps,
  );
  return saved.ok ? done : refused(saved.error.code);
}

/**
 * `count` new division names, numbered after the highest number the season's names already
 * take in the same words ("Division 3" taken: "Division 4" on), any name taken skipped,
 * whatever the capitals (S-264).
 */
export function setupDivisionNames(
  count: number,
  taken: readonly string[],
  nameOf: (number: number) => string,
): string[] {
  const fold = (name: string) => name.trim().toLocaleLowerCase();
  const takenFolded = new Set(taken.map(fold));
  const mark = '\u0000';
  const [before = '', after = ''] = fold(nameOf(Number.NaN).replace('NaN', mark)).split(mark);
  let number = 0;
  for (const name of takenFolded) {
    if (!name.startsWith(before) || !name.endsWith(after)) continue;
    const middle = name.slice(before.length, name.length - after.length);
    if (/^\d{1,6}$/.test(middle)) number = Math.max(number, Number(middle));
  }
  const names: string[] = [];
  while (names.length < count) {
    number += 1;
    const name = nameOf(number);
    if (!takenFolded.has(fold(name))) names.push(name);
  }
  return names;
}

/** The divisions screen: that many empty divisions, named from the league's own word. */
async function saveDivisions(
  context: Context,
  deps: Deps,
  count: number,
  teams: number | undefined,
  now: number,
): Promise<Saved> {
  const setup = await readLeagueSetup(context, {}, deps);
  if (!setup.ok) return refused(setup.error.code);
  // Numbered after the divisions the season holds already, so saving the screen again (Back,
  // then a new number) adds more and is never refused on a name (step 2.63 fix A, S-264).
  const seasonId = setup.value.currentSeasonId;
  const held = seasonId === null ? undefined : await listDivisions(context, { seasonId }, deps);
  const names = setupDivisionNames(
    count,
    held?.ok === true ? held.value.map((division) => division.name) : [],
    (number) => t('leagueSetup.divisions.name', { number }),
  );
  // One command: the season (made or reused when there is none) and the divisions together.
  const made = await makeSetupDivisions(
    context,
    {
      seasonId: setup.value.currentSeasonId,
      newSeason: await newSeasonOf(context, deps, now),
      names,
      plannedTeamCount: teams ?? null,
    },
    deps,
  );
  return made.ok ? done : refused(made.error.code);
}

/** Where a screen's answer sends the admin: the admin home, or a set-up screen. */
export type SetupGo =
  | { readonly home: true }
  | { readonly home: false; readonly step: SetupStep; readonly query: Record<string, string> };

/**
 * Saves one screen's answers, or skips it, and says where to go: the next screen, the same
 * screen with the refusal's code (what was typed kept), the type screen asking first, or
 * the admin home once the set-up is finished or skipped.
 */
export async function runSetupStep(
  fields: Readonly<Record<string, string | undefined>>,
  context: Context,
  deps: Deps,
  now: number = Date.now(),
): Promise<SetupGo> {
  const step = setupStepOf(fields['step']);
  const intent = fields['intent'];
  const at = (to: SetupStep, query: Record<string, string> = {}): SetupGo => ({
    home: false,
    step: to,
    query,
  });

  // "Skip the set-up" (the admin home's offer, or any screen): marks it set up, saves nothing else.
  // A refusal is said on the screen it came from (fix 2, Low 1).
  if (intent === setupIntents.skipAll) {
    const skipped = await finishLeagueSetup(context, { skipped: true }, deps);
    return skipped.ok ? { home: true } : at(step, { problem: skipped.error.code });
  }
  const setup = await readLeagueSetup(context, {}, deps);
  const later = setup.ok && !setup.value.offered;
  let saved: Saved = done;
  if (intent === setupIntents.save) {
    const type = fields['type'];
    const sport = sportOfFields(fields);
    // The sport goes with the "what would change" screen, so its save saves it too.
    const sportShown =
      sport === undefined || sport === 'invalid'
        ? {}
        : { sport: sport.key, ...(sport.name === null ? {} : { sportName: sport.name }) };
    if (step === 'type') {
      if (!isLeagueType(type) || sport === 'invalid') {
        saved = refused('invalid-input');
      } else if (
        fields['confirmed'] !== 'yes' &&
        (await typeNeedsAsking(context, deps, type, sport))
      ) {
        return at('type', { ask: type, ...sportShown });
      } else {
        // Confirmed: checked against what the admin was shown (M1); else against now.
        const confirmed = fields['confirmed'] === 'yes';
        const shown = confirmed ? typeShownOf(fields) : await typeShownNow(context, deps);
        saved =
          shown === undefined
            ? refused(confirmed ? 'changed-since-read' : 'league-not-found')
            : await saveType(context, deps, type, now, shown, confirmed, sport);
        // Changed meanwhile, or decided games would move: the fresh comparison, asked again.
        if (!saved.ok && saved.code === 'changed-since-read' && confirmed) {
          return at('type', { ask: type, problem: 'changed', ...sportShown });
        }
        if (!saved.ok && saved.code === 'confirmation-needed') {
          return at('type', { ask: type, ...sportShown });
        }
        if (saved.ok && later) return at('type', { changed: type });
        // Before the league is set up, its kind's starting pages go into the site's DRAFT
        // (step 2.311, T-955): never published here, changed in Edit site, and replaced
        // when another kind is chosen while the pages are still as a kind started them.
        // Once set up, the draft is the owner's and choosing a kind leaves it alone.
        if (saved.ok) await placeLeagueTypePages(context, type, deps);
      }
    } else if (later) {
      // A league already set up is never walked through the other screens again: each
      // answer is changed in League settings.
      return at('type');
    } else {
      saved =
        step === 'place'
          ? await savePlace(context, deps, fields['name'] ?? '', fields['city'] ?? '')
          : step === 'who'
            ? await saveWho(context, deps, fields['audience'] ?? '', fields['confirmed'] === 'yes')
            : step === 'divisions'
              ? await saveDivisions(
                  context,
                  deps,
                  countOf(fields['divisions'], 0, setupLimits.divisionsMax) ?? 0,
                  countOf(fields['teams'], setupLimits.teamsMin, setupLimits.teamsMax),
                  now,
                )
              : done;
    }
  }
  if (!saved.ok) {
    // Said on the same screen, with what was typed kept (name, place and the sport's name hold free text).
    const kept: Record<string, string> = { problem: saved.code };
    if (step === 'type' && (fields['sport'] ?? '') !== '') {
      // The sport and the name typed for "Another sport" (step 2.290).
      kept['sport'] = (fields['sport'] ?? '').slice(0, 40);
      kept['sportName'] = (fields['sportName'] ?? '').slice(0, sportNameMax);
    }
    if (step === 'place') {
      kept['name'] = (fields['name'] ?? '').slice(0, 120);
      kept['city'] = (fields['city'] ?? '').slice(0, 100);
    }
    return at(step, kept);
  }
  if (later) return at('type');
  const next = nextSetupStep(step);
  if (next !== null) return at(next);
  // The last screen: "Looks right" finishes it, "Skip this question" skips it; both mark it set up.
  const finished = await finishLeagueSetup(
    context,
    { skipped: intent !== setupIntents.save },
    deps,
  );
  return finished.ok ? { home: true } : at(step, { problem: finished.error.code });
}
