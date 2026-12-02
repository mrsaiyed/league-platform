// Tiles that moved under the scorer's finger (step 2.279, fix 1; the review's M1). The
// court is drawn in jersey order, so a substitution made at another table, or a sync,
// slides tiles along the row. When the five change by anything but this scorer's own tap,
// a drag in progress ends with nothing recorded, and for a short while a tap on a tile
// whose place changed is not taken: it may have been meant for whoever was there before.
import type { ScoringView } from './scoring-view.ts';
import type { TrackerController } from './tracker-controller.ts';

/** How long a tile that moved by itself takes no tap. */
export const movedTileQuietMs = 600;

/** Where each tile is drawn: its team, court or bench, and its place in that row. */
export type TilePlaces = ReadonlyMap<string, string>;

export function tilePlaces(view: ScoringView): TilePlaces {
  const places = new Map<string, string>();
  for (const panel of [view.teams.home, view.teams.away]) {
    panel.floor.forEach((tile, index) => places.set(tile.id, `${panel.side}:floor:${index}`));
    panel.bench.forEach((tile, index) => places.set(tile.id, `${panel.side}:bench:${index}`));
  }
  return places;
}

/** Whether the five on either court are other players, or in other places. */
export function courtChanged(before: TilePlaces, after: TilePlaces): boolean {
  const court = (places: TilePlaces) =>
    [...places]
      .filter(([, place]) => place.includes(':floor:'))
      .map(([id, place]) => `${id}@${place}`)
      .sort()
      .join(',');
  return court(before) !== court(after);
}

/** The tiles drawn now whose place differs from before (or that were not drawn before). */
export function movedTiles(before: TilePlaces, after: TilePlaces): string[] {
  return [...after].filter(([id, place]) => before.get(id) !== place).map(([id]) => id);
}

export type MovedTileGuard = {
  /** These tiles moved by themselves at `now`. */
  moved(ids: readonly string[], now: number): void;
  /** Whether a tap on this tile at `now` is not taken. */
  ignores(id: string, now: number): boolean;
};

export function createMovedTileGuard(quietMs: number = movedTileQuietMs): MovedTileGuard {
  const until = new Map<string, number>();
  return {
    moved(ids, now) {
      for (const [id, end] of until) if (end <= now) until.delete(id);
      for (const id of ids) until.set(id, now + quietMs);
    },
    ignores(id, now) {
      const end = until.get(id);
      return end !== undefined && now < end;
    },
  };
}

/** This scorer's own changes not yet answered, and the game the last one answered with. */
export type OwnChanges = { waiting: number; game: unknown };

/**
 * The controller with every change this scorer makes on this screen marked as their own:
 * a tap, a players' change, Take back End game, Reopen and Mark not started (fix 2 of
 * 2.279: Mark not started put every tile back on the bench, and the starters tapped next
 * were taken for tiles moved by a sync), and "Enter again" on a kept play (fix C of 2.63:
 * a substitution entered again slid the tiles, and the scorer's next tap was dropped).
 * While one is handed over it is counted in `waiting`; once answered, the game it answered
 * with is `game`. What the device does by itself (a sync, a refusal taken back) is not
 * marked.
 */
export function markingOwnChanges(
  controller: TrackerController,
  own: OwnChanges,
): TrackerController {
  const mark = <T>(change: () => Promise<T>): Promise<T> => {
    own.waiting += 1;
    return change().finally(() => {
      own.waiting -= 1;
      own.game = controller.status().game;
    });
  };
  return {
    ...controller,
    tap: (input) => mark(() => controller.tap(input)),
    changePlayers: (changes) => mark(() => controller.changePlayers(changes)),
    takeBackEnd: () => mark(() => controller.takeBackEnd()),
    reopen: (reason) => mark(() => controller.reopen(reason)),
    markNotStarted: (reason) => mark(() => controller.markNotStarted(reason)),
    enterAgain: (commandId) => mark(() => controller.enterAgain(commandId)),
  };
}
