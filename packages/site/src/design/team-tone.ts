// A team's own color, fitted to the league's design (step 2.272, P7 §2, DESIGN.md): the
// team's page and every place a team is shown large wear it. As the league's palette is,
// it is checked for contrast and moved only as far as it must be: the bar keeps 3 to 1
// against the page and its panels (a shape, not words), and the team's name drawn in it
// reads as text (4.5 to 1) on every surface text is read on, in a light design and in a
// dark one. The emblem's lines, a game's sides and the cards' top lines draw this fill
// with a little of the page's text color in it (cards-css.ts), which only adds to it.
import { contrastRatio } from './contrast.ts';
import { mixColors, readableOn, textSurfaces } from './derived-colors.ts';
import type { DesignDocument } from './design-document.ts';

const hex = /^#[0-9a-fA-F]{6}$/;
/** How well a shape must stand out from what is around it (WCAG 1.4.11). */
const SHAPE_MINIMUM = 3;

export type TeamTone = {
  /** The bar: the team's color, deepened or lightened toward the page's text until it shows. */
  readonly fill: string;
  /** The team's name in its own color, moved until it reads on every surface. */
  readonly ink: string;
};

/** The team's color as its page wears it, or undefined for a team with none (the league's). */
export function teamTone(
  color: string | null | undefined,
  colors: DesignDocument['colors'],
): TeamTone | undefined {
  if (typeof color !== 'string' || !hex.test(color)) return undefined;
  const own = color.toLowerCase();
  const chosen = { ...colors, highlight: colors.highlight ?? colors.accent };
  const shows = (fill: string): boolean =>
    contrastRatio(fill, colors.background) >= SHAPE_MINIMUM &&
    contrastRatio(fill, colors.panel) >= SHAPE_MINIMUM;
  let fill = own;
  for (let share = 0.1; !shows(fill); share += 0.1) {
    if (share > 1) break;
    fill = mixColors(own, colors.text, Math.min(1, share));
  }
  return { fill, ink: readableOn(own, textSurfaces(chosen)) };
}

/**
 * The team's color as a shape wears it where the team is shown large (its emblem, a game's
 * side, a card's top line), or null for a team with none (the league's accent).
 */
export const teamFill = (
  color: string | null | undefined,
  colors: DesignDocument['colors'],
): string | null => teamTone(color, colors)?.fill ?? null;
