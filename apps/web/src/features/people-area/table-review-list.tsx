// Admin → People `?added=table`: the players added at a scorer's table who wait for review
// (step 2.71; P7 §5.2, S-6, S-45, S-261). Each with their number, team and the game they
// were added at, their name boxes, "Confirm" and "Send to the bin". Read with the teams
// command `teams.list_table_players`, for every current season the person manages (one per
// program, step 2.293 fix 1), so only a role that manages a season's rosters sees its lines; for any other the list is not drawn. Names only, never a private field (R-16).
import { leagueUrl, type CommandContext } from '@srleagues/core';
import { EmptyPanel } from '@srleagues/ui';
import { webPorts } from '../../server/container.ts';
import { momentDayText } from '../../server/game-when.ts';
import { locale, t } from '../../server/messages.ts';
import { requestTokenField } from '../../server/same-request.ts';
import { rosterName } from '../teams-area/index.ts';
import { reviewTablePlayerAction } from './actions.ts';
import { TableReviewForm } from './table-review-form.tsx';
import { tablePlayersOfCurrentSeasons } from './teams-of-people.ts';

/** The anchor of one walk-up's line, so a refusal's page comes back to it. */
export const walkUpAnchor = (rosterEntryId: string) => `walk-up-${rosterEntryId}`;

export async function TableReviewList({
  context,
  league,
}: {
  readonly context: CommandContext;
  readonly league: { readonly id: string; readonly slug: string };
}) {
  const ports = await webPorts();
  // Every current season this person manages, one per program (step 2.293 fix 1).
  const read = await tablePlayersOfCurrentSeasons(context, ports.adminTeams);
  if (read === undefined) return null;
  // The game's day in the league's own zone, by the one time helper (step 2.165).
  const { timeZone } = await ports.publicSchedule.clockOf(league.id);
  const times = { locale, timeZone };
  const list = leagueUrl(league, 'admin-area', { area: 'people', query: { added: 'table' } });
  const words = {
    firstName: t('adminPeople.tableReview.firstName'),
    lastName: t('adminPeople.tableReview.lastName'),
    confirm: t('adminPeople.tableReview.confirm'),
    bin: t('adminPeople.tableReview.bin'),
  };
  return (
    <section className="staff-panel admin-team-part" data-table-review="true">
      <h2>{t('adminPeople.tableReview.title')}</h2>
      <p className="staff-quiet">{t('adminPeople.tableReview.sub')}</p>
      {read.lines.length === 0 ? (
        <EmptyPanel text={t('adminPeople.tableReview.none')} />
      ) : (
        <ul className="staff-rows" aria-label={t('adminPeople.tableReview.label')}>
          {read.lines.map((line) => (
            <li
              key={line.rosterEntryId}
              id={walkUpAnchor(line.rosterEntryId)}
              className="staff-row"
              data-walk-up={line.rosterEntryId}
            >
              <span className="staff-row-words">
                <strong dir="auto">
                  {line.jerseyNumber === null
                    ? t('adminPeople.tableReview.noNumber')
                    : t('adminPeople.tableReview.number', { number: line.jerseyNumber })}
                  {' · '}
                  {line.teamName}
                </strong>
                <a
                  className="staff-quiet"
                  href={leagueUrl(league, 'admin-area', { area: 'games', subpath: [line.gameId] })}
                >
                  {line.gameStartsAt === null
                    ? t('adminPeople.tableReview.gameNoDay')
                    : t('adminPeople.tableReview.game', {
                        day: momentDayText(line.gameStartsAt.getTime(), times),
                      })}
                </a>
                <TableReviewForm
                  action={reviewTablePlayerAction}
                  permalink={`${list}#${walkUpAnchor(line.rosterEntryId)}`}
                  hidden={{
                    league: league.slug,
                    rosterEntryId: line.rosterEntryId,
                    version: String(line.version),
                    number: line.jerseyNumber ?? '',
                    [requestTokenField]: crypto.randomUUID(),
                  }}
                  values={{ firstName: line.firstName, lastName: line.lastName }}
                  words={words}
                />
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** "Confirmed: #12." or "Sent to the bin: #12.", once, after a review (a one-time notice). */
export function tableReviewNoticeText(said: string, name: string | undefined): string | undefined {
  const who =
    name === undefined || name === '' ? rosterName({ firstName: '', lastName: '' }) : name;
  if (said === 'walkUpConfirmed') return t('adminPeople.tableReview.confirmed', { name: who });
  if (said === 'walkUpBinned') return t('adminPeople.tableReview.binned', { name: who });
  return undefined;
}
