// The walk page says what the screens say (step 2.262, T9, T-187): every text that
// docs/operations/first-test.md quotes as a SCREEN's text must exist in the English message
// files (packages/site/src/messages/en/), so the page cannot go stale again.
//
// How a screen text is told apart from any other quote (the founder edits the page, so this
// is the whole rule): a text in STRAIGHT quotes, "like this", is a screen text and is
// checked. Anything else that needs quotation marks (what you type, the made-up names, a
// line that is built from names and numbers, words from another program or from a chat)
// is written in CURLY quotes, “like this”, and is not checked. Inside a straight quote, "…"
// stands for the part of the text that changes (a time, a name, a number). Capital letters
// do not count: some screens draw a text in capitals ("Final" shows as FINAL).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const pagePath = new URL('../docs/operations/first-test.md', import.meta.url);
const messagesDir = new URL('../packages/site/src/messages/en/', import.meta.url);

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const plain = (text) =>
  text.replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim().toLowerCase();

/** The quoted screen texts of the page, each once, as the page writes them. */
export const quotedScreenTexts = (markdown) => {
  const prose = markdown.replace(/```[\s\S]*?```/g, '').replace(/<!--[\s\S]*?-->/g, '');
  const texts = [];
  for (const found of prose.replace(/\s+/g, ' ').matchAll(/"([^"]+)"/g)) {
    if (!texts.includes(found[1])) texts.push(found[1]);
  }
  return texts;
};

/** A message as a pattern: its {placeholders} stand for any text (numbers for a count). */
const messagePattern = (message) => {
  const pieces = message.split(/(\{[^}]*\})/);
  let letters = 0;
  let narrow = true;
  const source = pieces
    .map((piece) => {
      if (!/^\{[^}]*\}$/.test(piece)) {
        letters += (piece.match(/[a-z0-9]/g) ?? []).length;
        return escape(piece);
      }
      const name = piece.slice(1, -1);
      if (/^(count|number)$/.test(name)) return '\\d+';
      if (/^word:/i.test(name)) return '[a-z]+';
      narrow = false;
      return '.+?';
    })
    .join('');
  // A message that is mostly placeholder ("{a} to {b}") would accept almost any quote.
  return narrow || letters >= 6 ? new RegExp(`^${source}$`) : null;
};

const loadMessages = async () => {
  const values = [];
  for (const file of fs.readdirSync(messagesDir).filter((name) => name.endsWith('.ts'))) {
    const module = await import(new URL(file, messagesDir));
    for (const catalog of Object.values(module)) {
      for (const value of Object.values(catalog)) {
        if (typeof value === 'string') values.push(plain(value));
      }
    }
  }
  return values;
};

/** The quoted texts that no screen text matches: a whole message, or, for a quote of
 * twelve letters or more, a part of one. */
export const textsNotOnAnyScreen = (quotes, messages) => {
  const patterns = messages.map(messagePattern).filter((pattern) => pattern !== null);
  return quotes.filter((quote) => {
    const wanted = plain(quote);
    const asPattern = new RegExp(`^${wanted.split('…').map(escape).join('.+?')}$`);
    const whole = messages.includes(wanted) || patterns.some((pattern) => pattern.test(wanted));
    const part =
      wanted.replace(/[^a-z]/g, '').length >= 12 &&
      messages.some(
        (message) => message.includes(wanted.replace(/…/g, '')) && !wanted.includes('…'),
      );
    const pieces = messages.some((message) => asPattern.test(message));
    return !(whole || part || pieces);
  });
};

test('every text the walk page quotes as a screen text is in the English message files', async () => {
  const quotes = quotedScreenTexts(fs.readFileSync(pagePath, 'utf8'));
  assert.ok(quotes.length > 100, `the page quotes ${quotes.length} texts: the reading is broken`);
  const missing = textsNotOnAnyScreen(quotes, await loadMessages());
  assert.deepEqual(
    missing,
    [],
    `first-test.md quotes these as a screen text, and no English message says so (mend the page, ` +
      `or write the quote in curly quotes if it is not a screen text): ${missing.map((text) => `"${text}"`).join(' | ')}`,
  );
});

test('a changed quoted text is found, by its words', () => {
  const missing = textsNotOnAnyScreen(
    ['Set clock to 12:00', 'Set the clock to 12:00', 'End the game?'],
    ['set clock to {clock}', 'end the game?'],
  );
  assert.deepEqual(missing, ['Set the clock to 12:00']);
});

test('a text built from names and numbers is not a screen text while it is in curly quotes', () => {
  assert.deepEqual(quotedScreenTexts('Tap “Ravens 7, Wolves 6” then "Undo".'), ['Undo']);
});

// Step 2.271: the association demo page follows the same marker (straight = screen text).
test('every text the association demo page quotes as a screen text is in the English message files', async () => {
  const page = new URL('../docs/operations/association-demo.md', import.meta.url);
  const quotes = quotedScreenTexts(fs.readFileSync(page, 'utf8'));
  assert.ok(quotes.length >= 10, `the page quotes ${quotes.length} texts: the reading is broken`);
  const missing = textsNotOnAnyScreen(quotes, await loadMessages());
  assert.deepEqual(
    missing,
    [],
    `association-demo.md quotes these as a screen text, and no English message says so: ${missing.map((text) => `"${text}"`).join(' | ')}`,
  );
});

// Step 2.295: the two walk pages, one per owner, follow the same marker. A screen text of a
// step still in its lane is excused, by that step, only while the step's lane note
// (docs/build/handover/lanes/<step>.md, which lands with it) is not on this branch: once the
// step has landed, its words must be found like any other. An excused text the page no
// longer quotes, or one already found, fails too, so the list cannot go stale.
export const walkPages = {
  'walk-moving-faraj.md': {
    2.282: [
      'Awards.',
      'Each week’s awards, the newest first.',
      'Week …',
      'Name not matched',
      'Names not matched',
    ],
  },
  'walk-an-association.md': {
    '2.290': [
      'Only basketball has live scoring. Other sports keep final scores, with draws and points as the sport usually has them. You can change any of it later.',
    ],
    2.292: ['Leagues you own', 'Draft, not published yet', 'Open now', 'All your leagues'],
    2.75: [
      'Import people and teams',
      'Download the people and teams template (CSV)',
      'People and teams file (CSV)',
      'Upload people and teams',
      'Teams to create: …',
      'Possible duplicates',
      'Add as a new person',
      'Keep these birth dates',
      'Add the people and teams',
      'The people and teams were added.',
    ],
  },
};

const landed = (step) =>
  fs.existsSync(new URL(`../docs/build/handover/lanes/${step}.md`, import.meta.url));

for (const [name, waiting] of Object.entries(walkPages)) {
  test(`every text ${name} quotes as a screen text is in the English message files`, async () => {
    const page = new URL(`../docs/operations/${name}`, import.meta.url);
    const quotes = quotedScreenTexts(fs.readFileSync(page, 'utf8'));
    assert.ok(quotes.length >= 20, `the page quotes ${quotes.length} texts: the reading is broken`);
    const missing = textsNotOnAnyScreen(quotes, await loadMessages());
    const excused = Object.entries(waiting)
      .filter(([step]) => !landed(step))
      .flatMap(([, texts]) => texts);
    const listed = Object.values(waiting).flat();
    const stale = listed.filter((text) => !quotes.includes(text) || !missing.includes(text));
    assert.deepEqual(
      stale,
      [],
      `${name}: these waiting texts are no longer quoted, or are found now: take them off the list: ${stale.map((text) => `"${text}"`).join(' | ')}`,
    );
    const unexplained = missing.filter((text) => !excused.includes(text));
    assert.deepEqual(
      unexplained,
      [],
      `${name} quotes these as a screen text, and no English message says so: ${unexplained.map((text) => `"${text}"`).join(' | ')}`,
    );
  });
}
