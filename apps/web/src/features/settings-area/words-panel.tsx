// League settings → Words (step 2.139, U-4, T5 §6): the owner or an admin gives the
// league's own word for a division, a round, a team leader and a club, for one and for
// more than one ("Conference", "Conferences"). A box left empty keeps ours. One ListForm
// (T-416), as Profile's: it works with no script in the page, a refusal keeps every box
// as typed and names the wrong one, and the save is said beside the form, once. The
// action runs setLeagueWording, which decides again.
import { randomUUID } from 'node:crypto';
import { wordKeys, wordMaxLength, type LeagueWording } from '@srleagues/contracts';
import { t, type TextKey } from '../../server/messages.ts';
import { requestTokenField } from '../../server/same-request.ts';
import { ListForm, SaidLine } from '../list-forms/index.ts';
import { saveLeagueWordingAction } from './actions.ts';
import { wordBox, type ProfileFormName } from './profile-form-answer.ts';
import { wordsPlace } from './profile-place.ts';

export function WordsPanel({
  league,
  address,
  version,
  wording,
  mayChange,
  saved,
}: {
  /** The route's `[league]` value, for the form. */
  readonly league: string;
  /** League settings' own address, where the browser lands with scripts off. */
  readonly address: string;
  readonly version: number;
  /** The words the league set; a word left out is ours. */
  readonly wording: LeagueWording;
  /** The owner or an admin, in a league that is not read-only (U-9, U-14). */
  readonly mayChange: boolean;
  readonly saved?: { readonly form: ProfileFormName; readonly text: string } | undefined;
}) {
  return (
    <section className="staff-panel settings-words" id={wordsPlace} aria-labelledby="words-title">
      <h2 id="words-title">{t('adminSettings.words.title')}</h2>
      <p>{t('adminSettings.words.intro')}</p>
      {mayChange ? null : <p>{t('adminSettings.profile.readOnly')}</p>}
      <ListForm
        action={saveLeagueWordingAction}
        permalink={`${address}#${wordsPlace}`}
        hidden={{ league, version: String(version), [requestTokenField]: randomUUID() }}
        name="league-words"
        label={t('adminSettings.words.title')}
        button={t('adminSettings.words.save')}
        disabled={!mayChange}
        fields={wordKeys.flatMap((key) =>
          (['one', 'many'] as const).map((count) => ({
            kind: 'text' as const,
            name: wordBox(key, count),
            label: t(`adminSettings.words.${key}.${count}` as TextKey),
            value: wording[key]?.[count] ?? '',
            maxLength: wordMaxLength,
          })),
        )}
      />
      {saved?.form === 'words' ? <SaidLine kind="saved">{saved.text}</SaidLine> : null}
    </section>
  );
}
