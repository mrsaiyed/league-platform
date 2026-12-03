// League settings → Set-up (step 2.269, S-227): the short set-up an owner is offered the
// first time they open a league that has not been set up. One screen at a time, in the
// order of setup-steps.ts; the type question first, whose preset fills every later screen.
// Every screen is a plain form (it works with no script in the page) with "Next", which
// saves through the product's own commands, and "Skip this question", which saves nothing. Everything
// answered here shows in League settings and Season settings, and is changed there later.
// Once the league is set up, the page offers only the type question again ("choose another
// kind"), and choosing one shows what would change and saves nothing until the admin says so.
import {
  getSeason,
  hasOwnDivisionWord,
  leagueTypeChanges,
  leagueUrl,
  previewSeasonRules,
  readLeagueSettings,
  readLeagueSetup,
  readOnlyStatuses,
  wordingAfterType,
  type CommandContext,
  type CommandDeps,
  type LeaguesTx,
  type ProgramSport,
  type SettingSection,
  type ChangeValue,
  type StandingsTx,
} from '@srleagues/core';
import {
  defaultSportKey,
  isLeagueType,
  isSportKey,
  leagueTypePreset,
  leagueTypes,
  sportNameMax,
  sportOf,
  sports,
  withSportRules,
  type LeagueType,
  type SeasonRules,
  startingDesign,
  type StartingDesignKey,
} from '@srleagues/contracts';
import { fontStacks, word } from '@srleagues/site';
import { PageHead } from '@srleagues/ui';
import { cookies } from 'next/headers';
import { forbidden } from 'next/navigation';
import type { CSSProperties, ReactNode } from 'react';
import { commandContextOf } from '../../server/context.ts';
import { webPorts } from '../../server/container.ts';
import { loadLeaguePage } from '../../server/load-league-page.ts';
import { locale, t, wordingOfThisRequest, type TextKey } from '../../server/messages.ts';
import { sectionAddress, settingAddress } from '../settings-area/index.ts';
import { typeShownNow } from './run-setup-step.ts';
import { setupAction } from './actions.ts';
import { whoAnsweredCookie, whoPreselected } from './who-answered.ts';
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

/** A screen's form: the league and the step, its own fields, then "Next" and "Skip this question". */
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
  /** False where "Skip this question" means nothing (the type question asked again once set up). */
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
            {/* Drawn as the mock's plain "Skip" beside Next (L4). It saves nothing, so the
                browser never checks the screen's fields first: a fresh type question has no
                answer chosen and its radios are required (fix 1, H1). */}
            <button
              type="submit"
              className="league-setup-skip"
              formNoValidate
              name="intent"
              value={setupIntents.skip}
            >
              {t('leagueSetup.skip')}
            </button>
          </>
        ) : null}
      </p>
    </form>
  );
}

/** Where each line of "Starting settings" leads: the setting's own section (fix 2). */
type LineAddresses = {
  readonly game: string;
  readonly scoring: string;
  readonly words: string;
  readonly who: string;
};

/** The game's shape in the preset's own word for a period: quarters, halves or periods. */
function gameText(rules: SeasonRules): string {
  const periods = rules.gameFormat.periods;
  const length = settingText('periodMinutes', rules.gameFormat.periodSeconds);
  return periods === 4
    ? t('leagueSetup.rules.gameQuarters', { periods, length })
    : periods === 2
      ? t('leagueSetup.rules.gameHalves', { periods, length })
      : t('leagueSetup.rules.gamePeriods', { periods, length });
}

/**
 * The starting settings, line by line, in Season settings' own words, each leading to the
 * section it is changed in: the game rules and statistics, the league's word for a group of
 * teams and who plays (the lines of the design's mock, step 2.270).
 */
function rulesLines(
  rules: SeasonRules,
  audience: 'adult' | 'youth' | 'mixed',
  to: LineAddresses,
): readonly (readonly [string, string, string])[] {
  return [
    [t('leagueSetup.rules.game'), gameText(rules), to.game],
    [
      t('leagueSetup.rules.clock'),
      t(`seasonSettings.option.clockMode.${rules.clock.mode}`),
      to.game,
    ],
    [
      t('leagueSetup.rules.bonus'),
      t('leagueSetup.rules.bonusFrom', { fouls: rules.fouls.bonusFouls }),
      to.game,
    ],
    [
      t('leagueSetup.rules.mercy'),
      rules.clock.mercyLead === null
        ? t('leagueSetup.rules.mercyNone')
        : t('leagueSetup.rules.mercyLead', { points: rules.clock.mercyLead }),
      to.game,
    ],
    [
      t('leagueSetup.rules.teamFouls'),
      t(`seasonSettings.option.teamFoulsReset.${rules.fouls.teamFoulsReset}`),
      to.game,
    ],
    [
      t('leagueSetup.rules.recording'),
      t(`seasonSettings.option.recording.${rules.recording}`),
      to.scoring,
    ],
    [
      t('leagueSetup.rules.statistics'),
      t(`seasonSettings.option.statistics.${rules.statistics}`),
      to.scoring,
    ],
    [t('leagueSetup.rules.words'), t('leagueSetup.ask.wordNow'), to.words],
    [t('leagueSetup.rules.who'), t(`leagueSetup.who.${audience}`), to.who],
  ];
}

/** The four kinds to choose from, the league's own kind chosen. */
function TypeChoices({
  chosen,
  sport,
  disabled = false,
}: {
  readonly chosen: LeagueType | null;
  /** The sport to start from (step 2.290): the league's, or the one just sent back. */
  readonly sport: ProgramSport;
  /** Drawn but not answerable: the league is archived or suspended (fix 2, Low 2). */
  readonly disabled?: boolean;
}) {
  return (
    <>
      <SportChoice sport={sport} disabled={disabled} />
      <KindChoices chosen={chosen} disabled={disabled} />
    </>
  );
}

/**
 * "Sport" (step 2.290, S-285): the sports list, basketball first; "Another sport" takes the
 * name typed in the box beside it. A sport without a tracker keeps final scores only.
 */
function SportChoice({
  sport,
  disabled,
}: {
  readonly sport: ProgramSport;
  readonly disabled: boolean;
}) {
  return (
    <fieldset className="league-setup-sport" data-setup-sport disabled={disabled}>
      <p className="ui-field">
        <label htmlFor="league-setup-sport">{t('leagueSetup.sport')}</label>
        <select id="league-setup-sport" name="sport" defaultValue={sport.key}>
          {sports.map((row) => (
            <option key={row.key} value={row.key}>
              {say(`leagueSetup.sport.${row.key}`)}
            </option>
          ))}
        </select>
      </p>
      <p className="ui-field">
        <label htmlFor="league-setup-sport-name">{t('leagueSetup.sport.otherName')}</label>
        <input
          id="league-setup-sport-name"
          name="sportName"
          maxLength={sportNameMax}
          defaultValue={sport.name ?? ''}
          aria-describedby="league-setup-sport-name-hint"
        />
        <small id="league-setup-sport-name-hint" className="ui-field-help">
          {t('leagueSetup.sport.otherNameHint')}
        </small>
      </p>
      <p>{t('leagueSetup.sport.sub')}</p>
    </fieldset>
  );
}

function KindChoices({
  chosen,
  disabled,
}: {
  readonly chosen: LeagueType | null;
  readonly disabled: boolean;
}) {
  return (
    <fieldset className="league-setup-choices" disabled={disabled}>
      <legend className="ui-visually-hidden">{t('leagueSetup.type.title')}</legend>
      {leagueTypes.map((type) => (
        <label key={type} className="league-setup-choice" data-choice={type}>
          <input type="radio" name="type" value={type} defaultChecked={type === chosen} required />
          <span className="league-setup-choice-text">
            <strong>{t(`leagueSetup.type.${type}`)}</strong>{' '}
            <span>{t(`leagueSetup.type.${type}.sub`)}</span> <KindLook type={type} />
          </span>
        </label>
      ))}
    </fieldset>
  );
}

/**
 * A kind's starting design and pages (step 2.311, S-314): a small drawn picture of the design,
 * then its name and a line of the pages it starts.
 */
function KindLook({ type }: { readonly type: LeagueType }) {
  const preset = leagueTypePreset(type);
  return (
    <span className="league-setup-look" data-setup-look={type} data-design={preset.startingDesign}>
      <DesignSwatch design={preset.startingDesign} />
      <small>
        {t('leagueSetup.look', {
          design: t(`leagueSetup.look.design.${preset.startingDesign}`),
          pages: t(`leagueSetup.look.pages.${preset.startingPages ?? 'none'}`),
        })}
      </small>
    </span>
  );
}

/**
 * A design drawn as a swatch card (step 2.311 part b, T-960): its page, a band in its main
 * color, a panel with two letters in its title face and text color, and dots of its accent and
 * highlight. Only CSS from the design's own checked values (a color as #rrggbb, a face from
 * the fixed list), so no image file and nothing a design could carry in. A picture only: the
 * design's name is said in words beside it. Edit site's Design panel draws every starting
 * design with it too (step 2.314).
 */
export function DesignSwatch({ design: key }: { readonly design: StartingDesignKey }) {
  const design = startingDesign(key);
  const look = {
    '--swatch-background': design.colors.background,
    '--swatch-panel': design.colors.panel,
    '--swatch-text': design.colors.text,
    '--swatch-primary': design.colors.primary,
    '--swatch-accent': design.colors.accent,
    '--swatch-highlight': design.colors.highlight ?? design.colors.accent,
    '--swatch-heading': fontStacks[design.fonts.heading],
  } as CSSProperties;
  return (
    <span className="league-setup-look-picture" aria-hidden="true" data-swatch={key} style={look}>
      <span className="league-setup-swatch-band" />
      <span className="league-setup-swatch-panel">
        <span className="league-setup-swatch-letters">{t('leagueSetup.look.swatchLetters')}</span>
        <span className="league-setup-swatch-dot" data-dot="accent" />
        <span className="league-setup-swatch-dot" data-dot="highlight" />
      </span>
    </span>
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
  setUp,
  sport,
  context,
  deps,
}: {
  readonly league: string;
  readonly type: LeagueType;
  /** The sport chosen with the kind (step 2.290): its rules are what would change. */
  readonly sport: ProgramSport;
  readonly back: string;
  /** The league is set up: a word the admin typed is replaced too (fix 2, M2). */
  readonly setUp: boolean;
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
      ...(season?.ok === true ? { statKeys: season.value.statKeys } : {}),
      wording: wordingOfThisRequest() ?? {},
      setUp,
    },
    type,
    sport.key,
  );
  // The word once the kind is chosen (the kind's, ours where it has none; before set-up a
  // word the admin typed is kept, and then no row shows it).
  const wordAfter = word(wordingAfterType(wordingOfThisRequest() ?? {}, type, setUp), 'division', {
    start: true,
    locale,
  });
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
      : await previewSeasonRules(
          context,
          { seasonId, rules: withSportRules(preset.seasonRules, sportOf(sport.key)) },
          deps,
        );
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
        <input type="hidden" name="sport" value={sport.key} />
        {sport.name === null ? null : <input type="hidden" name="sportName" value={sport.name} />}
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
  // The sport sent back with a question or a refusal, else the league's own (step 2.290).
  const sentSport = one(query['sport']);
  const sport: ProgramSport = isSportKey(sentSport)
    ? { key: sentSport, name: one(query['sportName']) ?? null }
    : (setup.value.sport ?? { key: defaultSportKey, name: null });
  if (!setup.value.offered) {
    // Set up already: the kind may be chosen again; nothing changes until the admin says so.
    // Archived or suspended: drawn read-only with the reason, as other settings pages are.
    const changed = one(query['changed']);
    const shownLeague = await readLeagueSettings(context, {}, deps);
    const status = shownLeague.ok ? shownLeague.value.league?.status : undefined;
    const readOnly = status !== undefined && readOnlyStatuses.includes(status);
    return (
      <main className="league-setup" data-setup="later">
        <PageHead title={t('leagueSetup.later.title')} sub={t('leagueSetup.alreadySetUp')} />
        {isLeagueType(changed) ? (
          <p className="ui-notice" role="status" data-kind="saved">
            {t('leagueSetup.later.changed', { kind: t(`leagueSetup.type.${changed}`) })}
          </p>
        ) : null}
        {readOnly ? (
          <section data-setup="read-only">
            <p className="ui-notice" role="status">
              {t('leagueSetup.later.readOnly')}
            </p>
            <TypeChoices chosen={setup.value.type} sport={sport} disabled />
          </section>
        ) : ask === undefined ? (
          <StepForm league={here.slug} step="type" next={t('leagueSetup.later.see')} skip={false}>
            <p>{t('leagueSetup.later.sub')}</p>
            <TypeChoices chosen={setup.value.type} sport={sport} />
          </StepForm>
        ) : (
          <TypeAsk
            league={here.slug}
            type={ask}
            back={typeHref}
            changedMeanwhile={one(query['problem']) === 'changed'}
            setUp
            sport={sport}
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
        setUp={false}
        sport={sport}
        context={context}
        deps={deps}
      />
    );
  } else if (step === 'type') {
    body = (
      <StepForm league={formLeague} step={step} next={t('leagueSetup.next')}>
        <TypeChoices chosen={setup.value.type} sport={sport} />
        {hasOwnDivisionWord(wordingOfThisRequest() ?? {}) ? (
          <p data-setup="own-word">{t('leagueSetup.type.ownWordKept')}</p>
        ) : null}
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
    // The kind chosen first preselects who plays, unless the admin answered this screen
    // earlier in this set-up: then their own saved answer (S-255, T-873; was fix 2, M4).
    const chosen = whoPreselected({
      answered: (await cookies()).get(whoAnsweredCookie)?.value === 'yes',
      saved: profile?.audience,
      kind: preset.audience,
    });
    body = (
      <StepForm league={formLeague} step={step} next={t('leagueSetup.next')}>
        <fieldset className="league-setup-choices">
          <legend className="ui-visually-hidden">{t('leagueSetup.who.title')}</legend>
          {(['adult', 'youth', 'mixed'] as const).map((audience) => (
            <label key={audience} className="league-setup-choice" data-choice={audience}>
              <input
                type="radio"
                name="audience"
                value={audience}
                defaultChecked={audience === chosen}
              />
              <span className="league-setup-choice-text">
                <strong>{t(`leagueSetup.who.${audience}`)}</strong>
              </span>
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
          <label htmlFor="league-setup-teams">
            {setup.value.type === 'school'
              ? t('leagueSetup.divisions.teamsSchools')
              : t('leagueSetup.divisions.teams')}
          </label>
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
    const to: LineAddresses = {
      game: sectionAddress(here, 'game'),
      scoring: sectionAddress(here, 'scoring'),
      words: settingAddress(here, 'league', 'words'),
      who: settingAddress(here, 'league', 'who-plays'),
    };
    body = (
      <StepForm league={formLeague} step={step} next={t('leagueSetup.rules.accept')}>
        <ul className="league-setup-rules settings-rows">
          {rulesLines(rules, profile?.audience ?? preset.audience ?? 'youth', to).map(
            ([label, value, href]) => (
              <li key={label} data-setup-line="">
                <a className="settings-row-link" href={href}>
                  <span className="settings-row-name">{label}</span>{' '}
                  <span className="settings-row-value">{value}</span>
                </a>
              </li>
            ),
          )}
        </ul>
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
            : problem === 'division-name-taken'
              ? // Its own cause, named (step 2.63 fix A, S-264).
                t('leagueSetup.divisions.nameTaken')
              : t('leagueSetup.notSaved')}
        </p>
      )}
      {body}
      <form action={setupAction} className="league-setup-leave">
        <input type="hidden" name="league" value={formLeague} />
        <input type="hidden" name="step" value={step} />
        <button
          type="submit"
          className="league-setup-skip"
          formNoValidate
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
