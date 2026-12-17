// League settings in six sections (step 2.267, design 2.270 §4, S-234): every setting on
// League settings and Season settings is in exactly one section, so a setting added later
// with no section fails here; and the design's list is checked against the message files.
import {
  declaredSettings,
  describeSetting,
  listLeagueSettings,
  type CommandContext,
} from '@srleagues/core';
import { createTranslator, en } from '@srleagues/site';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { seasonParts } from '../season-settings/index.ts';
import { standInAdminSettings } from '../../server/stand-in-admin-settings.ts';
import { testWorld } from '../../server/stand-in-world.test-helper.ts';
import { fewWords, SectionsNav, SettingRows } from './sections-nav.tsx';
import { settingAddress, statusAnswerAddress } from './section-address.ts';
import { SettingForms } from './setting-fields.tsx';
import {
  featureKeys,
  featuresOn,
  leagueRowNamed,
  leagueRowPlaces,
  movedRowSection,
  rowKeyOf,
  seasonRowPlaces,
  leaguePageSections,
  leaguePanelPlaces,
  rowsOf,
  seasonPageSections,
  seasonPanelPlaces,
  sectionOf,
  settingPlaces,
  settingsSections,
  shortValueOf,
  shortValues,
  type SettingsSection,
} from './settings-sections.ts';

const t = createTranslator('en');
const say = (key: string, params?: Readonly<Record<string, string | number>>) =>
  t(key as Parameters<typeof t>[0], params);
const has = (key: string) => Object.hasOwn(en, key);

/**
 * The design's table (docs/design/league-types-and-presets.md §4), written out by hand for
 * the declared settings: each one's words on the page, its section and its second line.
 */
const designed: readonly (readonly [string, string, string, string?])[] = [
  [
    'games.scorekeeperReopenMinutes',
    'scoring',
    'How long a scorekeeper may reopen a game',
    'To fix an early "End game"',
  ],
  [
    'games.scorekeepersMayChangeFormat',
    'scoring',
    "Scorekeepers may change a game's format",
    'Or they ask an admin',
  ],
  [
    'games.tablePlayers',
    'scoring',
    "Players added at the scorer's table",
    'Players who turn up on game night',
  ],
  ['games.whoMayScore', 'scoring', 'Which games a scorekeeper may score'],
  [
    'statistics.minimumGamesToRank',
    'scoring',
    'Games needed to be ranked',
    '0: ranked from the first game',
  ],
  [
    'statistics.leadersForFoulsAndTurnovers',
    'scoring',
    'Leaders for fouls and turnovers',
    'Off: only in the tables',
  ],
  ['privacy.publicNames', 'privacy', 'Names on public pages'],
  [
    'privacy.childrenInFullConfirmed',
    'privacy',
    "Children's full names",
    "Only with parents' agreement",
  ],
  [
    'privacy.playersMayAskForInitials',
    'privacy',
    'Adults may ask for initials',
    'Children always may',
  ],
  ['privacy.scorekeepersSeeFullNames', 'privacy', 'Scorekeepers see full names'],
  [
    'teams.mayChooseStatsLevel',
    'privacy',
    'Teams choose who sees their statistics',
    'On: admins for one program set its teams too',
  ],
  [
    'teams.startingStatsLevel',
    'privacy',
    "Who sees a new team's statistics",
    'Until the team chooses',
  ],
  ['site.playerPages', 'features', 'Player pages'],
  ['site.liveStats', 'features', 'Live stats', 'Off: results entered in Games'],
  ['site.awards', 'features', 'Awards page'],
  ['site.sponsors', 'features', 'Sponsors page'],
  ['site.doNotIndex', 'privacy', 'Hide from search engines', 'Never shown if children play'],
  ['site.notice', 'privacy', 'The notice on public pages'],
  ['members.startPage', 'privacy', 'Where members land first'],
  [
    'travel.longTripMiles',
    'season',
    'A long trip is over (miles)',
    'A trip over this many miles is long',
  ],
  [
    'travel.schoolNights',
    'season',
    'No long trips on school nights',
    'None ticked: no night is kept free',
  ],
];

/** Each declared setting's row key (T-822), written out by hand: its page's `&setting=`. */
const rowKeys: Readonly<Record<string, string>> = {
  'statistics.minimumGamesToRank': 'minimum-games',
  'statistics.leadersForFoulsAndTurnovers': 'fouls-leaders',
  'travel.longTripMiles': 'long-trip',
  'travel.schoolNights': 'school-nights',
  'games.whoMayScore': 'who-may-score',
  'games.scorekeeperReopenMinutes': 'reopen-minutes',
  'games.scorekeepersMayChangeFormat': 'change-format',
  'games.tablePlayers': 'table-players',
  'privacy.publicNames': 'public-names',
  'privacy.childrenInFullConfirmed': 'children-in-full',
  'privacy.playersMayAskForInitials': 'ask-for-initials',
  'privacy.scorekeepersSeeFullNames': 'scorekeepers-names',
  'teams.mayChooseStatsLevel': 'teams-choose-stats',
  'teams.startingStatsLevel': 'starting-stats',
  'site.playerPages': 'player-pages',
  'site.awards': 'awards-page',
  'site.sponsors': 'sponsors-page',
  'site.liveStats': 'live-stats',
  'site.doNotIndex': 'do-not-index',
  'site.notice': 'site-notice',
  'members.startPage': 'start-page',
};

describe('each setting a row with its own page (step 2.267 part 3, T-822)', () => {
  it('gives every declared setting a row key, each once, apart from every other row', () => {
    expect(Object.keys(rowKeys).toSorted()).toEqual(
      declaredSettings
        .all()
        .map((s) => s.key)
        .toSorted(),
    );
    for (const [key, row] of Object.entries(rowKeys)) expect(rowKeyOf(key), key).toBe(row);
    // A setting only a test declares is keyed by itself, so it still has a page.
    expect(rowKeyOf('made.up')).toBe('made.up');
    const all = [
      ...Object.values(rowKeys),
      ...Object.keys(leagueRowPlaces),
      ...Object.keys(seasonRowPlaces),
      ...seasonParts,
    ];
    expect(new Set(all).size).toBe(all.length);
    for (const row of all) expect(row).toMatch(/^[a-z][a-z-]*$/);
    expect(leagueRowPlaces).toEqual({
      'league-name': 'league',
      'short-name': 'league',
      profile: 'league',
      'who-plays': 'league',
      words: 'league',
      site: 'league',
      logo: 'league',
      awards: 'league',
      publish: 'privacy',
    });
    expect(seasonRowPlaces).toEqual({ start: 'season' });
  });

  it('opens a League settings row only in its own section, at its own address', () => {
    expect(leagueRowNamed('privacy', 'publish')).toBe('publish');
    expect(leagueRowNamed('league', 'publish')).toBeUndefined();
    expect(leagueRowNamed('league', 'league-name')).toBe('league-name');
    expect(leagueRowNamed('league', 'name')).toBeUndefined();
    expect(leagueRowNamed('league', 'toString')).toBeUndefined();
    expect(leagueRowNamed('league', ['league-name'])).toBeUndefined();
    const league = { id: 'league-1', slug: 'made-up-league', status: 'live' } as const;
    expect(settingAddress(league, 'privacy', 'public-names')).toBe(
      '/made-up-league/admin/settings?section=privacy&setting=public-names',
    );
  });

  it("says a refused Publish, Archive or Un-archive on Publishing's own page", () => {
    const league = { id: 'league-1', slug: 'made-up-league', status: 'live' } as const;
    expect(statusAnswerAddress(league, { kind: 'refused' })).toBe(
      '/made-up-league/admin/settings?section=privacy&setting=publish',
    );
    expect(statusAnswerAddress(league, { kind: 'done' })).toBe(
      '/made-up-league/admin/settings?section=privacy',
    );
  });

  it('draws a row as its name and its value, a link to its page, and Saved once', () => {
    const html = renderToStaticMarkup(
      createElement(SettingRows, {
        rows: [
          {
            key: 'public-names',
            name: 'Names on public pages',
            value: 'Initials',
            href: '/x?section=privacy&amp;setting=public-names',
            id: 'setting-privacy-publicNames',
            said: 'Saved: names.',
          },
          { key: 'name', name: 'Season name', value: 'Fall' },
        ],
      }),
    );
    expect(html).toContain('data-row="public-names"');
    expect(html).toContain('<span class="settings-row-name">Names on public pages</span>');
    expect(html).toContain('<span class="settings-row-value">Initials</span>');
    expect(html).toContain('id="setting-privacy-publicNames"');
    expect(html).toContain('Saved: names.');
    // A row nobody may change is its value only, not a link.
    expect(html).toMatch(/<li[^>]*data-row="name"[^>]*><span class="settings-row-link">/);
    expect(fewWords('Short')).toBe('Short');
    const cut = fewWords('A notice on every public page that says the gym is closed this week');
    expect(cut.length).toBeLessThanOrEqual(41);
    expect(cut.endsWith('…')).toBe(true);
  });
});

describe('league settings in six sections', () => {
  it('places every declared setting in exactly one section, and nothing else', () => {
    const declared = declaredSettings.all().map((s) => s.key);
    expect(Object.keys(settingPlaces).toSorted()).toEqual(declared.toSorted());
    for (const key of declared) {
      const found = settingsSections.filter((section) => settingPlaces[key]?.section === section);
      expect(found, key).toHaveLength(1);
    }
  });

  it("places each setting where the design's list does, with the design's words", () => {
    expect(designed.map(([key]) => key).toSorted()).toEqual(Object.keys(settingPlaces).toSorted());
    for (const [key, section, name, line] of designed) {
      expect(sectionOf(key), key).toBe(section);
      expect(say(`setting.${key}.name`), key).toBe(name);
      expect(settingPlaces[key]?.line === true, `${key} has a second line`).toBe(
        line !== undefined,
      );
      if (line !== undefined) expect(say(`setting.${key}.line`), key).toBe(line);
    }
    // The two "who sees statistics" settings are under Privacy (S-234).
    expect(sectionOf('teams.mayChooseStatsLevel')).toBe('privacy');
    expect(sectionOf('teams.startingStatsLevel')).toBe('privacy');
  });

  it('places every part of Season settings and every panel of League settings', () => {
    for (const part of seasonParts) expect(Object.hasOwn(seasonPanelPlaces, part), part).toBe(true);
    expect(seasonPanelPlaces).toEqual({
      name: 'season',
      visibility: 'season',
      state: 'season',
      rosters: 'season',
      divisions: 'season',
      start: 'season',
      game: 'game',
      recording: 'scoring',
      standings: 'standings',
    });
    expect(leaguePanelPlaces).toEqual({
      profile: 'league',
      words: 'league',
      kindOfLeague: 'league',
      admins: 'league',
      export: 'league',
      handOver: 'league',
      delete: 'league',
      publish: 'privacy',
    });
    // Every section is drawn on one page or the other; only Scoring and stats is on both.
    expect(leaguePageSections).toEqual(['league', 'scoring', 'privacy', 'features']);
    expect(seasonPageSections).toEqual(['season', 'game', 'scoring', 'standings']);
  });

  it('gives each section its name and hint in the message files, and lists all seven', () => {
    for (const section of settingsSections) {
      expect(has(`adminSettings.section.${section}`), section).toBe(true);
      expect(has(`adminSettings.section.${section}.hint`), section).toBe(true);
    }
    const hrefs = Object.fromEntries(settingsSections.map((s) => [s, `#section-${s}`]));
    const html = renderToStaticMarkup(
      createElement(SectionsNav, {
        hrefs: hrefs as Record<SettingsSection, string>,
        say,
        label: 'Settings sections',
      }),
    );
    for (const words of [
      'League',
      'Season',
      'Game rules',
      'Scoring and stats',
      'Standings',
      'Privacy and public site',
      'Features',
      'Clock, fouls, timeouts',
      'Player pages, live stats, sponsors',
    ]) {
      expect(html).toContain(`>${words.replace("'", '&#x27;')}<`);
    }
    expect(html.match(/<li /g)).toHaveLength(7);
  });

  // Step 2.174 (P4 §6, S-331): Features holds every feature switch core declares and nothing
  // else, written out here by hand, each on to begin with but player pages (A-15).
  it('holds in Features exactly the feature switches, each with its part', () => {
    const features = Object.keys(settingPlaces).filter(
      (key) => settingPlaces[key]?.section === 'features',
    );
    expect(features.toSorted()).toEqual(
      ['site.awards', 'site.liveStats', 'site.playerPages', 'site.sponsors'].toSorted(),
    );
    expect(featureKeys.toSorted()).toEqual(features.toSorted());
    expect(
      Object.fromEntries(
        declaredSettings
          .all()
          .filter((s) => s.feature !== undefined)
          .map((s) => [s.key, [s.feature, s.default]]),
      ),
    ).toEqual({
      'site.playerPages': ['playerPages', 'byAudience'],
      'site.liveStats': ['liveStats', true],
      'site.awards': ['awards', true],
      'site.sponsors': ['sponsors', true],
    });
  });

  it('counts the switches that are on for Features on the list', () => {
    const rows = [
      { key: 'site.playerPages', value: 'byAudience' },
      { key: 'site.liveStats', value: true },
      { key: 'site.awards', value: false },
      { key: 'site.sponsors', value: true },
      { key: 'site.doNotIndex', value: true },
    ];
    expect(featuresOn(rows, 'adult')).toEqual({ on: 3, all: 4 });
    expect(featuresOn(rows, 'youth')).toEqual({ on: 2, all: 4 });
    expect(featuresOn([{ key: 'site.playerPages', value: 'off' }], 'adult')).toEqual({
      on: 0,
      all: 1,
    });
    expect(say('adminSettings.section.value.featuresOn', { on: 3, all: 4 })).toBe('3 of 4 on');
  });

  it('opens a row that moved to Features from its older address under Privacy', () => {
    expect(movedRowSection('privacy', 'sponsors-page')).toBe('features');
    expect(movedRowSection('privacy', 'player-pages')).toBe('features');
    expect(movedRowSection('features', 'sponsors-page')).toBeUndefined();
    expect(movedRowSection('privacy', 'public-names')).toBeUndefined();
    expect(movedRowSection('privacy', undefined)).toBeUndefined();
    expect(movedRowSection('privacy', 'publish')).toBeUndefined();
  });

  it('names a setting in a few words and keeps its full sentence folded under it', async () => {
    const leagueId = '01900000-0000-7000-8000-000000000001';
    const ownerId = '01900000-0000-7000-8000-0000000000a1';
    const context: CommandContext = { leagueId, accountId: ownerId, requestId: 'request-1' };
    const { deps } = standInAdminSettings(
      testWorld(() => ({
        ownerAccountId: async () => ownerId,
        leagueStatus: async () => 'live',
        activeGrantsOf: async () => [],
      })),
    );
    const rows = await deps.transaction(context, (tx) => listLeagueSettings(tx));
    const scoring = rowsOf('scoring', rows);
    expect(scoring.map((r) => r.key)).toEqual([
      'statistics.minimumGamesToRank',
      'statistics.leadersForFoulsAndTurnovers',
      'games.whoMayScore',
      'games.scorekeeperReopenMinutes',
      'games.scorekeepersMayChangeFormat',
      'games.tablePlayers',
    ]);
    const html = renderToStaticMarkup(
      createElement(SettingForms, {
        rows: scoring,
        league: 'x',
        address: '/x/admin/settings',
        say,
        short: (row) => ({
          name: say(row.label.replace(/\.label$/, '.name')),
          line:
            settingPlaces[row.key]?.line === true
              ? say(row.label.replace(/\.label$/, '.line'))
              : undefined,
        }),
      }),
    );
    expect(html).toContain('>Games needed to be ranked<');
    expect(html).toContain('0: ranked from the first game');
    expect(html).toContain('<summary>More about this</summary>');
    // The full sentence is still on the page, folded away, not the setting's name.
    expect(html).toMatch(
      /<details class="settings-more">[^]*?Games in which a statistic must be recorded/,
    );
    expect(html).not.toMatch(/<label[^>]*>[^<]*Games in which a statistic/);
  });
});

describe("a row's value in one or two words (S-242)", () => {
  it('gives every choice of every placed choice setting a short value from the section map', () => {
    for (const setting of declaredSettings.all()) {
      const { field } = describeSetting(setting);
      if (field.kind !== 'choice') continue;
      const values = settingPlaces[setting.key]?.values ?? {};
      expect(Object.keys(values).toSorted(), setting.key).toEqual([...field.choices].toSorted());
    }
  });

  it('says each short value in at most two words that fit a phone row, with no cut', () => {
    for (const word of shortValues) {
      const text = say(`adminSettings.row.value.${word}`);
      expect(has(`adminSettings.row.value.${word}`), word).toBe(true);
      expect(text.split(' ').length, text).toBeLessThanOrEqual(2);
      expect(text.length, text).toBeLessThanOrEqual(14);
      expect(text, text).not.toContain('…');
    }
    for (const who of ['adult', 'mixed', 'youth']) {
      expect(say(`adminSettings.row.audience.${who}`).split(' ').length).toBeLessThanOrEqual(2);
    }
  });

  it('shows the words written here by hand for each choice', () => {
    expect(shortValueOf('privacy.publicNames', 'fullName', 'adult')).toBe('fullNames');
    expect(shortValueOf('games.whoMayScore', 'assignedOnly', 'adult')).toBe('assigned');
    expect(shortValueOf('members.startPage', 'myTeam', 'youth')).toBe('ownTeam');
    expect(shortValueOf('teams.startingStatsLevel', 'staff', 'youth')).toBe('teamStaff');
    // Player pages "as the league starts" are on in an adult league, off in any other.
    expect(shortValueOf('site.playerPages', 'byAudience', 'adult')).toBe('on');
    expect(shortValueOf('site.playerPages', 'byAudience', 'youth')).toBe('off');
    expect(shortValueOf('site.playerPages', 'byAudience', 'mixed')).toBe('off');
    expect(shortValueOf('site.playerPages', 'byAudience', undefined)).toBe('off');
    expect(shortValueOf('privacy.publicNames', 'nonsense', 'adult')).toBeUndefined();
    expect(shortValueOf('site.notice', 'Hello', 'adult')).toBeUndefined();
  });
});
