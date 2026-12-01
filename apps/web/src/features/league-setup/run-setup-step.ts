// The set-up's saves (step 2.269, S-227), apart from the server action (actions.ts) so a
// test runs them on the stand-in's world. Each save runs the product's own commands,
// exactly as the admin could by hand (League settings, Season settings, Divisions): the
// league and the person come from the session, never from the form. "Skip" moves on and
// saves nothing; finishing or skipping the last screen marks the league set up. The type
// screen never overwrites game rules silently (S-227): when the current season's rules are
// not the platform's starting values, or a game has been decided, or the league is already
// set up, it saves nothing and answers with the screen that shows what would change.
import {
  applyLeagueType,
  createSeason,
  finishLeagueSetup,
  getSeason,
  makeSetupDivisions,
  previewSeasonRules,
  readLeagueSettings,
  readLeagueSetup,
  seasonSlugOf,
  setCurrentSeason,
  setLeagueAudience,
  setLeagueName,
  setLeagueProfile,
  setSeasonRules,
  suggestedSeason,
  type CommandContext,
  type CommandDeps,
  type LeaguesTx,
  type StandingsTx,
} from '@srleagues/core';
import {
  defaultSeasonRules,
  isLeagueType,
  leagueTypePreset,
  type LeagueType,
} from '@srleagues/contracts';
import { isDeepStrictEqual } from 'node:util';
import { t } from '../../server/messages.ts';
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
 * The current season, made first when the league has none (a league made with
 * `league:make --empty`): named for the part of the year in the league's own time zone,
 * and made the current one, as Season settings would.
 */
async function currentSeason(context: Context, deps: Deps, now: number): Promise<string | Saved> {
  const setup = await readLeagueSetup(context, {}, deps);
  if (!setup.ok) return refused(setup.error.code);
  if (setup.value.currentSeasonId !== null) return setup.value.currentSeasonId;
  const league = await leagueNow(context, deps);
  const zone = league?.profile?.timeZone ?? 'UTC';
  const suggestion = suggestedSeason(now, zone);
  const name = t(`leagueSetup.seasonName.${suggestion.part}`, {
    years: suggestion.years.join('–'),
  });
  const made = await createSeason(context, { name, slug: seasonSlugOf(name) }, deps);
  if (!made.ok) return refused(made.error.code);
  const season = await getSeason(context, { seasonId: made.value.seasonId }, deps);
  if (!season.ok) return refused(season.error.code);
  const current = await setCurrentSeason(
    context,
    { seasonId: made.value.seasonId, version: season.value.version },
    deps,
  );
  return current.ok ? made.value.seasonId : refused(current.error.code);
}

/**
 * Whether choosing this kind must first show what would change (S-227): the league is
 * already set up (choosing another kind later changes nothing until the admin says so), or
 * the current season's rules would change and either they are not the platform's starting
 * values (the admin may have set them) or a game has been decided (standings may move).
 */
export async function typeNeedsAsking(
  context: Context,
  deps: Deps,
  type: LeagueType,
): Promise<boolean> {
  const setup = await readLeagueSetup(context, {}, deps);
  if (!setup.ok) return true;
  if (!setup.value.offered) return true;
  const seasonId = setup.value.currentSeasonId;
  if (seasonId === null) return false;
  const season = await getSeason(context, { seasonId }, deps);
  if (!season.ok) return true;
  const after = leagueTypePreset(type).seasonRules;
  if (isDeepStrictEqual(season.value.rules, after)) return false;
  if (!isDeepStrictEqual(season.value.rules, defaultSeasonRules())) return true;
  const preview = await previewSeasonRules(context, { seasonId, rules: after }, deps);
  return !preview.ok || preview.value.gamesDecided;
}

/** The type screen: the kind, its word for a group of teams, then its game rules. */
async function saveType(
  context: Context,
  deps: Deps,
  type: LeagueType,
  now: number,
): Promise<Saved> {
  const league = await leagueNow(context, deps);
  if (league?.league === undefined) return refused('league-not-found');
  const applied = await applyLeagueType(context, { type, version: league.league.version }, deps);
  if (!applied.ok) return refused(applied.error.code);
  const seasonId = await currentSeason(context, deps, now);
  if (typeof seasonId !== 'string') return seasonId;
  const season = await getSeason(context, { seasonId }, deps);
  if (!season.ok) return refused(season.error.code);
  // Saved only once the admin has chosen the kind with nothing to overwrite, or has seen
  // what would change and said yes (typeNeedsAsking): that is the confirmation the rules'
  // save asks for (S-1).
  const rules = await setSeasonRules(
    context,
    {
      seasonId,
      version: season.value.version,
      rules: leagueTypePreset(type).seasonRules,
      confirmed: true,
      statisticsSaved: true,
    },
    deps,
  );
  return rules.ok ? done : refused(rules.error.code);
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

/** The divisions screen: that many empty divisions, named from the league's own word. */
async function saveDivisions(
  context: Context,
  deps: Deps,
  count: number,
  teams: number | undefined,
  now: number,
): Promise<Saved> {
  const seasonId = await currentSeason(context, deps, now);
  if (typeof seasonId !== 'string') return seasonId;
  const names = Array.from({ length: count }, (_, at) =>
    t('leagueSetup.divisions.name', { number: at + 1 }),
  );
  const made = await makeSetupDivisions(
    context,
    { seasonId, names, plannedTeamCount: teams ?? null },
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
  if (intent === setupIntents.skipAll) {
    await finishLeagueSetup(context, { skipped: true }, deps);
    return { home: true };
  }
  const setup = await readLeagueSetup(context, {}, deps);
  const later = setup.ok && !setup.value.offered;
  let saved: Saved = done;
  if (intent === setupIntents.save) {
    const type = fields['type'];
    if (step === 'type') {
      if (!isLeagueType(type)) {
        saved = refused('invalid-input');
      } else if (fields['confirmed'] !== 'yes' && (await typeNeedsAsking(context, deps, type))) {
        return at('type', { ask: type });
      } else {
        saved = await saveType(context, deps, type, now);
        if (saved.ok && later) return at('type', { changed: type });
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
    // Said on the same screen, with what was typed kept (name and place only hold free text).
    const kept: Record<string, string> = { problem: saved.code };
    if (step === 'place') {
      kept['name'] = (fields['name'] ?? '').slice(0, 120);
      kept['city'] = (fields['city'] ?? '').slice(0, 100);
    }
    return at(step, kept);
  }
  if (later) return at('type');
  const next = nextSetupStep(step);
  if (next !== null) return at(next);
  // The last screen: "Looks right" finishes it, "Skip" skips it; both mark it set up.
  await finishLeagueSetup(context, { skipped: intent !== setupIntents.save }, deps);
  return { home: true };
}
