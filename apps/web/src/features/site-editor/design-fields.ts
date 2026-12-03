// Edit site's Design panel (step 2.314, P5 §5 item 6): the panel's boxes read into a design
// document, and the design's values written back as those boxes. Pure, no page, no server.
//
// A design is changed only where the panel has a box: light or dark, every color, the title
// and text fonts, corners and cards. Everything else it holds (spacing, the backdrop, the
// logo) is kept from the design the panel was drawn from. What the boxes hold is checked
// against the design's written schema (a color only as #rrggbb, a font from the list), and
// then for contrast (S-318): a design whose text or highlight does not reach WCAG AA on the
// page or a panel (contrastWarnings, 4.5 : 1) is refused, never saved, and the pair is said.
import { designDocumentSchema, type DesignDocument } from '@srleagues/contracts';
import { contrastWarnings, type ContrastWarning } from '@srleagues/site';

/** The design's colors, each its own box, in the order the panel shows them. */
export const designColorKeys = [
  'background',
  'panel',
  'text',
  'primary',
  'accent',
  'highlight',
] as const;
export type DesignColorKey = (typeof designColorKeys)[number];

export const designCorners = ['sharp', 'soft', 'round'] as const;
export const designCards = ['flat', 'outlined', 'raised'] as const;

/** The pairs contrastWarnings names, as the codes their words are kept under. */
const pairCodes: Readonly<Record<string, UnreadablePair>> = {
  'text on background': 'text-background',
  'text on panel': 'text-panel',
  'highlight on background': 'highlight-background',
  'highlight on panel': 'highlight-panel',
};
export const unreadablePairs = [
  'text-background',
  'text-panel',
  'highlight-background',
  'highlight-panel',
] as const;
export type UnreadablePair = (typeof unreadablePairs)[number];

export type DesignCheck =
  | { readonly ok: true; readonly design: DesignDocument }
  | { readonly ok: false; readonly code: 'invalid-input' }
  | {
      readonly ok: false;
      readonly code: 'unreadable';
      readonly design: DesignDocument;
      readonly pair: UnreadablePair;
      readonly ratio: number;
      readonly suggestion: string;
    };

/** The design the boxes describe, on top of `current`; undefined when a box holds no valid value. */
export function designOfFields(
  current: DesignDocument,
  fields: Readonly<Record<string, string | undefined>>,
): DesignDocument | undefined {
  const colors: Record<string, string | undefined> = {};
  for (const key of designColorKeys) colors[key] = fields[`color-${key}`]?.toLowerCase();
  const parsed = designDocumentSchema.safeParse({
    ...current,
    base: fields['base'],
    colors,
    fonts: { heading: fields['font-heading'], body: fields['font-body'] },
    corners: fields['corners'],
    cards: fields['cards'],
  });
  return parsed.success ? parsed.data : undefined;
}

/** The boxes' design, refused when a box is not valid or a pair cannot be read (S-318). */
export function checkedDesign(
  current: DesignDocument,
  fields: Readonly<Record<string, string | undefined>>,
): DesignCheck {
  const design = designOfFields(current, fields);
  if (design === undefined) return { ok: false, code: 'invalid-input' };
  const [first] = contrastWarnings(design);
  if (first === undefined) return { ok: true, design };
  return { ok: false, code: 'unreadable', design, ...unreadableOf(first) };
}

/** The first pair of a design that cannot be read, or undefined when every pair can. */
export function firstUnreadable(
  design: DesignDocument,
):
  | { readonly pair: UnreadablePair; readonly ratio: number; readonly suggestion: string }
  | undefined {
  const [first] = contrastWarnings(design);
  return first === undefined ? undefined : unreadableOf(first);
}

function unreadableOf(warning: ContrastWarning): {
  pair: UnreadablePair;
  ratio: number;
  suggestion: string;
} {
  return {
    pair: pairCodes[warning.pair] ?? 'text-background',
    ratio: warning.ratio,
    // The nearest shade of the typed color that reads there (P5 §2).
    suggestion: warning.suggestion,
  };
}

/** A design's values as the panel's boxes: what it sends, and what a refused save keeps. */
export function designFieldsOf(design: DesignDocument): Record<string, string> {
  const fields: Record<string, string> = {
    base: design.base,
    'font-heading': design.fonts.heading,
    'font-body': design.fonts.body,
    corners: design.corners,
    cards: design.cards,
  };
  for (const key of designColorKeys) {
    // Left out, the accent stands in for the highlight (C-15): the box shows it so.
    fields[`color-${key}`] = design.colors[key] ?? design.colors.accent;
  }
  return fields;
}
