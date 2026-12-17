// What the division suggestion on Season → Divisions is asked, kept in the page's address
// (step 2.358, T-1140): how many, sizes even or not, which arrangement, the pinned teams and
// the teams moved by hand. Every control is a plain link or a GET form, so the screen works
// with scripts off and nothing is saved until Use these divisions. The same address always
// draws the same suggestion (T-1095).
import type { PlacedByHand } from '@srleagues/core';
import type { SearchParams } from '../stats-pages/index.ts';

export type SuggestionState = {
  readonly count: number;
  readonly evenSizes: boolean;
  readonly arrangement: number;
  readonly pins: readonly PlacedByHand[];
  readonly moves: readonly PlacedByHand[];
};

const all = (value: string | string[] | undefined): string[] =>
  value === undefined ? [] : Array.isArray(value) ? value : [value];
const first = (value: string | string[] | undefined) => all(value)[0];

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const groupKey = /^([0-9a-f-]{36}|new:\d{1,3})$/u;

function placed(values: readonly string[]): PlacedByHand[] {
  const byTeam = new Map<string, string>();
  for (const value of values) {
    const [teamId = '', key = ''] = value.split('~');
    if (uuid.test(teamId) && groupKey.test(key)) byTeam.set(teamId, key);
  }
  return [...byTeam].map(([teamId, key]) => ({ teamId, key }));
}

/** Whether the page was asked for a suggestion. */
export function suggestionAsked(search: SearchParams): boolean {
  return first(search['suggest']) === '1';
}

/** The state from the address; a Move form's `moveTeam` and `moveTo` become one hand move. */
export function suggestionStateOf(search: SearchParams, divisions: number): SuggestionState {
  const count = Number(first(search['count']) ?? '');
  const arrangement = Number(first(search['arr']) ?? '0');
  const moves = placed(all(search['move']));
  const moveTeam = first(search['moveTeam']) ?? '';
  const moveTo = first(search['moveTo']) ?? '';
  const moved = placed([`${moveTeam}~${moveTo}`]);
  return {
    count: Number.isInteger(count) && count >= 2 && count <= 200 ? count : Math.max(2, divisions),
    // The form sends a hidden 0 and, when ticked, a 1: a 1 anywhere means even.
    evenSizes: all(search['even']).length === 0 || all(search['even']).includes('1'),
    arrangement: Number.isInteger(arrangement) && arrangement >= 0 ? arrangement % 10_000 : 0,
    pins: placed(all(search['pin'])),
    moves: [...moves.filter((m) => !moved.some((x) => x.teamId === m.teamId)), ...moved],
  };
}

/** The address's search part for a state, after the page's own (its season). */
export function suggestionSearch(state: SuggestionState): [string, string][] {
  return [
    ['suggest', '1'],
    ['count', String(state.count)],
    ['even', state.evenSizes ? '1' : '0'],
    ['arr', String(state.arrangement)],
    ...state.pins.map((p): [string, string] => ['pin', `${p.teamId}~${p.key}`]),
    ...state.moves.map((m): [string, string] => ['move', `${m.teamId}~${m.key}`]),
  ];
}

/** The page's address with a state. */
export function suggestionAddress(page: string, state: SuggestionState): string {
  const url = new URL(page, 'http://here');
  for (const [name, value] of suggestionSearch(state)) url.searchParams.append(name, value);
  return `${url.pathname}${url.search}`;
}

/** Suggest again: the next arrangement, every pinned and hand-moved team kept (S-417). */
export function suggestAgain(
  state: SuggestionState,
  keyOf: (teamId: string) => string | undefined,
) {
  const kept = new Map(state.pins.map((p) => [p.teamId, p.key]));
  for (const m of state.moves) kept.set(m.teamId, keyOf(m.teamId) ?? m.key);
  return {
    ...state,
    arrangement: state.arrangement + 1,
    pins: [...kept].map(([teamId, key]) => ({ teamId, key })),
    moves: [],
  };
}
