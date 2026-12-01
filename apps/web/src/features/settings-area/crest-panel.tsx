// League settings → Crest (step 2.274, S-241): the league's one small logo, shown on its
// pages in place of its initials. One self-contained panel with its own two forms and
// actions (crest-actions.ts), so League settings can place it in any of its sections. It
// works with no script in the page (the file goes as chosen and the server keeps only a
// PNG that fits); with scripts the picture is redrawn at most 256 pixels a side first.
import { randomUUID } from 'node:crypto';
import { leagueUrl, type CommandContext } from '@srleagues/core';
import { webPorts } from '../../server/container.ts';
import { t } from '../../server/messages.ts';
import { requestTokenField } from '../../server/same-request.ts';
import { ListForm, SaidLine, takeNotice } from '../list-forms/index.ts';
import { removeCrestAction, saveCrestAction } from './crest-actions.ts';
import { crestPlace } from './crest-place.ts';

type League = Parameters<typeof leagueUrl>[0] & { readonly id: string };

export async function CrestPanel({
  league,
  name,
  context,
  mayChange,
}: {
  /** The league the page is for. */
  readonly league: League;
  /** The name the league shows, for the crest's description. */
  readonly name: string;
  /** The session's own context, for the crest's one-time "Saved". */
  readonly context: CommandContext;
  /** The owner or an admin, in a league that is not read-only (U-9, U-14). */
  readonly mayChange: boolean;
}) {
  const { logos } = await webPorts();
  if (logos.deps === null) return null;
  const crest = (await logos.logosOf(league.id)).find((logo) => logo.teamId === null);
  const notice = takeNotice(context, 'crest');
  const address = leagueUrl(league, 'admin-area', { area: 'settings' });
  const src = crest === undefined ? null : leagueUrl(league, 'logo', { logo: crest.id });
  const hidden = { league: league.slug, [requestTokenField]: randomUUID() };
  return (
    <section className="staff-panel settings-crest" id={crestPlace} aria-labelledby="crest-title">
      <h2 id="crest-title">{t('adminSettings.crest.title')}</h2>
      <p>{t('adminSettings.crest.intro')}</p>
      {mayChange ? null : <p>{t('adminSettings.profile.readOnly')}</p>}
      {notice?.said === 'saved' || notice?.said === 'removed' ? (
        <SaidLine kind="saved">
          {t(notice.said === 'saved' ? 'adminSettings.crest.saved' : 'adminSettings.crest.removed')}
        </SaidLine>
      ) : null}
      {mayChange ? (
        <>
          <ListForm
            action={saveCrestAction}
            permalink={`${address}#${crestPlace}`}
            hidden={hidden}
            name="league-crest"
            label={t('adminSettings.crest.title')}
            button={t('adminSettings.crest.save')}
            fields={[
              {
                kind: 'logo',
                name: 'logo',
                label: t('adminSettings.crest.field'),
                hint: t('adminSettings.crest.hint'),
                current:
                  src === null ? null : { src, alt: t('adminSettings.crest.current', { name }) },
                ready: t('adminSettings.crest.ready'),
                unreadable: t('adminSettings.crest.unreadable'),
                tooBig: t('adminSettings.crest.tooBig'),
              },
            ]}
          />
          {src === null ? null : (
            <ListForm
              action={removeCrestAction}
              permalink={`${address}#${crestPlace}`}
              hidden={hidden}
              name="league-crest-remove"
              label={t('adminSettings.crest.remove')}
              button={t('adminSettings.crest.remove')}
              kind="danger"
            />
          )}
        </>
      ) : src === null ? null : (
        <img
          className="logo-preview"
          src={src}
          alt={t('adminSettings.crest.current', { name })}
          width={64}
          height={64}
        />
      )}
    </section>
  );
}
