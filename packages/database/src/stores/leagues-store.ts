// The leagues module's store (core's LeaguesStore), bound to one league scope.
import type { LeagueStatus, LeaguesStore, SeasonStatus } from '@srleagues/core';
import type { JsonObject, JsonValue } from '../db/schema-types.ts';
import type { LeagueScope } from '../db/transaction-scope.ts';
import {
  copySeasonSetup,
  countLeaguesStartedToday,
  countPrograms,
  countTimedGames,
  deleteSettingValue,
  findCurrentLeague,
  findCurrentSeasonId,
  findSeasonIdBySlug,
  listLeagueSeasons,
  findLeagueAudience,
  findLeagueContactEmail,
  findLeagueProfile,
  findLeagueSetup,
  findLeagueTexts,
  findLeagueWording,
  findProgramId,
  findProgramSport,
  updateProgramSport,
  findPublishedDesign,
  findSeason,
  findSeasonProgramId,
  hasGameLiveNow,
  hasRecordedChild,
  hasWalkUpOfUnknownAge,
  insertLeague,
  insertSeason,
  insertSiteRelease,
  listSiteReleases,
  listAccessNames,
  findSiteRelease,
  updateSiteDraft,
  findPublishedPages,
  findSitePagesDraft,
  findSiteDesignDraft,
  updateSitePagesDraft,
  updateSiteDesignDraft,
  listSettingValues,
  lockLeagueRow,
  markLeagueDeleted,
  renameLeagueSlug,
  setCurrentSeason,
  type SeasonChangeRow,
  updateLeagueAudience,
  updateLeagueName,
  updateLeagueProfile,
  updateLeagueSetup,
  updateLeagueTexts,
  updateLeagueWording,
  updateLeagueStatus,
  updateSeason,
  writeSettingValue,
} from '../queries/index.ts';

/** A value the declaration's schema accepted is plain data, so it is JSON. */
const toJson = (value: unknown): JsonValue => JSON.parse(JSON.stringify(value)) as JsonValue;

export type LeaguesStoreOptions = {
  /** Our own staff, by account id, from the app's settings. Staff are not a league role (A-3, T-77). */
  platformStaff?: readonly string[];
};

export function leaguesStore(
  scope: LeagueScope,
  { platformStaff = [] }: LeaguesStoreOptions = {},
): LeaguesStore {
  return {
    currentLeague: () => findCurrentLeague(scope),
    hasGameLiveNow: () => hasGameLiveNow(scope),
    setName: (name, version) => updateLeagueName(scope, name, version),
    leagueAudience: () => findLeagueAudience(scope),
    hasRecordedChild: () => hasRecordedChild(scope),
    hasWalkUpOfUnknownAge: () => hasWalkUpOfUnknownAge(scope),
    // T-403: a save that could not hold its league's row must not go on unguarded.
    lockLeague: async () => {
      if ((await lockLeagueRow(scope)) === undefined) {
        throw new Error('lockLeague: the league row could not be held.');
      }
    },
    leagueContactEmail: () => findLeagueContactEmail(scope),
    isPlatformStaff: async () =>
      scope.accountId !== null && platformStaff.includes(scope.accountId),
    createLeague: (league) => insertLeague(scope, league),
    leaguesStartedToday: () => countLeaguesStartedToday(scope),
    renameShortName: (slug, version, forwardMonths) =>
      renameLeagueSlug(scope, slug, version, forwardMonths),
    setStatus: (status: LeagueStatus, version) => updateLeagueStatus(scope, status, version),
    deleteLeague: (version, accountId) => markLeagueDeleted(scope, version, accountId),
    leagueProfile: () => findLeagueProfile(scope),
    timedGames: () => countTimedGames(scope),
    setProfile: (profile, version) => updateLeagueProfile(scope, profile, version),
    leagueSetup: () => findLeagueSetup(scope),
    changeSetup: (change) => updateLeagueSetup(scope, change),
    leagueWording: () => findLeagueWording(scope),
    setWording: (wording, version) => updateLeagueWording(scope, wording, version),
    // The league's own site texts (step 2.285), without the contact email itself.
    leagueTexts: async () => {
      const found = await findLeagueTexts(scope);
      if (found === undefined) return undefined;
      const { description, about, rules, contactLink, showContactEmail } = found;
      return { description, about, rules, contactLink, showContactEmail };
    },
    setTexts: (texts, version) => updateLeagueTexts(scope, texts, version),
    setAudience: (audience, version, unlist) =>
      updateLeagueAudience(scope, audience, version, unlist),
    findProgram: async (programId) => {
      const id = await findProgramId(scope, programId);
      return id === undefined ? undefined : { id };
    },
    programSport: (programId) => findProgramSport(scope, programId),
    setProgramSport: (programId, sport) => updateProgramSport(scope, programId, sport),
    createSeason: ({ rules, ...season }) =>
      insertSeason(
        scope,
        rules === undefined ? season : { ...season, rules: toJson(rules) as JsonObject },
      ),
    findSeason: async (seasonId) => {
      const season = await findSeason(scope, seasonId);
      return season === undefined
        ? undefined
        : { ...season, status: season.status as SeasonStatus };
    },
    programCount: () => countPrograms(scope),
    updateSeason: (seasonId, change, version) => {
      // The rules are a typed document in core and plain JSON in the database.
      const { rules, ...others } = change;
      const row: SeasonChangeRow =
        rules === undefined ? others : { ...others, rules: toJson(rules) as JsonObject };
      return updateSeason(scope, seasonId, row, version);
    },
    seasonProgramId: (seasonId) => findSeasonProgramId(scope, seasonId),
    currentSeasonOf: (programId) => findCurrentSeasonId(scope, programId),
    seasonWithSlug: (programId, slug) => findSeasonIdBySlug(scope, programId, slug),
    // The league's seasons not in the bin, as Settings lists them (a few a year), so no new
    // query: another program's with this short name (step 2.293 fix 1, T-929).
    seasonSlugInOtherProgram: async (programId, slug) =>
      (await listLeagueSeasons(scope)).some((s) => s.programId !== programId && s.slug === slug),
    copySeasonSetup: (copy) => copySeasonSetup(scope, copy),
    setCurrentSeason: (seasonId) => setCurrentSeason(scope, seasonId),
    settingRows: (key, places) => listSettingValues(scope, key, places),
    writeSetting: (place, key, document, version) =>
      writeSettingValue(
        scope,
        place,
        key,
        { version: document.version, value: toJson(document.value) },
        version,
      ),
    clearSetting: (place, key, version) => deleteSettingValue(scope, place, key, version),
    latestSiteReleaseNumber: async () => (await findPublishedDesign(scope))?.number ?? 0,
    publishSiteRelease: (release) =>
      insertSiteRelease(scope, {
        number: release.number,
        startingDesign: release.startingDesign,
        // A design is a checked typed document in core and plain JSON in the database.
        design: toJson(release.design) as JsonObject,
        publishedByAccountId: release.publishedByAccountId,
        pages: release.pages === undefined ? undefined : (toJson(release.pages) as JsonObject),
      }),
    latestSiteRelease: () => findPublishedDesign(scope),
    latestSitePages: async () => (await findPublishedPages(scope))?.pages,
    sitePagesDraft: () => findSitePagesDraft(scope),
    saveSitePagesDraft: (pages, version) =>
      updateSitePagesDraft(scope, toJson(pages) as JsonObject, version),
    siteDesignDraft: () => findSiteDesignDraft(scope),
    saveSiteDesignDraft: (draft, version) =>
      updateSiteDesignDraft(
        scope,
        { startingDesign: draft.startingDesign, design: toJson(draft.design) as JsonObject },
        version,
      ),
    siteReleases: async () => {
      const releases = await listSiteReleases(scope);
      if (releases.length === 0) return [];
      // The publisher's name where the league still names them (0045): null otherwise.
      const names = new Map(
        (await listAccessNames(scope)).map((name) => [name.accountId, name.displayName]),
      );
      return releases.map((release) => ({
        ...release,
        publishedByName: names.get(release.publishedByAccountId) ?? null,
        // Our staff (the server's list), so History names them as staff (step 2.328, S-360).
        publishedByStaff: platformStaff.includes(release.publishedByAccountId),
      }));
    },
    siteRelease: (number) => findSiteRelease(scope, number),
    saveSiteDraft: (draft, version) =>
      updateSiteDraft(
        scope,
        {
          startingDesign: draft.startingDesign,
          design: toJson(draft.design) as JsonObject,
          pages: toJson(draft.pages) as JsonObject,
        },
        version,
      ),
  };
}
