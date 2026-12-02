// The blocks depend on the pages, never the other way (step 2.307): a page reads its data
// and hands it to a `draw` the route gives it, and the route imports the blocks. This
// follows every import between the web app's feature folders, types included, and proves
// no folder the blocks reach leads back to them.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const features = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function filesOf(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) return filesOf(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

/** Each feature folder and the feature folders its (non-test) files import, types included. */
function featureGraph(): Map<string, Set<string>> {
  const graph = new Map<string, Set<string>>();
  for (const file of filesOf(features)) {
    const from = relative(features, file).split(sep)[0] ?? '';
    const edges = graph.get(from) ?? new Set<string>();
    graph.set(from, edges);
    for (const match of readFileSync(file, 'utf8').matchAll(/from\s+'(\.[^']+)'/g)) {
      const target = relative(features, resolve(dirname(file), match[1] ?? ''));
      const to = target.split(sep)[0] ?? '';
      if (!target.startsWith('..') && to !== from) edges.add(to);
    }
  }
  return graph;
}

function reaches(graph: Map<string, Set<string>>, start: string, goal: string): string[] | null {
  const seen = new Set<string>();
  const walk = (at: string, path: string[]): string[] | null => {
    for (const next of graph.get(at) ?? []) {
      if (next === goal) return [...path, next];
      if (seen.has(next)) continue;
      seen.add(next);
      const found = walk(next, [...path, next]);
      if (found !== null) return found;
    }
    return null;
  };
  return walk(start, [start]);
}

describe('site-blocks and the pages', () => {
  const graph = featureGraph();

  it('the blocks import the pages they draw', () => {
    const blocks = graph.get('site-blocks') ?? new Set();
    for (const page of ['schedule-pages', 'awards-pages', 'stats-pages', 'team-pages']) {
      expect(blocks.has(page)).toBe(true);
    }
  });

  it('no feature folder imports the blocks, so no import leads back to them', () => {
    const importers = [...graph].filter(([, to]) => to.has('site-blocks')).map(([from]) => from);
    expect(importers).toEqual([]);
    expect(reaches(graph, 'site-blocks', 'site-blocks')).toBeNull();
  });
});
