// A settings form's text fields turned into a command's input (step 2.48). Nothing here
// decides whether a value is allowed: the command checks it against the setting's own
// declaration and refuses what is not. This only turns what a field of that kind sends
// (a choice's word, "true" or "false", a typed number) into the value the schema reads.
import type { SettingKind } from '@srleagues/core';

/** The button that puts a setting back to its default, as the form names it. */
export const clearIntent = 'clear';

/**
 * What a yes-or-no setting drawn as one box to tick sends as its value (record 065): the
 * box itself says yes and confirms, so the action reads the tick, not this word.
 */
export const tickValue = 'tick';

export type Fields = Readonly<Record<string, string>>;

/** The value a field of this kind sent; undefined when it sent nothing usable (the command refuses). */
export function valueOf(field: SettingKind, raw: string | undefined): unknown {
  if (raw === undefined) return undefined;
  switch (field.kind) {
    case 'choice':
    case 'text':
      return raw;
    case 'toggle':
      return raw === 'true' ? true : raw === 'false' ? false : undefined;
    case 'number': {
      const typed = raw.trim();
      return typed === '' ? undefined : Number(typed);
    }
    case 'days':
      return undefined;
    case 'other':
      return undefined;
  }
}

/** The name of one day's box in a days setting's form (T-1100): `day0` is Sunday. */
export const dayBox = (day: number): string => `day${day}`;

/** The days of the week, Monday first, as a days setting's boxes are drawn (S-410). */
export const dayOrder = [1, 2, 3, 4, 5, 6, 0] as const;

/**
 * What a days setting's boxes sent: each ticked day once, in week order (0 to 6). A box
 * sends its word only when ticked, so a form with none ticked is the empty list, which
 * is off. The command checks the list against the setting's own limits.
 */
export function daysOf(fields: Fields): number[] {
  return Object.keys(fields)
    .flatMap((name) => (/^day\d{1,3}$/.test(name) ? [Number(name.slice(3))] : []))
    .toSorted((a, b) => a - b);
}

/** The version the person was looking at (A-8): null when the setting had none; NaN when garbled. */
export function versionOf(fields: Fields): number | null {
  const typed = (fields['version'] ?? '').trim();
  return typed === '' ? null : Number(typed);
}
