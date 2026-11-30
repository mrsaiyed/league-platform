// No short word has two meanings across the site (step 2.164, T-793): a table's short word
// ("PF", "GP") and its full name, spelled out in the line under the table, come in pairs of
// messages, `<key>` with `<key>Full` and `<key>.short` with `<key>`. Two pairs that share a
// short word must mean the same thing, so "PF" cannot be a team's points on the standings
// and a player's fouls in a box score.
import { describe, expect, it } from 'vitest';
import { en } from './en.ts';

type Pair = { readonly short: string; readonly full: string; readonly key: string };

/** Every short word and the full name it stands for, from the message pairs. */
function shortWordPairs(messages: Readonly<Record<string, string>>): Pair[] {
  const pairs: Pair[] = [];
  for (const [key, text] of Object.entries(messages)) {
    if (key.endsWith('Full')) {
      const short = messages[key.slice(0, -'Full'.length)];
      if (short !== undefined) pairs.push({ short, full: text, key });
    } else if (key.endsWith('.short')) {
      const full = messages[key.slice(0, -'.short'.length)];
      if (full !== undefined) pairs.push({ short: text, full, key });
    }
  }
  return pairs;
}

/** The short words that stand for more than one full name, with every name each has. */
function shortWordsWithTwoMeanings(pairs: readonly Pair[]): Record<string, string[]> {
  const meanings = new Map<string, Set<string>>();
  for (const { short, full } of pairs) {
    const key = short.trim().toUpperCase();
    meanings.set(key, (meanings.get(key) ?? new Set()).add(full.trim().toLowerCase()));
  }
  return Object.fromEntries(
    [...meanings].filter(([, names]) => names.size > 1).map(([s, names]) => [s, [...names]]),
  );
}

describe('short words across the site', () => {
  it('are found in pairs: the standings, the statistics and the box score', () => {
    const shorts = new Set(shortWordPairs(en).map((p) => p.short));
    for (const word of ['PS', 'PA', 'TP', 'GP', 'GS', 'PF', 'PTS', 'REB']) {
      expect(shorts.has(word), word).toBe(true);
    }
  });

  it('each have one meaning', () => {
    expect(shortWordsWithTwoMeanings(shortWordPairs(en))).toEqual({});
  });

  it('a short word given two meanings is caught', () => {
    const pairs = shortWordPairs({
      'standings.col.pointsFor': 'PF',
      'standings.col.pointsForFull': 'Points scored',
      'stat.fouls': 'Fouls',
      'stat.fouls.short': 'PF',
    });
    expect(shortWordsWithTwoMeanings(pairs)).toEqual({ PF: ['points scored', 'fouls'] });
  });
});
