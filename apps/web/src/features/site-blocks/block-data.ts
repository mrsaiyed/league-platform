// What a page's blocks are drawn from (T5 §3, T-93, step 2.307): each page's own data type,
// declared beside the page that reads it, so the pages never import the blocks (no cycle).
export type { DrawPage, FittedLeaders, HomeBlockData } from '../schedule-pages/index.ts';
export type { AwardsBlockData } from '../awards-pages/index.ts';
export type { StandingsBlockData } from '../stats-pages/index.ts';
export type { TeamBlockData } from '../team-pages/index.ts';
