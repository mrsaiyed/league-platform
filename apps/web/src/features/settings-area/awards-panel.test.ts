// League settings → Awards, drawn (step 2.346, from 2.329's review): the kept names' intro
// is true for the one reading it. An editor who may read people reads each name and is told
// only those who may see people read them; one who may not is shown where each name is kept,
// never the name, and is not told the names are kept "for you" (S-363).
import type { AwardsView } from '@srleagues/core';
import { catalogs } from '@srleagues/site';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AwardsPanel } from './awards-panel.tsx';

const en = catalogs['en'] ?? {};
const words = (key: string) => {
  const found = en[key];
  if (found === undefined) throw new Error(`No message ${key}`);
  return renderToStaticMarkup(createElement('span', null, found)).slice(6, -7);
};

const note = {
  awardId: 'a1',
  seasonName: 'Spring',
  roundNumber: 2,
  typeName: 'Player of the week',
  seasonInBin: false,
};
const league = { id: 'L1', slug: 'north-valley' };

const draw = (shown: AwardsView) =>
  renderToStaticMarkup(createElement(AwardsPanel, { league, shown, mayChange: true }));

describe('AwardsPanel, the names not matched', () => {
  it('tells an editor who may read people who else reads the names, and shows them', () => {
    const html = draw({
      types: [],
      notes: [{ ...note, note: 'Zainab Q.' }],
      mayEdit: true,
      seesPeople: true,
    });
    expect(html).toContain(words('adminSettings.awards.notesIntro'));
    expect(html).toContain('Zainab Q.');
    expect(html).not.toContain(words('adminSettings.awards.notesIntroWithheld'));
  });

  it('tells an editor who may not read people why no name is shown, and no "for you"', () => {
    const html = draw({
      types: [],
      notes: [{ ...note, withheld: true }],
      mayEdit: true,
      seesPeople: false,
    });
    expect(html).toContain(words('adminSettings.awards.notesIntroWithheld'));
    expect(html).toContain(words('adminSettings.awards.noteWithheld'));
    expect(html).not.toContain(words('adminSettings.awards.notesIntro'));
    expect(html).not.toContain('for you');
  });

  it('no intro claims the names are kept for the reader only', () => {
    for (const key of [
      'adminSettings.awards.notesIntro',
      'adminSettings.awards.notesIntroWithheld',
    ]) {
      expect(words(key)).not.toMatch(/for you only/);
      expect(words(key)).toMatch(/only those who may see the league’s people/i);
    }
  });
});
