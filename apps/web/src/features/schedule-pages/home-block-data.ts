// What the home page's blocks are drawn from (T5 §3, T-93, step 2.307): the public data the
// home page has already read for this league and season, through public reads only, so no
// block can show a private field however its options are set. Options hold arrangement and
// wording, never league data (T-92). It is the home page's own: the blocks that draw it
// (site-blocks) depend on this module, never the other way (no import cycle).
import type { PageDocument } from '@srleagues/contracts';
import type { PublicAwardWeek, PublicBracket } from '@srleagues/core';
import type { DesignDocument } from '@srleagues/site';
import type { StatStrip, TableKey } from '@srleagues/ui';
import type { ComponentProps, ReactNode } from 'react';
import type { LeagueMark, SeasonChampion } from '../awards-pages/index.ts';
import type { SeasonHonour } from '../../server/awards.ts';
import type { SponsorList } from '../sponsors-pages/index.ts';
import type { StandingsTableView } from '../stats-pages/index.ts';
import type { HomeLeaders } from './home-leaders.tsx';
import type { GameView } from './build-schedule.ts';

type Leaders = ComponentProps<typeof HomeLeaders>;

/** The leaders fitted to a place: beside the standings or across the page. */
export type FittedLeaders = {
  readonly leaders: Leaders['leaders'];
  readonly levelCut?: Leaders['levelCut'];
};

/** A home page's data, read once for every block on it. */
export type HomeBlockData = {
  readonly name: string;
  readonly description: string | undefined;
  readonly seasonName: string;
  readonly colors: DesignDocument['colors'];
  readonly leagueId: string;
  readonly live: readonly GameView[];
  readonly next: readonly GameView[];
  /** Every game still to start, in order, for a matchups block that names its own count. */
  readonly coming: readonly GameView[];
  readonly nextTitle: 'home.upcoming' | 'home.upcoming.postponed';
  readonly awaiting: readonly GameView[];
  readonly recent: readonly GameView[];
  /** The latest results that fit beside the standings (the default). */
  readonly results: readonly GameView[];
  readonly empty: boolean;
  readonly manyTables: boolean;
  readonly hasStandings: boolean;
  readonly tables: readonly StandingsTableView[];
  readonly compacted: readonly StandingsTableView[];
  readonly keyColumns: ComponentProps<typeof TableKey>['columns'];
  readonly beingCorrected: number;
  readonly shortened: boolean;
  readonly numbers: ComponentProps<typeof StatStrip>['items'];
  readonly timesText: string;
  readonly leadersBeside: FittedLeaders;
  readonly leadersAcross: FittedLeaders;
  /**
   * The leaders across the page when no standings stand beside the latest results: every
   * leader that fits across, since none are drawn beside the standings then (S-301).
   */
  readonly leadersAlone: FittedLeaders;
  readonly leadersWaitFor: number | null;
  readonly sponsors: ComponentProps<typeof SponsorList>['sponsors'];
  readonly awardWeeks: readonly PublicAwardWeek[];
  /**
   * The league's champions by season, newest first (step 2.307 part c); read only when the
   * page drawn holds a champion card or a trophy, else empty.
   */
  readonly champions: readonly SeasonChampion[];
  /** The league's name and logo, for the trophy's plaque (step 2.349). */
  readonly leagueMark: LeagueMark;
  /**
   * The season's own awards (step 2.316), drawn as cards by an awards block of cadence
   * season; read only when the page drawn holds one, else none.
   */
  readonly honours?: readonly SeasonHonour[];
  /** The season's playoff bracket; read only when the page drawn holds a bracket block. */
  readonly bracket: PublicBracket | undefined;
  readonly hrefs: {
    readonly schedule: string;
    readonly standings: string;
    readonly teams: string;
    readonly stats: string;
    readonly sponsors: string;
    readonly awards: string | undefined;
  };
  /** "Your team" and the way to it, drawn at the top of the first column of blocks. */
  readonly yourTeam: ReactNode;
};

/** How a page that is drawn from its document is handed to the blocks that draw it. */
export type DrawPage<Data> = (page: PageDocument, data: Data) => ReactNode;
