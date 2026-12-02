'use client';
// A round a visitor opened or closed stays so after they come back from a game (step 2.172,
// audit 2.106 L8). The schedule draws each round as a plain disclosure, open or closed by
// the season's own rule (schedule-views.tsx); when the browser draws the page again on Back
// it would fold again. With scripts on, each round's state is kept for this tab, for this
// address only, and put back when the page is drawn. Without scripts it works as before.
import { useEffect } from 'react';

const rounds = 'details.ui-group';

/** The key a page's rounds are kept under: its address, with its choices. */
export function roundsKey(address: string): string {
  return `rounds-kept:${address}`;
}

/** Each round's open state, in page order, as kept. */
export function openStates(root: ParentNode): readonly boolean[] {
  return [...root.querySelectorAll<HTMLDetailsElement>(rounds)].map((round) => round.open);
}

/** Puts kept states back on the page's rounds; a list that no longer fits is ignored. */
export function restoreStates(root: ParentNode, kept: unknown): void {
  const all = [...root.querySelectorAll<HTMLDetailsElement>(rounds)];
  if (!Array.isArray(kept) || kept.length !== all.length) return;
  all.forEach((round, i) => {
    if (typeof kept[i] === 'boolean') round.open = kept[i];
  });
}

export function RoundsKept() {
  useEffect(() => {
    const key = roundsKey(`${location.pathname}${location.search}`);
    try {
      const kept = sessionStorage.getItem(key);
      if (kept !== null) restoreStates(document, JSON.parse(kept));
    } catch {
      // Storage refused or a broken value: the rounds stay as the page drew them.
    }
    const onToggle = (event: Event) => {
      if (!(event.target instanceof Element) || !event.target.matches(rounds)) return;
      try {
        sessionStorage.setItem(key, JSON.stringify(openStates(document)));
      } catch {
        // Storage refused: nothing is kept, and the page still opens and closes.
      }
    };
    document.addEventListener('toggle', onToggle, { capture: true });
    return () => document.removeEventListener('toggle', onToggle, { capture: true });
  }, []);
  return null;
}
