// The practice transfer's own reads name the league (CLAUDE.md: no query without a
// league ID; review of step 2.260, L1). The file runs as the tables' owner, outside the
// fence, so the two-league test cannot see a read that leaves the league out: this reads
// each SQL text the file sends and wants the league named in it.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const source = readFileSync(new URL('./transfer-into-draft-league.ts', import.meta.url), 'utf8');
const sqlTexts = [...source.matchAll(/'((?:select|update|insert|delete)\b[^']*)'/gi)].map(
  (match) => match[1] ?? '',
);

describe('transferIntoDraftLeague', () => {
  it('sends its own reads, and every one of them names the league', () => {
    expect(sqlTexts.length).toBeGreaterThanOrEqual(2);
    for (const sql of sqlTexts) expect(sql).toMatch(/\bleague_id = \$1\b/);
  });
});
