// Admin → League settings (step 2.48, P4 §6, T5 §6): a form for every setting the
// product declares at the league level, drawn from the declarations (T-98).
import {
  leagueUrl,
  listAccess,
  mayChangeLeagueSettings,
  mayEditLeague,
  publicNames,
  readLeagueSettings,
  readNamePolicy,
  readPlayerPages,
  searchActivity,
  type LeagueSettingRow,
  type LeagueSettingsView,
} from '@srleagues/core';
import { EmptyPanel, PageHead } from '@srleagues/ui';
import { commandContextOf } from '../../server/context.ts';
import { webPorts } from '../../server/container.ts';
import { readDeleteLeague } from '../../server/delete-league.ts';
import { mayOpenExport } from '../../server/exports.ts';
import { leagueLocked } from '../../server/league-locked.ts';
import type { LeagueView } from '../../server/league-gate.ts';
import { loadLeaguePage } from '../../server/load-league-page.ts';
import { redirect } from 'next/navigation';
import { locale, t, type TextKey } from '../../server/messages.ts';
import { IntoView, takeNotice } from '../list-forms/index.ts';
import { doneKey, problemKey, statusAnswerOf } from './answer.ts';
import { profileSaved, type ProfileFormName } from './profile-form-answer.ts';
import { profilePlace, settingPlace, sitePlace, wordsPlace } from './profile-place.ts';
import { settingSaved } from './setting-form-answer.ts';
import { confirmedBy, confirmedBySpan } from './confirmed-by.ts';
import { joinNotes, playerPagesNote } from './player-pages-note.ts';
import { confirmationKey, privacyNotes } from './privacy-notes.ts';
import { HandOverRow } from '../hand-over-area/index.ts';
import { anyTextWritten } from '../league-texts/index.ts';
import { ProfilePanel } from './profile-panel.tsx';
import { SitePanel } from './site-panel.tsx';
import { WordsPanel } from './words-panel.tsx';
import { CrestPanel } from './crest-panel.tsx';
import { crestPlace } from './crest-place.ts';
import { AwardsPanel, awardsViewOf } from './awards-panel.tsx';
import { GivenAwardsPanel, givenAwardsOf } from './awards-given-panel.tsx';
import { awardsPlace } from './awards-place.ts';
import { SponsorsPanel, sponsorsBlocksOf } from './sponsors-panel.tsx';
import { FeatureOffNote, featureOffRows, type FeatureOffPart } from './feature-off-note.tsx';
import { archiveAsk, publishAsk, PublishPanel, publishPlace } from './publish-panel.tsx';
import {
  areaOf,
  noteLines,
  SettingForms,
  valueText,
  type Say,
  type ShortWords,
} from './setting-fields.tsx';
import {
  BackToSection,
  fewWords,
  privacyValue,
  SectionHeading,
  SectionsNav,
  SettingRows,
  type SectionValues,
  type SettingRow,
} from './sections-nav.tsx';
import { sectionAddress, settingAddress, settingsListAddress } from './section-address.ts';
import {
  leagueRowNamed,
  leagueRowPlaces,
  featuresOn,
  movedRowSection,
  rowKeyOf,
  rowsOf,
  sectionOf,
  settingQuery,
  type LeagueRow,
  sectionHome,
  sectionNamed,
  sectionQuery,
  settingPlaces,
  shortValueOf,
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

/** An address's one value of a name. */
const firstOf = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

/** Which Profile form each League row's page draws (the rest are not Profile's). */
const profileFormOf: Readonly<
  Record<LeagueRow, Exclude<ProfileFormName, 'words' | 'site'> | undefined>
> = {
  'league-name': 'name',
  'short-name': 'shortName',
  profile: 'profile',
  'who-plays': 'whoPlays',
  words: undefined,
  site: undefined,
  logo: undefined,
  awards: undefined,
  publish: undefined,
};

/** The row a Profile or Words save says "Saved" beside. */
const rowOfProfileForm: Readonly<Record<ProfileFormName, LeagueRow>> = {
  name: 'league-name',
  shortName: 'short-name',
  profile: 'profile',
  whoPlays: 'who-plays',
  words: 'words',
  site: 'site',
};

/**
 * Whether a setting is the first of its group in its section: the group's sentences (the
 * names policy now, R-14) are said on its page, not again on each of the group's pages.
 */
const firstOfArea = (row: LeagueSettingRow, section: readonly LeagueSettingRow[]): boolean =>
  section.find((other) => areaOf(other.key) === areaOf(row.key))?.key === row.key;

/**
 * A declared setting's value on its row, one or two words (S-242): a choice by the section
 * map's short word, a text by "On" or "None"; the full words are on the row's own page.
 */
function declaredValue(row: LeagueSettingRow, sayIt: Say, audience: string | undefined): string {
  const short = shortValueOf(row.key, row.value, audience);
  if (short !== undefined) return sayIt(`adminSettings.row.value.${short}`);
  if (row.field.kind === 'text')
    return sayIt(row.value === '' ? 'adminSettings.row.none' : 'adminSettings.row.value.on');
  const words = valueText(row, row.value, sayIt);
  return words === '' ? sayIt('adminSettings.row.none') : fewWords(words);
}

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
  // One setting's own page in its section (T-822): `&setting=<row>`. A League settings row
  // is known by its name alone; a declared setting's row is found once the settings are read.
  const settingAsked = firstOf(query[settingQuery]);
  const leagueRow = asked === undefined ? undefined : leagueRowNamed(asked, settingAsked);
  // "Publish?" and "Archive?" are asked on Publishing's own page, from any older address.
  if (asking !== undefined && leagueRow !== 'publish') {
    redirect(
      sectionAddress(view.context.league, 'privacy', {
        [settingQuery]: 'publish',
        [asking.name]: asking.value,
      }),
    );
  }
  if (asked !== undefined && sectionHome(asked) === 'season') {
    redirect(sectionAddress(view.context.league, asked));
  }
  // A row that moved to Features (step 2.174) still opens from its older address.
  const moved = asked === undefined ? undefined : movedRowSection(asked, settingAsked);
  if (moved !== undefined && settingAsked !== undefined) {
    redirect(settingAddress(view.context.league, moved, settingAsked));
  }
  const open = asked;
  const {
    adminAccess,
    adminPeople,
    adminSettings,
    exports: exportsPorts,
    logos,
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
        // The league's own words on its site (step 2.285), for the Your site part.
        texts: await tx.leagues.leagueTexts(),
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
  const notice = await takeNotice(context, 'settings');
  // The league logo's "Saved" or "Removed" (step 2.274), said beside its row once.
  const crestNotice = await takeNotice(context, 'crest');
  // Whether the league keeps a logo: nothing when logos are not kept here (the stand-in).
  const crest =
    shown?.league === undefined || logos.deps === null
      ? undefined
      : {
          set: (await logos.logosOf(view.context.league.id)).some((logo) => logo.teamId === null),
        };
  // The league's awards (step 2.282): read only for whoever may edit them (an editor too,
  // fix 1: `content.edit` alone reaches the rename); no row otherwise.
  const awardsShown = await awardsViewOf(view);
  // The chosen season's awards given (step 2.305), on the Awards row's own page only.
  const givenShown =
    leagueRow === 'awards' && awardsShown !== undefined
      ? await givenAwardsOf(view, firstOf(query['awardSeason']))
      : undefined;
  const awardsNotice = await takeNotice(context, 'awards');
  // The current seasons' sponsors (step 2.283), drawn in Your site: read only for whoever
  // may edit them, as the awards are; none otherwise. Read for the list too when the
  // league's settings are not the reader's (2.299, T-935), so an editor finds the row.
  const sponsorsBlocks =
    leagueRow === 'site' || shown === undefined ? await sponsorsBlocksOf(view) : undefined;
  // An editor (`content.edit` without `league.settings`, T-921, T-935): only the Awards and
  // Your site rows and their panels, never the league's settings.
  const contentOnly =
    shown === undefined && (awardsShown !== undefined || sponsorsBlocks !== undefined);
  const sponsorsNotice = await takeNotice(context, 'sponsors');
  // A part switched off in Features (step 2.174, S-331): its panel says so, read only on its page.
  const { awards: awardsPorts, sponsors: sponsorsPorts } = await webPorts();
  const sponsorsOn =
    leagueRow !== 'site' || (await sponsorsPorts.sponsorsShown(view.context.league.id));
  const awardsOn =
    leagueRow !== 'awards' || (await awardsPorts.awardsShown(view.context.league.id));
  // The switch's own page, for whoever may change settings; an editor is told only.
  const featureHref = (part: FeatureOffPart) =>
    shown === undefined
      ? undefined
      : settingAddress(view.context.league, 'features', featureOffRows[part]);
  const saved = profileSaved(notice?.said);
  const settingSaid = settingSaved(
    notice,
    (key) => rows.find((row) => row.key === key)?.label as TextKey | undefined,
  );
  // This page's own address: forms come back here with scripts off.
  // The declared setting whose own page this is, if any, and the row this page is for.
  const declared =
    open === undefined || leagueRow !== undefined || settingAsked === undefined
      ? undefined
      : rows.find((row) => rowKeyOf(row.key) === settingAsked && sectionOf(row.key) === open);
  const pageRow = leagueRow ?? (declared === undefined ? undefined : rowKeyOf(declared.key));
  const profileForm = leagueRow === undefined ? undefined : profileFormOf[leagueRow];
  const address =
    open === undefined
      ? settingsListAddress(view.context.league)
      : pageRow === undefined
        ? sectionAddress(view.context.league, open)
        : settingAddress(view.context.league, open, pageRow);
  // Publish, Archive and Un-archive (step 2.155 part 6): from the same notice, never the address.
  const answered = statusAnswerOf(notice);
  const problem = problemKey(answered);
  const good = doneKey(answered);
  const locked = leagueLocked(view.context.league.status);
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
    // Features' value (step 2.174): how many of its switches are on, "3 of 4 on".
    ...(shown === undefined || rows.length === 0
      ? {}
      : {
          features: say('adminSettings.section.value.featuresOn', {
            ...featuresOn(rows, shown.profile?.audience),
          }),
        }),
    // League's value is the kind of league (2.269); until a league has one, its short name.
    ...(shown?.league === undefined ? {} : { league: shown.league.slug }),
  };
  // A section's settings as rows (T-822): each its name and its value in a few words, and a
  // link to its own form page; "Saved" beside the row just saved.
  const savedRow =
    saved === undefined ? undefined : { row: rowOfProfileForm[saved.form], text: saved.text };
  const leagueRows: Record<LeagueRow, SettingRow | undefined> = {
    'league-name': profileRow(
      'league-name',
      t('adminSettings.profile.name'),
      shown?.league?.name,
      profilePlace,
    ),
    'short-name': profileRow(
      'short-name',
      t('adminSettings.profile.shortName'),
      shown?.league?.slug,
    ),
    profile: profileRow(
      'profile',
      t('adminSettings.row.profile'),
      shown?.profile === undefined
        ? undefined
        : fewWords(
            [shown.profile.contactEmail, shown.profile.city]
              .filter((part) => part !== null && part !== undefined && part !== '')
              .join(' · ') || t('adminSettings.row.none'),
          ),
    ),
    'who-plays': profileRow(
      'who-plays',
      t('adminSettings.profile.whoPlays'),
      shown?.profile === undefined
        ? undefined
        : t(`adminSettings.row.audience.${shown.profile.audience}` as TextKey),
    ),
    words: profileRow(
      'words',
      t('adminSettings.words.title'),
      shown?.wording === undefined
        ? undefined
        : t(
            Object.keys(shown.wording).length === 0
              ? 'adminSettings.row.words.ours'
              : 'adminSettings.row.words.own',
          ),
      wordsPlace,
    ),
    // The league's own words on its site (step 2.285): "Written" once any is, else "Nothing written".
    site: profileRow(
      'site',
      t('adminSettings.site.title'),
      shown?.texts === undefined
        ? sponsorsBlocks === undefined
          ? undefined
          : t('adminSettings.row.site.sponsors')
        : t(
            anyTextWritten(shown.texts)
              ? 'adminSettings.row.site.written'
              : 'adminSettings.row.site.none',
          ),
      sitePlace,
    ),
    // The league's logo (step 2.274): "Set" or "None"; its own page holds the two forms.
    logo:
      shown?.league === undefined || crest === undefined
        ? undefined
        : {
            key: 'logo',
            name: t('adminSettings.crest.title'),
            value: t(crest.set ? 'adminSettings.row.logo.set' : 'adminSettings.row.logo.none'),
            href: settingAddress(view.context.league, 'league', 'logo'),
            id: crestPlace,
            said:
              crestNotice?.said === 'saved' || crestNotice?.said === 'removed'
                ? t(
                    crestNotice.said === 'saved'
                      ? 'adminSettings.crest.saved'
                      : 'adminSettings.crest.removed',
                  )
                : undefined,
          },
    awards:
      awardsShown === undefined
        ? undefined
        : {
            key: 'awards',
            name: t('adminSettings.awards.title'),
            value:
              awardsShown.types.length === 1
                ? t('adminSettings.row.awards.one')
                : t('adminSettings.row.awards.count', {
                    count: String(awardsShown.types.length),
                  }),
            href: settingAddress(view.context.league, 'league', 'awards'),
            id: awardsPlace,
            said: awardsNotice === undefined ? undefined : t('adminSettings.awards.saved'),
          },
    publish:
      shown?.league === undefined
        ? undefined
        : {
            key: 'publish',
            name: t('adminSettings.publish.title'),
            value: privacyValue(shown.league.status, say).privacy,
            href: settingAddress(view.context.league, 'privacy', 'publish'),
            id: publishPlace,
          },
  };
  function profileRow(
    row: LeagueRow,
    name: string,
    value: string | undefined,
    id?: string,
  ): SettingRow | undefined {
    if (value === undefined) return undefined;
    return {
      key: row,
      name,
      value,
      href: settingAddress(view.context.league, leagueRowPlaces[row], row),
      id,
      said: savedRow?.row === row ? savedRow.text : undefined,
    };
  }
  const rowsIn = (section: SettingsSection): SettingRow[] => [
    ...(Object.keys(leagueRowPlaces) as LeagueRow[])
      .filter((row) => leagueRowPlaces[row] === section)
      .flatMap((row) => leagueRows[row] ?? []),
    // A setting not offered yet (the children's tick in an adult league with no child) keeps
    // its row and its page, which says why there is nothing to set (step 2.146).
    ...(notes === undefined ? [] : rowsOf(section, rows)).map((row) => ({
      key: rowKeyOf(row.key),
      name: shortWords(row)?.name ?? say(row.label),
      value: declaredValue(row, say, shown?.profile?.audience),
      href: settingAddress(view.context.league, section, rowKeyOf(row.key)),
      id: settingPlace(row.key),
      said: settingSaid?.key === row.key ? settingSaid.text : undefined,
    })),
  ];
  return (
    <main className="admin-settings settings-layout" data-open={open}>
      {/* A setting's own page is short (T-822): the page's intro is said on the list and the
          sections, not again above one setting. */}
      <PageHead
        title={t('admin.area.settings')}
        {...(pageRow === undefined ? { sub: t('adminSettings.intro') } : {})}
      />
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
      {/* The kind of league, chosen again (step 2.269, S-227): its own page shows what its
          preset would change and saves nothing until the admin says so. */}
      {shown === undefined || open !== undefined || locked ? null : (
        <p className="settings-setup-link">
          <a
            href={leagueUrl(view.context.league, 'admin-area', {
              area: 'settings',
              subpath: ['setup'],
            })}
            data-setup-link=""
          >
            {t('leagueSetup.settingsLink')}
          </a>
        </p>
      )}
      {contentOnly && open === undefined ? <SettingRows rows={rowsIn('league')} /> : null}
      {(shown === undefined && !contentOnly) || open === undefined ? null : (
        <div className="settings-section-page" data-section={open} data-setting={pageRow}>
          {pageRow === undefined ? null : (
            <BackToSection
              section={open}
              say={say}
              href={sectionAddress(view.context.league, open)}
            />
          )}
          <SectionHeading
            section={open}
            say={say}
            back={pageRow === undefined ? list : undefined}
          />
          {pageRow === undefined ? (
            <>
              {open === 'scoring' && notes !== undefined && rows.length === 0 ? (
                <EmptyPanel text={t('adminSettings.none')} />
              ) : null}
              {/* A group's sentences (Privacy's audience and names policy, R-14) are said on
                  the section's own page too, above its rows, so every setting of the group
                  is reached past them (review of step 2.267, Low 1). */}
              {notes === undefined
                ? null
                : [...new Set(rowsOf(open, rows).map((row) => areaOf(row.key)))].map((area) =>
                    notes.area?.[area] === undefined ? null : (
                      <div key={area} className="settings-section-notes" data-notes={area}>
                        {noteLines(notes.area[area], say)}
                      </div>
                    ),
                  )}
              <SettingRows rows={rowsIn(open)} />
              {open === 'league' ? (
                <>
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
                </>
              ) : null}
              {open === 'scoring' ? (
                <p className="staff-quiet settings-also">
                  {say('adminSettings.section.alsoOn', {
                    section: say('adminSettings.section.scoring'),
                  })}{' '}
                  <a href={sectionAddress(view.context.league, 'scoring', {}, 'season')}>
                    {t('admin.area.season')}
                  </a>
                </p>
              ) : null}
            </>
          ) : (
            <>
              {/* One setting's own short form page (T-822): its save comes back to the section. */}
              {/* An archived or suspended league (step 2.167): the profile, words and logo
                  are drawn as they stand in the rows, with no form the server would refuse. */}
              {locked ||
              profileForm === undefined ||
              shown?.league === undefined ||
              shown.profile === undefined ? null : (
                <ProfilePanel
                  league={view.context.league.slug}
                  address={address}
                  saved={saved}
                  name={shown.league.name}
                  slug={shown.league.slug}
                  version={shown.league.version}
                  profile={shown.profile}
                  resets={shown.resets}
                  timedGames={shown.timedGames}
                  mayChange={shown.mayEdit}
                  only={profileForm}
                />
              )}
              {locked ||
              leagueRow !== 'words' ||
              shown?.league === undefined ||
              shown.wording === undefined ? null : (
                <WordsPanel
                  league={view.context.league.slug}
                  address={address}
                  version={shown.league.version}
                  wording={shown.wording}
                  mayChange={shown.mayEdit}
                  saved={saved}
                />
              )}
              {locked ||
              leagueRow !== 'site' ||
              shown?.league === undefined ||
              shown.texts === undefined ? null : (
                <SitePanel
                  league={view.context.league.slug}
                  address={address}
                  version={shown.league.version}
                  texts={shown.texts}
                  mayChange={shown.mayEdit}
                  saved={saved}
                />
              )}
              {locked || leagueRow !== 'logo' || shown?.league === undefined ? null : (
                <CrestPanel
                  league={view.context.league}
                  name={shown.league.name}
                  mayChange={shown.mayEdit}
                />
              )}
              {leagueRow !== 'site' || sponsorsBlocks === undefined || sponsorsOn ? null : (
                <FeatureOffNote part="sponsors" href={featureHref('sponsors')} />
              )}
              {leagueRow !== 'site' || sponsorsBlocks === undefined ? null : (
                <SponsorsPanel
                  league={view.context.league}
                  blocks={sponsorsBlocks}
                  mayChange={!locked}
                  said={sponsorsNotice !== undefined}
                />
              )}
              {leagueRow !== 'awards' || awardsShown === undefined || awardsOn ? null : (
                <FeatureOffNote part="awards" href={featureHref('awards')} />
              )}
              {leagueRow !== 'awards' || awardsShown === undefined ? null : (
                <AwardsPanel
                  league={view.context.league}
                  shown={awardsShown}
                  mayChange={!locked && awardsShown.mayEdit}
                />
              )}
              {leagueRow !== 'awards' ||
              awardsShown === undefined ||
              givenShown === undefined ? null : (
                <GivenAwardsPanel
                  league={view.context.league}
                  shown={givenShown}
                  types={awardsShown.types}
                  mayChange={!locked && givenShown.view.mayEdit}
                />
              )}
              {leagueRow !== 'publish' || shown?.league === undefined ? null : (
                <PublishPanel
                  league={view.context.league.slug}
                  address={address}
                  status={shown.league.status}
                  version={shown.league.version}
                  checks={shown.checks}
                  mayPublish={shown.mayPublish}
                  asking={query[publishAsk.name] === publishAsk.value}
                  askingArchive={query[archiveAsk.name] === archiveAsk.value}
                  cureAt={{
                    contactEmail: settingAddress(view.context.league, 'league', 'profile'),
                    privacyChosen: settingAddress(
                      view.context.league,
                      'privacy',
                      rowKeyOf(publicNames.key),
                    ),
                  }}
                />
              )}
              {declared === undefined || shown === undefined || notes === undefined ? null : (
                <SettingForms
                  rows={[declared]}
                  areaNotes={firstOfArea(declared, rowsOf(open, rows))}
                  league={view.context.league.slug}
                  address={address}
                  say={say}
                  notes={notes}
                  saved={settingSaid}
                  short={shortWords}
                  locked={locked}
                />
              )}
            </>
          )}
        </div>
      )}
    </main>
  );
}
