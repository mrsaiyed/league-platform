// League settings → Set-up (step 2.269, S-227): the short set-up an owner is offered the
// first time they open a league that has not been set up. One screen at a time, in the
// order of setup-steps.ts; the type question first, whose preset fills every later screen.
// Every screen is a plain form (it works with no script in the page) with "Next", which
// saves through the product's own commands, and "Skip", which saves nothing. Everything
// answered here shows in League settings and Season settings, and is changed there later.
import { getSeason, leagueUrl, readLeagueSettings, readLeagueSetup } from '@srleagues/core';
import { leagueTypePreset, leagueTypes, type SeasonRules } from '@srleagues/contracts';
import { PageHead } from '@srleagues/ui';
import { forbidden } from 'next/navigation';
import type { ReactNode } from 'react';
import { commandContextOf } from '../../server/context.ts';
import { webPorts } from '../../server/container.ts';
import { loadLeaguePage } from '../../server/load-league-page.ts';
import { t } from '../../server/messages.ts';
import { setupAction } from './actions.ts';
import {
  setupIntents,
  setupLimits,
  setupStepNumber,
  setupStepOf,
  type SetupStep,
} from './setup-steps.ts';

export type SetupQuery = Readonly<Record<string, string | string[] | undefined>>;
const one = (value: string | string[] | undefined) =>
  typeof value === 'string' ? value : undefined;

/** A screen's form: the league and the step, its own fields, then "Next" and "Skip". */
function StepForm({
  league,
  step,
  next,
  children,
}: {
  readonly league: string;
  readonly step: SetupStep;
  readonly next: string;
  readonly children: ReactNode;
}) {
  return (
    <form action={setupAction} className="league-setup-form" data-setup-step={step}>
      <input type="hidden" name="league" value={league} />
      <input type="hidden" name="step" value={step} />
      {children}
      <p className="league-setup-actions">
        <button
          type="submit"
          className="ui-button"
          data-kind="main"
          name="intent"
          value={setupIntents.save}
        >
          {next}
        </button>{' '}
        <button type="submit" className="ui-button" name="intent" value={setupIntents.skip}>
          {t('leagueSetup.skip')}
        </button>
      </p>
    </form>
  );
}

/** The game rules and statistics, line by line, in Season settings' own words. */
function rulesLines(rules: SeasonRules): readonly (readonly [string, string])[] {
  return [
    [
      t('leagueSetup.rules.game'),
      t('leagueSetup.rules.gameValue', {
        periods: rules.gameFormat.periods,
        minutes: Math.round(rules.gameFormat.periodSeconds / 60),
      }),
    ],
    [t('leagueSetup.rules.clock'), t(`seasonSettings.option.clockMode.${rules.clock.mode}`)],
    [
      t('leagueSetup.rules.mercy'),
      rules.clock.mercyLead === null
        ? t('leagueSetup.rules.mercyNone')
        : t('leagueSetup.rules.mercyLead', { points: rules.clock.mercyLead }),
    ],
    [
      t('leagueSetup.rules.teamFouls'),
      t(`seasonSettings.option.teamFoulsReset.${rules.fouls.teamFoulsReset}`),
    ],
    [t('leagueSetup.rules.recording'), t(`seasonSettings.option.recording.${rules.recording}`)],
    [t('leagueSetup.rules.statistics'), t(`seasonSettings.option.statistics.${rules.statistics}`)],
  ];
}

export async function SetupPage({
  league,
  query,
}: {
  /** The route's `[league]` value. */
  readonly league: string;
  readonly query: SetupQuery;
}) {
  const view = await loadLeaguePage(league, 'admin', 'settings');
  const here = view.context.league;
  const context = commandContextOf(view.context);
  const deps = (await webPorts()).adminSettings.seasons;
  const setup = await readLeagueSetup(context, {}, deps);
  if (!setup.ok) return forbidden();
  const settingsHref = leagueUrl(here, 'admin-area', { area: 'settings' });
  if (!setup.value.offered) {
    return (
      <main className="league-setup">
        <PageHead title={t('leagueSetup.title')} sub={t('leagueSetup.alreadySetUp')} />
        <p>
          <a className="ui-button" href={settingsHref}>
            {t('leagueSetup.allSettings')}
          </a>
        </p>
      </main>
    );
  }
  const step = setupStepOf(one(query['step']));
  const { at, of } = setupStepNumber(step);
  const preset = leagueTypePreset(setup.value.type ?? 'own');
  const settings = await readLeagueSettings(context, {}, deps);
  const record = settings.ok ? settings.value.league : undefined;
  const profile = settings.ok ? settings.value.profile : undefined;
  const problem = one(query['problem']);
  const formLeague = here.slug;

  let body: ReactNode;
  if (step === 'type') {
    body = (
      <StepForm league={formLeague} step={step} next={t('leagueSetup.next')}>
        <fieldset className="league-setup-choices">
          <legend className="visually-hidden">{t('leagueSetup.type.title')}</legend>
          {leagueTypes.map((type) => (
            <label key={type} className="league-setup-choice">
              <input
                type="radio"
                name="type"
                value={type}
                defaultChecked={type === setup.value.type}
                required
              />{' '}
              <strong>{t(`leagueSetup.type.${type}`)}</strong>{' '}
              <span>{t(`leagueSetup.type.${type}.sub`)}</span>
            </label>
          ))}
        </fieldset>
      </StepForm>
    );
  } else if (step === 'place') {
    body = (
      <StepForm league={formLeague} step={step} next={t('leagueSetup.next')}>
        <p className="ui-field">
          <label htmlFor="league-setup-name">{t('leagueSetup.place.name')}</label>
          <input
            id="league-setup-name"
            name="name"
            maxLength={120}
            defaultValue={one(query['name']) ?? record?.name ?? ''}
          />
        </p>
        <p className="ui-field">
          <label htmlFor="league-setup-city">{t('leagueSetup.place.city')}</label>
          <input
            id="league-setup-city"
            name="city"
            maxLength={100}
            defaultValue={one(query['city']) ?? profile?.city ?? ''}
          />
        </p>
      </StepForm>
    );
  } else if (step === 'who') {
    const chosen = preset.audience ?? profile?.audience ?? 'youth';
    body = (
      <StepForm league={formLeague} step={step} next={t('leagueSetup.next')}>
        <fieldset className="league-setup-choices">
          <legend className="visually-hidden">{t('leagueSetup.who.title')}</legend>
          {(['adult', 'youth', 'mixed'] as const).map((audience) => (
            <label key={audience} className="league-setup-choice">
              <input
                type="radio"
                name="audience"
                value={audience}
                defaultChecked={audience === chosen}
              />{' '}
              {t(`leagueSetup.who.${audience}`)}
            </label>
          ))}
        </fieldset>
        <p className="ui-field">
          <label>
            <input type="checkbox" name="confirmed" value="yes" /> {t('leagueSetup.who.confirm')}
          </label>
        </p>
      </StepForm>
    );
  } else if (step === 'divisions') {
    body = (
      <StepForm league={formLeague} step={step} next={t('leagueSetup.next')}>
        <p className="ui-field">
          <label htmlFor="league-setup-divisions">{t('leagueSetup.divisions.count')}</label>
          <input
            id="league-setup-divisions"
            name="divisions"
            type="number"
            min={0}
            max={setupLimits.divisionsMax}
            defaultValue={preset.startingDivisions}
          />
        </p>
        <p className="ui-field">
          <label htmlFor="league-setup-teams">{t('leagueSetup.divisions.teams')}</label>
          <input
            id="league-setup-teams"
            name="teams"
            type="number"
            min={setupLimits.teamsMin}
            max={setupLimits.teamsMax}
            defaultValue={setup.value.plannedTeamCount ?? ''}
            aria-describedby="league-setup-teams-hint"
          />
          <small id="league-setup-teams-hint">{t('leagueSetup.divisions.teamsHint')}</small>
        </p>
      </StepForm>
    );
  } else {
    const seasonId = setup.value.currentSeasonId;
    const season = seasonId === null ? undefined : await getSeason(context, { seasonId }, deps);
    const rules = season?.ok === true ? season.value.rules : preset.seasonRules;
    const seasonHref = leagueUrl(here, 'admin-area', { area: 'season' });
    body = (
      <StepForm league={formLeague} step={step} next={t('leagueSetup.rules.accept')}>
        <dl className="league-setup-rules">
          {rulesLines(rules).map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>
                <a href={seasonHref}>{value}</a>
              </dd>
            </div>
          ))}
        </dl>
        <p>
          <a href={settingsHref}>{t('leagueSetup.allSettings')}</a>
        </p>
      </StepForm>
    );
  }

  return (
    <main className="league-setup">
      <PageHead
        eyebrow={t('leagueSetup.stepOf', { at, of })}
        title={t(`leagueSetup.${step}.title`)}
        sub={t(`leagueSetup.${step}.sub`)}
      />
      {problem === undefined ? null : (
        <p className="ui-notice" role="alert" data-tone="problem">
          {problem === 'confirmation-needed'
            ? t('leagueSetup.who.confirmNeeded')
            : t('leagueSetup.notSaved')}
        </p>
      )}
      {body}
      <form action={setupAction} className="league-setup-leave">
        <input type="hidden" name="league" value={formLeague} />
        <input type="hidden" name="step" value={step} />
        <button
          type="submit"
          className="ui-button"
          data-kind="quiet"
          name="intent"
          value={setupIntents.skipAll}
        >
          {t('leagueSetup.skipAll')}
        </button>
      </form>
    </main>
  );
}

/**
 * The admin home's offer (S-227): shown only while the league has not been set up, and only
 * to those who may change its settings (the read refuses anyone else, so nothing is drawn).
 */
export async function SetupOffer({ league }: { readonly league: string }) {
  const view = await loadLeaguePage(league, 'admin', null, {});
  const context = commandContextOf(view.context);
  const setup = await readLeagueSetup(context, {}, (await webPorts()).adminSettings.seasons);
  if (!setup.ok || !setup.value.offered) return null;
  const here = view.context.league;
  return (
    <section className="league-setup-offer ui-panel" aria-labelledby="league-setup-offer">
      <h2 id="league-setup-offer">{t('leagueSetup.offer.title')}</h2>
      <p>{t('leagueSetup.offer.sub')}</p>
      <form action={setupAction}>
        <input type="hidden" name="league" value={here.slug} />
        <input type="hidden" name="step" value="type" />
        <a
          className="ui-button"
          data-kind="main"
          href={leagueUrl(here, 'admin-area', { area: 'settings', subpath: ['setup'] })}
        >
          {t('leagueSetup.offer.start')}
        </a>{' '}
        <button type="submit" className="ui-button" name="intent" value={setupIntents.skipAll}>
          {t('leagueSetup.skipAll')}
        </button>
      </form>
    </section>
  );
}
