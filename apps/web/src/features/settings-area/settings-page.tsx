// Admin → League settings (step 2.48, P4 §6, T5 §6): a form for every setting the
// product declares at the league level, drawn from the declarations (T-98).
import {
  leagueUrl,
  listAccess,
  mayChangeLeagueSettings,
  mayEditLeague,
  readLeagueSettings,
  readNamePolicy,
  readPlayerPages,
  searchActivity,
  type LeagueSettingsView,
} from '@srleagues/core';
import { EmptyPanel, PageHead } from '@srleagues/ui';
import { commandContextOf } from '../../server/context.ts';
import { webPorts } from '../../server/container.ts';
import { readDeleteLeague } from '../../server/delete-league.ts';
import { mayOpenExport } from '../../server/exports.ts';
import { loadLeaguePage } from '../../server/load-league-page.ts';
import { locale, t, type TextKey } from '../../server/messages.ts';
import { IntoView, takeNotice } from '../list-forms/index.ts';
import { doneKey, problemKey, statusAnswerOf } from './answer.ts';
import { profileSaved } from './profile-form-answer.ts';
import { settingSaved } from './setting-form-answer.ts';
import { confirmedBy, confirmedBySpan } from './confirmed-by.ts';
import { joinNotes, playerPagesNote } from './player-pages-note.ts';
import { confirmationKey, privacyNotes } from './privacy-notes.ts';
import { HandOverRow } from '../hand-over-area/index.ts';
import { ProfilePanel } from './profile-panel.tsx';
import { WordsPanel } from './words-panel.tsx';
import { CrestPanel } from './crest-panel.tsx';
import { archiveAsk, publishAsk, PublishPanel } from './publish-panel.tsx';
import { areaOf, SettingForms, type Say } from './setting-fields.tsx';

/** The groups the settings are shown under, in the order they are drawn, each once. */
const groupsOf = (rows: readonly { readonly key: string }[]): string[] => [
  ...new Set(rows.map((row) => areaOf(row.key))),
];

export type SearchProps = {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
};

const say: Say = (key, params) => t(key as TextKey, params);

export async function SettingsPage({
  league,
  query,
}: {
  /** The route's `[league]` value. */
  readonly league: string;
  readonly query: Readonly<Record<string, string | string[] | undefined>>;
}) {
  const view = await loadLeaguePage(league, 'admin', 'settings');
  const {
    adminAccess,
    adminPeople,
    adminSettings,
    exports: exportsPorts,
    publicSchedule,
  } = await webPorts();
  const context = commandContextOf(view.context);
  // What the page draws is one read in core (step 2.227, T-474): it needs `league.settings`
  // for the whole league. An admin limited to one program is refused it and sees only the
  // head; nothing league-wide is read for them.
  const read = await readLeagueSettings(context, {}, adminSettings.deps);
  // The Admins row is drawn only for whoever the Admins page answers (step 2.97: the
  // league's whole list, `list_access` for the whole league), never as a dead link (S-131).
  const mayOpenAdmins = (await listAccess(context, {}, adminAccess.deps)).ok;
  // The Export row (step 2.132): drawn only for whoever the Export page answers, the
  // league's own owner and admins, never an admin of one program (S-131).
  const mayExport = await mayOpenExport(view.context, exportsPorts);
  // The Delete row (step 2.133, T-625): the owner's only (O-7), never a dead link.
  const mayDelete = (await readDeleteLeague(view.context, adminSettings.deps))?.mayDelete === true;
  const shown = read.ok
    ? await adminSettings.deps.transaction(context, async (tx) => ({
        ...read.value,
        policy: await readNamePolicy(tx.leagues),
        pages: await readPlayerPages(tx.leagues),
        mayPublish: await mayChangeLeagueSettings(context, tx),
        mayEdit: await mayEditLeague(context, tx),
        // The league's own words (step 2.139), for the Words part.
        wording: await tx.leagues.leagueWording(),
      }))
    : undefined;
  // The league's clock, for the privacy notes: read only when the settings read answered.
  const clock =
    shown === undefined ? undefined : await publicSchedule.clockOf(view.context.league.id);
  const rows: LeagueSettingsView['rows'] = shown?.rows ?? [];
  // Who gave the parents' confirmation (step 2.146): from the activity log, read where the
  // activity log page reads it, and only for whoever may read the log; else the day only.
  const given = rows.find((row) => row.key === confirmationKey);
  const confirmer =
    given?.value === true && typeof given.savedAt === 'string'
      ? await whoConfirmed(given.savedAt)
      : undefined;
  async function whoConfirmed(savedAt: string): Promise<string | undefined> {
    const found = await searchActivity(
      context,
      { kind: 'settings', ...confirmedBySpan(savedAt) },
      adminPeople.putBack,
    );
    if (!found.ok) return undefined;
    const account = confirmedBy(found.value.entries, confirmationKey, savedAt);
    if (account === undefined) return undefined;
    const name = (await adminAccess.namesOf(view.context.league.id)).get(account);
    return name ?? undefined;
  }
  const notes =
    shown === undefined || clock === undefined
      ? undefined
      : joinNotes(
          privacyNotes({
            facts: shown.facts,
            policy: shown.policy,
            rows,
            timeZone: clock.timeZone,
            locale,
            confirmedBy: confirmer,
            walkUpsUrl: leagueUrl(view.context.league, 'admin-area', {
              area: 'people',
              query: { added: 'table' },
            }),
          }),
          // The "Player pages" switch says whether pages are on now, and why (step 2.131).
          playerPagesNote({ pages: shown.pages, audience: shown.facts.audience, rows }),
        );
  // A Profile form's or a setting's "Saved" (step 2.155 parts 3 and 4): taken once, so a
  // reload says nothing old.
  const notice = takeNotice(context, 'settings');
  const saved = profileSaved(notice?.said);
  const settingSaid = settingSaved(
    notice,
    (key) => rows.find((row) => row.key === key)?.label as TextKey | undefined,
  );
  const address = leagueUrl(view.context.league, 'admin-area', { area: 'settings' });
  // Publish, Archive and Un-archive (step 2.155 part 6): from the same notice, never the address.
  const answered = statusAnswerOf(notice);
  const problem = problemKey(answered);
  const good = doneKey(answered);
  return (
    <main className="admin-settings">
      <PageHead title={t('admin.area.settings')} sub={t('adminSettings.intro')} />
      {/* Who helps run the league (step 2.97): its own page, one row that leads to it,
          drawn only for whoever that page answers (S-131). */}
      {mayOpenAdmins ? (
        <ul className="staff-rows settings-admins">
          <li className="staff-row">
            <span className="staff-row-words">
              <a
                className="staff-row-link"
                href={leagueUrl(view.context.league, 'admin-area', {
                  area: 'settings',
                  subpath: ['admins'],
                })}
              >
                {t('adminAccess.title')}
              </a>
              <span className="staff-row-facts">{t('adminAccess.fromSettings')}</span>
            </span>
          </li>
        </ul>
      ) : null}
      {/* Exporting everything (step 2.132): its own page, drawn only for whoever may export. */}
      {mayExport ? (
        <ul className="staff-rows settings-export">
          <li className="staff-row">
            <span className="staff-row-words">
              <a
                className="staff-row-link"
                href={leagueUrl(view.context.league, 'admin-area', {
                  area: 'settings',
                  subpath: ['export'],
                })}
              >
                {t('adminExport.title')}
              </a>
              <span className="staff-row-facts">{t('adminExport.fromSettings')}</span>
            </span>
          </li>
        </ul>
      ) : null}
      {/* Handing the league over (step 2.133 part 3): the owner's row, or the offer's. */}
      <HandOverRow context={view.context} />
      {/* Deleting the league (step 2.133): its own page, drawn only for the owner. */}
      {mayDelete ? (
        <ul className="staff-rows settings-delete">
          <li className="staff-row">
            <span className="staff-row-words">
              <a
                className="staff-row-link"
                data-delete-league=""
                href={leagueUrl(view.context.league, 'admin-area', {
                  area: 'settings',
                  subpath: ['delete'],
                })}
              >
                {t('adminDelete.title')}
              </a>
              <span className="staff-row-facts">{t('adminDelete.fromSettings')}</span>
            </span>
          </li>
        </ul>
      ) : null}
      {/* Said at the top as before; with scripts on the page is drawn again where it was,
          so the answer brings itself into view (T-437). */}
      {problem === undefined ? null : (
        <IntoView
          words={t(problem)}
          marks={{ className: 'ui-notice', 'data-kind': 'error', role: 'alert' }}
        >
          {t(problem)}
        </IntoView>
      )}
      {problem === undefined && good !== undefined ? (
        <IntoView
          words={t(good)}
          marks={{ className: 'ui-notice', 'data-kind': 'saved', role: 'status' }}
        >
          {t(good)}
        </IntoView>
      ) : null}
      {/* Profile (step 2.125) is the first thing in League settings (T-352); the page-step
          checks find each settings form by the setting it names, not by its place. */}
      {shown?.league === undefined || shown.profile === undefined ? null : (
        <ProfilePanel
          league={view.context.league.slug}
          address={address}
          saved={saved}
          name={shown.league.name}
          slug={shown.league.slug}
          version={shown.league.version}
          profile={shown.profile}
          resets={shown.resets}
          mayChange={shown.mayEdit}
        />
      )}
      {shown?.league === undefined || shown.wording === undefined ? null : (
        <WordsPanel
          league={view.context.league.slug}
          address={address}
          version={shown.league.version}
          wording={shown.wording}
          mayChange={shown.mayEdit}
          saved={saved}
        />
      )}
      {/* The league's crest (step 2.274): one self-contained panel, placed with its forms. */}
      {shown?.league === undefined ? null : (
        <CrestPanel
          league={view.context.league}
          name={shown.league.name}
          context={context}
          mayChange={shown.mayEdit}
        />
      )}
      {shown?.league === undefined ? null : (
        <PublishPanel
          league={view.context.league.slug}
          address={address}
          status={shown.league.status}
          version={shown.league.version}
          checks={shown.checks}
          mayPublish={shown.mayPublish}
          asking={query[publishAsk.name] === publishAsk.value}
          askingArchive={query[archiveAsk.name] === archiveAsk.value}
        />
      )}
      {shown === undefined || notes === undefined ? null : rows.length === 0 ? (
        <EmptyPanel text={t('adminSettings.none')} />
      ) : (
        <>
          {/* The groups, as a short row that reaches each one: the page is long. */}
          <nav className="settings-jump" aria-label={t('adminSettings.groups')}>
            <ul>
              {groupsOf(rows).map((area) => (
                <li key={area}>
                  <a href={`#settings-${area}`}>{say(`adminSettings.area.${area}`)}</a>
                </li>
              ))}
            </ul>
          </nav>
          <SettingForms
            rows={rows}
            league={view.context.league.slug}
            address={address}
            say={say}
            notes={notes}
            saved={settingSaid}
          />
        </>
      )}
    </main>
  );
}
