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
import type { LeagueView } from '../../server/league-gate.ts';
import { loadLeaguePage } from '../../server/load-league-page.ts';
import { redirect } from 'next/navigation';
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
import { archiveAsk, publishAsk, PublishPanel } from './publish-panel.tsx';
import { SettingForms, type Say, type ShortWords } from './setting-fields.tsx';
import { privacyValue, SectionHeading, SectionsNav, type SectionValues } from './sections-nav.tsx';
import { sectionAddress, settingsListAddress } from './section-address.ts';
import {
  rowsOf,
  sectionHome,
  sectionNamed,
  sectionQuery,
  settingPlaces,
  settingsSections,
  type SettingsSection,
} from './settings-sections.ts';

export type SearchProps = {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
};

const say: Say = (key, params) => t(key as TextKey, params);

/** A declared setting's few words (step 2.267): its short name, and its second line if any. */
const shortWords = (row: {
  readonly key: string;
  readonly label: string;
}): ShortWords | undefined => {
  const place = Object.hasOwn(settingPlaces, row.key) ? settingPlaces[row.key] : undefined;
  if (place === undefined) return undefined;
  const words = row.label.replace(/\.label$/, '');
  return {
    name: say(`${words}.name`),
    line: place.line === true ? say(`${words}.line`) : undefined,
  };
};

export async function SettingsPage({
  league,
  query,
  seasonValues,
}: {
  /** The route's `[league]` value. */
  readonly league: string;
  readonly query: Readonly<Record<string, string | string[] | undefined>>;
  /** The season's sections' values for the list (Season settings gives them, no cycle). */
  readonly seasonValues: (view: LeagueView) => Promise<SectionValues>;
}) {
  const view = await loadLeaguePage(league, 'admin', 'settings');
  // Which section's page this is (T-820). An old address still opens the right one (T-821):
  // "Publish?" and "Archive?" are Privacy's; a section of Season settings goes there.
  const asked = sectionNamed(query[sectionQuery]);
  const asking = [publishAsk, archiveAsk].find((ask) => query[ask.name] === ask.value);
  if (asked === undefined && asking !== undefined) {
    redirect(sectionAddress(view.context.league, 'privacy', { [asking.name]: asking.value }));
  }
  if (asked !== undefined && sectionHome(asked) === 'season') {
    redirect(sectionAddress(view.context.league, asked));
  }
  const open = asked;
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
  // This page's own address: forms come back here with scripts off.
  const address =
    open === undefined
      ? settingsListAddress(view.context.league)
      : sectionAddress(view.context.league, open);
  // Publish, Archive and Un-archive (step 2.155 part 6): from the same notice, never the address.
  const answered = statusAnswerOf(notice);
  const problem = problemKey(answered);
  const good = doneKey(answered);
  // The six sections (step 2.267 part 2, T-820): this page's top is their list; each opens
  // its own short page, `?section=`, here (League, Scoring and stats, Privacy and public
  // site) or on Season settings.
  const list = settingsListAddress(view.context.league);
  const hrefs = Object.fromEntries(
    settingsSections.map((section) => [section, sectionAddress(view.context.league, section)]),
  ) as Record<SettingsSection, string>;
  const values: SectionValues = {
    ...(shown === undefined ? {} : await seasonValues(view)),
    ...(shown?.league === undefined ? {} : privacyValue(shown.league.status, say)),
  };
  const formsOf = (section: SettingsSection) => {
    const these = rowsOf(section, rows);
    return shown === undefined || notes === undefined || these.length === 0 ? null : (
      <SettingForms
        rows={these}
        league={view.context.league.slug}
        address={address}
        say={say}
        notes={notes}
        saved={settingSaid}
        short={shortWords}
      />
    );
  };
  return (
    <main className="admin-settings settings-layout" data-open={open}>
      <PageHead title={t('admin.area.settings')} sub={t('adminSettings.intro')} />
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
      {/* Drawn only with the settings: an admin limited to one program sees the head only. */}
      {shown === undefined ? null : (
        <SectionsNav
          hrefs={hrefs}
          say={say}
          label={t('adminSettings.sections')}
          values={values}
          open={open}
        />
      )}
      {shown === undefined || open === undefined ? null : (
        <div className="settings-section-page" data-section={open}>
          <SectionHeading section={open} say={say} back={list} />
          {open === 'league' ? (
            <>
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
              {/* Step 2.269: the one "Kind of league" control goes here (design §4), and takes in
                Season settings' "Start from a preset". Not built in 2.267. */}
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
              {formsOf('league')}
            </>
          ) : null}
          {open === 'scoring' ? (
            <>
              {notes !== undefined && rows.length === 0 ? (
                <EmptyPanel text={t('adminSettings.none')} />
              ) : null}
              {formsOf('scoring')}
              <p className="staff-quiet settings-also">
                {say('adminSettings.section.alsoOn', {
                  section: say('adminSettings.section.scoring'),
                })}{' '}
                <a href={sectionAddress(view.context.league, 'scoring', {}, 'season')}>
                  {t('admin.area.season')}
                </a>
              </p>
            </>
          ) : null}
          {open === 'privacy' ? (
            <>
              {formsOf('privacy')}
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
            </>
          ) : null}
        </div>
      )}
    </main>
  );
}
