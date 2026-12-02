// The words and form of a season's playoff bracket (step 2.304, S-4, P7 §4.5), apart from
// the pages so a test reads them without drawing one: a slot's name ("Semifinal 1",
// "Final"), how a side is written in a form and read back, the four-team layout the admin
// starts from, and the sentence a refusal is said with.
import type { PlacedSide, PlacedSlot } from '@srleagues/core';
import { t, type TextKey } from '../../server/messages.ts';

/** The bracket's place on Admin → Schedule. */
export const bracketAnchor = 'bracket';

/** How many slot rows the form draws at most (the command takes 63; a form, 15). */
export const bracketRowsMax = 15;

/** A slot's name, by its round counted back from the last: "Final", "Semifinal 2", "Round 1, game 3". */
export function slotName(
  slot: { readonly round: number; readonly position: number },
  layout: readonly { readonly round: number }[],
): string {
  const last = Math.max(...layout.map((s) => s.round), slot.round);
  const inRound = layout.filter((s) => s.round === slot.round).length;
  if (slot.round === last) {
    return inRound <= 1
      ? t('schedule.bracket.slot.final')
      : t('schedule.bracket.slot.finalNumber', { number: slot.position });
  }
  if (slot.round === last - 1) {
    return t('schedule.bracket.slot.semifinal', { number: slot.position });
  }
  return t('schedule.bracket.slot.round', { round: slot.round, number: slot.position });
}

/** A side as a form's choice holds it: "open", "seed:2", "team:<id>", "winner:1-2". */
export function sideValue(side: PlacedSide): string {
  if (side.kind === 'open') return 'open';
  if (side.kind === 'seed') return `seed:${side.seed}`;
  if (side.kind === 'team') return `team:${side.teamId}`;
  return `winner:${side.round}-${side.position}`;
}

const placeOf = (text: string): { round: number; position: number } | undefined => {
  const found = /^([1-6])-([1-9]|[12][0-9]|3[0-2])$/.exec(text);
  return found === null ? undefined : { round: Number(found[1]), position: Number(found[2]) };
};

/** A side read back from a form; undefined when it is not one of the four. */
export function sideOf(value: string): PlacedSide | undefined {
  if (value === 'open' || value === '') return { kind: 'open' };
  const [kind, rest = ''] = [
    value.slice(0, value.indexOf(':')),
    value.slice(value.indexOf(':') + 1),
  ];
  if (kind === 'seed' && /^[1-9][0-9]?$/.test(rest)) return { kind: 'seed', seed: Number(rest) };
  if (kind === 'team' && rest !== '') return { kind: 'team', teamId: rest };
  const place = kind === 'winner' ? placeOf(rest) : undefined;
  return place === undefined ? undefined : { kind: 'winner', ...place };
}

/** The form's field names for row `i`. */
export const bracketField = (i: number, part: 'place' | 'home' | 'away' | 'game') =>
  `slot${i}${part[0]?.toUpperCase() ?? ''}${part.slice(1)}`;

/**
 * The layout a form sends: each row with a place, its sides and game; a row left without
 * a place is no slot. Undefined when a row holds something that is not a choice it drew.
 */
export function layoutOf(fields: Readonly<Record<string, string>>): PlacedSlot[] | undefined {
  const slots: PlacedSlot[] = [];
  for (let i = 0; i < bracketRowsMax; i += 1) {
    const placeText = (fields[bracketField(i, 'place')] ?? '').trim();
    if (placeText === '') continue;
    const place = placeOf(placeText);
    const home = sideOf((fields[bracketField(i, 'home')] ?? '').trim());
    const away = sideOf((fields[bracketField(i, 'away')] ?? '').trim());
    if (place === undefined || home === undefined || away === undefined) return undefined;
    const game = (fields[bracketField(i, 'game')] ?? '').trim();
    slots.push({ ...place, home, away, gameId: game === '' ? null : game });
  }
  return slots;
}

/** Four teams: seed 1 against seed 4 and seed 2 against seed 3, their winners in the final. */
export const fourTeamLayout: readonly PlacedSlot[] = [
  {
    round: 1,
    position: 1,
    home: { kind: 'seed', seed: 1 },
    away: { kind: 'seed', seed: 4 },
    gameId: null,
  },
  {
    round: 1,
    position: 2,
    home: { kind: 'seed', seed: 2 },
    away: { kind: 'seed', seed: 3 },
    gameId: null,
  },
  {
    round: 2,
    position: 1,
    home: { kind: 'winner', round: 1, position: 1 },
    away: { kind: 'winner', round: 1, position: 2 },
    gameId: null,
  },
];

const known = [
  'bracket-unsound',
  'game-not-in-season',
  'invalid-input',
  'not-allowed',
  'season-archived',
  'season-not-found',
  'team-not-in-season',
] as const;

/** The sentence a refusal of scheduling.set_bracket is said with. */
export function bracketProblemKey(code: string): TextKey {
  const found = known.find((k) => k === code);
  return found === undefined
    ? 'schedule.admin.bracket.problem.unknown'
    : (`schedule.admin.bracket.problem.${found}` as TextKey);
}
