// A team's own color, fitted to the league's design (step 2.272, P7 §2, DESIGN.md): the
// team's page and every place a team is shown large wear it. As the league's palette is,
// it is checked for contrast and moved only as far as it must be: the bar keeps 3 to 1
// against the page and its panels (a shape, not words), and the team's name drawn in it
// reads as text (4.5 to 1) on every surface text is read on, in a light design and in a
// dark one. The emblem's lines, a game's sides and the cards' top lines draw this fill
// with a little of the page's text color in it (cards-css.ts), which only adds to it.
// A pale team keeps its own color family (step 2.330, S-369): the bar is a deeper (or, on
// a dark page, lighter) shade of the team's own hue at its own strength, never the page's
// text color mixed in, which drew a pale team's bar gray. A team with no hue (white,
// silver) wears a deeper gray of its own.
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
  const [hue, strength, lightness] = colorHsl(own);
  // Toward the page's text: deeper on a light page, lighter on a dark one.
  const target = colorHsl(colors.text)[2];
  let fill = own;
  for (let step = 0.05; !shows(fill) && step <= 1; step += 0.05) {
    fill = hexOf(hue, strength, lightness + (target - lightness) * Math.min(1, step));
  }
  // A text color as light as the team's own leaves no shade to find: the old mix then.
  for (let share = 0.1; !shows(fill) && share <= 1; share += 0.1) {
    fill = mixColors(own, colors.text, Math.min(1, share));
  }
  return { fill, ink: readableOn(own, textSurfaces(chosen)) };
}

/** A #rrggbb color as hue (0 to 1), strength (saturation) and lightness. */
export function colorHsl(color: string): [number, number, number] {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16) / 255) as [
    number,
    number,
    number,
  ];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const lightness = (max + min) / 2;
  const range = max - min;
  if (range === 0) return [0, 0, lightness];
  const strength = range / (1 - Math.abs(2 * lightness - 1));
  const sixth =
    max === r ? ((g - b) / range + 6) % 6 : max === g ? (b - r) / range + 2 : (r - g) / range + 4;
  return [sixth / 6, strength, lightness];
}

/** The color of this hue, strength and lightness, as #rrggbb. */
function hexOf(hue: number, strength: number, lightness: number): string {
  const l = Math.min(1, Math.max(0, lightness));
  const chroma = (1 - Math.abs(2 * l - 1)) * strength;
  const part = (n: number): string => {
    const k = (n + hue * 12) % 12;
    const value = l - (chroma / 2) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(value * 255)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${part(0)}${part(8)}${part(4)}`;
}

/**
 * The team's color as a shape wears it where the team is shown large (its emblem, a game's
 * side, a card's top line), or null for a team with none (the league's accent).
 */
export const teamFill = (
  color: string | null | undefined,
  colors: DesignDocument['colors'],
): string | null => teamTone(color, colors)?.fill ?? null;
