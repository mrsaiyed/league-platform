// Step 2.330 (T-1029): the league site's own width rules that the mirror's blocks use answer
// Edit site's frame inside it, as the shared pieces' rules do (packages/ui frame-css.ts).
// Every width rule of league-site.css is either guarded and twinned, or styles only parts
// the mirror never draws (the header, the footer, pages other than Home and Awards).
import { readFileSync } from 'node:fs';
import { frameClass } from '@srleagues/ui';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../../app/[league]/league-site.css', import.meta.url), 'utf8')
  // Comments say what a rule is for; they are not compared.
  .replace(/\/\*[\s\S]*?\*\//g, '');
const guard = `:where(:not(.${frameClass} *))`;

/** Every `@media` or `@container` block whose condition asks the width, in order. */
function widthBlocks(text: string): { kind: string; query: string; body: string }[] {
  const found: { kind: string; query: string; body: string }[] = [];
  const head = /@(media|container ui-frame) ([^{]*-width[^{]*)\{/g;
  for (let match = head.exec(text); match !== null; match = head.exec(text)) {
    let depth = 1;
    let at = head.lastIndex;
    for (; depth > 0; at += 1) depth += text[at] === '{' ? 1 : text[at] === '}' ? -1 : 0;
    found.push({
      kind: match[1] ?? '',
      query: (match[2] ?? '').trim(),
      body: text.slice(head.lastIndex, at - 1),
    });
  }
  return found;
}

/** Selectors the mirror never draws: the frame of a page and the pages it does not mirror. */
const notMirrored =
  /^(?:\.league-site$|\.site-(?:header|brand|menu|season|account|tabs|footer|sign-in)|\[dir='rtl'\] \.site-|\.stats-|\.team-|\.game-tables)/;
const selectorsOf = (body: string): string[] =>
  [...body.matchAll(/(?:^|[;{}])\s*([^;{}]+?)\s*\{/g)].flatMap((m) =>
    (m[1] ?? '').split(',').map((one) => one.trim()),
  );

describe("league-site.css answers Edit site's frame (step 2.330, T-1029)", () => {
  const blocks = widthBlocks(css);

  it('each guarded width rule is followed by its frame twin, the same rules unguarded', () => {
    const twins = blocks.filter((block) => block.kind !== 'media');
    expect(twins.length).toBeGreaterThanOrEqual(6);
    for (const twin of twins) {
      const rule = blocks[blocks.indexOf(twin) - 1];
      expect(rule?.kind).toBe('media');
      expect(rule?.query).toBe(twin.query);
      expect(rule?.body.replaceAll(guard, '').replace(/\s+/g, ' ')).toBe(
        twin.body.replace(/\s+/g, ' '),
      );
      for (const selector of selectorsOf(rule?.body ?? '')) expect(selector).toContain(guard);
    }
  });

  it('a width rule with no twin styles only what the mirror never draws', () => {
    const lone = blocks.filter(
      (block, at) => block.kind === 'media' && blocks[at + 1]?.kind === 'media',
    );
    const last = blocks.at(-1);
    if (last?.kind === 'media') lone.push(last);
    expect(lone.length).toBeGreaterThan(0);
    for (const block of lone) {
      for (const selector of selectorsOf(block.body)) {
        expect(selector, `${block.query}: ${selector}`).toMatch(notMirrored);
      }
    }
  });
});
