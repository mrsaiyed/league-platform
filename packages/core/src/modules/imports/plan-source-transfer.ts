// The source transfer's plan (step 2.79, P9 §1.3, F-3): pure. The plain data the export
// reader gives (readSourceExport, step 2.78) goes in; what the run is to make comes out,
// as a list of steps in the order the product's commands make them, with everything it
// could not place and every name for the founder to confirm. Nothing is read or written
// here: the runner (packages/database, source-transfer.ts) carries the steps out through
// the normal commands and finds again what an earlier run made (T-604).
//
// - Each season becomes a season of the league, each conference of a season a division of
//   that season (T-605). A team keeps its club's lineage: the first team of a club in a
//   season is the same team as that club's team of the season before (as step 2.130's
//   carried teams are); a second team of one club in one season starts its own, listed.
// - People are linked across seasons by the source's own person id, never by name (S-145).
//   Each person who appears in more than one season, and every two different people who
//   share a name, are listed for the founder to confirm.
// - A captain becomes the team's captain only when the name matches a player on that
//   team; otherwise it is listed.
// - Every decided game is recorded: a forfeit as a forfeit, a scored game as a box score
//   entered afterwards (step 2.64), with its did-not-play marks. A statistic column is
//   mapped by its slug to the platform's key; one with no key, or one the league's seasons
//   do not show, is listed (T-606), never dropped silently.
import {
  planSiteTexts,
  type SiteTextGroup,
  type SiteTextPlan,
  type SiteTextUnusable,
} from './plan-site-texts.ts';
import { sponsorTierWords } from './source-transfer-words.ts';
import type {
  SourceData,
  SourceGame,
  SourcePlayer,
  SourceSeason,
  SourceTeam,
} from './source-export-types.ts';
import { readOldSitePlays, type OldSitePlay } from './old-site-plays.ts';
import {
  sponsorNameMax,
  sponsorTierMax,
  sponsorsPerSeasonMax,
  startingSeasonAwards,
} from '../content/index.ts';
import { sourceNameKey } from './read-source-export.ts';

/** The source's statistic slugs and the platform's keys for them; minutes are seconds played. */
export const sourceStatisticKeys: Readonly<Record<string, string>> = {
  points: 'points',
  '3s_made': 'fg3',
  '2s_made': 'fg2',
  '1s_made': 'fg1',
  fouls: 'fouls',
};
export const sourceMinutesSlug = 'minutes';

export type PlannedSeason = {
  readonly sourceId: string;
  readonly slug: string;
  readonly name: string;
  /**
   * The source's current season. The run opens each season it brings over that is still
   * hidden: this one running and current, every other one finished (S-226). The admin can
   * change either in Season settings.
   */
  readonly current: boolean;
  /**
   * The weeks the old site marks playoffs (step 2.302 part b), smallest first: the run marks
   * each such week's round "Playoffs", so its games are the season's playoff stage.
   */
  readonly playoffWeeks: readonly number[];
};

export type PlannedDivision = { readonly seasonSourceId: string; readonly name: string };

export type PlannedTeam = {
  readonly sourceId: string;
  readonly seasonSourceId: string;
  readonly name: string;
  readonly shortName: string;
  /** Its division's name, or null. */
  readonly division: string | null;
  /** The team of an earlier season it continues (the same club), or null. */
  readonly sameTeamAs: string | null;
};

export type PlannedPerson = {
  readonly sourceId: string;
  readonly firstName: string;
  readonly lastName: string;
};

export type PlannedRosterPlace = {
  readonly teamSourceId: string;
  readonly personSourceId: string;
  /** The registration's number as the platform writes it, or null. */
  readonly jerseyNumber: string | null;
  readonly role: 'player' | 'captain';
  /**
   * A person the source registered in the season on no team, with lines for this team: they
   * come over as a walk-up of the first game they played for it (S-217, as step 2.71 keeps a
   * player added at the scorer's table), so their lines and season totals count.
   */
  readonly addedAtGameSourceId?: string;
};

export type PlannedLine = {
  readonly teamSourceId: string;
  readonly personSourceId: string;
  readonly played: boolean;
  readonly secondsPlayed: number | null;
  readonly stats: Readonly<Record<string, number>>;
};

export type PlannedResult =
  | {
      readonly kind: 'box-score';
      readonly home: number;
      readonly away: number;
      readonly lines: readonly PlannedLine[];
      /**
       * Present for a game the old site scored and then ruled a forfeit, brought as played
       * because the owner counts the old site's numbers (S-300, the default): the team ruled
       * against. Its result is set to the ruling by a standings adjustment.
       */
      readonly ruledForfeit?: { readonly forfeitingTeamSourceId: string };
    }
  | {
      readonly kind: 'forfeit';
      readonly forfeitingTeamSourceId: string;
      /**
       * Present for a game the old site scored and then ruled a forfeit (S-218): its score,
       * kept on the game as a note, and how many statistic values it held (not carried:
       * the platform keeps no lines for a forfeit, T-806).
       */
      readonly oldScore?: { readonly home: number; readonly away: number; readonly lines: number };
    }
  | { readonly kind: 'not-played' };

export type PlannedGame = {
  readonly sourceId: string;
  readonly seasonSourceId: string;
  readonly homeTeamSourceId: string;
  readonly awayTeamSourceId: string;
  /** The day in the league's time zone, yyyy-mm-dd. */
  readonly date: string;
  /** The local start, hh:mm. */
  readonly time: string;
  /** How the report names it: its week and its two teams, as the export names them. */
  readonly label: string;
  /** The source's week: the game's round is that week's (step 2.273, sourceRoundLabel). */
  readonly week: number;
  /** Its place in its week on the old site (1, 2, 3): the bracket's games are told by it. */
  readonly gameIndex: number;
  readonly result: PlannedResult;
  /**
   * Present, and true, for a played, scored game the source gave no day (S-216): its day was
   * worked out, and the game is marked "day not recorded" for its page and the admin.
   */
  readonly dayNotRecorded?: true;
};

/** Something the transfer could not place, as the report says it in plain words. */
/**
 * An award the league gives, made from the source's awards columns (step 2.282, T-921):
 * one per column, the three "player of the match" columns one award with up to three
 * winners. Named in fixed words the admin renames.
 */
export type PlannedAwardType = {
  /** `akhlaq`, `motm`, `champ`, `mvp`, `scoring`, `playoffs_mvp` or `dpoy`. */
  readonly key: string;
  readonly name: string;
  readonly sortOrder: number;
  /** Per round (a week's award) or per season (step 2.305: the season's own awards). */
  readonly cadence: 'round' | 'season';
};

/** One filled name of a week's awards: a person, a team, or the name kept as a note. */
export type PlannedAward = {
  readonly seasonSourceId: string;
  /** The source week it was typed in, or null for a season's own site-text award (2.305). */
  readonly week: number | null;
  /** The source column (`motm2`), which the award's id is worked out from. */
  readonly field: string;
  readonly typeKey: string;
  readonly sortOrder: number;
  readonly personSourceId: string | null;
  readonly teamSourceId: string | null;
  /** The name as typed, kept when it matched no one person or team of the season. */
  readonly note: string | null;
};

/**
 * A sponsor of a season (step 2.283, T-935): its tier in the old site's words (its label),
 * on the division its `conference_…` type names when the season has one of that name.
 */
export type PlannedSponsor = {
  readonly sourceId: string;
  readonly seasonSourceId: string;
  /** The season's conference (a division here) it sponsors, by its name, or null. */
  readonly divisionName: string | null;
  readonly tier: string;
  readonly name: string;
  readonly sortOrder: number;
};

/**
 * A game's plays from the old site (step 2.284, T-936): its log read in the old site's own
 * shape (readOldSitePlays), each player named by the source person's id (null: matched to no
 * one), never by the log's names. The transfer turns those into the platform's person ids.
 */
export type PlannedPlayLog = {
  readonly gameSourceId: string;
  readonly seasonSourceId: string;
  readonly label: string;
  readonly plays: readonly OldSitePlay[];
};

/** The longest note an award keeps (the table's `awards_note_length`). */
export const awardNoteMax = 120;

/** A kept name cut to `awardNoteMax` UTF-16 units, never through a character's middle. */
export function cutKeptName(name: string): string {
  return cutText(name, awardNoteMax);
}

/** Text cut to `max` UTF-16 units, never through a character's middle (step 2.283 fix 1). */
export function cutText(text: string, max: number): string {
  if (text.length <= max) return text;
  let cut = text.slice(0, max);
  const last = cut.charCodeAt(cut.length - 1);
  if (last >= 0xd800 && last <= 0xdbff) cut = cut.slice(0, -1);
  return cut.trimEnd();
}

/**
 * The source's award columns: the award each belongs to and its place in it. The weekly row's
 * `champ`, `mvp` and `scoring` and the site text's `playoffs_mvp` and `dpoy` are the season's
 * own awards (step 2.305), the five every league starts with (startingSeasonAwards), so a
 * transfer into a league lands on those five, by the same ids.
 */
export const sourceAwardTypes: readonly (PlannedAwardType & {
  readonly fields: readonly string[];
})[] = [
  { key: 'akhlaq', name: 'Akhlaq', sortOrder: 0, cadence: 'round', fields: ['akhlaq'] },
  {
    key: 'motm',
    name: 'Player of the match',
    sortOrder: 1,
    cadence: 'round',
    fields: ['motm1', 'motm2', 'motm3'],
  },
  ...startingSeasonAwards.map((type) => ({
    key: type.key,
    name: type.name,
    sortOrder: type.sortOrder,
    cadence: 'season' as const,
    fields: [type.key],
  })),
];

export type NotPlaced =
  | { readonly kind: 'registration-on-no-team'; readonly season: string; readonly name: string }
  | { readonly kind: 'name-not-split'; readonly season: string; readonly name: string }
  | { readonly kind: 'captain-not-on-team'; readonly team: string; readonly captain: string }
  | { readonly kind: 'second-team-of-club'; readonly season: string; readonly team: string }
  | { readonly kind: 'number-not-kept'; readonly name: string; readonly number: string }
  | { readonly kind: 'statistic-unknown'; readonly column: string; readonly values: number }
  | { readonly kind: 'statistic-not-shown'; readonly column: string; readonly key: string }
  | {
      readonly kind: 'value-not-kept';
      readonly season: string;
      readonly game: string;
      readonly column: string;
      readonly value: number;
    }
  | { readonly kind: 'game-without-day'; readonly season: string; readonly game: string }
  | {
      readonly kind: 'line-not-on-team';
      readonly season: string;
      readonly game: string;
      readonly name: string;
    }
  | {
      readonly kind: 'did-not-play-with-stats';
      readonly season: string;
      readonly game: string;
      readonly name: string;
    }
  | {
      /** A did-not-play mark of a player on neither team of the game, or of no player. */
      readonly kind: 'did-not-play-not-placed';
      readonly season: string;
      readonly game: string;
      readonly name: string | null;
    }
  | {
      readonly kind: 'forfeit-lines-left-out';
      readonly season: string;
      readonly game: string;
      readonly lines: number;
    }
  | { readonly kind: 'season-totals-left-out'; readonly values: number }
  | { readonly kind: 'waiting'; readonly table: string; readonly rows: number }
  | {
      readonly kind: 'award-name-kept';
      readonly season: string;
      readonly week: number | null;
      readonly award: string;
      readonly name: string;
    }
  | { readonly kind: 'sponsor-logo-not-brought'; readonly season: string; readonly name: string }
  | {
      readonly kind: 'sponsor-division-not-found';
      readonly season: string;
      readonly name: string;
      readonly division: string;
    }
  | { readonly kind: 'sponsor-without-name'; readonly season: string }
  | {
      readonly kind: 'sponsor-division-ambiguous';
      readonly season: string;
      readonly name: string;
      readonly division: string;
    }
  | {
      readonly kind: 'sponsor-name-cut';
      readonly season: string;
      readonly name: string;
      readonly limit: number;
    }
  | { readonly kind: 'sponsors-over-limit'; readonly season: string; readonly left: number }
  | { readonly kind: 'sponsors-of-unknown-season'; readonly rows: number }
  | {
      readonly kind: 'plays-unreadable';
      readonly season: string;
      readonly game: string;
      /** The first places (at most 20) in the game's log, counting from 1, of the plays left out. */
      readonly places: readonly number[];
      /** How many plays were left out, listed or not. */
      readonly count: number;
    }
  | {
      readonly kind: 'plays-over-limit';
      readonly season: string;
      readonly game: string;
      /** Readable plays past the most a game keeps, left out. */
      readonly left: number;
    }
  | { readonly kind: 'play-log-unreadable'; readonly season: string; readonly game: string }
  | {
      readonly kind: 'play-players-not-matched';
      readonly season: string;
      readonly game: string;
      readonly players: number;
    }
  | { readonly kind: 'play-logs-of-unknown-game'; readonly rows: number }
  | { readonly kind: 'play-logs-of-a-game-again'; readonly rows: number }
  | {
      readonly kind: 'site-text-left';
      readonly group: SiteTextGroup;
      readonly key: string;
      readonly seasons: number;
    }
  | {
      readonly kind: 'site-text-unusable';
      readonly key: string;
      readonly season: string | null;
      readonly why: SiteTextUnusable['why'];
    }
  | {
      readonly kind: 'award-name-cut';
      readonly season: string;
      readonly week: number | null;
      readonly award: string;
      readonly limit: number;
    };

/** A person whose seasons the founder confirms, with the name each season gave. */
export type AcrossSeasons = {
  readonly personSourceId: string;
  readonly names: readonly { readonly season: string; readonly name: string }[];
};

/** Different people of the source with the same name. */
export type SameName = { readonly name: string; readonly personSourceIds: readonly string[] };

export type SourceTransferPlan = {
  readonly seasons: readonly PlannedSeason[];
  readonly divisions: readonly PlannedDivision[];
  readonly teams: readonly PlannedTeam[];
  readonly people: readonly PlannedPerson[];
  readonly rosters: readonly PlannedRosterPlace[];
  readonly games: readonly PlannedGame[];
  readonly awardTypes: readonly PlannedAwardType[];
  readonly awards: readonly PlannedAward[];
  readonly sponsors: readonly PlannedSponsor[];
  readonly playLogs: readonly PlannedPlayLog[];
  /** The old site's text (step 2.286): what fills the league's own words, what is left. */
  readonly siteTexts: SiteTextPlan;
  readonly notPlaced: readonly NotPlaced[];
  readonly acrossSeasons: readonly AcrossSeasons[];
  readonly sameName: readonly SameName[];
};

export type SourceTransferOptions = {
  /** The league's time zone: a game's day and time are its local ones. */
  readonly timeZone: string;
  /** The statistic keys the league's seasons show (statisticsKept), in order. */
  readonly statisticsShown: readonly string[];
  /** The export's optional tables the transfer does not bring (the reader's `waiting`). */
  readonly waiting?: readonly { readonly table: string; readonly rows: number }[];
  /**
   * How a game the old site scored and then ruled a forfeit counts (S-300): `as-old-site`
   * (the default) brings it as played, its numbers counting and its result set to the
   * ruling; `not-counted` brings it as the forfeit with its old score kept as a note (S-218).
   */
  readonly forfeitNumbers?: ForfeitNumbers;
};

export type ForfeitNumbers = 'as-old-site' | 'not-counted';
export const forfeitNumbersChoices: readonly ForfeitNumbers[] = ['as-old-site', 'not-counted'];

/** Lower-case letters and digits in groups joined by single hyphens, at most 60. */
export function shortNameOf(text: string): string {
  const slug = text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '');
  return slug === '' ? 'team' : slug;
}

/** First and last name: the last word is the last name. One word cannot be split (S-146). */
export function splitName(name: string): { firstName: string; lastName: string } | null {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length < 2) return null;
  const lastName = words[words.length - 1] ?? '';
  const firstName = words.slice(0, -1).join(' ');
  if (firstName.length > 100 || lastName.length > 100) return null;
  return { firstName, lastName };
}

/** A number the platform takes (0, 00, 1 to 99), or null. */
function jerseyOf(number: number | null): string | null {
  if (number === null) return null;
  return Number.isInteger(number) && number >= 0 && number <= 99 ? String(number) : null;
}

/** The local day and time of an instant in a time zone. */
export function localDayAndTime(
  at: string,
  timeZone: string,
): { date: string; time: string } | null {
  const ms = Date.parse(at);
  if (Number.isNaN(ms)) return null;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(ms));
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return {
    date: `${part('year')}-${part('month')}-${part('day')}`,
    time: `${part('hour')}:${part('minute')}`,
  };
}

/** A yyyy-mm-dd day moved on by a number of days. */
function addDays(date: string, days: number): string {
  const ms = Date.parse(`${date}T12:00:00Z`) + days * 86_400_000;
  return new Date(ms).toISOString().slice(0, 10);
}

const byOrder = <T extends { readonly sortOrder: number; readonly id: string }>(a: T, b: T) =>
  a.sortOrder - b.sortOrder || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** How the reports name a game: its week and its two teams, as the export names them. */
export const sourceGameLabel = (
  teamNameOf: ReadonlyMap<string, string>,
  game: Pick<SourceGame, 'week' | 'homeTeamId' | 'awayTeamId'>,
) =>
  `week ${game.week}, ${teamNameOf.get(game.homeTeamId) ?? game.homeTeamId} v ${teamNameOf.get(game.awayTeamId) ?? game.awayTeamId}`;

export function planSourceTransfer(
  data: SourceData,
  options: SourceTransferOptions,
): SourceTransferPlan {
  const notPlaced: NotPlaced[] = [];
  const seasonLabel = new Map(data.seasons.map((s) => [s.id, s.label]));
  const labelOf = (seasonId: string) => seasonLabel.get(seasonId) ?? seasonId;
  const teamNameOf = new Map(data.teams.map((t) => [t.id, t.name]));
  const gameLabel = (game: SourceGame) => sourceGameLabel(teamNameOf, game);

  // Seasons, in the export's order; the one marked current (the last, if several) is current.
  const currentId =
    [...data.seasons].reverse().find((s) => s.isCurrent)?.id ?? data.seasons.at(-1)?.id;
  const seasons: PlannedSeason[] = data.seasons.map((s: SourceSeason) => ({
    sourceId: s.id,
    slug: shortNameOf(s.slug),
    name: s.label.trim().slice(0, 120) || s.slug,
    current: s.id === currentId,
    playoffWeeks: s.playoffWeeks,
  }));
  const seasonIndex = new Map(data.seasons.map((s, i) => [s.id, i]));

  const divisions: PlannedDivision[] = data.conferences.map((c) => ({
    seasonSourceId: c.seasonId,
    name: c.name,
  }));

  // Teams, each season in turn: the first team of a club continues its club's last team.
  const teams: PlannedTeam[] = [];
  const lastOfClub = new Map<string, string>();
  for (const season of data.seasons) {
    const ofSeason = data.teams.filter((t) => t.seasonId === season.id).sort(byOrder);
    const clubsThisSeason = new Map<string, string>();
    const shortNames = new Set<string>();
    for (const team of ofSeason) {
      let shortName = shortNameOf(team.name);
      for (let n = 2; shortNames.has(shortName); n += 1) {
        shortName = `${shortNameOf(team.name).slice(0, 55)}-${n}`;
      }
      shortNames.add(shortName);
      let sameTeamAs: string | null = null;
      if (clubsThisSeason.has(team.clubId)) {
        notPlaced.push({ kind: 'second-team-of-club', season: season.label, team: team.name });
      } else {
        clubsThisSeason.set(team.clubId, team.id);
        sameTeamAs = lastOfClub.get(team.clubId) ?? null;
      }
      teams.push({
        sourceId: team.id,
        seasonSourceId: season.id,
        name: team.name,
        shortName,
        division: team.conference,
        sameTeamAs,
      });
    }
    for (const [club, teamId] of clubsThisSeason) lastOfClub.set(club, teamId);
  }
  const teamOf = new Map<string, SourceTeam>(data.teams.map((t) => [t.id, t]));

  // Registrations, people and their names.
  const playerOf = new Map<string, SourcePlayer>(data.players.map((p) => [p.id, p]));
  const registrationsOf = new Map<string, SourcePlayer[]>();
  for (const player of [...data.players].sort(
    (a, b) => (seasonIndex.get(a.seasonId) ?? 0) - (seasonIndex.get(b.seasonId) ?? 0),
  )) {
    registrationsOf.set(player.personId, [...(registrationsOf.get(player.personId) ?? []), player]);
  }
  const placesOf = new Map<string, string[]>();
  for (const place of data.rosters) {
    placesOf.set(place.playerId, [...(placesOf.get(place.playerId) ?? []), place.teamId]);
  }

  // A registration on no team that has lines for a team of its season (S-217): each such
  // team, with the first game BY DAY of that team's own games the person has lines in (a
  // game with no day by its week's earliest day, else after every dated game, by week;
  // the export's order last).
  const gameOrder = new Map(data.games.map((g, i) => [g.id, i]));
  const gameById = new Map(data.games.map((g) => [g.id, g]));
  const weekStart = new Map<string, number>();
  for (const g of data.games) {
    if (g.scheduledAt === null) continue;
    const at = Date.parse(g.scheduledAt);
    const k = `${g.seasonId}/${g.week}`;
    const earliest = weekStart.get(k);
    if (earliest === undefined || at < earliest) weekStart.set(k, at);
  }
  const dayOf = (g: SourceGame | undefined): number =>
    g === undefined
      ? Infinity
      : g.scheduledAt !== null
        ? Date.parse(g.scheduledAt)
        : (weekStart.get(`${g.seasonId}/${g.week}`) ?? Number.MAX_SAFE_INTEGER + g.week);
  const guestOf = new Map<string, Map<string, string>>();
  for (const stat of [...data.gameStats].sort(
    (a, b) =>
      dayOf(gameById.get(a.gameId)) - dayOf(gameById.get(b.gameId)) ||
      (gameOrder.get(a.gameId) ?? 0) - (gameOrder.get(b.gameId) ?? 0),
  )) {
    const player = playerOf.get(stat.playerId);
    if (player === undefined || (placesOf.get(player.id) ?? []).length > 0) continue;
    const game = gameById.get(stat.gameId);
    if (game?.seasonId !== player.seasonId) continue;
    if (game.homeTeamId !== stat.teamId && game.awayTeamId !== stat.teamId) continue;
    if (teamOf.get(stat.teamId)?.seasonId !== player.seasonId) continue;
    const teams = guestOf.get(player.id) ?? new Map<string, string>();
    if (!teams.has(stat.teamId)) teams.set(stat.teamId, stat.gameId);
    guestOf.set(player.id, teams);
  }

  const people: PlannedPerson[] = [];
  const named = new Set<string>();
  const acrossSeasons: AcrossSeasons[] = [];
  for (const [personId, registrations] of registrationsOf) {
    const onTeams = registrations.filter(
      (r) => (placesOf.get(r.id) ?? []).length > 0 || guestOf.has(r.id),
    );
    for (const r of registrations) {
      if ((placesOf.get(r.id) ?? []).length === 0 && !guestOf.has(r.id)) {
        notPlaced.push({
          kind: 'registration-on-no-team',
          season: labelOf(r.seasonId),
          name: r.name,
        });
      }
    }
    const latest = onTeams.at(-1);
    if (latest === undefined) continue;
    const split = splitName(latest.name);
    if (split === null) {
      notPlaced.push({
        kind: 'name-not-split',
        season: labelOf(latest.seasonId),
        name: latest.name,
      });
      continue;
    }
    named.add(personId);
    people.push({ sourceId: personId, ...split });
    const seasonsOf = new Set(registrations.map((r) => r.seasonId));
    if (seasonsOf.size > 1) {
      acrossSeasons.push({
        personSourceId: personId,
        names: registrations.map((r) => ({ season: labelOf(r.seasonId), name: r.name })),
      });
    }
  }

  // Two different people with the same name anywhere in the export.
  const peopleByName = new Map<string, { name: string; ids: Set<string> }>();
  for (const player of data.players) {
    const key = sourceNameKey(player.name);
    const entry = peopleByName.get(key) ?? { name: player.name.trim(), ids: new Set<string>() };
    entry.ids.add(player.personId);
    peopleByName.set(key, entry);
  }
  const sameName: SameName[] = [...peopleByName.values()]
    .filter((entry) => entry.ids.size > 1)
    .map((entry) => ({ name: entry.name, personSourceIds: [...entry.ids].sort() }));

  // Roster places; a captain is matched by name to a player of that team only.
  const rosters: PlannedRosterPlace[] = [];
  const onTeam = new Set<string>();
  for (const team of teams) {
    const source = teamOf.get(team.sourceId);
    const places = data.rosters
      .filter((p) => p.teamId === team.sourceId)
      .sort((a, b) => a.sortOrder - b.sortOrder);
    const captainKey =
      source?.captain != null && source.captain.trim() !== ''
        ? sourceNameKey(source.captain)
        : null;
    let captainFound = false;
    for (const place of places) {
      const player = playerOf.get(place.playerId);
      if (player === undefined || !named.has(player.personId)) continue;
      const key = `${team.sourceId}/${player.personId}`;
      if (onTeam.has(key)) continue;
      onTeam.add(key);
      const isCaptain = captainKey !== null && sourceNameKey(player.name) === captainKey;
      captainFound ||= isCaptain;
      const jerseyNumber = jerseyOf(player.jerseyNumber);
      if (player.jerseyNumber !== null && jerseyNumber === null) {
        notPlaced.push({
          kind: 'number-not-kept',
          name: player.name,
          number: String(player.jerseyNumber),
        });
      }
      rosters.push({
        teamSourceId: team.sourceId,
        personSourceId: player.personId,
        jerseyNumber,
        role: isCaptain ? 'captain' : 'player',
      });
    }
    // Walk-ups: registered on no team, with lines for this one (S-217).
    for (const [registrationId, teams] of guestOf) {
      const player = playerOf.get(registrationId);
      const firstGame = teams.get(team.sourceId);
      if (player === undefined || firstGame === undefined || !named.has(player.personId)) continue;
      const key = `${team.sourceId}/${player.personId}`;
      if (onTeam.has(key)) continue;
      onTeam.add(key);
      const jerseyNumber = jerseyOf(player.jerseyNumber);
      if (player.jerseyNumber !== null && jerseyNumber === null) {
        notPlaced.push({
          kind: 'number-not-kept',
          name: player.name,
          number: String(player.jerseyNumber),
        });
      }
      rosters.push({
        teamSourceId: team.sourceId,
        personSourceId: player.personId,
        jerseyNumber,
        role: 'player',
        addedAtGameSourceId: firstGame,
      });
    }
    if (source?.captain != null && source.captain.trim() !== '' && !captainFound) {
      notPlaced.push({ kind: 'captain-not-on-team', team: team.name, captain: source.captain });
    }
  }

  // Statistic columns: a key for each slug, listed when there is none or it is not shown.
  const columnOf = new Map(data.statDefinitions.map((d) => [d.id, d]));
  const unknownCount = new Map<string, number>();
  for (const definition of data.statDefinitions) {
    const key = sourceStatisticKeys[definition.slug];
    if (key !== undefined && !options.statisticsShown.includes(key)) {
      notPlaced.push({ kind: 'statistic-not-shown', column: definition.name, key });
    }
  }

  // Games.
  const games: PlannedGame[] = [];
  // A game with no time takes the day and time of its week's first game (T-607).
  const firstOfWeek = new Map<string, { date: string; time: string }>();
  const located = new Map<string, { date: string; time: string } | null>();
  for (const game of data.games) {
    const at =
      game.scheduledAt === null ? null : localDayAndTime(game.scheduledAt, options.timeZone);
    located.set(game.id, at);
    const weekKey = `${game.seasonId}/${game.week}`;
    const first = firstOfWeek.get(weekKey);
    if (
      at !== null &&
      (first === undefined || `${first.date}T${first.time}` > `${at.date}T${at.time}`)
    ) {
      firstOfWeek.set(weekKey, at);
    }
  }
  const didNotPlay = new Set(data.didNotPlay.map((d) => `${d.gameId}/${d.playerId}`));
  // A decided game with no day (S-216): played and scored, or a final forfeit (M3 of the
  // 2.259 review): the same week's day (above), else the nearest earlier week's day plus
  // seven days a week, else the season's last day.
  const scoredWithoutDay = (game: SourceGame) =>
    game.scheduledAt === null && game.final && (game.score !== null || game.forfeitTeamId !== null);
  const dayWorkedOut = (game: SourceGame): { date: string; time: string } | undefined => {
    for (let week = game.week - 1; week >= 0; week -= 1) {
      const earlier = firstOfWeek.get(`${game.seasonId}/${week}`);
      if (earlier === undefined) continue;
      return { date: addDays(earlier.date, 7 * (game.week - week)), time: earlier.time };
    }
    let last: { date: string; time: string } | undefined;
    for (const other of data.games) {
      if (other.seasonId !== game.seasonId) continue;
      const at = located.get(other.id);
      if (
        at != null &&
        (last === undefined || `${at.date}T${at.time}` > `${last.date}T${last.time}`)
      ) {
        last = at;
      }
    }
    return last;
  };
  for (const game of data.games) {
    const sameWeek = located.get(game.id) ?? firstOfWeek.get(`${game.seasonId}/${game.week}`);
    const worked =
      sameWeek === undefined && scoredWithoutDay(game) ? dayWorkedOut(game) : undefined;
    const at = sameWeek ?? worked;
    if (at === undefined) {
      notPlaced.push({
        kind: 'game-without-day',
        season: labelOf(game.seasonId),
        game: gameLabel(game),
      });
      continue;
    }
    games.push({
      sourceId: game.id,
      seasonSourceId: game.seasonId,
      homeTeamSourceId: game.homeTeamId,
      awayTeamSourceId: game.awayTeamId,
      date: at.date,
      time: at.time,
      label: gameLabel(game),
      week: game.week,
      gameIndex: game.gameIndex,
      result: resultOf(game),
      ...(scoredWithoutDay(game) ? { dayNotRecorded: true as const } : {}),
    });
  }

  function resultOf(game: SourceGame): PlannedResult {
    const stats = data.gameStats.filter((s) => s.gameId === game.id);
    let ruledAgainst: string | undefined;
    if (game.forfeitTeamId !== null) {
      const forfeit = { kind: 'forfeit', forfeitingTeamSourceId: game.forfeitTeamId } as const;
      // Played, then ruled a forfeit (S-218): the forfeit comes over, its score is kept as a
      // note and its lines are not carried. 0 to 0 with no lines is how the source leaves a
      // forfeit's score empty: nothing to keep.
      const score = game.score;
      if (score !== null && (score.home > 0 || score.away > 0 || stats.length > 0)) {
        // The owner's choice (S-300): as the old site counted (the default), the game comes
        // over as played with its box score; else as the forfeit, its numbers not counted.
        if ((options.forfeitNumbers ?? 'as-old-site') === 'not-counted') {
          return {
            ...forfeit,
            oldScore: { home: score.home, away: score.away, lines: stats.length },
          };
        }
        ruledAgainst = game.forfeitTeamId;
      } else if (stats.length > 0) {
        notPlaced.push({
          kind: 'forfeit-lines-left-out',
          season: labelOf(game.seasonId),
          game: gameLabel(game),
          lines: stats.length,
        });
      }
      if (ruledAgainst === undefined) return forfeit;
    }
    const score = game.score;
    if (score === null || (ruledAgainst === undefined && !game.final)) {
      return { kind: 'not-played' };
    }
    const lines = new Map<string, { line: PlannedLine; stats: Record<string, number> }>();
    const lineFor = (playerId: string, teamId: string) => {
      const player = playerOf.get(playerId);
      if (player === undefined || !named.has(player.personId)) return undefined;
      if (!onTeam.has(`${teamId}/${player.personId}`)) {
        notPlaced.push({
          kind: 'line-not-on-team',
          season: labelOf(game.seasonId),
          game: gameLabel(game),
          name: player.name,
        });
        return undefined;
      }
      const key = `${teamId}/${player.personId}`;
      let entry = lines.get(key);
      if (entry === undefined) {
        const own: Record<string, number> = {};
        entry = {
          stats: own,
          line: {
            teamSourceId: teamId,
            personSourceId: player.personId,
            played: true,
            secondsPlayed: null,
            stats: own,
          },
        };
        lines.set(key, entry);
      }
      return entry;
    };
    for (const stat of stats) {
      const column = columnOf.get(stat.statDefinitionId);
      if (column === undefined) continue;
      const isMinutes = column.slug === sourceMinutesSlug;
      const key = sourceStatisticKeys[column.slug];
      if (!isMinutes && key === undefined) {
        unknownCount.set(column.name, (unknownCount.get(column.name) ?? 0) + 1);
        continue;
      }
      const value = isMinutes ? Math.round(stat.value * 60) : stat.value;
      const limit = isMinutes ? 86_400 : 999;
      if (!Number.isInteger(value) || value < 0 || value > limit) {
        notPlaced.push({
          kind: 'value-not-kept',
          season: labelOf(game.seasonId),
          game: gameLabel(game),
          column: column.name,
          value: stat.value,
        });
        continue;
      }
      const entry = lineFor(stat.playerId, stat.teamId);
      if (entry === undefined) continue;
      if (isMinutes) entry.line = { ...entry.line, secondsPlayed: value };
      else if (key !== undefined) entry.stats[key] = value;
    }
    // Did-not-play marks: a line with no stats; a mark beside stats is listed, stats kept.
    for (const mark of data.didNotPlay.filter((d) => d.gameId === game.id)) {
      const player = playerOf.get(mark.playerId);
      const team =
        player === undefined
          ? undefined
          : [game.homeTeamId, game.awayTeamId].find((t) => onTeam.has(`${t}/${player.personId}`));
      // A mark that cannot be placed is named, never dropped (review M3 of lane 2.286).
      if (player === undefined || team === undefined) {
        notPlaced.push({
          kind: 'did-not-play-not-placed',
          season: labelOf(game.seasonId),
          game: gameLabel(game),
          name: player?.name ?? null,
        });
        continue;
      }
      if (lines.has(`${team}/${player.personId}`)) {
        notPlaced.push({
          kind: 'did-not-play-with-stats',
          season: labelOf(game.seasonId),
          game: gameLabel(game),
          name: player.name,
        });
        continue;
      }
      if (!named.has(player.personId) || !didNotPlay.has(`${game.id}/${mark.playerId}`)) continue;
      lines.set(`${team}/${player.personId}`, {
        stats: {},
        line: {
          teamSourceId: team,
          personSourceId: player.personId,
          played: false,
          secondsPlayed: null,
          stats: {},
        },
      });
    }
    return {
      kind: 'box-score',
      home: score.home,
      away: score.away,
      lines: [...lines.values()].map((entry) => entry.line),
      ...(ruledAgainst === undefined
        ? {}
        : { ruledForfeit: { forfeitingTeamSourceId: ruledAgainst } }),
    };
  }

  for (const [column, values] of unknownCount) {
    notPlaced.push({ kind: 'statistic-unknown', column, values });
  }
  if (data.seasonStats.length > 0) {
    notPlaced.push({ kind: 'season-totals-left-out', values: data.seasonStats.length });
  }
  for (const waiting of options.waiting ?? []) {
    notPlaced.push({ kind: 'waiting', table: waiting.table, rows: waiting.rows });
  }

  // Awards (step 2.282): a name is the one person of the season registered under it who
  // comes over, else the one team of the season of that name; otherwise it is kept as the
  // award's note and listed, never dropped.
  const madePeople = new Set(people.map((p) => p.sourceId));
  const awardTypes: PlannedAwardType[] = [];
  const awards: PlannedAward[] = [];
  const seasonNameOf = new Map(seasons.map((s) => [s.sourceId, s.name]));
  for (const type of sourceAwardTypes) {
    const given = data.awards.filter((a) => type.fields.includes(a.field));
    if (given.length === 0) continue;
    awardTypes.push({
      key: type.key,
      name: type.name,
      sortOrder: type.sortOrder,
      cadence: type.cadence,
    });
    for (const a of given) {
      const key = sourceNameKey(a.name);
      const personIds = [
        ...new Set(
          data.players
            .filter((p) => p.seasonId === a.seasonId && sourceNameKey(p.name) === key)
            .map((p) => p.personId),
        ),
      ];
      const teamIds = data.teams
        .filter((t) => t.seasonId === a.seasonId && sourceNameKey(t.name) === key)
        .map((t) => t.id);
      const personSourceId =
        personIds.length === 1 && madePeople.has(personIds[0] ?? '')
          ? (personIds[0] ?? null)
          : null;
      const teamSourceId =
        personSourceId === null && teamIds.length === 1 ? (teamIds[0] ?? null) : null;
      const typed = personSourceId === null && teamSourceId === null ? a.name.trim() : null;
      // A kept name longer than an award's note takes is cut, and the report says so: one
      // long name never costs the season its awards (fix 1, M4).
      const note = typed === null ? null : cutKeptName(typed);
      if (typed !== null && note !== typed) {
        notPlaced.push({
          kind: 'award-name-cut',
          season: seasonNameOf.get(a.seasonId) ?? a.seasonId,
          week: a.week,
          award: type.name,
          limit: awardNoteMax,
        });
      }
      if (note !== null) {
        notPlaced.push({
          kind: 'award-name-kept',
          season: seasonNameOf.get(a.seasonId) ?? a.seasonId,
          week: a.week,
          award: type.name,
          name: note,
        });
      }
      awards.push({
        seasonSourceId: a.seasonId,
        week: a.week,
        field: a.field,
        typeKey: type.key,
        sortOrder: type.fields.indexOf(a.field),
        personSourceId,
        teamSourceId,
        note,
      });
    }
  }

  // Sponsors (step 2.283, T-935): in the old site's order; a `conference_…` one on the
  // season's division of that name (matched as divisions are, by name), else the season's
  // own and listed. Its label is its tier's words. An old logo address is never fetched
  // (no outside call during a transfer): each sponsor with one is listed.
  // A season keeps at most `sponsorsPerSeasonMax`: the first of the old site's order come,
  // the rest are counted and listed (one line a season), never the whole season lost. A
  // sponsor of a season the export does not hold is counted and listed, not dropped unsaid.
  // Two divisions of the season that carry the wanted name are not guessed between.
  const sponsors: PlannedSponsor[] = [];
  const sponsorsOfSeason = new Map<string, number>();
  const sponsorsLeftOver = new Map<string, number>();
  let sponsorsOfUnknownSeason = 0;
  for (const sponsor of data.sponsors) {
    const seasonName = seasonNameOf.get(sponsor.seasonId);
    if (seasonName === undefined) {
      sponsorsOfUnknownSeason += 1;
      continue;
    }
    const season = seasonName;
    const typed = sponsor.name.trim();
    const name = cutText(typed, sponsorNameMax).trim();
    if (name === '') {
      notPlaced.push({ kind: 'sponsor-without-name', season });
      continue;
    }
    const placed = sponsorsOfSeason.get(sponsor.seasonId) ?? 0;
    if (placed >= sponsorsPerSeasonMax) {
      sponsorsLeftOver.set(sponsor.seasonId, (sponsorsLeftOver.get(sponsor.seasonId) ?? 0) + 1);
      continue;
    }
    if (name !== typed) {
      notPlaced.push({ kind: 'sponsor-name-cut', season, name, limit: sponsorNameMax });
    }
    const type = sponsor.type.trim().toLowerCase();
    const wanted = type.startsWith('conference_')
      ? type.slice('conference_'.length).replaceAll('_', ' ').trim()
      : null;
    const matches =
      wanted === null
        ? []
        : divisions.filter(
            (d) => d.seasonSourceId === sponsor.seasonId && d.name.trim().toLowerCase() === wanted,
          );
    const division = matches.length === 1 ? (matches[0]?.name ?? null) : null;
    if (wanted !== null && matches.length === 0) {
      notPlaced.push({ kind: 'sponsor-division-not-found', season, name, division: wanted });
    }
    if (wanted !== null && matches.length > 1) {
      notPlaced.push({ kind: 'sponsor-division-ambiguous', season, name, division: wanted });
    }
    const label = cutText((sponsor.label ?? '').trim(), sponsorTierMax).trim();
    const tier =
      label !== ''
        ? label
        : wanted !== null
          ? sponsorTierWords.division
          : type === 'title'
            ? sponsorTierWords.title
            : cutText(type.replaceAll('_', ' '), sponsorTierMax).trim() || sponsorTierWords.title;
    if ((sponsor.logoUrl ?? '').trim() !== '') {
      notPlaced.push({ kind: 'sponsor-logo-not-brought', season, name });
    }
    sponsorsOfSeason.set(sponsor.seasonId, placed + 1);
    sponsors.push({
      sourceId: sponsor.id,
      seasonSourceId: sponsor.seasonId,
      divisionName: division,
      tier,
      name,
      sortOrder: placed,
    });
  }
  for (const [seasonId, left] of sponsorsLeftOver) {
    notPlaced.push({ kind: 'sponsors-over-limit', season: seasonNameOf.get(seasonId) ?? '', left });
  }
  if (sponsorsOfUnknownSeason > 0) {
    notPlaced.push({ kind: 'sponsors-of-unknown-season', rows: sponsorsOfUnknownSeason });
  }

  // Play-by-play (step 2.284, T-936): each log of a game the plan brings, read through the
  // old site's own shape (readOldSitePlays). A player of the log is a source registration
  // (the old site's `players.id`, which its tracker keys every play by); it is named by its
  // person's source id only when it is a registration of the game's season with a roster
  // place on the event's team and that person comes over, any other by no one (S-296): never
  // under the other team's settings or in a season it never played.
  // A log of a game the plan does not bring is counted and listed, not dropped unsaid.
  const registrationOf = new Map(data.players.map((p) => [p.id.toLowerCase(), p] as const));
  const placeOnTeam = new Set(
    data.rosters.map((r) => `${r.teamId.toLowerCase()}/${r.playerId.toLowerCase()}`),
  );
  const peopleBrought = new Map(people.map((p) => [p.sourceId.toLowerCase(), p.sourceId] as const));
  const personOfLogIn =
    (seasonId: string) =>
    (id: string, teamId: string): string | null => {
      const registration = registrationOf.get(id);
      if (registration === undefined || registration.seasonId !== seasonId) return null;
      if (!placeOnTeam.has(`${teamId.toLowerCase()}/${id}`)) return null;
      return peopleBrought.get(registration.personId.toLowerCase()) ?? null;
    };
  const gameOf = new Map(games.map((g) => [g.sourceId, g]));
  const playLogs: PlannedPlayLog[] = [];
  let logsOfUnknownGame = 0;
  let logsOfAGameAgain = 0;
  const logRead = new Set<string>();
  for (const kept of data.playLogs) {
    const game = gameOf.get(kept.gameId);
    if (game === undefined) {
      logsOfUnknownGame += 1;
      continue;
    }
    if (logRead.has(game.sourceId)) {
      logsOfAGameAgain += 1;
      continue;
    }
    logRead.add(game.sourceId);
    const season = seasonNameOf.get(game.seasonSourceId) ?? '';
    const read = readOldSitePlays(
      kept.log,
      { homeTeamId: game.homeTeamSourceId, awayTeamId: game.awayTeamSourceId },
      personOfLogIn(game.seasonSourceId),
    );
    if (!read.ok) {
      notPlaced.push({ kind: 'play-log-unreadable', season, game: game.label });
      continue;
    }
    if (read.unreadableCount > 0) {
      notPlaced.push({
        kind: 'plays-unreadable',
        season,
        game: game.label,
        places: read.unreadable,
        count: read.unreadableCount,
      });
    }
    if (read.overMax > 0) {
      notPlaced.push({ kind: 'plays-over-limit', season, game: game.label, left: read.overMax });
    }
    if (read.unmatched > 0) {
      notPlaced.push({
        kind: 'play-players-not-matched',
        season,
        game: game.label,
        players: read.unmatched,
      });
    }
    if (read.plays.length === 0) continue;
    playLogs.push({
      gameSourceId: game.sourceId,
      seasonSourceId: game.seasonSourceId,
      label: game.label,
      plays: read.plays,
    });
  }
  if (logsOfUnknownGame > 0) {
    notPlaced.push({ kind: 'play-logs-of-unknown-game', rows: logsOfUnknownGame });
  }
  if (logsOfAGameAgain > 0) {
    notPlaced.push({ kind: 'play-logs-of-a-game-again', rows: logsOfAGameAgain });
  }

  // The old site's text (step 2.286): three keys fill the league's own words, the rest
  // are listed once each, grouped by what they were for.
  const siteTexts = planSiteTexts(
    data.siteTexts,
    seasons.map((s) => ({ id: s.sourceId, name: s.name, current: s.current })),
  );
  for (const u of siteTexts.unusable) {
    notPlaced.push({ kind: 'site-text-unusable', key: u.key, season: u.season, why: u.why });
  }
  for (const l of siteTexts.left) {
    notPlaced.push({ kind: 'site-text-left', group: l.group, key: l.key, seasons: l.seasons });
  }

  return {
    seasons,
    divisions,
    teams,
    people,
    rosters,
    games,
    awardTypes,
    awards,
    sponsors,
    playLogs,
    siteTexts,
    notPlaced,
    acrossSeasons,
    sameName,
  };
}

/**
 * The id the transfer gives the game it makes from a source game, worked out from the
 * league and the source's own ids, as a fixtures import names its games (gameIdFor): a
 * second run names the same game and finds it there (T-604). Shaped like a UUID.
 */
export async function sourceGameId(
  leagueId: string,
  seasonSourceId: string,
  gameSourceId: string,
): Promise<string> {
  return nameBasedId(`source-transfer:${leagueId.toLowerCase()}:${seasonSourceId}:${gameSourceId}`);
}

/**
 * The name of the round a source week becomes (step 2.273): the source keeps a season's
 * games by week, so each week is a round of the season, "Week 3". The admin can rename it.
 */
export const sourceRoundLabel = (week: number): string => `Week ${week}`;

/**
 * The old site's bracket (step 2.304 part b, S-303): in the last week it marks playoffs,
 * the week's games 1 and 2 are the semifinals and game 3, when there is one, the final.
 * An earlier marked week stays a week (a play-in). Undefined when that week has no games
 * 1 and 2 (no bracket is laid out).
 */
export function sourceBracket(
  season: Pick<PlannedSeason, 'sourceId' | 'playoffWeeks'>,
  games: readonly PlannedGame[],
):
  | {
      readonly semifinals: readonly [PlannedGame, PlannedGame];
      readonly final: PlannedGame | undefined;
    }
  | undefined {
  const week = season.playoffWeeks.at(-1);
  if (week === undefined) return undefined;
  const game = (index: number) =>
    games.find(
      (g) => g.seasonSourceId === season.sourceId && g.week === week && g.gameIndex === index,
    );
  const [first, second] = [game(1), game(2)];
  if (first === undefined || second === undefined) return undefined;
  return { semifinals: [first, second], final: game(3) };
}

/**
 * The reason a transferred playoff week's decided games keep with their move to the playoff
 * stage (step 2.302 part b, S-7): the old site marked the week so.
 */
export const sourcePlayoffReason = 'The old site marks this week as playoffs.';

/**
 * What the transfer makes besides games, each with an id of its own kind (T-608); a round
 * (step 2.273) by its season's source id and its week.
 */
export type SourceTransferRowKind =
  | 'season'
  | 'division'
  | 'team'
  | 'person'
  | 'roster'
  | 'round'
  | 'award-type'
  | 'award'
  | 'sponsor'
  | 'plays';

/**
 * The id the transfer gives a season, division, team, person or roster place it makes
 * (T-608, replacing T-604's finding by name), worked out from the league and the source
 * row's own id (for a division its season's id and name; for a roster place its team's and
 * person's): a later run finds the row by it, whatever an admin renamed it to, and two
 * people of one name stay two people.
 */
export async function sourceTransferId(
  leagueId: string,
  kind: SourceTransferRowKind,
  sourceKey: string,
): Promise<string> {
  return nameBasedId(`source-transfer:${kind}:${leagueId.toLowerCase()}:${sourceKey}`);
}

async function nameBasedId(name: string): Promise<string> {
  const digest = new Uint8Array(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(name)),
  );
  const hex = Array.from(digest.slice(0, 16), (b) => b.toString(16).padStart(2, '0')).join('');
  const variant = ((parseInt(hex.charAt(16), 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}
