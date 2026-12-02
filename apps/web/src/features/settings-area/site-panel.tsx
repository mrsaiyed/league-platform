// League settings → Your site (step 2.285, P5, S-283): the owner or an admin writes the
// league's own words for its public site: a one-line description under its name on its
// home, an About page, a Rules page, one contact link, and a tick that shows its contact
// email at the foot of its pages (S-283: off until ticked).
// Each box is optional; an empty one is none. One ListForm (T-416), as Words': it works
// with no script in the page, a refusal keeps every box as typed and names the wrong one,
// and the save is said beside the form, once. The action runs setLeagueTexts, which
// decides again.
import { randomUUID } from 'node:crypto';
import { leagueTextLimits, type LeagueTexts } from '@srleagues/core';
import { t } from '../../server/messages.ts';
import { requestTokenField } from '../../server/same-request.ts';
import { ListForm, SaidLine } from '../list-forms/index.ts';
import { saveLeagueTextsAction } from './actions.ts';
import type { ProfileFormName } from './profile-form-answer.ts';
import { sitePlace } from './profile-place.ts';

export function SitePanel({
  league,
  address,
  version,
  texts,
  mayChange,
  saved,
}: {
  /** The route's `[league]` value, for the form. */
  readonly league: string;
  /** League settings' own address, where the browser lands with scripts off. */
  readonly address: string;
  readonly version: number;
  /** The league's texts as they are kept; null is none. */
  readonly texts: LeagueTexts;
  /** The owner or an admin, in a league that is not read-only (U-9, U-14). */
  readonly mayChange: boolean;
  readonly saved?: { readonly form: ProfileFormName; readonly text: string } | undefined;
}) {
  return (
    <section className="staff-panel settings-site" id={sitePlace} aria-labelledby="site-title">
      <h2 id="site-title">{t('adminSettings.site.title')}</h2>
      <p>{t('adminSettings.site.intro')}</p>
      {mayChange ? null : <p>{t('adminSettings.profile.readOnly')}</p>}
      <ListForm
        action={saveLeagueTextsAction}
        permalink={`${address}#${sitePlace}`}
        hidden={{ league, version: String(version), [requestTokenField]: randomUUID() }}
        name="league-site"
        label={t('adminSettings.site.title')}
        button={t('adminSettings.site.save')}
        disabled={!mayChange}
        fields={[
          {
            kind: 'text',
            name: 'description',
            label: t('adminSettings.site.description'),
            value: texts.description ?? '',
            maxLength: leagueTextLimits.description,
            help: t('adminSettings.site.description.help'),
          },
          {
            kind: 'paragraphs',
            name: 'about',
            label: t('adminSettings.site.about'),
            value: texts.about ?? '',
            maxLength: leagueTextLimits.about,
            help: t('adminSettings.site.about.help'),
          },
          {
            kind: 'paragraphs',
            name: 'rules',
            label: t('adminSettings.site.rules'),
            value: texts.rules ?? '',
            maxLength: leagueTextLimits.rules,
            help: t('adminSettings.site.rules.help'),
          },
          {
            kind: 'url',
            name: 'contactLink',
            label: t('adminSettings.site.contactLink'),
            value: texts.contactLink ?? '',
            maxLength: leagueTextLimits.contactLink,
            help: t('adminSettings.site.contactLink.help'),
          },
          {
            kind: 'tick',
            name: 'showContactEmail',
            label: t('adminSettings.site.showContactEmail'),
            checked: texts.showContactEmail,
            says: 'show-contact-email',
          },
        ]}
      />
      {saved?.form === 'site' ? <SaidLine kind="saved">{saved.text}</SaidLine> : null}
    </section>
  );
}
