// The leagues module's storage on plain objects, for core's command tests. The same
// commands run against the real database in packages/database (stores and the
// two-league harness); the database's own rules (a short name another league holds)
// are stood in for here by `otherLeaguesSlugs`.
import {
  memoryDatabase,
  memoryTransaction,
  testDeps,
} from '../../command/testing/memory-transaction.ts';
import { defaultSportKey, type LeagueWording } from '@srleagues/contracts';
import type { ActivityEntry, Grant } from '../access/index.ts';
import type { StandingsTx } from '../standings/index.ts';
import {
  standingsStores,
  type StandingsData,
} from '../../command/testing/memory-standings-stores.ts';
import type { Audience, SeasonStatus } from './league-values.ts';
import type {
  DivisionRecord,
  LeagueRecord,
  LeagueSetup,
  LeagueTexts,
  LeaguesTx,
  NewLeague,
  NewSiteRelease,
  SettingPlace,
} from './ports.ts';

export type MemoryLeagues = {
  /** Undefined until createLeague runs. */
  league: LeagueRecord | undefined;
  /** What createLeague was asked to store, once it ran. */
  made?: NewLeague;
  /** The acting account's own starts of the last 24 hours (leaguesStartedToday). */
  startedToday?: number;
  staff: string[];
  /** Short names held by other leagues or their forwarding. */
  otherLeaguesSlugs: string[];
  forwarding: { slug: string; months: number }[];
  programs: {
    id: string;
    slug: string;
    isDefault: boolean;
    sport?: { readonly key: string; readonly name: string | null };
  }[];
  seasons: {
    id: string;
    programId: string;
    slug: string;
    isCurrent: boolean;
    name?: string;
    startsOn?: string | null;
    endsOn?: string | null;
    status?: SeasonStatus;
    rules?: unknown;
    /** The season's own named list of statistics (`seasons.stat_keys`). */
    statKeys?: readonly string[];
    version?: number;
    /** A team of the season already has a number worn twice (the database refuses the switch). */
    jerseyClash?: boolean;
  }[];
  divisions: DivisionRecord[];
  /** Ids of divisions that have a team not in the bin. */
  divisionsWithTeams: string[];
  /** Role grants in this league (the access module's; read by the policy). */
  grants: Grant[];
  /** Setting values, one per key and place (record 019). */
  settings: {
    place: SettingPlace;
    key: string;
    document: { version: number; value: unknown };
    version: number;
  }[];
  /** Who plays in the league (record 065); youth unless a test says otherwise. */
  audience: Audience;
  /** Whether anyone in the league is recorded as a child (record 065). */
  recordedChild: boolean;
  /** Whether someone counts as a child only for being added at a scorer's table (S-136). */
  walkUpOfUnknownAge?: boolean;
  /** A time zone in which someone a day short of 18 is a child (S-109); none to start. */
  childOnlyIn?: string;
  /** How many games have a time entered (step 2.328); none unless a test says. */
  timedGames?: number;
  /** How people reach the league; given unless a test says otherwise. */
  contactEmail: string | null;
  /** Where the league plays, its clock and its listing (step 2.125's Profile). */
  city: string | null;
  timeZone: string;
  listed: boolean;
  /** The league's own words (step 2.139); none to start. */
  wording?: LeagueWording;
  /** The league's own site texts (step 2.285); none to start. */
  texts?: LeagueTexts;
  setup?: LeagueSetup;
  activity: ActivityEntry[];
  /** The season's teams, results, adjustments and saved standings (the standings module's). */
  standing: Omit<StandingsData, 'seasons'>;
  /** The league's published site releases, oldest first (T3 §10). */
  siteReleases: (NewSiteRelease & { id: string })[];
  /** The league's site in its draft state, once a release was published. */
  site:
    | {
        startingDesign: string;
        designDraft: unknown;
        publishedReleaseId: string;
        pagesDraft?: unknown;
        /** The site row's version, moved by every change to it (0020's on_row_update). */
        version?: number;
      }
    | undefined;
  /** A number another publish took first (the database's unique key), for a race. */
  takenReleaseNumbers: number[];
};

export const leagueId = '01900000-0000-7000-8000-000000000001';
export const ownerId = '01900000-0000-7000-8000-0000000000a1';
export const staffId = '01900000-0000-7000-8000-0000000000b1';

/** The database's name rule: siblings differ by name, whatever the capitals, outside the bin. */
function nameTaken(
  all: readonly DivisionRecord[],
  seasonId: string,
  parentId: string | null,
  name: string,
  except?: string,
) {
  return all.some(
    (d) =>
      d.id !== except &&
      !d.binned &&
      d.seasonId === seasonId &&
      d.parentDivisionId === parentId &&
      d.name.trim().toLowerCase() === name.trim().toLowerCase(),
  );
}

export function memoryLeagues(state: Partial<MemoryLeagues> = {}) {
  const db = memoryDatabase<MemoryLeagues>({
    league: {
      id: leagueId,
      name: 'Old name',
      slug: 'old-name',
      status: 'draft',
      ownerAccountId: ownerId,
      version: 3,
    },
    staff: [staffId],
    otherLeaguesSlugs: ['taken-name'],
    forwarding: [],
    programs: [{ id: 'program-default', slug: 'main', isDefault: true }],
    seasons: [],
    divisions: [],
    divisionsWithTeams: [],
    grants: [],
    settings: [],
    audience: 'youth',
    recordedChild: false,
    contactEmail: 'hello@example.org',
    city: null,
    timeZone: 'America/New_York',
    listed: false,
    activity: [],
    standing: {
      teams: [],
      games: [],
      lines: [],
      adjustments: [],
      rows: {},
      totals: {},
      locked: [],
    },
    siteReleases: [],
    site: undefined,
    takenReleaseNumbers: [],
    ...state,
  });
  let accountId: string | null = null;
  const transaction = memoryTransaction(db, (s, jobs): LeaguesTx & StandingsTx => {
    const bump = (version: number) => {
      if (s.league === undefined || s.league.version !== version) return undefined;
      return s.league.version + 1;
    };
    const standing = standingsStores({
      ...s.standing,
      // Read when asked, so a season saved earlier in the same transaction is seen.
      get seasons() {
        return s.seasons.map(({ id, programId, rules }) => ({ id, programId, rules }));
      },
    });
    return {
      jobs,
      ...standing,
      access: {
        ownerAccountId: async () => s.league?.ownerAccountId,
        leagueStatus: async () => s.league?.status,
        activeGrantsOf: async (account) =>
          s.grants.filter((g) => g.accountId === account && g.revokedAt === null),
      },
      activity: {
        record: async (entry) => void s.activity.push(entry),
        list: async () => [],
      },
      divisions: {
        find: async (id) => s.divisions.find((d) => d.id === id),
        list: async (seasonId) =>
          s.divisions
            .filter((d) => d.seasonId === seasonId && !d.binned)
            .sort((x, y) => x.sort - y.sort || x.name.localeCompare(y.name)),
        create: async (division) => {
          if (nameTaken(s.divisions, division.seasonId, division.parentDivisionId, division.name)) {
            return 'name-taken';
          }
          const id = `01900000-0000-7000-8000-0000000d${String(s.divisions.length + 1).padStart(4, '0')}`;
          s.divisions.push({ id, ...division, binned: false, version: 1 });
          return id;
        },
        update: async (id, change, version) => {
          const at = s.divisions.findIndex((d) => d.id === id);
          const found = s.divisions[at];
          if (found === undefined || found.binned) return undefined;
          if (version !== undefined && found.version !== version) return undefined;
          if (
            change.name !== undefined &&
            nameTaken(s.divisions, found.seasonId, found.parentDivisionId, change.name, id)
          ) {
            return 'name-taken';
          }
          s.divisions[at] = { ...found, ...change, version: found.version + 1 };
          return found.version + 1;
        },
        lockToBin: async () => undefined,
        lockShared: async (id) => s.divisions.some((d) => d.id === id && !d.binned),
        setBinned: async (id, binned) => {
          const at = s.divisions.findIndex((d) => d.id === id);
          const found = s.divisions[at];
          if (found === undefined) return false;
          if (
            !binned &&
            nameTaken(s.divisions, found.seasonId, found.parentDivisionId, found.name, id)
          ) {
            return 'name-taken';
          }
          s.divisions[at] = { ...found, binned, version: found.version + 1 };
          return true;
        },
        hasLiveSubdivisions: async (id) =>
          s.divisions.some((d) => d.parentDivisionId === id && !d.binned),
        hasLiveTeams: async (id) => s.divisionsWithTeams.includes(id),
      },
      leagues: {
        hasGameLiveNow: async () => false,
        currentLeague: async () => (s.league === undefined ? undefined : { ...s.league }),
        setName: async (name, version) => {
          const next = bump(version);
          if (next === undefined || s.league === undefined) return undefined;
          s.league = { ...s.league, name, version: next };
          return next;
        },
        leagueAudience: async () => s.audience,
        hasRecordedChild: async () => s.recordedChild || s.timeZone === s.childOnlyIn,
        hasWalkUpOfUnknownAge: async () => s.walkUpOfUnknownAge === true,
        // T-403: one stand-in transaction at a time here, so the lock holds nothing.
        lockLeague: async () => undefined,
        leagueContactEmail: async () => s.contactEmail,
        leagueProfile: async () =>
          s.league === undefined
            ? undefined
            : {
                contactEmail: s.contactEmail,
                city: s.city,
                timeZone: s.timeZone,
                listed: s.listed,
                audience: s.audience,
              },
        timedGames: async () => s.timedGames ?? 0,
        setProfile: async (profile, version) => {
          const next = bump(version);
          if (next === undefined || s.league === undefined) return undefined;
          s.league = { ...s.league, version: next };
          s.contactEmail = profile.contactEmail;
          s.city = profile.city;
          s.timeZone = profile.timeZone;
          s.listed = profile.listed;
          return next;
        },
        leagueSetup: async () =>
          s.league === undefined
            ? undefined
            : (s.setup ?? { setUpAt: null, type: null, plannedTeamCount: null }),
        changeSetup: async (change) => {
          if (s.league === undefined) return undefined;
          const before = s.setup ?? { setUpAt: null, type: null, plannedTeamCount: null };
          s.setup = {
            setUpAt:
              change.setUp === true ? (before.setUpAt ?? new Date().toISOString()) : before.setUpAt,
            type: change.type ?? before.type,
            plannedTeamCount:
              change.plannedTeamCount === undefined
                ? before.plannedTeamCount
                : change.plannedTeamCount,
          };
          s.league = { ...s.league, version: s.league.version + 1 };
          return s.league.version;
        },
        leagueWording: async () => (s.league === undefined ? undefined : (s.wording ?? {})),
        setWording: async (wording, version) => {
          const next = bump(version);
          if (next === undefined || s.league === undefined) return undefined;
          s.league = { ...s.league, version: next };
          s.wording = wording;
          return next;
        },
        leagueTexts: async () =>
          s.league === undefined
            ? undefined
            : (s.texts ?? {
                description: null,
                about: null,
                rules: null,
                contactLink: null,
                showContactEmail: false,
              }),
        setTexts: async (texts, version) => {
          const next = bump(version);
          if (next === undefined || s.league === undefined) return undefined;
          s.league = { ...s.league, version: next };
          s.texts = texts;
          return next;
        },
        setAudience: async (audience, version, unlist) => {
          const next = bump(version);
          if (next === undefined || s.league === undefined) return undefined;
          s.league = { ...s.league, version: next };
          s.audience = audience;
          if (unlist) s.listed = false;
          return next;
        },
        isPlatformStaff: async () => accountId !== null && s.staff.includes(accountId),
        leaguesStartedToday: async () => s.startedToday ?? 0,
        createLeague: async (league) => {
          if (s.league !== undefined) return 'league-exists';
          if (s.otherLeaguesSlugs.includes(league.slug)) return 'short-name-taken';
          s.made = league;
          s.league = {
            id: leagueId,
            name: league.name,
            slug: league.slug,
            status: 'draft',
            ownerAccountId: league.ownerAccountId,
            version: 1,
          };
          s.programs.push({ id: 'program-new', ...league.defaultProgram, isDefault: true });
          if (league.setUp) {
            s.setup = { setUpAt: new Date().toISOString(), type: null, plannedTeamCount: null };
          }
          return s.league;
        },
        renameShortName: async (slug, version, months) => {
          const next = bump(version);
          if (next === undefined || s.league === undefined) return undefined;
          if (s.otherLeaguesSlugs.includes(slug)) return 'taken';
          s.forwarding.push({ slug: s.league.slug, months });
          s.league = { ...s.league, slug, version: next };
          return next;
        },
        setStatus: async (status, version) => {
          const next = bump(version);
          if (next === undefined || s.league === undefined) return undefined;
          s.league = { ...s.league, status, version: next };
          return next;
        },
        // Deleted is out of sight to every read (O-10), as the database's deleted_at is.
        deleteLeague: async (version) => {
          const next = bump(version);
          if (next === undefined || s.league === undefined) return undefined;
          s.league = undefined;
          return next;
        },
        findProgram: async (programId) =>
          s.programs.find((p) => (programId === undefined ? p.isDefault : p.id === programId)),
        programSport: async (programId) => {
          const program = s.programs.find((p) => p.id === programId);
          return program === undefined
            ? undefined
            : (program.sport ?? { key: defaultSportKey, name: null });
        },
        setProgramSport: async (programId, sport) => {
          const program = s.programs.find((p) => p.id === programId);
          if (program !== undefined) program.sport = sport;
        },
        createSeason: async (season) => {
          if (s.seasons.some((x) => x.programId === season.programId && x.slug === season.slug)) {
            return 'slug-taken';
          }
          const id = `season-${s.seasons.length + 1}`;
          s.seasons.push({
            id,
            programId: season.programId,
            slug: season.slug,
            isCurrent: false,
            name: season.name,
            startsOn: season.startsOn,
            endsOn: season.endsOn,
            ...(season.rules === undefined ? {} : { rules: season.rules }),
          });
          return id;
        },
        findSeason: async (seasonId) => {
          const x = s.seasons.find((season) => season.id === seasonId);
          if (x === undefined) return undefined;
          return {
            id: x.id,
            programId: x.programId,
            slug: x.slug,
            name: x.name ?? x.slug,
            startsOn: x.startsOn ?? null,
            endsOn: x.endsOn ?? null,
            status: x.status ?? 'draft',
            isCurrent: x.isCurrent,
            rules: x.rules ?? { version: 1 },
            version: x.version ?? 1,
            ...(x.statKeys !== undefined ? { statKeys: x.statKeys } : {}),
          };
        },
        programCount: async () => s.programs.length,
        updateSeason: async (seasonId, change, version) => {
          const x = s.seasons.find((season) => season.id === seasonId);
          if (x === undefined || (x.version ?? 1) !== version) return undefined;
          const turnsOn =
            change.rules !== undefined &&
            change.rules.rosters.uniqueJerseys &&
            !(x.rules as { rosters?: { uniqueJerseys?: boolean } } | undefined)?.rosters
              ?.uniqueJerseys;
          if (turnsOn && x.jerseyClash === true) return 'unique-jerseys-clash';
          if (change.name !== undefined) x.name = change.name;
          if (change.startsOn !== undefined) x.startsOn = change.startsOn;
          if (change.endsOn !== undefined) x.endsOn = change.endsOn;
          if (change.status !== undefined) x.status = change.status;
          if (change.rules !== undefined) x.rules = change.rules;
          if (change.statKeys !== undefined) x.statKeys = change.statKeys;
          if (change.isCurrent !== undefined) {
            if (change.isCurrent) {
              for (const other of s.seasons) {
                if (other.programId === x.programId) other.isCurrent = false;
              }
            }
            x.isCurrent = change.isCurrent;
          }
          x.version = version + 1;
          return x.version;
        },
        seasonProgramId: async (seasonId) => s.seasons.find((x) => x.id === seasonId)?.programId,
        seasonWithSlug: async (programId, slug) =>
          s.seasons.find((x) => x.programId === programId && x.slug === slug)?.id,
        seasonSlugInOtherProgram: async (programId, slug) =>
          s.seasons.some((x) => x.programId !== programId && x.slug === slug),
        currentSeasonOf: async (programId) =>
          s.seasons.find((x) => x.programId === programId && x.isCurrent)?.id,
        copySeasonSetup: async () => ({ divisions: 0, teams: 0, rosterEntries: 0 }),
        setCurrentSeason: async (seasonId) => {
          const season = s.seasons.find((x) => x.id === seasonId);
          if (season === undefined) return false;
          for (const other of s.seasons) {
            if (other.programId === season.programId) other.isCurrent = other === season;
          }
          return true;
        },
        settingRows: async (key, places) =>
          s.settings
            .filter(
              (r) =>
                r.key === key &&
                (r.place.level === 'league' ||
                  (r.place.level === 'program' && r.place.programId === places.programId) ||
                  (r.place.level === 'season' && r.place.seasonId === places.seasonId)),
            )
            .map((r) => ({ level: r.place.level, document: r.document, version: r.version })),
        writeSetting: async (place, key, document, version) => {
          const same = (r: MemoryLeagues['settings'][number]) =>
            r.key === key && JSON.stringify(r.place) === JSON.stringify(place);
          const row = s.settings.find(same);
          if (row === undefined) {
            if (version !== null) return undefined;
            s.settings.push({ place, key, document, version: 1 });
            return 1;
          }
          if (row.version !== version) return undefined;
          row.document = document;
          row.version += 1;
          return row.version;
        },
        clearSetting: async (place, key, version) => {
          const at = s.settings.findIndex(
            (r) =>
              r.key === key &&
              JSON.stringify(r.place) === JSON.stringify(place) &&
              r.version === version,
          );
          if (at < 0) return false;
          s.settings.splice(at, 1);
          return true;
        },
        latestSiteReleaseNumber: async () => s.siteReleases.at(-1)?.number ?? 0,
        latestSiteRelease: async () => s.siteReleases.at(-1),
        latestSitePages: async () => s.siteReleases.at(-1)?.pages,
        sitePagesDraft: async () =>
          s.site === undefined
            ? undefined
            : { pages: s.site.pagesDraft, version: s.site.version ?? 1 },
        saveSitePagesDraft: async (pages, version) => {
          if (s.site === undefined || (s.site.version ?? 1) !== version) return false;
          s.site = { ...s.site, pagesDraft: pages, version: version + 1 };
          return true;
        },
        siteDesignDraft: async () =>
          s.site === undefined
            ? undefined
            : {
                design: s.site.designDraft,
                startingDesign: s.site.startingDesign,
                version: s.site.version ?? 1,
              },
        saveSiteDesignDraft: async (draft, version) => {
          if (s.site === undefined || (s.site.version ?? 1) !== version) return false;
          s.site = {
            ...s.site,
            startingDesign: draft.startingDesign,
            designDraft: draft.design,
            version: version + 1,
          };
          return true;
        },
        siteReleases: async () =>
          [...s.siteReleases].reverse().map((r) => ({
            number: r.number,
            publishedAt: new Date(Date.UTC(2026, 0, r.number)),
            publishedByAccountId: r.publishedByAccountId,
            publishedByName: null,
            publishedByStaff: s.staff.includes(r.publishedByAccountId),
          })),
        siteRelease: async (number) => {
          const release = s.siteReleases.find((r) => r.number === number);
          return release === undefined
            ? undefined
            : {
                number,
                startingDesign: release.startingDesign,
                design: release.design,
                pages: release.pages ?? { version: 1 },
              };
        },
        saveSiteDraft: async (draft, version) => {
          if (s.site === undefined || (s.site.version ?? 1) !== version) return false;
          s.site = {
            ...s.site,
            startingDesign: draft.startingDesign,
            designDraft: draft.design,
            pagesDraft: draft.pages,
            version: version + 1,
          };
          return true;
        },
        publishSiteRelease: async (release) => {
          if (
            s.takenReleaseNumbers.includes(release.number) ||
            s.siteReleases.some((r) => r.number === release.number)
          ) {
            return 'number-taken';
          }
          const id = `01900000-0000-7000-8000-0000000e${String(release.number).padStart(4, '0')}`;
          s.siteReleases.push({ ...release, id });
          s.site = {
            startingDesign: release.startingDesign,
            designDraft: release.design,
            publishedReleaseId: id,
            pagesDraft: s.site?.pagesDraft ?? { version: 1 },
            version: s.site === undefined ? 1 : (s.site.version ?? 1) + 1,
          };
          return id;
        },
      },
    };
  });
  const deps = testDeps(transaction);
  /** A context for `account`, and the store told who is acting. */
  const as = (account: string | null, league = leagueId) => {
    accountId = account;
    return { leagueId: league, accountId: account, requestId: 'request-1' };
  };
  return { db, deps, as, transaction };
}
