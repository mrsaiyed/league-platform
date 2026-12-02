import { describe, expect, it } from 'vitest';
import { asDom, FakeElement } from './fake-tree.test-helper.ts';
import { closePanelsOutside, escapePanels } from './menu-closer.tsx';

/** A page with the open phone menu (a link inside), the open account panel and a field. */
function page() {
  const menuButton = new FakeElement('summary');
  const link = new FakeElement('a');
  const menu = new FakeElement('details', 'site-menu', { open: '' }).add(menuButton, link);
  const account = new FakeElement('details', 'site-account', { open: '' }).add(
    new FakeElement('summary'),
  );
  const field = new FakeElement('input');
  const text = new FakeElement('p');
  const root = new FakeElement('body').add(menu, account, field, text);
  return { root, menu, menuButton, link, account, field, text };
}

describe('the header panels close on a tap outside, or on Escape (step 2.172, fix 1)', () => {
  it('a tap on plain text closes every open panel', () => {
    const { root, menu, account, text } = page();
    closePanelsOutside(asDom<ParentNode>(root), asDom<Node>(text));
    expect([menu.open, account.open]).toEqual([false, false]);
  });

  it('a tap inside the menu keeps the menu open and closes the other panel', () => {
    const { root, menu, account, link } = page();
    closePanelsOutside(asDom<ParentNode>(root), asDom<Node>(link));
    expect([menu.open, account.open]).toEqual([true, false]);
  });

  it('Escape with focus in the menu closes it and gives back its button', () => {
    const { root, menu, menuButton, link } = page();
    expect(escapePanels(asDom<ParentNode>(root), asDom<Node>(link))).toBe(menuButton);
    expect(menu.open).toBe(false);
  });

  it('Escape with focus in a field of the page closes the panels and leaves focus there', () => {
    const { root, menu, account, field } = page();
    expect(escapePanels(asDom<ParentNode>(root), asDom<Node>(field))).toBeNull();
    expect([menu.open, account.open]).toEqual([false, false]);
  });

  it('Escape with no panel open does nothing', () => {
    const { root, menu, account, field } = page();
    menu.open = false;
    account.open = false;
    expect(escapePanels(asDom<ParentNode>(root), asDom<Node>(field))).toBeNull();
  });
});
