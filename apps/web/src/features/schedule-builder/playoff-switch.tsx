// A round's "Playoffs" switch on Admin → Schedule (step 2.302, S-298): marks the round's
// games as the season's playoffs, or takes the mark off. Drawn only for a round that holds
// published games, for someone who may publish the schedule, in a season and league that
// can change. Once a game of the round is decided a reason is asked (S-7). A plain form
// (ListForm), so it works with scripts off; the answer is said at the round.
import { randomUUID } from 'node:crypto';
import { t } from '../../server/messages.ts';
import { requestTokenField } from '../../server/same-request.ts';
import type { PlayoffRound } from '../../server/schedule-admin.ts';
import { ListForm, SaidLine, type ListField } from '../list-forms/index.ts';
import { StaffPill } from '../staff/index.ts';
import { markPlayoffRoundAction } from './playoff-actions.ts';
import { playoffReasonField } from './playoff-words.ts';

export function PlayoffSwitch({
  round,
  roundName,
  league,
  seasonSlug,
  seasonId,
  permalink,
  said,
}: {
  readonly round: PlayoffRound;
  readonly roundName: string;
  readonly league: string;
  readonly seasonSlug: string;
  readonly seasonId: string;
  /** Where the browser lands with scripts off: the round's place on the page. */
  readonly permalink: string;
  /** The notice for this round, if its switch was the last thing saved. */
  readonly said: 'marked' | 'unmarked' | undefined;
}) {
  const fields: readonly ListField[] =
    round.decided === 0
      ? []
      : [
          {
            kind: 'text',
            name: playoffReasonField,
            label: t('schedule.admin.playoffs.reason'),
            value: '',
            required: true,
            maxLength: 500,
            help: t.plural('schedule.admin.playoffs.reasonHelp', round.decided),
          },
        ];
  return (
    <div className="admin-round-playoffs" data-playoffs={round.roundId}>
      {round.playoff ? (
        <p>
          <StaffPill>{t('schedule.admin.playoffs.marked')}</StaffPill>
        </p>
      ) : null}
      {said === undefined ? null : (
        <SaidLine kind="saved">
          {t(
            said === 'marked'
              ? 'schedule.admin.playoffs.said.marked'
              : 'schedule.admin.playoffs.said.unmarked',
            { round: roundName },
          )}
        </SaidLine>
      )}
      <p className="ui-field-help">
        {round.playoff
          ? t('schedule.admin.playoffs.unmarkNote')
          : t('schedule.admin.playoffs.markNote')}
      </p>
      <ListForm
        name="playoffs"
        label={t('schedule.admin.playoffs.label', { round: roundName })}
        action={markPlayoffRoundAction}
        permalink={permalink}
        hidden={{
          league,
          season: seasonSlug,
          seasonId,
          roundId: round.roundId,
          playoff: round.playoff ? 'no' : 'yes',
          [requestTokenField]: randomUUID(),
        }}
        fields={fields}
        button={
          round.playoff ? t('schedule.admin.playoffs.unmark') : t('schedule.admin.playoffs.mark')
        }
        kind={round.playoff ? 'quiet' : 'main'}
      />
    </div>
  );
}
