// What "Start a league" on the account page (step 2.289, T-923, S-284) is asked, checked
// before anything is made: the league's name and its short name, by the same rules and with
// the same kinds of problem as the staff tool's planNewLeague (P3 §8): a short name of our
// own words is "blocked", one on the offensive list "offensive". A short name left empty is
// made from the name (suggestedShortName). Everything else the set-up asks (step 2.269).
// Pure: it reads nothing and makes nothing; the command checks everything again.
import { isBlockedShortName, isSystemShortName, shortNameSchema } from '../short-names.ts';

export type StartLeagueField = 'name' | 'shortName';

export type StartLeagueProblem = {
  readonly field: StartLeagueField;
  readonly problem: 'missing' | 'invalid' | 'blocked' | 'offensive';
};

export type StartLeaguePlanResult =
  | { readonly ok: true; readonly plan: { readonly name: string; readonly slug: string } }
  | { readonly ok: false; readonly problems: readonly StartLeagueProblem[] };

/**
 * Characters a league's name may not hold (T-923, L5 of the step's look): control
 * characters (a line break, a tab), the marks and overrides that turn text's direction
 * (U+061C, U+200E, U+200F, U+202A to U+202E, U+2066 to U+2069) and the invisible spaces
 * (U+200B, U+2060, U+FEFF). A name typed by a stranger goes into mail subjects and our
 * staff's tools, where these make one name look like another. The joiners U+200C and
 * U+200D stay: real writing (Persian, emoji) needs them.
 */
const hiddenInName = /[\p{Cc}\u061C\u200B\u200E\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/u;

/** True when a league's name holds none of the characters above. */
export function nameHasNoHiddenCharacters(name: string): boolean {
  return !hiddenInName.test(name);
}

/** The longest short name (short-names.ts: 3 to 40). */
const longest = 40;

/**
 * A short name made from a league's name: lower case, letters and numbers with one hyphen
 * between words, at most 40 long. "Lakeside Schools" becomes "lakeside-schools". Empty
 * when the name has fewer than three such letters: then the person types one.
 */
export function suggestedShortName(name: string): string {
  const slug = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, longest)
    .replace(/-+$/, '');
  return slug.length >= 3 ? slug : '';
}

/** Checks both answers at once, so both problems are told together. */
export function planStartedLeague(answers: {
  readonly name: string;
  readonly shortName: string;
}): StartLeaguePlanResult {
  const problems: StartLeagueProblem[] = [];
  const name = answers.name.trim();
  if (name === '') problems.push({ field: 'name', problem: 'missing' });
  else if (name.length > 120 || !nameHasNoHiddenCharacters(name)) {
    problems.push({ field: 'name', problem: 'invalid' });
  }
  const typed = answers.shortName.trim().toLowerCase();
  const slug = typed === '' ? suggestedShortName(name) : typed;
  if (slug === '') {
    if (name !== '') problems.push({ field: 'shortName', problem: 'missing' });
  } else if (!shortNameSchema.safeParse(slug).success) {
    problems.push({ field: 'shortName', problem: 'invalid' });
  } else if (isSystemShortName(slug)) {
    problems.push({ field: 'shortName', problem: 'blocked' });
  } else if (isBlockedShortName(slug)) {
    problems.push({ field: 'shortName', problem: 'offensive' });
  }
  return problems.length > 0 ? { ok: false, problems } : { ok: true, plan: { name, slug } };
}
