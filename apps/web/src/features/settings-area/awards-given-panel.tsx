// League settings → League → Awards, the awards given (step 2.305): for one season, the
// season's own awards and each week's, each with its winner to change and a Remove button;
// a form to give any award by hand; and a form to add an award the league gives. Staff who
// may see people see names in full, as on the people screens; an editor sees each winner as
// a visitor would, and may choose a team only (fix round 1). It works with no script in the page: the season
// is chosen by a plain form that reloads the page.
import { randomUUID } from 'node:crypto';
import { readSeasonAwards, type SeasonAwardsView } from '@srleagues/core';
import type { AwardTypeRecord, leagueUrl } from '@srleagues/core';
import { commandContextOf } from '../../server/context.ts';
import { webPorts } from '../../server/container.ts';
import type { loadLeaguePage } from '../../server/load-league-page.ts';
import { t } from '../../server/messages.ts';
import { requestTokenField } from '../../server/same-request.ts';
import { chooseSeason } from '../stats-pages/index.ts';
import { ListForm } from '../list-forms/index.ts';
import {
  addAwardTypeAction,
  changeAwardAction,
  giveAwardAction,
  removeAwardAction,
} from './awards-actions.ts';
import { settingAddress } from './section-address.ts';

type LeaguePageView = Awaited<ReturnType<typeof loadLeaguePage>>;
type League = Parameters<typeof leagueUrl>[0] & { readonly id: string };

export type GivenAwardsShown = {
  readonly seasons: readonly { readonly slug: string; readonly name: string }[];
  readonly season: { readonly id: string; readonly slug: string; readonly name: string };
  readonly view: SeasonAwardsView;
};

/** The chosen season's awards given, read as the session's person: undefined when they may not. */
export async function givenAwardsOf(
  view: LeaguePageView,
  asked: string | undefined,
): Promise<GivenAwardsShown | undefined> {
  const ports = await webPorts();
  if (ports.awards.deps === null) return undefined;
  const context = commandContextOf(view.context);
  // The seasons staff may see, drafts too (not the public list): a season not yet open to
  // the public may be given its awards before it is.
  const holder = await ports.accessOf(context);
  const seasons = await ports.scheduleAdmin.seasonsOf(view.context.league.id, holder);
  const season = chooseSeason(seasons, asked);
  if (season === undefined) return undefined;
  const result = await readSeasonAwards(context, { seasonId: season.id }, ports.awards.deps);
  return result.ok ? { seasons, season, view: result.value } : undefined;
}

const pathOf = (address: string): string => new URL(address, 'http://here.invalid').pathname;
const queryOf = (address: string): URLSearchParams =>
  new URL(address, 'http://here.invalid').searchParams;

function roundName(round: { readonly number: number; readonly label: string | null }): string {
  return round.label !== null && round.label.trim() !== ''
    ? round.label
    : t('awards.round', { number: String(round.number) });
}

export function GivenAwardsPanel({
  league,
  shown,
  types,
  mayChange,
}: {
  readonly league: League;
  readonly shown: GivenAwardsShown;
  readonly types: readonly AwardTypeRecord[];
  readonly mayChange: boolean;
}) {
  const address = settingAddress(league, 'league', 'awards');
  const { choices, awards } = shown.view;
  const winners = [
    { value: '', label: t('adminSettings.awards.pickWinner') },
    ...choices.teams.map((team) => ({ value: `team:${team.id}`, label: team.name })),
    ...choices.people.map((person) => ({ value: `person:${person.id}`, label: person.name })),
  ];
  const rounds = [
    { value: '', label: t('adminSettings.awards.noRound') },
    ...choices.rounds.map((round) => ({ value: round.id, label: roundName(round) })),
  ];
  const hidden = (more: Readonly<Record<string, string>>) => ({
    league: league.slug,
    awardSeason: shown.season.slug,
    [requestTokenField]: randomUUID(),
    ...more,
  });
  return (
    <section className="staff-panel settings-awards-given" aria-labelledby="awards-given-title">
      <h2 id="awards-given-title">
        {t('adminSettings.awards.given', { season: shown.season.name })}
      </h2>
      {/* A plain GET form: its address's own query is sent again as hidden fields. */}
      <form method="get" action={pathOf(address)} data-awards="season-pick">
        {[...queryOf(address)].map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
        <label>
          {t('adminSettings.awards.season')}{' '}
          <select name="awardSeason" defaultValue={shown.season.slug}>
            {shown.seasons.map((season) => (
              <option key={season.slug} value={season.slug}>
                {season.name}
              </option>
            ))}
          </select>
        </label>{' '}
        <button type="submit">{t('adminSettings.awards.show')}</button>
      </form>
      {awards.length === 0 ? <p>{t('adminSettings.awards.noneGiven')}</p> : null}
      <ul data-awards="given">
        {awards.map((award) => {
          const winner =
            award.teamId !== null
              ? (award.teamName ?? '')
              : award.personId !== null
                ? (award.personName ?? t('awards.notShown'))
                : award.noteWithheld === true
                  ? t('adminSettings.awards.noteWithheld')
                  : (award.note ?? t('awards.notMatched'));
          const where =
            award.cadence === 'season'
              ? t('awards.seasonAwards')
              : award.roundNumber === null
                ? t('awards.season')
                : t('awards.round', { number: String(award.roundNumber) });
          return (
            <li key={award.id} data-award-given={award.typeName}>
              <p dir="auto">
                {t('adminSettings.awards.givenLine', { award: award.typeName, where, winner })}
              </p>
              {mayChange ? (
                <>
                  <ListForm
                    action={changeAwardAction}
                    permalink={address}
                    hidden={hidden({ award: award.id, version: String(award.version) })}
                    name={`award-change-${award.id}`}
                    label={t('adminSettings.awards.change')}
                    button={t('adminSettings.awards.change')}
                    fields={[
                      ...(award.cadence === 'round'
                        ? [
                            {
                              kind: 'select' as const,
                              name: 'round',
                              label: t('adminSettings.awards.round'),
                              value: award.roundId ?? '',
                              options: rounds,
                            },
                          ]
                        : []),
                      {
                        kind: 'select' as const,
                        name: 'winner',
                        label: t('adminSettings.awards.winner'),
                        value:
                          award.teamId !== null
                            ? `team:${award.teamId}`
                            : award.personId !== null && shown.view.seesPeople
                              ? `person:${award.personId}`
                              : '',
                        options: winners,
                      },
                    ]}
                  />
                  <ListForm
                    action={removeAwardAction}
                    permalink={address}
                    hidden={hidden({ award: award.id, version: String(award.version) })}
                    name={`award-remove-${award.id}`}
                    label={t('adminSettings.awards.remove')}
                    button={t('adminSettings.awards.remove')}
                  />
                </>
              ) : null}
            </li>
          );
        })}
      </ul>
      {mayChange && types.length > 0 ? (
        <ListForm
          action={giveAwardAction}
          permalink={address}
          hidden={hidden({ season: shown.season.id })}
          name="award-give"
          label={t('adminSettings.awards.give')}
          button={t('adminSettings.awards.give')}
          fields={[
            {
              kind: 'select',
              name: 'awardType',
              label: t('adminSettings.awards.award'),
              value: types[0]?.id ?? '',
              options: types.map((type) => ({
                value: type.id,
                label: t(
                  type.cadence === 'season'
                    ? 'adminSettings.awards.typeSeason'
                    : 'adminSettings.awards.typeRound',
                  { award: type.name },
                ),
              })),
            },
            {
              kind: 'select',
              name: 'round',
              label: t('adminSettings.awards.round'),
              value: '',
              options: rounds,
              help: t('adminSettings.awards.roundHelp'),
              required: false,
            },
            {
              kind: 'select',
              name: 'winner',
              label: t('adminSettings.awards.winner'),
              value: '',
              options: winners,
              ...(shown.view.seesPeople ? {} : { help: t('adminSettings.awards.teamsOnly') }),
            },
          ]}
        />
      ) : null}
      {mayChange ? (
        <ListForm
          action={addAwardTypeAction}
          permalink={address}
          hidden={hidden({})}
          name="award-type-add"
          label={t('adminSettings.awards.add')}
          button={t('adminSettings.awards.add')}
          fields={[
            {
              kind: 'text',
              name: 'name',
              label: t('adminSettings.awards.field'),
              value: '',
              required: true,
              maxLength: 80,
            },
            {
              kind: 'choice',
              name: 'cadence',
              label: t('adminSettings.awards.cadence'),
              value: 'season',
              options: [
                { value: 'season', label: t('adminSettings.awards.cadenceSeason') },
                { value: 'round', label: t('adminSettings.awards.cadenceRound') },
              ],
            },
          ]}
        />
      ) : null}
    </section>
  );
}
