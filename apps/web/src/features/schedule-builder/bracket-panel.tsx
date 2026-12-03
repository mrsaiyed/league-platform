// A season's playoff bracket on Admin → Schedule (step 2.304, S-4 "custom" first, P7
// §4.5): what each slot holds now, filled from its games and the standings' seeds (T-943,
// S-303), and a plain form (ListForm, so it works with scripts off) that lays the slots
// out by hand: each slot a place (round and slot), two sides (a seed, a team, the winner
// of an earlier slot, or open) and its game from the rounds marked Playoffs. With no
// bracket yet, one button lays out four teams. A slot whose game was played while a side
// waits, because a game before it was reopened, says so. Drawn for someone who may
// publish the schedule, in a season and league that can change.
import { randomUUID } from 'node:crypto';
import type { BracketView, PlacedSlot } from '@srleagues/core';
import { t } from '../../server/messages.ts';
import { requestTokenField } from '../../server/same-request.ts';
import { ListForm, SaidLine, type ListField } from '../list-forms/index.ts';
import { setBracketAction } from './bracket-actions.ts';
import {
  bracketAnchor,
  bracketField,
  bracketRowsMax,
  sideValue,
  slotName,
} from './bracket-words.ts';

type Named = { readonly id: string; readonly name: string };

export function BracketPanel({
  view,
  teams,
  games,
  league,
  seasonSlug,
  seasonId,
  permalink,
  saved,
}: {
  readonly view: BracketView;
  readonly teams: readonly Named[];
  /** The games of the rounds marked Playoffs, each named "Away at Home · Week 7". */
  readonly games: readonly Named[];
  readonly league: string;
  readonly seasonSlug: string;
  readonly seasonId: string;
  readonly permalink: string;
  readonly saved: boolean;
}) {
  const { layout } = view;
  const nameOf = (id: string | null) =>
    id === null ? t('schedule.bracket.waiting') : (teams.find((x) => x.id === id)?.name ?? '');
  const hidden = {
    league,
    season: seasonSlug,
    seasonId,
    [requestTokenField]: randomUUID(),
  };
  const places = [1, 2, 3, 4].flatMap((round) =>
    [1, 2, 3, 4, 5, 6, 7, 8].map((position) => ({ round, position })),
  );
  const placeOptions = [
    { value: '', label: t('schedule.admin.bracket.noSlot') },
    ...places.map((p) => ({
      value: `${p.round}-${p.position}`,
      label: t('schedule.admin.bracket.place', { round: p.round, number: p.position }),
    })),
  ];
  const sideOptions = [
    { value: 'open', label: t('schedule.admin.bracket.side.open') },
    ...teams.map((_, i) => ({
      value: `seed:${i + 1}`,
      label: t('schedule.admin.bracket.side.seed', { seed: i + 1 }),
    })),
    ...teams.map((team) => ({ value: `team:${team.id}`, label: team.name })),
    ...layout.map((s) => ({
      value: `winner:${s.round}-${s.position}`,
      label: t('schedule.admin.bracket.side.winner', { slot: slotName(s, layout) }),
    })),
  ];
  const gameOptions = [
    { value: '', label: t('schedule.admin.bracket.noGame') },
    ...games.map((g) => ({ value: g.id, label: g.name })),
  ];
  const rows: readonly (PlacedSlot | undefined)[] = [
    ...layout,
    ...Array.from({ length: Math.max(1, 3 - layout.length) }, () => undefined),
  ].slice(0, bracketRowsMax);
  const fields: ListField[] = rows.flatMap((slot, i) => {
    const row = i + 1;
    return [
      {
        kind: 'select' as const,
        required: false,
        name: bracketField(i, 'place'),
        label: t('schedule.admin.bracket.row.place', { row }),
        value: slot === undefined ? '' : `${slot.round}-${slot.position}`,
        options: placeOptions,
      },
      {
        kind: 'select' as const,
        required: false,
        name: bracketField(i, 'home'),
        label: t('schedule.admin.bracket.row.home', { row }),
        value: slot === undefined ? 'open' : sideValue(slot.home),
        options: sideOptions,
      },
      {
        kind: 'select' as const,
        required: false,
        name: bracketField(i, 'away'),
        label: t('schedule.admin.bracket.row.away', { row }),
        value: slot === undefined ? 'open' : sideValue(slot.away),
        options: sideOptions,
      },
      {
        kind: 'select' as const,
        required: false,
        name: bracketField(i, 'game'),
        label: t('schedule.admin.bracket.row.game', { row }),
        value: slot?.gameId ?? '',
        options: gameOptions,
      },
    ];
  });
  return (
    <section className="admin-bracket" id={bracketAnchor} data-bracket-admin={seasonId}>
      <h2>{t('schedule.admin.bracket.title')}</h2>
      {saved ? <SaidLine kind="saved">{t('schedule.admin.bracket.saved')}</SaidLine> : null}
      {layout.length === 0 ? (
        <p className="ui-field-help">{t('schedule.admin.bracket.none')}</p>
      ) : (
        <ol className="admin-bracket-slots">
          {view.filled.map((f) => {
            const slot = layout.find((s) => `${s.round}-${s.position}` === f.slotId);
            if (slot === undefined) return null;
            return (
              <li key={f.slotId} data-bracket-slot={f.slotId}>
                <strong>{slotName(slot, layout)}</strong>{' '}
                {t('schedule.bracket.matchup', { home: nameOf(f.home), away: nameOf(f.away) })}
                {f.winner === null ? null : (
                  <> · {t('schedule.bracket.winner', { team: nameOf(f.winner) })}</>
                )}
                {view.waitingAfterReopen.includes(f.slotId) ? (
                  <p className="ui-notice" data-kind="warning" data-bracket-reopened={f.slotId}>
                    {t('schedule.admin.bracket.reopened')}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ol>
      )}
      {layout.length === 0 ? (
        <ListForm
          name="bracket-four"
          label={t('schedule.admin.bracket.fourLabel')}
          action={setBracketAction}
          permalink={permalink}
          hidden={{ ...hidden, start: 'four' }}
          fields={[]}
          button={t('schedule.admin.bracket.four')}
          kind="main"
        />
      ) : null}
      <p className="ui-field-help">{t('schedule.admin.bracket.help')}</p>
      <ListForm
        name="bracket"
        label={t('schedule.admin.bracket.formLabel')}
        action={setBracketAction}
        permalink={permalink}
        hidden={hidden}
        fields={fields}
        button={t('schedule.admin.bracket.save')}
        kind={layout.length === 0 ? 'quiet' : 'main'}
      />
    </section>
  );
}
