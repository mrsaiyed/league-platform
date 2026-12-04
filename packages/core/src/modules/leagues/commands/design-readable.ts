// The one rule both design commands share (S-318, T-961, step 2.322): a design whose text or
// highlight cannot be read on the page or a panel (WCAG AA, 4.5 : 1) is refused before
// anything is written, naming the first pair and the nearest shade of the typed color that
// reads there. The arithmetic is in packages/contracts.
import { contrastWarnings, type DesignDocument } from '@srleagues/contracts';

/** The refusal: which pair, how far short it is, and a color that would read. */
export type UnreadableDesign = {
  readonly code: 'unreadable';
  /** The pair as contrastWarnings names it, such as "text on background". */
  readonly pair: string;
  readonly ratio: number;
  readonly suggestion: string;
};

/** The first pair of the design that cannot be read, as the refusal; null when all can. */
export function unreadableDesign(design: DesignDocument): UnreadableDesign | null {
  const [first] = contrastWarnings(design);
  if (first === undefined) return null;
  return {
    code: 'unreadable',
    pair: first.pair,
    ratio: first.ratio,
    suggestion: first.suggestion,
  };
}
