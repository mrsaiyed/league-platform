// The 3D trophy's plates (step 2.310 part a, P5 §6, T5 §9): the founder's own layout from
// the old Faraj site (`lib/trophy.js`), brought over nearly unchanged as T5 §9 asks. Pure:
// no page, no WebGL. What is the platform's: a plate's lines come from the champions the
// awards page already has (SeasonChampion, names by the league's rules, T-81), not from the
// old site's own rows, and the captain's line is worded by the message files (T-187).
//
// The physical trophy has a two-tier base: the main plaque on the upper tier and six card
// slots (two columns, three rows) on the lower tier. The 3D version repeats that on all four
// sides, so it holds 24 champions, filled oldest first: the front's top-left slot, then
// across and down, then the right side, the back and the left. A card is engraved as the
// real one is: team and season, the captain on his own line, then the rest of the roster two
// to a line in roster order.
import type { SeasonChampion } from '../../awards-pages/index.ts';

export const TROPHY_FACES = Object.freeze(['front', 'right', 'back', 'left'] as const);
export type TrophyFace = (typeof TROPHY_FACES)[number];
export const SLOT_COLUMNS = 2;
export const SLOT_ROWS = 3;
export const SLOTS_PER_FACE = SLOT_COLUMNS * SLOT_ROWS;
export const TROPHY_CAPACITY = SLOTS_PER_FACE * TROPHY_FACES.length;

/** Width / height of a card plate, measured off the real trophy. */
export const CARD_ASPECT = 3.15;

/**
 * Extra space between letters, in ems. The real plates are engraved in Futura, which sets a
 * little wider than Jost, its free stand-in; this makes up the difference so line lengths
 * match the real card.
 */
export const CARD_TRACKING = 0.035;

/** One plate as it is engraved, and as the plain list and the screen-reader list read it. */
export type TrophyCard = {
  readonly seasonSlug: string;
  readonly lines: readonly string[];
};

const norm = (s: string) => s.trim().toLowerCase();

/**
 * The engraved lines of one card. `players` in roster order; the captain may be among them
 * and is left out of the pairs, since he has his own line. `captainLine` words his line
 * ("Captain: …", from the message files).
 */
export function cardLines(
  card: {
    readonly team: string;
    readonly season: string;
    readonly captain?: string;
    readonly players?: readonly string[];
  },
  captainLine: (name: string) => string,
): string[] {
  const cap = (card.captain ?? '').trim();
  const rest = (card.players ?? []).filter((p) => norm(p) !== norm(cap));
  return engravedLines(card.team, card.season, cap, rest, captainLine);
}

/** The lines of a card whose players already leave its captain out. */
function engravedLines(
  team: string,
  season: string,
  captain: string,
  players: readonly string[],
  captainLine: (name: string) => string,
): string[] {
  const lines = [
    [team, season]
      .map((s) => s.trim())
      .filter(Boolean)
      .join(' '),
  ];
  const cap = captain.trim();
  if (cap !== '') lines.push(captainLine(cap));
  const rest = players.map((p) => p.trim()).filter(Boolean);
  for (let i = 0; i < rest.length; i += 2) lines.push(rest.slice(i, i + 2).join(' '));
  return lines;
}

/**
 * The trophy's cards from the league's champions, which come newest first: oldest first, as
 * the trophy fills. Only names the league shows are engraved (T-81): a name not shown, a
 * former player or a coach is left off the plate, and a roster kept to its staff engraves
 * the team and season alone. A second captain is engraved among the players.
 */
export function trophyCards(
  champions: readonly SeasonChampion[],
  captainLine: (name: string) => string,
): TrophyCard[] {
  return [...champions].reverse().map((champion) => {
    const roster = champion.team.roster;
    const current = roster.shared
      ? roster.lines.filter((l) => !l.former && l.role !== 'coach')
      : [];
    const captain = current.find((l) => l.role === 'captain' && l.name.shown);
    // The captain is left out of the pairs by who he is (his roster entry), never by his
    // name: a teammate who shares it is still engraved (fix 1).
    const players = current.flatMap((l) =>
      l.entryId === captain?.entryId || !l.name.shown ? [] : [l.name.text],
    );
    return {
      seasonSlug: champion.seasonSlug,
      lines: engravedLines(
        champion.team.text,
        champion.seasonName,
        captain !== undefined && captain.name.shown ? captain.name.text : '',
        players,
        captainLine,
      ),
    };
  });
}

/** Where a slot sits on the trophy. */
export type TrophySlot = {
  readonly face: TrophyFace;
  readonly faceIndex: number;
  readonly row: number;
  readonly col: number;
};

/** Where the `index`th champion (0 = oldest) sits on the trophy; null once the trophy is full. */
export function slotForIndex(index: number): TrophySlot | null {
  if (!Number.isInteger(index) || index < 0 || index >= TROPHY_CAPACITY) return null;
  const faceIndex = Math.floor(index / SLOTS_PER_FACE);
  const within = index % SLOTS_PER_FACE;
  const face = TROPHY_FACES[faceIndex];
  if (face === undefined) return null;
  return {
    face,
    faceIndex,
    row: Math.floor(within / SLOT_COLUMNS),
    col: within % SLOT_COLUMNS,
  };
}

/** A card's type: size, line pitch and the first line box's top, as fractions of its height. */
export type CardLayout = {
  readonly fontSize: number;
  readonly lineHeight: number;
  readonly top: number;
};

/**
 * Type size and spacing for a card, as fractions of the plate's height, so the 3D texture
 * and the HTML card lay out identically.
 *
 * Measured off a photo of the real card: the type is 16.4% of the plate's height on a 17.9%
 * line pitch, so five lines fill it with about 5% to spare top and bottom. More lines (a
 * bigger roster) shrink to fit the same block; a line too long for the plate shrinks
 * everything so it fits with a little side margin. `measure` is the width of a text at a
 * font size of 1, without tracking (CARD_TRACKING is added here).
 */
export function layoutCard(
  lines: readonly string[],
  measure: (text: string) => number,
): CardLayout {
  const n = Math.max(1, lines.length);
  const BASE_FONT = 0.164;
  const BASE_PITCH = 0.179;
  const BLOCK = 0.895;
  const MAX_WIDTH = CARD_ASPECT * 0.9;
  let lineHeight = Math.min(BASE_PITCH, BLOCK / n);
  let fontSize = lineHeight * (BASE_FONT / BASE_PITCH);
  const tracked = (l: string) =>
    (Number(measure(l)) || 0) + CARD_TRACKING * Math.max(0, l.length - 1);
  const widest = Math.max(0, ...lines.map(tracked));
  if (widest * fontSize > MAX_WIDTH) {
    const k = MAX_WIDTH / (widest * fontSize);
    fontSize *= k;
    lineHeight *= k;
  }
  return { fontSize, lineHeight, top: (1 - n * lineHeight) / 2 };
}

/**
 * A text's width at a font size of 1 without a page to measure it in (the server's plain
 * list): Jost's average letter, a little generous so a line never runs off its plate. The
 * page measures the real font once scripts run.
 */
export function estimateWidth(text: string): number {
  return text.length * 0.56;
}

/**
 * The plaque's two lines, set to the same width as on the real plaque: the title's last word
 * on the second line ("… League" over "Champions"), a one-word title alone; with the league's
 * name given, the name over the title.
 */
export function plaqueLines(title: string, leagueName = ''): readonly string[] {
  // The league's own name above the title (step 2.349, S-403); a title that already begins
  // with the name keeps only what follows it, so the name is not said twice.
  const name = leagueName.trim();
  if (name !== '') {
    const rest = title.trim();
    const own = rest.toLowerCase().startsWith(name.toLowerCase())
      ? rest.slice(name.length).trim()
      : rest;
    return own === '' ? [name] : [name, own];
  }
  const words = title.trim().split(/\s+/).filter(Boolean);
  if (words.length < 2) return words;
  return [words.slice(0, -1).join(' '), words[words.length - 1] ?? ''];
}
