// The practice transfer's own reads name the league (CLAUDE.md: no query without a
// league ID; review of step 2.260, L1). The file runs as the tables' owner, outside the
// fence, so the two-league test cannot see a read that leaves the league out: this reads
// each SQL text the file sends and wants the league named in it. And run on a database
// that already holds the seed leagues, it changes no row of theirs (T-65): the isolation
// coverage test's reviewed reason for it rests on that case.
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { describe, expect, it } from 'vitest';
import { applyMigrations } from '../migrations/apply-migrations.ts';
import { pgliteDriver } from '../migrations/pglite-driver.ts';
import { ids, sampleExport } from '../transfers/source-transfer-sample.test-helper.ts';
import { seedLeaguesInto } from './seed-leagues.ts';
import { transferIntoDraftLeague, transferredLeague } from './transfer-into-draft-league.ts';

const source = readFileSync(new URL('./transfer-into-draft-league.ts', import.meta.url), 'utf8');
const sqlTexts = [...source.matchAll(/'((?:select|update|insert|delete)\b[^']*)'/gi)].map(
  (match) => match[1] ?? '',
);

describe('transferIntoDraftLeague', () => {
  it('sends no SQL of its own: the transfer leaves the seasons ready to show (S-226)', () => {
    // Since step 2.268 the transfer itself gives the seasons rules and opens them, so the
    // file no longer reads a season; any SQL it sends again must name the league.
    expect(sqlTexts).toEqual([]);
    for (const sql of sqlTexts) expect(sql).toMatch(/\bleague_id = \$1\b/);
  });
});

/** Every row of every table with a league column, outside one league, as text. */
async function rowsOutside(pglite: PGlite, leagueId: string | null) {
  const tables = await pglite.query<{ table_name: string }>(
    `select table_name from information_schema.columns
      where table_schema = 'public' and column_name = 'league_id'
        and table_name in (select table_name from information_schema.tables
                            where table_schema = 'public' and table_type = 'BASE TABLE')
      order by table_name`,
  );
  const out: Record<string, string[]> = {};
  for (const { table_name: table } of tables.rows) {
    const rows = await pglite.query<{ row: string }>(
      `select t::text as row from ${table} t
        where t.league_id is distinct from $1::uuid order by 1`,
      [leagueId],
    );
    out[table] = rows.rows.map((r) => r.row);
  }
  return out;
}

describe('transferIntoDraftLeague beside other leagues (T-65)', () => {
  it('fills only the draft league it made: every other league is as it was', async () => {
    const pglite = new PGlite();
    try {
      const built = await applyMigrations(pgliteDriver(pglite));
      expect(built.ok).toBe(true);
      await seedLeaguesInto(pglite);
      const before = await rowsOutside(pglite, null);
      // Two leagues or more already there, with seasons, for it to leave alone.
      expect((before['seasons'] ?? []).length).toBeGreaterThanOrEqual(2);
      const leagues = await pglite.query<{ n: number }>('select count(*)::int as n from leagues');
      expect(leagues.rows[0]?.n ?? 0).toBeGreaterThanOrEqual(2);

      const data = {
        ...sampleExport(),
        siteTexts: [
          {
            id: '00000000-0000-4000-8000-000000000981',
            key: 'hero_badge',
            value: 'Made-up Badge',
            seasonId: ids.s2,
          },
          {
            id: '00000000-0000-4000-8000-000000000982',
            key: 'season_tag',
            value: 'A made-up line',
            seasonId: ids.s2,
          },
        ],
      };
      const done = await transferIntoDraftLeague(pglite, { data, waiting: [] });
      expect(done).toMatchObject({ ok: true });
      const made = await pglite.query<{ id: string }>('select id from leagues where slug = $1', [
        transferredLeague.slug,
      ]);
      const draftId = made.rows[0]?.id ?? '';
      const games = await pglite.query<{ n: number }>(
        'select count(*)::int as n from games where league_id = $1',
        [draftId],
      );
      // It did reach its own league: a case that wrote nothing would prove nothing.
      expect(games.rows[0]?.n ?? 0).toBeGreaterThan(0);
      expect(await rowsOutside(pglite, draftId)).toEqual(before);
      // The league opens in the look made for a league moved in from an older site (2.306).
      const looks = await pglite.query<{ starting_design: string; design: { backdrop?: string } }>(
        'select starting_design, design from site_releases where league_id = $1 order by number',
        [draftId],
      );
      // The first release, and the one the practice start's publish of its pages made (T-956).
      expect(looks.rows).toHaveLength(2);
      for (const look of looks.rows) {
        expect(look.starting_design).toBe('heritage-navy');
        expect(look.design.backdrop).toBe('geometric');
      }
      // The practice start leaves the old site's order in the draft (step 2.309) and, as the
      // site never had pages published by a person, publishes it (T-956): a visitor sees it.
      type Doc = { pages: Record<string, { sections: { id: string; options: object }[] }> };
      const site = await pglite.query<{ draft: Doc; published: unknown }>(
        `select s.pages_draft as draft, r.pages as published
         from sites s join site_releases r on r.id = s.published_release_id
         where s.league_id = $1`,
        [draftId],
      );
      const draft = site.rows[0]?.draft;
      expect(draft?.pages['home']?.sections.map((b) => b.id).slice(0, 9)).toEqual([
        'banner',
        'numbers',
        'champion',
        'results',
        'standings',
        'bracket',
        'week-awards',
        'season-awards',
        'trophy',
      ]);
      expect(draft?.pages['home']?.sections[0]?.options).toEqual({
        badge: 'Made-up Badge',
        line: 'A made-up line',
      });
      expect(draft?.pages['awards']?.sections.map((b) => b.id)).toEqual([
        'champion',
        'week-awards',
        'season-awards',
      ]);
      expect(site.rows[0]?.published).toEqual(draft);
    } finally {
      await pglite.close();
    }
  }, 120_000);
});
