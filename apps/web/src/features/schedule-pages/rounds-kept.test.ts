import { describe, expect, it } from 'vitest';
import { asDom, FakeElement } from '../shell/fake-tree.test-helper.ts';
import { drawnStates, openStates, restoreStates } from './rounds-kept.tsx';

/** A schedule as drawn: each round by its own name, open or not. */
function schedule(rounds: readonly (readonly [string, boolean])[]) {
  const root = new FakeElement('main');
  for (const [id, open] of rounds) {
    root.add(
      new FakeElement('details', 'ui-group', { 'data-group': id, ...(open ? { open: '' } : {}) }),
    );
  }
  return root;
}
const states = (root: FakeElement) =>
  root.querySelectorAll('details.ui-group').map((r) => [r.getAttribute('data-group'), r.open]);

describe("a schedule's rounds keep their state by name (step 2.172, fix 1)", () => {
  it('a visitor opens a closed round: it is open again when the page is drawn the same way', () => {
    const before = schedule([
      ['r1', false],
      ['r2', true],
    ]);
    const drawn = drawnStates(asDom<ParentNode>(before));
    before.querySelectorAll('details.ui-group')[0]!.open = true;
    const kept = JSON.parse(JSON.stringify(openStates(asDom<ParentNode>(before), drawn)));
    const after = schedule([
      ['r1', false],
      ['r2', true],
    ]);
    restoreStates(asDom<ParentNode>(after), kept);
    expect(states(after)).toEqual([
      ['r1', true],
      ['r2', true],
    ]);
  });

  it('rounds kept by name, not place: a round added in front changes nothing else', () => {
    const kept = { r1: { open: true, drawn: false }, r2: { open: false, drawn: true } };
    const after = schedule([
      ['r0', false],
      ['r1', false],
      ['r2', true],
    ]);
    restoreStates(asDom<ParentNode>(after), kept);
    expect(states(after)).toEqual([
      ['r0', false],
      ['r1', true],
      ['r2', false],
    ]);
  });

  it("a new week the season's rule opens keeps the page's drawing, not last week's state", () => {
    // Kept last week: r1 open as drawn, r2 closed as drawn. This week the page opens r2.
    const kept = { r1: { open: true, drawn: true }, r2: { open: false, drawn: false } };
    const after = schedule([
      ['r1', false],
      ['r2', true],
    ]);
    restoreStates(asDom<ParentNode>(after), kept);
    expect(states(after)).toEqual([
      ['r1', false],
      ['r2', true],
    ]);
  });

  it('a broken or old (list) value is ignored', () => {
    for (const kept of [
      [true, false],
      null,
      'x',
      { r1: true },
      { r1: { open: 'yes', drawn: false } },
    ]) {
      const after = schedule([['r1', false]]);
      restoreStates(asDom<ParentNode>(after), kept);
      expect(states(after)).toEqual([['r1', false]]);
    }
  });
});
