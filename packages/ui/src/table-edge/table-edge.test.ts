import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { markCutCells } from './table-edge.tsx';

/** A box of a table drawn by hand: each cell its edges, the row's name cell first. */
type Box = { left: number; right: number };
const rect = ({ left, right }: Box) => ({ left, right }) as DOMRect;

function cellOf(box: Box, attributes: Record<string, string> = {}) {
  const marks = new Map<string, string>(Object.entries(attributes));
  const cell = {
    getBoundingClientRect: () => rect(box),
    getAttribute: (name: string) => marks.get(name) ?? null,
    setAttribute: (name: string, value: string) => void marks.set(name, value),
    removeAttribute: (name: string) => void marks.delete(name),
    hasAttribute: (name: string) => marks.has(name),
    parentElement: null as unknown,
    compareDocumentPosition: () => 0,
  };
  return cell;
}

/** One row: the name cell (`.ui-team-cell`), then the others, each after it in the page. */
function rowOf(name: ReturnType<typeof cellOf>, others: ReturnType<typeof cellOf>[]) {
  const row = {
    querySelector: () => name,
    firstElementChild: name,
  };
  for (const cell of [name, ...others]) cell.parentElement = row;
  // Every other cell follows the name cell (Node.DOCUMENT_POSITION_FOLLOWING).
  name.compareDocumentPosition = () => 4;
  return [name, ...others];
}

function wrapOf(box: Box, cells: ReturnType<typeof cellOf>[]) {
  return {
    getBoundingClientRect: () => rect(box),
    querySelectorAll: () => cells,
  } as unknown as Element;
}

const node = globalThis as { Node?: unknown };
const had = node.Node;
beforeAll(() => {
  node.Node = { DOCUMENT_POSITION_FOLLOWING: 4 };
});
afterAll(() => {
  node.Node = had;
});

describe('a column cut by the box edge is hidden until whole (T-794)', () => {
  it('hides a number its box cuts, and never a cell across several columns (step 2.197)', () => {
    // A phone's box 0 to 300, the name column 0 to 160 staying put.
    const name = cellOf({ left: 0, right: 160 });
    const whole = cellOf({ left: 160, right: 220 });
    const cut = cellOf({ left: 280, right: 340 });
    const note = cellOf({ left: 160, right: 460 }, { colspan: '5' });
    const wrap = wrapOf({ left: 0, right: 300 }, rowOf(name, [whole, cut, note]));
    note.setAttribute('data-cut', '');
    markCutCells(wrap);
    expect(whole.hasAttribute('data-cut')).toBe(false);
    expect(cut.hasAttribute('data-cut')).toBe(true);
    // "Did not play" across the numbers: wider than the box, crossing its edge, still drawn.
    expect(note.hasAttribute('data-cut')).toBe(false);
    expect(name.hasAttribute('data-cut')).toBe(false);
  });
});
