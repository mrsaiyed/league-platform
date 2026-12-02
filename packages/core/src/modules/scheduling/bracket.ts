// A season's playoff bracket laid out by hand (step 2.304 part a, S-4 "custom" first; P7
// §4.5): slots by round (semifinal 1, semifinal 2, final), each side of a slot a team, a seed
// of the standings, or the winner of an earlier slot. Pure: the slots, their games and the
// seeds in, what each slot holds out. A slot's winner is its game's, once that game is
// decided (final or forfeit) and not a tie, so a reopened game empties the slot after it by
// itself. How a bracket is kept, and who may change it, is the store's and the commands'.

/** One side of a slot: a team named by hand, a seed, the winner of another slot, or open. */
export type BracketSide =
  | { readonly kind: 'team'; readonly teamId: string }
  | { readonly kind: 'seed'; readonly seed: number }
  | { readonly kind: 'winner'; readonly slotId: string }
  | { readonly kind: 'open' };

export type BracketSlot = {
  readonly id: string;
  /** 1 for the first round; a slot is fed only by slots of earlier rounds. */
  readonly round: number;
  /** Its place in its round, from 1. */
  readonly position: number;
  readonly home: BracketSide;
  readonly away: BracketSide;
  /** The game played for this slot, once there is one. */
  readonly gameId: string | null;
};

/** A slot's game as the bracket reads it. */
export type BracketGame = {
  readonly id: string;
  readonly status: string;
  readonly homeTeamId: string;
  readonly awayTeamId: string;
  readonly homeScore: number | null;
  readonly awayScore: number | null;
};

export type FilledSlot = {
  readonly slotId: string;
  /** The team on each side now, or null while it waits (an open side, an undecided game). */
  readonly home: string | null;
  readonly away: string | null;
  /** The slot's winner: its game's, once decided and not a tie. */
  readonly winner: string | null;
};

export type BracketProblem =
  | { readonly code: 'slot-unknown'; readonly slotId: string; readonly feeds: string }
  | { readonly code: 'slot-not-earlier'; readonly slotId: string; readonly feeds: string }
  | { readonly code: 'slot-fed-twice'; readonly slotId: string }
  | { readonly code: 'place-taken'; readonly slotId: string }
  | { readonly code: 'game-twice'; readonly slotId: string };

const decided = (status: string) => status === 'final' || status === 'forfeit';

/** The winner of a decided game, or null (not decided, no score, or a tie). */
export function bracketWinner(game: BracketGame | undefined): string | null {
  if (game === undefined || !decided(game.status)) return null;
  if (game.homeScore === null || game.awayScore === null) return null;
  if (game.homeScore === game.awayScore) return null;
  return game.homeScore > game.awayScore ? game.homeTeamId : game.awayTeamId;
}

/**
 * What is wrong with a layout, each by its slot: a side fed by a slot that is not there or
 * not of an earlier round (so a bracket can never feed itself), a slot whose winner goes to
 * two places, two slots in one place, or one game for two slots. Empty when it is sound.
 */
export function bracketProblems(slots: readonly BracketSlot[]): BracketProblem[] {
  const byId = new Map(slots.map((s) => [s.id, s]));
  const problems: BracketProblem[] = [];
  const fed = new Set<string>();
  const places = new Set<string>();
  const games = new Set<string>();
  for (const slot of slots) {
    const place = `${slot.round}/${slot.position}`;
    if (places.has(place)) problems.push({ code: 'place-taken', slotId: slot.id });
    places.add(place);
    if (slot.gameId !== null) {
      if (games.has(slot.gameId)) problems.push({ code: 'game-twice', slotId: slot.id });
      games.add(slot.gameId);
    }
    for (const side of [slot.home, slot.away]) {
      if (side.kind !== 'winner') continue;
      const from = byId.get(side.slotId);
      if (from === undefined) {
        problems.push({ code: 'slot-unknown', slotId: slot.id, feeds: side.slotId });
      } else if (from.round >= slot.round) {
        problems.push({ code: 'slot-not-earlier', slotId: slot.id, feeds: side.slotId });
      } else if (fed.has(side.slotId)) {
        problems.push({ code: 'slot-fed-twice', slotId: side.slotId });
      }
      fed.add(side.slotId);
    }
  }
  return problems;
}

/**
 * Each slot filled, in round and place order: a team side as named, a seed from the seeds
 * (team ids, first seed first; null when there are fewer), a "winner of" side from that
 * slot's winner. Slots of a layout with problems are filled as far as they can be: a side fed
 * by a slot that is not earlier waits.
 */
export function fillBracket(
  slots: readonly BracketSlot[],
  games: readonly BracketGame[],
  seeds: readonly string[],
): FilledSlot[] {
  const gameOf = new Map(games.map((g) => [g.id, g]));
  const ordered = [...slots].sort((a, b) => a.round - b.round || a.position - b.position);
  const roundOf = new Map(slots.map((s) => [s.id, s.round]));
  const winners = new Map<string, string | null>();
  const filled: FilledSlot[] = [];
  for (const slot of ordered) {
    const sideOf = (side: BracketSide): string | null => {
      if (side.kind === 'team') return side.teamId;
      if (side.kind === 'seed') return seeds[side.seed - 1] ?? null;
      if (side.kind === 'open') return null;
      const from = roundOf.get(side.slotId);
      return from !== undefined && from < slot.round ? (winners.get(side.slotId) ?? null) : null;
    };
    const home = sideOf(slot.home);
    const away = sideOf(slot.away);
    const game = slot.gameId === null ? undefined : gameOf.get(slot.gameId);
    // The game's winner counts only while the game is between the slot's two teams.
    const plays =
      game !== undefined &&
      home !== null &&
      away !== null &&
      new Set([game.homeTeamId, game.awayTeamId]).size === 2 &&
      [home, away].every((t) => t === game.homeTeamId || t === game.awayTeamId);
    const winner = plays ? bracketWinner(game) : null;
    winners.set(slot.id, winner);
    filled.push({ slotId: slot.id, home, away, winner });
  }
  return filled;
}

/** A side as kept and as a form sends it: a "winner of" side names its slot by its place. */
export type PlacedSide =
  | { readonly kind: 'team'; readonly teamId: string }
  | { readonly kind: 'seed'; readonly seed: number }
  | { readonly kind: 'winner'; readonly round: number; readonly position: number }
  | { readonly kind: 'open' };

/** A slot as kept: its place in the bracket is its name (one slot per round and place). */
export type PlacedSlot = {
  readonly round: number;
  readonly position: number;
  readonly home: PlacedSide;
  readonly away: PlacedSide;
  readonly gameId: string | null;
};

/** A slot's name in a layout: its round and place, "2-1" for the first slot of round 2. */
export const placeId = (slot: { readonly round: number; readonly position: number }): string =>
  `${slot.round}-${slot.position}`;

/** A kept layout as the fill rule reads it, each slot named by its place. */
export function placedToSlots(placed: readonly PlacedSlot[]): BracketSlot[] {
  const side = (s: PlacedSide): BracketSide =>
    s.kind === 'winner' ? { kind: 'winner', slotId: placeId(s) } : s;
  return placed.map((p) => ({
    id: placeId(p),
    round: p.round,
    position: p.position,
    home: side(p.home),
    away: side(p.away),
    gameId: p.gameId,
  }));
}
