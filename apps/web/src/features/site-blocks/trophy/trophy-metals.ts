// The 3D trophy's metals (step 2.310, S-401): the plates' brushed gradient, the ball's and
// the stem's colour, and the accent the stage's controls are drawn in. Brass is the old Faraj
// site's own, sampled off the real plates; the others follow it. Pure data, shared by the
// server's plain cards and the drawing, so the two agree.
import type { TrophyMetal } from '@srleagues/contracts';

export type MetalLook = {
  /** The plate's brushed gradient, four stops from its top-left. */
  readonly plate: readonly [string, string, string, string];
  /** The plate's edge and the dark streaks of its brushing, as r,g,b. */
  readonly shade: string;
  readonly ball: number;
  readonly stem: number;
  /** The controls' and the eyebrow's colour. */
  readonly accent: string;
};

export const metalLooks: Readonly<Record<TrophyMetal, MetalLook>> = {
  brass: {
    plate: ['#d4a458', '#e8c68c', '#cf9c52', '#b8873f'],
    shade: '90,60,14',
    ball: 0xe8b64c,
    stem: 0xf0c25a,
    accent: '#c8a84b',
  },
  gold: {
    plate: ['#d9b13b', '#f3d77a', '#d4a72c', '#b38a1c'],
    shade: '96,70,6',
    ball: 0xf1c232,
    stem: 0xf6d04d,
    accent: '#e0b93a',
  },
  silver: {
    plate: ['#a9adb3', '#e1e4e8', '#b5b9bf', '#8c9096'],
    shade: '50,54,60',
    ball: 0xcfd3d8,
    stem: 0xe2e5e9,
    accent: '#c4c9d0',
  },
  bronze: {
    plate: ['#a86a3c', '#cf9467', '#a2653a', '#7f4b26'],
    shade: '70,36,12',
    ball: 0xc07a45,
    stem: 0xcf8a52,
    accent: '#c98a55',
  },
};

/** The metal a trophy is drawn in: the admin's, else brass. */
export function metalOf(metal: TrophyMetal | undefined): MetalLook {
  return metalLooks[metal ?? 'brass'];
}
