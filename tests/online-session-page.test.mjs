// The online session is on one page (step 2.331, T-1037): every open item under "Needs the
// founder" in docs/build/STATUS.md that names the test copy must appear on
// docs/operations/new-test-copy.md, so the session with the founder is never assembled from a
// status file again (the stage 2 report, finding F1).
//
// What "appears" means, mechanically (the lead rewrites items often, so this is the whole
// rule): every step number (2.124), every technical decision (T-270) and every operations
// page (restore-the-database.md) the item names must be named on the page too. An item that
// names none of these must have its opening words, up to its first colon or full stop, on
// the page. An item is a top-level "- " line of that section with its indented lines; one
// ticked "- [x]" is done and is not asked for.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const statusPath = new URL('../docs/build/STATUS.md', import.meta.url);
const pagePath = new URL('../docs/operations/new-test-copy.md', import.meta.url);

const stepNumber = /(?<![\d.])2\.\d{1,3}(?!\d|\.\d)/g;
const decision = /(?<![A-Za-z0-9-])T-\d+(?!\d)/g;
const operationsPage = /docs\/operations\/([a-z0-9-]+\.md)/g;

/** The open items of the "Needs the founder" section that name the test copy. */
export const testCopyItems = (statusText) => {
  const lines = statusText.split('\n');
  const start = lines.findIndex((line) => line.trim() === '## Needs the founder');
  if (start === -1) return null;
  const items = [];
  for (const line of lines.slice(start + 1)) {
    if (line.startsWith('## ')) break;
    if (line.startsWith('- ')) items.push(line);
    else if (/^\s+\S/.test(line) && items.length > 0) items[items.length - 1] += ` ${line.trim()}`;
  }
  return items.filter((item) => !/^- \[x\]/i.test(item) && /test copy/i.test(item));
};

/** What the page must name for one item: its marks, or else its opening words. */
export const marksOf = (item) => {
  const marks = new Set([
    ...(item.match(stepNumber) ?? []),
    ...(item.match(decision) ?? []),
    ...[...item.matchAll(operationsPage)].map((found) => found[1]),
  ]);
  if (marks.size > 0) return { marks: [...marks], words: null };
  const opening = item
    .replace(/^- (\[ \] )?/, '')
    .replace(/\*\*/g, '')
    .split(/[:.]/)[0]
    .trim();
  return { marks: [], words: opening };
};

const named = (pageText, mark) => {
  if (/^2\./.test(mark)) {
    const escaped = mark.replace('.', '\\.');
    return new RegExp(`(?<![\\d.])${escaped}(?!\\d|\\.\\d)`).test(pageText);
  }
  if (/^T-/.test(mark)) return new RegExp(`(?<![A-Za-z0-9-])${mark}(?!\\d)`).test(pageText);
  return pageText.includes(mark);
};

/** The items the page leaves out, each with what it fails to name. */
export const itemsNotOnPage = (items, pageText) => {
  const plainPage = pageText.replace(/\s+/g, ' ').toLowerCase();
  const missing = [];
  for (const item of items) {
    const { marks, words } = marksOf(item);
    const absent =
      words === null
        ? marks.filter((mark) => !named(pageText, mark))
        : plainPage.includes(words.replace(/\s+/g, ' ').toLowerCase())
          ? []
          : [`“${words}”`];
    if (absent.length > 0) missing.push({ item: item.slice(0, 120), absent });
  }
  return missing;
};

test('every "Needs the founder" item naming the test copy is on the online session page', () => {
  const items = testCopyItems(fs.readFileSync(statusPath, 'utf8'));
  assert.ok(items !== null, 'STATUS.md has no "## Needs the founder" section');
  assert.ok(items.length > 0, 'no open item names the test copy: the rule would check nothing');
  const missing = itemsNotOnPage(items, fs.readFileSync(pagePath, 'utf8'));
  assert.deepEqual(
    missing,
    [],
    `docs/operations/new-test-copy.md does not name what these items name (add each to the page's index of founder items):\n${missing
      .map((m) => `- ${m.item}…: ${m.absent.join(', ')}`)
      .join('\n')}`,
  );
});

test('the rule finds what an item names and refuses a page that leaves it out', () => {
  const status = [
    '# Build status',
    '## Needs the founder',
    '- [ ] **Live updates on the test copy (steps 2.124 and 2.116 part 1).** See T-991 and',
    '  `docs/operations/render-test-copy.md`.',
    '- [x] The test copy’s sign-in settings: checked (step 2.999).',
    '- [ ] Google sign-in: off on the test copy.',
    '- [ ] A lawyer’s question, nothing about the copy (step 2.500).',
    '## Done',
    '- [ ] On the test copy, but in another section (step 2.777).',
  ].join('\n');
  const items = testCopyItems(status);
  assert.equal(
    items.length,
    2,
    'a ticked item, an item not naming the copy and another section are left out',
  );
  assert.deepEqual(marksOf(items[0]).marks, ['2.124', '2.116', 'T-991', 'render-test-copy.md']);
  assert.deepEqual(marksOf(items[1]), { marks: [], words: 'Google sign-in' });
  // A step number is matched whole: 2.12 or 2.1240 is not 2.124.
  const page = 'Steps 2.12 and 2.1240, T-9910, render-test-copy.md; google   SIGN-IN is off.';
  assert.deepEqual(itemsNotOnPage(items, page), [
    { item: items[0].slice(0, 120), absent: ['2.124', '2.116', 'T-991'] },
  ]);
  assert.deepEqual(itemsNotOnPage(items, `${page} 2.124, 2.116 and T-991.`), []);
  assert.equal(testCopyItems('# no such section'), null);
});
