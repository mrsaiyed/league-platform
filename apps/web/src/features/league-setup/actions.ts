'use server';
// The set-up's one server action (step 2.269, S-227). Plain form posts, so every screen
// works with no script in the page. Each save runs the product's own commands, exactly as
// the admin could by hand (League settings, Season settings, Divisions): the league and the
// person come from the session, never from the form. "Skip" moves on and saves nothing;
// finishing or skipping the last screen marks the league set up.
import {
  applyLeagueType,
  createSeason,
  finishLeagueSetup,
  getSeason,
  leagueUrl,
  makeSetupDivisions,
  readLeagueSettings,
  readLeagueSetup,
  seasonSlugOf,
  setCurrentSeason,
  setLeagueAudience,
  setLeagueName,
  setLeagueProfile,
  setSeasonRules,
  suggestedSeason,
} from '@srleagues/core';
import { isLeagueType, leagueTypePreset, type LeagueType } from '@srleagues/contracts';
import { redirect } from 'next/navigation';
import { commandContextOf } from '../../server/context.ts';
import { webPorts } from '../../server/container.ts';
import { loadLeaguePage } from '../../server/load-league-page.ts';
import { t } from '../../server/messages.ts';
import { typedOf } from '../list-forms/index.ts';
import {
  countOf,
  nextSetupStep,
  setupIntents,
  setupLimits,
  setupStepOf,
  type SetupStep,
} from './setup-steps.ts';

type Context = ReturnType<typeof commandContextOf>;
type Deps = Awaited<ReturnType<typeof webPorts>>['adminSettings']['seasons'];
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
async function currentSeason(context: Context, deps: Deps): Promise<string | Saved> {
  const setup = await readLeagueSetup(context, {}, deps);
  if (!setup.ok) return refused(setup.error.code);
  if (setup.value.currentSeasonId !== null) return setup.value.currentSeasonId;
  const league = await leagueNow(context, deps);
  const zone = league?.profile?.timeZone ?? 'UTC';
  const suggestion = suggestedSeason(Date.now(), zone);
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

/** The type screen: the kind, its word for a group of teams, then its game rules. */
async function saveType(context: Context, deps: Deps, type: LeagueType): Promise<Saved> {
  const league = await leagueNow(context, deps);
  if (league?.league === undefined) return refused('league-not-found');
  const applied = await applyLeagueType(context, { type, version: league.league.version }, deps);
  if (!applied.ok) return refused(applied.error.code);
  const seasonId = await currentSeason(context, deps);
  if (typeof seasonId !== 'string') return seasonId;
  const season = await getSeason(context, { seasonId }, deps);
  if (!season.ok) return refused(season.error.code);
  // The admin chose the kind on a screen that says it fills in the usual settings: that
  // choice is the confirmation the rules' save asks for (S-1).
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
): Promise<Saved> {
  const seasonId = await currentSeason(context, deps);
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

/** Saves one screen's answers, or skips it, and goes on to the next screen or the end. */
export async function setupAction(form: FormData): Promise<void> {
  const fields = typedOf(form);
  const view = await loadLeaguePage(fields['league'] ?? '', 'admin', 'settings');
  const context = commandContextOf(view.context);
  const deps = (await webPorts()).adminSettings.seasons;
  const league = view.context.league;
  const step = setupStepOf(fields['step']);
  const intent = fields['intent'];
  const at = (to: SetupStep, query: Record<string, string> = {}) =>
    leagueUrl(league, 'admin-area', {
      area: 'settings',
      subpath: ['setup'],
      query: { step: to, ...query },
    });
  const home = leagueUrl(league, 'admin');

  // "Skip the set-up" (the admin home's offer, or any screen): marks it set up, saves nothing else.
  if (intent === setupIntents.skipAll) {
    await finishLeagueSetup(context, { skipped: true }, deps);
    return redirect(home);
  }
  let saved: Saved = done;
  if (intent === setupIntents.save) {
    const type = fields['type'];
    saved =
      step === 'type'
        ? isLeagueType(type)
          ? await saveType(context, deps, type)
          : refused('invalid-input')
        : step === 'place'
          ? await savePlace(context, deps, fields['name'] ?? '', fields['city'] ?? '')
          : step === 'who'
            ? await saveWho(context, deps, fields['audience'] ?? '', fields['confirmed'] === 'yes')
            : step === 'divisions'
              ? await saveDivisions(
                  context,
                  deps,
                  countOf(fields['divisions'], 0, setupLimits.divisionsMax) ?? 0,
                  countOf(fields['teams'], setupLimits.teamsMin, setupLimits.teamsMax),
                )
              : done;
  }
  if (!saved.ok) {
    // Said on the same screen, with what was typed kept (name and place only hold free text).
    const kept: Record<string, string> = { problem: saved.code };
    if (step === 'place') {
      kept['name'] = (fields['name'] ?? '').slice(0, 120);
      kept['city'] = (fields['city'] ?? '').slice(0, 100);
    }
    return redirect(at(step, kept));
  }
  const next = nextSetupStep(step);
  if (next !== null) return redirect(at(next));
  // The last screen: "Looks right" finishes it, "Skip" skips it; both mark it set up.
  await finishLeagueSetup(context, { skipped: intent !== setupIntents.save }, deps);
  return redirect(home);
}
