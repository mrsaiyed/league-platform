import { defaultPages } from '@srleagues/contracts';
import { describe, expect, it } from 'vitest';
import { applyDraftEdit, draftPage } from './draft-edits.ts';

const empty = { version: 1 as const };
const ids = (pages: ReturnType<typeof applyDraftEdit>, page: 'home' | 'awards' = 'home') =>
  pages === undefined ? undefined : draftPage(pages, page).sections.map((b) => b.id);

describe('applyDraftEdit (step 2.308)', () => {
  it('starts from the page as it is drawn today and moves a block up and down', () => {
    expect(draftPage(empty, 'home')).toEqual(defaultPages.home);
    expect(ids(applyDraftEdit(empty, 'home', { kind: 'up', id: 'numbers' }))).toEqual([
      'numbers',
      'banner',
      'upcoming',
      'results',
      'standings',
      'leaders',
      'sponsors',
      'call',
    ]);
    expect(ids(applyDraftEdit(empty, 'home', { kind: 'down', id: 'sponsors' }))?.slice(-2)).toEqual(
      ['call', 'sponsors'],
    );
    // Past either end, or a block not there: nothing to do.
    expect(applyDraftEdit(empty, 'home', { kind: 'up', id: 'banner' })).toBeUndefined();
    expect(applyDraftEdit(empty, 'home', { kind: 'down', id: 'call' })).toBeUndefined();
    expect(applyDraftEdit(empty, 'home', { kind: 'remove', id: 'nope' })).toBeUndefined();
  });

  it('hides, shows and removes, and adds a block at its place with a free id', () => {
    const hidden = applyDraftEdit(empty, 'awards', { kind: 'hide', id: 'awards' });
    expect(hidden?.pages?.awards?.sections[0]).toEqual({
      id: 'awards',
      type: 'awards',
      options: {},
      hidden: true,
    });
    const shown = hidden && applyDraftEdit(hidden, 'awards', { kind: 'show', id: 'awards' });
    expect(shown?.pages?.awards?.sections[0]).toEqual({
      id: 'awards',
      type: 'awards',
      options: {},
    });
    expect(
      ids(applyDraftEdit(empty, 'awards', { kind: 'remove', id: 'awards' }), 'awards'),
    ).toEqual([]);
    const added = applyDraftEdit(empty, 'home', { kind: 'add', at: 1, type: 'awards', text: 'x' });
    expect(ids(added)?.slice(0, 3)).toEqual(['banner', 'awards-1', 'numbers']);
    const twice =
      added && applyDraftEdit(added, 'home', { kind: 'add', at: 0, type: 'awards', text: 'x' });
    expect(ids(twice)?.slice(0, 2)).toEqual(['awards-2', 'banner']);
    const text = applyDraftEdit(empty, 'awards', {
      kind: 'add',
      at: 1,
      type: 'text',
      text: 'Write here',
    });
    expect(text?.pages?.awards?.sections[1]).toEqual({
      id: 'text-1',
      type: 'text',
      options: { body: 'Write here' },
    });
    // A type the page cannot draw, or a place outside the stack, is not added.
    expect(
      applyDraftEdit(empty, 'awards', { kind: 'add', at: 0, type: 'banner', text: '' }),
    ).toBeUndefined();
    expect(
      applyDraftEdit(empty, 'awards', { kind: 'add', at: 5, type: 'text', text: 'x' }),
    ).toBeUndefined();
  });

  it('sets options from the side panel, an empty box unset and a default-on box written only when off', () => {
    const edited = applyDraftEdit(empty, 'home', {
      kind: 'options',
      id: 'banner',
      fields: { 'option-badge': 'Season 7', 'option-headline': '  ', 'option-buttons': 'on' },
    });
    expect(edited?.pages?.home?.sections[0]?.options).toEqual({
      badge: 'Season 7',
      seasonTag: false,
    });
    const counted = applyDraftEdit(empty, 'home', {
      kind: 'options',
      id: 'upcoming',
      fields: { 'option-count': '3' },
    });
    expect(counted?.pages?.home?.sections[2]?.options).toEqual({ count: 3 });
  });
});
