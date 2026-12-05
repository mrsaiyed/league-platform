'use client';
// A column is shown whole or not at all (step 2.164, T-794): in a box narrower than its
// table, the column its far edge cuts would read as a wrong number ("155" as "15"), so each
// cell of that column is hidden until the box is scrolled to show it whole. Drawn once per
// page; it watches every table box (`.ui-table-wrap`) as the page is laid out, resized and
// scrolled. Without scripts the table scrolls as before.
import { useEffect } from 'react';

const wraps = 'div.ui-table-wrap';

/** The cell of a row that stays put while the numbers scroll under it: the team's or
 *  player's name (`.ui-team-cell`, which in the standings comes after the Place), else the
 *  row's first cell. */
export function fixedCellOf(row: Element | null): Element | null {
  if (row === null) return null;
  return row.querySelector(':scope > .ui-team-cell') ?? row.firstElementChild;
}

/** Marks with `data-cut` each cell that crosses its box's end edge, or its start edge: the
 *  box's own, or the name column's that stays over it. A cell across several columns holds
 *  words, never one number to misread ("Did not play" across a box score's numbers), and is
 *  always wider than a phone's box, so it is never hidden (step 2.197). */
export function markCutCells(wrap: Element): void {
  const box = wrap.getBoundingClientRect();
  for (const cell of wrap.querySelectorAll('td, th')) {
    const fixed = fixedCellOf(cell.parentElement);
    if (cell === fixed) continue;
    if (Number(cell.getAttribute('colspan') ?? '1') > 1) {
      cell.removeAttribute('data-cut');
      continue;
    }
    // A cell before the fixed one (the Place) scrolls out under the box's own edge; one
    // after it, under the fixed cell's far edge once that stays put.
    const after =
      fixed !== null &&
      (fixed.compareDocumentPosition(cell) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    const name = after ? fixed.getBoundingClientRect() : undefined;
    const start = Math.max(box.left, name?.right ?? box.left);
    const r = cell.getBoundingClientRect();
    const cut =
      (r.left < start - 0.5 && r.right > start + 0.5) ||
      (r.right > box.right + 0.5 && r.left < box.right - 0.5);
    if (cut) cell.setAttribute('data-cut', '');
    else cell.removeAttribute('data-cut');
  }
}

/** Scrolls `wrap` so the cell holding `target` (a sort button the keyboard reached) stands
 *  clear of the name column that stays put over the box's start. The box's own scroll
 *  padding keeps half of it clear, but the name column can take more than half of a phone's
 *  box (two fifths and what is left after the whole columns, `.ui-stats`). */
export function scrollClearOfFixed(wrap: Element, target: Element): void {
  const cell = target.closest('td, th');
  const fixed = fixedCellOf(cell?.parentElement ?? null);
  if (cell === null || fixed === null || cell === fixed || fixed.contains(target)) return;
  if ((fixed.compareDocumentPosition(cell) & Node.DOCUMENT_POSITION_FOLLOWING) === 0) return;
  const rtl = getComputedStyle(wrap).direction === 'rtl';
  const name = fixed.getBoundingClientRect();
  const r = cell.getBoundingClientRect();
  const covered = rtl ? r.right - name.left : name.right - r.left;
  if (covered > 0.5) wrap.scrollLeft += rtl ? covered : -covered;
}

export function TableEdge() {
  useEffect(() => {
    const markAll = () => document.querySelectorAll(wraps).forEach(markCutCells);
    const onScroll = (e: Event) => {
      if (e.target instanceof Element && e.target.matches(wraps)) markCutCells(e.target);
    };
    const onFocus = (e: FocusEvent) => {
      if (!(e.target instanceof Element)) return;
      const wrap = e.target.closest(wraps);
      if (wrap !== null) scrollClearOfFixed(wrap, e.target);
    };
    const seen = new ResizeObserver(markAll);
    const watch = () => document.querySelectorAll(wraps).forEach((w) => seen.observe(w));
    const added = new MutationObserver(() => {
      watch();
      markAll();
    });
    watch();
    markAll();
    added.observe(document.body, { childList: true, subtree: true });
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    document.addEventListener('focusin', onFocus);
    return () => {
      document.removeEventListener('focusin', onFocus);
      seen.disconnect();
      added.disconnect();
      document.removeEventListener('scroll', onScroll, { capture: true });
    };
  }, []);
  return null;
}
