// League settings → League → Awards (step 2.282): the awards the league gives, each with a
// box to rename it in the league's own words, and the old site's names that matched nobody.
// Those kept names may be children's, so this page, for those who may edit the league's
// content, is the one place they are shown (T-921). It works with no script in the page.
import { randomUUID } from 'node:crypto';
import { readAwards, type AwardsView } from '@srleagues/core';
import type { leagueUrl } from '@srleagues/core';
import { commandContextOf } from '../../server/context.ts';
import { webPorts } from '../../server/container.ts';
import type { loadLeaguePage } from '../../server/load-league-page.ts';
import { t } from '../../server/messages.ts';
import { requestTokenField } from '../../server/same-request.ts';
import { ListForm } from '../list-forms/index.ts';
import {
  clearAwardNoteAction,
  removeAwardTypeAction,
  renameAwardAction,
} from './awards-actions.ts';
import { settingAddress } from './section-address.ts';

type LeaguePageView = Awaited<ReturnType<typeof loadLeaguePage>>;

type League = Parameters<typeof leagueUrl>[0] & { readonly id: string };

/** What the panel shows, read as the session's person: undefined when they may not. */
export async function awardsViewOf(view: LeaguePageView): Promise<AwardsView | undefined> {
  const { awards } = await webPorts();
  if (awards.deps === null) return undefined;
  const result = await readAwards(commandContextOf(view.context), {}, awards.deps);
  return result.ok ? result.value : undefined;
}

export function AwardsPanel({
  league,
  shown,
  mayChange,
}: {
  readonly league: League;
  readonly shown: AwardsView;
  /** Whether the league may be changed now (not archived or suspended, U-9). */
  readonly mayChange: boolean;
}) {
  const address = settingAddress(league, 'league', 'awards');
  return (
    <section className="staff-panel settings-awards" aria-labelledby="awards-title">
      <h2 id="awards-title">{t('adminSettings.awards.title')}</h2>
      <p>{t('adminSettings.awards.intro')}</p>
      {mayChange ? null : <p>{t('adminSettings.profile.readOnly')}</p>}
      {shown.types.length === 0 ? <p>{t('adminSettings.awards.none')}</p> : null}
      {shown.types.map((type) =>
        mayChange ? (
          <div key={type.id} data-award-type={type.cadence}>
            <ListForm
              action={renameAwardAction}
              permalink={address}
              hidden={{
                league: league.slug,
                awardType: type.id,
                version: String(type.version),
                [requestTokenField]: randomUUID(),
              }}
              name={`award-type-${type.id}`}
              label={type.name}
              button={t('adminSettings.awards.rename')}
              fields={[
                {
                  kind: 'text',
                  name: 'name',
                  label: t('adminSettings.awards.field'),
                  value: type.name,
                  required: true,
                  maxLength: 80,
                },
              ]}
            />
            {/* Refused, with its reason, while the award has been given (S-306). */}
            <ListForm
              action={removeAwardTypeAction}
              permalink={address}
              hidden={{
                league: league.slug,
                awardType: type.id,
                version: String(type.version),
                [requestTokenField]: randomUUID(),
              }}
              name={`award-type-remove-${type.id}`}
              label={t('adminSettings.awards.removeType')}
              button={t('adminSettings.awards.removeType')}
            />
          </div>
        ) : (
          <p key={type.id} dir="auto">
            {type.name}
          </p>
        ),
      )}
      {shown.notes.length === 0 ? null : (
        <>
          <h3>{t('adminSettings.awards.notes')}</h3>
          {/* Each name's words reach only a reader who may read people (S-363): the intro
              says so to both, true for the one who reads them and the one who does not. */}
          <p>
            {t(
              shown.seesPeople
                ? 'adminSettings.awards.notesIntro'
                : 'adminSettings.awards.notesIntroWithheld',
            )}
          </p>
          <ul data-awards="kept-notes">
            {shown.notes.map((note) => (
              <li key={note.awardId} dir="auto">
                {t('adminSettings.awards.noteLine', {
                  season: note.seasonName,
                  round:
                    note.roundNumber === null
                      ? t('awards.season')
                      : t('awards.round', { number: String(note.roundNumber) }),
                  award: note.typeName,
                  note: 'note' in note ? note.note : t('adminSettings.awards.noteWithheld'),
                })}
                {note.seasonInBin ? ` ${t('adminSettings.awards.noteInBin')}` : null}
                {/* Cleared whatever the league's or season's state (T-921, 2.299): a name
                    taken away changes no result; it is how a removal request is honoured. */}
                <ListForm
                  action={clearAwardNoteAction}
                  permalink={address}
                  hidden={{
                    league: league.slug,
                    award: note.awardId,
                    [requestTokenField]: randomUUID(),
                  }}
                  name={`award-note-${note.awardId}`}
                  label={t('adminSettings.awards.clearNote')}
                  button={t('adminSettings.awards.clearNote')}
                />
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
