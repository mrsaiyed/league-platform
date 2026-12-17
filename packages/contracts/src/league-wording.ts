// A league's own words (U-4, T5 §6, step 2.139; S-444): the five labels a league may set in
// place of ours, each in the singular and the plural, kept in `leagues.wording` (0003, a
// versioned document). Only what the admin typed is kept; a word left empty is ours.
// Core checks a save against `wordingInput`; the site package's `word()` reads the stored
// document with `readWording`, which drops anything it does not recognise, so a page is
// never drawn from a value that did not pass.
import { z } from 'zod';

/** The words a league may set (S-203; "team" added by S-444, step 2.363). */
export const wordKeys = ['division', 'round', 'teamLeader', 'club', 'team'] as const;
export type WordKey = (typeof wordKeys)[number];

/** The longest word a league may set: it stands in headings and table heads. */
export const wordMaxLength = 30;

/**
 * Plain text only (S-204): letters (any language), digits, spaces and the few marks a
 * name of a group uses (' ’ - . &). It starts with a letter or a digit. No markup, no
 * line breaks, no addresses.
 */
export const plainWordPattern = /^[\p{L}\p{N}][\p{L}\p{M}\p{N} '’.&-]*$/u;

/** One box as typed: trimmed, inner spaces joined, empty meaning "ours". */
const typedWord = z
  .string()
  .max(200)
  .transform((value) => value.trim().replace(/\s+/gu, ' '))
  .pipe(
    z.union([
      z.literal(''),
      z.string().max(wordMaxLength).regex(plainWordPattern, 'not plain text'),
    ]),
  );

/** A word in the singular (`one`) and the plural (`many`); either may be missing. */
export type LeagueWord = { readonly one?: string; readonly many?: string };
/** The words a league set, by key; a key left out is ours. */
export type LeagueWording = Readonly<Partial<Record<WordKey, LeagueWord>>>;

const typedPair = z.object({ one: typedWord, many: typedWord });
/**
 * What a save sends: every key, each with both boxes as typed (empty is ours). A key added
 * later ("team", S-444) may be left out by a form drawn before it, and is then ours.
 */
export const wordingInput = z.object({
  division: typedPair,
  round: typedPair,
  teamLeader: typedPair,
  club: typedPair,
  team: typedPair.default({ one: '', many: '' }),
});
export type WordingInput = z.input<typeof wordingInput>;

/** The typed boxes as the words kept: empty boxes and empty keys left out. */
export function wordingOf(input: z.output<typeof wordingInput>): LeagueWording {
  const kept: Partial<Record<WordKey, LeagueWord>> = {};
  for (const key of wordKeys) {
    const { one, many } = input[key];
    if (one === '' && many === '') continue;
    kept[key] = { ...(one === '' ? {} : { one }), ...(many === '' ? {} : { many }) };
  }
  return kept;
}

const storedWord = z.string().max(wordMaxLength).regex(plainWordPattern);

/** The stored document (`{ version: 1, words: {...} }`) as the words, anything odd dropped. */
export function readWording(document: unknown): LeagueWording {
  if (typeof document !== 'object' || document === null) return {};
  const words: unknown = (document as { readonly words?: unknown }).words;
  if (typeof words !== 'object' || words === null) return {};
  const kept: Partial<Record<WordKey, LeagueWord>> = {};
  for (const key of wordKeys) {
    const entry: unknown = (words as Readonly<Record<string, unknown>>)[key];
    if (typeof entry !== 'object' || entry === null) continue;
    const one = storedWord.safeParse((entry as { readonly one?: unknown }).one);
    const many = storedWord.safeParse((entry as { readonly many?: unknown }).many);
    if (!one.success && !many.success) continue;
    kept[key] = {
      ...(one.success ? { one: one.data } : {}),
      ...(many.success ? { many: many.data } : {}),
    };
  }
  return kept;
}

/** The document kept in `leagues.wording` for these words. */
export function wordingDocument(wording: LeagueWording): {
  readonly version: 1;
  readonly words: LeagueWording;
} {
  return { version: 1, words: wording };
}

/** Whether two sets of words are the same, key by key and box by box. */
export function sameWording(a: LeagueWording, b: LeagueWording): boolean {
  return wordKeys.every((key) => a[key]?.one === b[key]?.one && a[key]?.many === b[key]?.many);
}
