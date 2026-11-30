// Step 2.231 (D-L11, T-804): "public" and "decided" are written out once. Every query file
// (in queries/) that asks either question takes the words from shown-statuses.ts; this fails, naming the
// file, if one writes the pair out by hand again.
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  DummyDriver,
  Kysely,
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler,
} from 'kysely';
import { describe, expect, it } from 'vitest';
import {
  decidedGameList,
  decidedGameStatuses,
  publicSeasonList,
  publicSeasonStatuses,
} from './shown-statuses.ts';

// The lists live here in db/ because they run no SQL of their own; the files checked are
// the queries beside this folder.
const folder = fileURLToPath(new URL('../queries/', import.meta.url));
const queryFiles = readdirSync(folder).filter(
  (name) => name.endsWith('.ts') && !name.includes('.test'),
);
// Exactly the pair: a longer list (a game not yet started) means something else.
const byHand = [/[[(]\s*'active',\s*'completed'\s*[\])]/, /[[(]\s*'final',\s*'forfeit'\s*[\])]/];
const dummy = new Kysely<unknown>({
  dialect: {
    createAdapter: () => new PostgresAdapter(),
    createDriver: () => new DummyDriver(),
    createIntrospector: (db) => new PostgresIntrospector(db),
    createQueryCompiler: () => new PostgresQueryCompiler(),
  },
});

describe('what "public" and "decided" mean (T-804)', () => {
  it('says it once', () => {
    expect(publicSeasonStatuses).toEqual(['active', 'completed']);
    expect(decidedGameStatuses).toEqual(['final', 'forfeit']);
  });

  it('writes the same words as SQL text', () => {
    const text = (list: typeof publicSeasonList) => list.compile(dummy).sql;
    expect(text(publicSeasonList)).toBe("('active', 'completed')");
    expect(text(decidedGameList)).toBe("('final', 'forfeit')");
  });

  it('is never written out by hand in a query', () => {
    expect(queryFiles.length).toBeGreaterThan(100);
    const found = queryFiles.filter((name) => {
      const text = readFileSync(`${folder}${name}`, 'utf8');
      return byHand.some((pattern) => pattern.test(text));
    });
    expect(found).toEqual([]);
  });
});
