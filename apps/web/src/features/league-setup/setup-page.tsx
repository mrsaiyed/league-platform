// League settings → Set-up (step 2.269, S-227): the short set-up an owner is offered the
// first time they open a league that has not been set up. One screen at a time, in the
// order of setup-steps.ts; the type question first, whose preset fills every later screen.
// Every screen is a plain form (it works with no script in the page) with "Next", which
// saves through the product's own commands, and "Skip", which saves nothing. Everything
// answered here shows in League settings and Season settings, and is changed there later.
// Once the league is set up, the page offers only the type question again ("choose another
// kind"), and choosing one shows what would change and saves nothing until the admin says so.
import {
  getSeason,
  leagueTypeChanges,
  leagueUrl,
  previewSeasonRules,
  readLeagueSettings,
  readLeagueSetup,
  type CommandContext,
  type CommandDeps,
  type LeaguesTx,
  type SettingSection,
  type ChangeValue,
  type StandingsTx,
} from '@srleagues/core';
import {
  isLeagueType,
  leagueTypePreset,
  leagueTypes,
  type LeagueType,
  type SeasonRules,
} from '@srleagues/contracts';
import { word } from '@srleagues/site';
import { PageHead } from '@srleagues/ui';
import { forbidden } from 'next/navigation';
import type { ReactNode } from 'react';
import { commandContextOf } from '../../server/context.ts';
import { webPorts } from '../../server/container.ts';
import { loadLeaguePage } from '../../server/load-league-page.ts';
import { locale, t, wordingOfThisRequest, type TextKey } from '../../server/messages.ts';
import { typeShownNow } from './run-setup-step.ts';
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
  skip = true,
}: {
  readonly league: string;
  readonly step: SetupStep;
  readonly next: string;
  readonly children: ReactNode;
  /** False where "Skip" means nothing (the type question asked again once set up). */
  readonly skip?: boolean;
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
        </button>
        {skip ? (
          <>
            {' '}
            <button type="submit" className="ui-button" name="intent" value={setupIntents.skip}>
              {t('leagueSetup.skip')}
            </button>
          </>
        ) : null}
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

/** The four kinds to choose from, the league's own kind chosen. */
function TypeChoices({ chosen }: { readonly chosen: LeagueType | null }) {
  return (
    <fieldset className="league-setup-choices">
      <legend className="visually-hidden">{t('leagueSetup.type.title')}</legend>
      {leagueTypes.map((type) => (
        <label key={type} className="league-setup-choice">
          <input type="radio" name="type" value={type} defaultChecked={type === chosen} required />{' '}
          <strong>{t(`leagueSetup.type.${type}`)}</strong>{' '}
          <span>{t(`leagueSetup.type.${type}.sub`)}</span>
        </label>
      ))}
    </fieldset>
  );
}

const lengthFields: ReadonlySet<string> = new Set([
  'periodMinutes',
  'overtimeMinutes',
  'lastMinutes',
]);
const choiceFields: ReadonlySet<string> = new Set([
  'periods',
  'clockMode',
  'stopClockScope',
  'teamFoulsReset',
  'timeoutsPer',
  'rankBy',
  'recording',
  'statistics',
]);
/** A key put together from its parts; every one is in the message files. */
const say = (key: string, params?: Readonly<Record<string, string | number>>): string =>
  t(key as TextKey, params);

/** A setting's value in Season settings' own words; lengths exactly (seconds where not whole minutes). */
function settingText(field: string, value: ChangeValue): string {
  if (value === null) return t('leagueSetup.value.none');
  if (typeof value === 'object') {
    if (field === 'columns') return value.map((c) => say(`seasonSettings.column.${c}`)).join(', ');
    if (value.length === 0) return t('seasonSettings.value.noTiebreakers');
    const text = value
      .map((tb) => say(`standings.tiebreaker.${tb}`))
      .join(t('standings.level.tiebreakerJoin'));
    return text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);
  }
  if (typeof value === 'boolean') {
    if (field === 'allowTies')
      return say(`seasonSettings.option.allowTies.${value ? 'yes' : 'no'}`);
    return t(value ? 'seasonSettings.value.yes' : 'seasonSettings.value.no');
  }
  if (typeof value === 'number' && lengthFields.has(field)) {
    const minutes = Math.floor(value / 60);
    const seconds = value % 60;
    return seconds === 0
      ? t('leagueSetup.value.minutes', { minutes })
      : t('leagueSetup.value.minutesSeconds', { minutes, seconds });
  }
  if (choiceFields.has(field)) return say(`seasonSettings.option.${field}.${String(value)}`);
  return String(value);
}

/** Where a setting is changed, by name: League settings' Words, or a Season settings section. */
const sectionTitle = (section: SettingSection): string =>
  section === 'words'
    ? t('adminSettings.words.title')
    : say(`seasonSettings.part.${section}.title`);

/**
 * Before a kind overwrites anything (S-227; fix 1, H1, M1): EVERY setting that would change,
 * now and after, under the section it is changed in (leagueTypeChanges, the one comparison),
 * and whether games have been decided. The form sends back the versions it showed, so a save
 * after someone else's change is refused and this screen is shown again, fresh.
 * "Use these settings" saves, "Keep what I have" goes back and saves nothing.
 */
async function TypeAsk({
  league,
  type,
  back,
  changedMeanwhile,
  context,
  deps,
}: {
  readonly league: string;
  readonly type: LeagueType;
  readonly back: string;
  /** The last "Use these settings" was refused: someone changed these settings meanwhile. */
  readonly changedMeanwhile: boolean;
  readonly context: CommandContext;
  readonly deps: CommandDeps<LeaguesTx & StandingsTx>;
}) {
  const preset = leagueTypePreset(type);
  const shown = await typeShownNow(context, deps);
  const seasonId = shown?.seasonId ?? null;
  const season = seasonId === null ? undefined : await getSeason(context, { seasonId }, deps);
  const changes = leagueTypeChanges(
    {
      rules: season?.ok === true ? season.value.rules : null,
      wording: wordingOfThisRequest() ?? {},
    },
    type,
  );
  // The preset's word, or ours where it has none (applying it drops the league's own).
  const wordAfter = word(
    preset.divisionWord === null ? undefined : { division: preset.divisionWord },
    'division',
    { start: true, locale },
  );
  const rows = changes.map((change) =>
    change.section === 'words'
      ? {
          change,
          label: t('leagueSetup.ask.word'),
          now: t('leagueSetup.ask.wordNow'),
          after: wordAfter,
        }
      : {
          change,
          label: say(`seasonSettings.field.${change.field}`),
          now: settingText(change.field, change.now),
          after: settingText(change.field, change.after),
        },
  );
  const sections = [...new Set(changes.map((change) => change.section))];
  const preview =
    seasonId === null
      ? undefined
      : await previewSeasonRules(context, { seasonId, rules: preset.seasonRules }, deps);
  const decided = preview?.ok === true && preview.value.gamesDecided;
  return (
    <section className="league-setup-ask" data-setup-ask={type}>
      <h2>{t('leagueSetup.ask.title', { kind: t(`leagueSetup.type.${type}`) })}</h2>
      {changedMeanwhile ? (
        <p className="ui-notice" role="alert" data-tone="problem" data-setup-changed="">
          {t('leagueSetup.ask.changedMeanwhile')}
        </p>
      ) : null}
      {rows.length === 0 ? (
        <p>{t('leagueSetup.ask.nothing')}</p>
      ) : (
        <table className="league-setup-changes">
          <thead>
            <tr>
              <th scope="col">{t('leagueSetup.ask.setting')}</th>
              <th scope="col">{t('leagueSetup.ask.now')}</th>
              <th scope="col">{t('leagueSetup.ask.after')}</th>
            </tr>
          </thead>
          {sections.map((section) => (
            <tbody key={section} data-change-section={section}>
              <tr>
                <th scope="colgroup" colSpan={3}>
                  {sectionTitle(section)}
                </th>
              </tr>
              {rows
                .filter((row) => row.change.section === section)
                .map((row) => (
                  <tr key={row.change.field} data-change={row.change.field}>
                    <th scope="row">{row.label}</th>
                    <td>{row.now}</td>
                    <td>{row.after}</td>
                  </tr>
                ))}
            </tbody>
          ))}
        </table>
      )}
      {decided ? <p className="ui-notice">{t('leagueSetup.ask.gamesDecided')}</p> : null}
      <p>{t('leagueSetup.ask.kept')}</p>
      <form action={setupAction} className="league-setup-form" data-setup-step="type">
        <input type="hidden" name="league" value={league} />
        <input type="hidden" name="step" value="type" />
        <input type="hidden" name="type" value={type} />
        <input type="hidden" name="confirmed" value="yes" />
        <input type="hidden" name="leagueVersion" value={shown?.leagueVersion ?? ''} />
        <input type="hidden" name="seasonId" value={seasonId ?? ''} />
        <input type="hidden" name="seasonVersion" value={shown?.seasonVersion ?? ''} />
        <p className="league-setup-actions">
          <button
            type="submit"
            className="ui-button"
            data-kind="main"
            name="intent"
            value={setupIntents.save}
          >
            {t('leagueSetup.ask.yes')}
          </button>{' '}
          <a className="ui-button" href={back}>
            {t('leagueSetup.ask.no')}
          </a>
        </p>
      </form>
    </section>
  );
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
  const typeHref = leagueUrl(here, 'admin-area', {
    area: 'settings',
    subpath: ['setup'],
    query: { step: 'type' },
  });
  const asked = one(query['ask']);
  const ask = isLeagueType(asked) ? asked : undefined;
  if (!setup.value.offered) {
    // Set up already: the kind may be chosen again; nothing changes until the admin says so.
    const changed = one(query['changed']);
    return (
      <main className="league-setup" data-setup="later">
        <PageHead title={t('leagueSetup.later.title')} sub={t('leagueSetup.alreadySetUp')} />
        {isLeagueType(changed) ? (
          <p className="ui-notice" role="status" data-kind="saved">
            {t('leagueSetup.later.changed', { kind: t(`leagueSetup.type.${changed}`) })}
          </p>
        ) : null}
        {ask === undefined ? (
          <StepForm league={here.slug} step="type" next={t('leagueSetup.later.see')} skip={false}>
            <p>{t('leagueSetup.later.sub')}</p>
            <TypeChoices chosen={setup.value.type} />
          </StepForm>
        ) : (
          <TypeAsk
            league={here.slug}
            type={ask}
            back={typeHref}
            changedMeanwhile={one(query['problem']) === 'changed'}
            context={context}
            deps={deps}
          />
        )}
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
  if (step === 'type' && ask !== undefined) {
    body = (
      <TypeAsk
        league={formLeague}
        type={ask}
        back={typeHref}
        changedMeanwhile={problem === 'changed'}
        context={context}
        deps={deps}
      />
    );
  } else if (step === 'type') {
    body = (
      <StepForm league={formLeague} step={step} next={t('leagueSetup.next')}>
        <TypeChoices chosen={setup.value.type} />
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
      {problem === undefined || problem === 'changed' ? null : (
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
