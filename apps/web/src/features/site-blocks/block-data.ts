// What a page's blocks are drawn from (T5 §3, T-93, step 2.307): the public data its page
// has already read for this league and season, through public reads only, so no block can
// show a private field however its options are set. Options hold arrangement and wording,
// never league data (T-92).
import type { PublicAwardWeek } from '@srleagues/core';
import type { DesignDocument } from '@srleagues/site';
import type { StatStrip, TableKey } from '@srleagues/ui';
import type { ComponentProps, ReactNode } from 'react';
import type { GameView, HomeLeaders } from '../schedule-pages/index.ts';
import type { SponsorList } from '../sponsors-pages/index.ts';
import type { StandingsTableView } from '../stats-pages/index.ts';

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
  readonly leadersWaitFor: number | null;
  readonly sponsors: ComponentProps<typeof SponsorList>['sponsors'];
  readonly awardWeeks: readonly PublicAwardWeek[];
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

/** The awards page's data. */
export type AwardsBlockData = {
  readonly awardWeeks: readonly PublicAwardWeek[];
};
