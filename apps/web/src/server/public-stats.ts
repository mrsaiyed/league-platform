// What the public standings and statistics pages need from outside (step 2.43): the
// league's seasons, how it shows names, its minimum-games rule, and the read store the
// core queries (step 2.40) run on. Bound to one league by the caller, so nothing here
// takes a league from the request (T-28).
import type {
  Audience,
  NamePolicy,
  PlayerPage,
  PlayerPagesState,
  PublicRoster,
  ReadPlayerPageError,
  ReadStandingsError,
  SeasonStage,
  Result,
  Standings,
  StandingsReadStore,
  Viewer,
} from '@srleagues/core';

/** A season the public may pick: its address name (`?season=`) and whether it is the current one. */
export type PublicSeason = {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly isCurrent: boolean;
  /** Completed (archived, O-12): waits for no more games (S-258). Both ports set it. */
  readonly completed?: boolean;
  /**
   * Its program's sport has no tracker (step 2.291, S-293): schedule, results and standings
   * only, no statistics or leaders. Both ports set it.
   */
  readonly finalScoreOnly?: boolean;
};

/** How the league shows its statistics: read from the league's own settings. */
export type PublicStatsSettings = {
  readonly audience: Audience;
  readonly namePolicy: NamePolicy;
  /** The league's minimum games for leaders; 0 means no minimum. */
  readonly minimumGames: number;
  /** Whether fouls and turnovers get a leaders card (S-48, step 2.169); off to start. */
  readonly leadersForFoulsAndTurnovers: boolean;
};

/** A page's statistics reads, a team's roster and the league's name settings, taken together. */
export type StatisticsRead = {
  readonly store: StandingsReadStore;
  readonly settings: PublicStatsSettings;
  /**
   * One team's roster: those on it now, then those who left (R-17); names by the one name
   * function (T-81) under `settings`, read in the same snapshot as the statistics, so one
   * child is never shown two ways on one page (record 070). Asked inside `work` only.
   */
  readonly rosterOf: (teamId: string, viewer: Viewer) => Promise<PublicRoster>;
  /**
   * Several teams' rosters as `rosterOf` gives each, in one read whatever their number
   * (step 2.232): only teams with someone to show are in the answer.
   */
  readonly rostersOf: (
    teamIds: readonly string[],
    viewer: Viewer,
  ) => Promise<ReadonlyMap<string, PublicRoster>>;
};

export type PublicStatsPorts = {
  /** The league's seasons that the public may see, newest first. */
  readonly seasonsOf: (leagueId: string) => Promise<readonly PublicSeason[]>;
  readonly settingsOf: (leagueId: string) => Promise<PublicStatsSettings>;
  /**
   * The standings and statistics reads, bound to this league. On the database a person's
   * name is not read here (T-81, record 070): every page that shows one reads it through
   * statisticsOf, with the league's own settings.
   */
  readonly readStoreOf: (leagueId: string) => StandingsReadStore;
  /**
   * `work` over one snapshot of the league (T-81, record 070): the statistics reads, a
   * team's roster and the league's own name settings and audience, read in the same
   * snapshot on the database, so a name is always shown by the settings as they stood at
   * one moment.
   */
  readonly statisticsOf: <T>(
    leagueId: string,
    work: (read: StatisticsRead) => Promise<T>,
  ) => Promise<T>;
  /** Whether the league shows player pages, and by whose choice (readPlayerPages, S-199). */
  readonly playerPagesOf: (leagueId: string) => Promise<PlayerPagesState>;
  /**
   * A player's page as `viewer` may see it (core's readPlayerPage, T-758): the league's
   * switch, its audience and name settings and the page's reads, all in one snapshot.
   */
  readonly playerPageOf: (
    leagueId: string,
    personId: string,
    viewer: Viewer,
    /** Step 2.303: the games counted; every decided game when left out. */
    stage?: SeasonStage,
  ) => Promise<Result<PlayerPage, ReadPlayerPageError>>;
  /** A season's standings (core's readStandings), its reads taken as one snapshot. */
  readonly standingsOf: (
    leagueId: string,
    seasonId: string,
  ) => Promise<Result<Standings, ReadStandingsError>>;
};
