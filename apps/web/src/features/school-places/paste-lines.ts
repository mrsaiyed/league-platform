// A pasted list of where schools are (step 2.354, S-416): a line each, the school's name
// (or a team's in no school), then its ZIP code or "Town, ST". The name is the longest of
// the season's names the line starts with, in any letter case, followed by a comma, a tab,
// a colon or a space; what follows is the place. A line naming none of them is given back
// unsaved, as is a name with nothing after it. Blank lines are skipped.

/** One school or team in no school the page lists, by its own key. */
export type PlaceTarget = { readonly key: string; readonly name: string };

export type PastedLine =
  | { readonly line: string; readonly key: string; readonly name: string; readonly place: string }
  | { readonly line: string; readonly problem: 'no-name' | 'no-place' };

/** Most lines a paste is read for: a league's season has far fewer schools (T-1125). */
export const mostPastedLines = 400;

const fold = (text: string) => text.normalize('NFKC').toLocaleLowerCase('en-US');

export function readPastedLines(
  text: string,
  targets: readonly PlaceTarget[],
): readonly PastedLine[] {
  const byLength = [...targets].sort((a, b) => b.name.length - a.name.length);
  const read: PastedLine[] = [];
  for (const raw of text.split(/\r\n|\r|\n/u).slice(0, mostPastedLines)) {
    const line = raw.replace(/\s+/gu, ' ').trim();
    if (line === '') continue;
    const folded = fold(line);
    const target = byLength.find((t) => {
      const name = fold(t.name.trim());
      if (!folded.startsWith(name)) return false;
      const next = line.charAt(name.length);
      return next === '' || /[\s,:;\t]/u.test(next);
    });
    if (target === undefined) {
      read.push({ line, problem: 'no-name' });
      continue;
    }
    const place = line
      .slice(fold(target.name.trim()).length)
      .replace(/^[\s,:;]+/u, '')
      .trim();
    read.push(
      place === ''
        ? { line, problem: 'no-place' }
        : { line, key: target.key, name: target.name, place },
    );
  }
  return read;
}
