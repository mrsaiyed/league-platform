// The Design panel's boxes read into a design (step 2.314): what is kept, what is refused,
// and the contrast refusal (S-318).
import { startingDesign } from '@srleagues/contracts';
import { describe, expect, it } from 'vitest';
import { checkedDesign, designFieldsOf, designOfFields, firstUnreadable } from './design-fields.ts';

const crest = startingDesign('heritage-navy');
const boxes = designFieldsOf(crest);

describe('the Design panel’s boxes', () => {
  it('give back the same design they were drawn from, its backdrop and spacing kept', () => {
    expect(designOfFields(crest, boxes)).toEqual({
      ...crest,
      colors: { ...crest.colors, highlight: crest.colors.highlight ?? crest.colors.accent },
    });
    expect(designOfFields(crest, boxes)?.backdrop).toBe('geometric');
  });

  it('take a new background, light or dark, fonts, corners and cards', () => {
    const checked = checkedDesign(crest, {
      ...boxes,
      'color-background': '#0A1A2B',
      base: 'dark',
      'font-heading': 'oswald',
      'font-body': 'inter',
      corners: 'round',
      cards: 'raised',
    });
    expect(checked).toMatchObject({
      ok: true,
      design: {
        colors: { background: '#0a1a2b' },
        fonts: { heading: 'oswald', body: 'inter' },
        corners: 'round',
        cards: 'raised',
      },
    });
  });

  it('refuse a box that is not a color or not on a list, saving nothing', () => {
    for (const wrong of [
      { 'color-text': 'red' },
      { 'color-panel': '#fff;}body{' },
      { 'font-body': 'comic-sans' },
      { corners: 'blob' },
      { base: 'grey' },
      { 'color-accent': undefined },
    ]) {
      expect(checkedDesign(crest, { ...boxes, ...wrong }), JSON.stringify(wrong)).toEqual({
        ok: false,
        code: 'invalid-input',
      });
    }
  });

  it('leave the contrast refusal to core, and word the pair for the page (S-318, T-970)', () => {
    // Cream text on a cream page: about 1.1 to 1. The boxes' design is read as it is; core's
    // save and publish commands refuse it (their own tests), and the page names the pair.
    const checked = checkedDesign(crest, { ...boxes, 'color-background': '#f0ead8' });
    expect(checked.ok).toBe(true);
    const unreadable = firstUnreadable(checked.ok ? checked.design : crest);
    expect(unreadable).toMatchObject({ pair: 'text-background' });
    expect(unreadable?.ratio).toBeLessThan(4.5);
    // A dark highlight on the dark page is named too.
    const dark = checkedDesign(crest, { ...boxes, 'color-highlight': '#101820' });
    expect(firstUnreadable(dark.ok ? dark.design : crest)).toMatchObject({
      pair: 'highlight-background',
    });
  });

  it('let every starting design through as it is', () => {
    for (const key of ['crest', 'crest-light', 'clean-court', 'association'] as const) {
      const design = startingDesign(key);
      expect(checkedDesign(design, designFieldsOf(design)).ok, key).toBe(true);
      expect(firstUnreadable(design), key).toBeUndefined();
    }
  });
});
