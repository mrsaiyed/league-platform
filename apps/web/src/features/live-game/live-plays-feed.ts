// What the live part of a game's page (live-game-view.tsx) hands its play-by-play, drawn
// further down the page by another piece (live-play-tables.tsx): the plays as the latest
// message gives them, with what words them (step 2.104, T-755). One page shows one game;
// the feed says which, so a play table never takes another game's plays.
import type { LivePlaysInput } from './live-plays.ts';

export type LivePlaysFeed = Omit<LivePlaysInput, 'drawn'> & { readonly gameId: string };

let current: LivePlaysFeed | null = null;
const listeners = new Set<() => void>();

/** Called by the live part each time the game it follows changes; null once not live. */
export function feedLivePlays(next: LivePlaysFeed | null): void {
  if (next === current) return;
  current = next;
  for (const listener of listeners) listener();
}

export const livePlaysNow = (): LivePlaysFeed | null => current;

export function onLivePlays(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
