// What the trophy block's page hands its 3D drawing (step 2.310): the plates, the plaque's
// lines, the metal and the words of its controls, all already worded by the server (T-187).
// Plain data, so it can cross from the server's page to its script.
import type { TrophyMetal } from '@srleagues/contracts';
import type { TrophyCard } from './trophy-layout.ts';

export type TrophySceneWords = {
  /** The four faces' names, front, right, back, left. */
  readonly faces: readonly [string, string, string, string];
  /** "Show {face}" for each face's dot, in the same order. */
  readonly showFace: readonly [string, string, string, string];
  readonly close: string;
};

export type TrophySceneInput = {
  readonly cards: readonly TrophyCard[];
  readonly plaque: readonly string[];
  /** The league's own logo address, drawn at the plaque's left; null when it keeps none (S-403). */
  readonly logo: string | null;
  readonly metal: TrophyMetal;
  readonly words: TrophySceneWords;
};
