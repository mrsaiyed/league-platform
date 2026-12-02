'use client';
// A round a visitor opened or closed stays so after they come back from a game (step 2.172,
// audit 2.106 L8). The schedule draws each round as a plain disclosure, open or closed by
// the season's own rule (schedule-views.tsx); when the browser draws the page again on Back
// it would fold again. With scripts on, each round's state is kept for this tab, for this
// address only, by the round's own name, and put back when the page is drawn, unless the
// page now draws that round otherwise (fix 1). Without scripts it works as before.
import { useEffect } from 'react';

const rounds = 'details.ui-group';

/** The key a page's rounds are kept under: its address, with its choices. */
export function roundsKey(address: string): string {
  return `rounds-kept:${address}`;
}

/** A round's kept state: open or not, and how the page drew it then. */
export type KeptRound = { readonly open: boolean; readonly drawn: boolean };

const roundsOf = (root: ParentNode) =>
  [...root.querySelectorAll<HTMLDetailsElement>(rounds)].flatMap((round) => {
    const id = round.getAttribute('data-group');
    return id === null || id === '' ? [] : [{ id, round }];
  });

/** How the page drew each round, by its own name (its id; fix 1: never its place). */
export function drawnStates(root: ParentNode): ReadonlyMap<string, boolean> {
  return new Map(roundsOf(root).map(({ id, round }) => [id, round.open]));
}

/** Each round's open state as kept, by its name, with how the page drew it. */
export function openStates(
  root: ParentNode,
  drawn: ReadonlyMap<string, boolean>,
): Record<string, KeptRound> {
  const kept: Record<string, KeptRound> = {};
  for (const { id, round } of roundsOf(root)) {
    kept[id] = { open: round.open, drawn: drawn.get(id) ?? round.open };
  }
  return kept;
}

/**
 * Puts kept states back on the page's rounds, each by its name, called before anything is
 * changed: a round the page now draws otherwise (the season's rule opened another week) keeps
 * the page's drawing, and a round not kept, or a broken value, is left alone.
 */
export function restoreStates(root: ParentNode, kept: unknown): void {
  if (typeof kept !== 'object' || kept === null || Array.isArray(kept)) return;
  const all: Record<string, unknown> = { ...kept };
  for (const { id, round } of roundsOf(root)) {
    const state = Object.hasOwn(all, id) ? all[id] : undefined;
    if (typeof state !== 'object' || state === null) continue;
    const { open, drawn } = state as { open?: unknown; drawn?: unknown };
    if (typeof open === 'boolean' && drawn === round.open) round.open = open;
  }
}

export function RoundsKept() {
  useEffect(() => {
    const key = roundsKey(`${location.pathname}${location.search}`);
    const drawn = drawnStates(document);
    try {
      const kept = sessionStorage.getItem(key);
      if (kept !== null) restoreStates(document, JSON.parse(kept));
    } catch {
      // Storage refused or a broken value: the rounds stay as the page drew them.
    }
    const onToggle = (event: Event) => {
      if (!(event.target instanceof Element) || !event.target.matches(rounds)) return;
      try {
        sessionStorage.setItem(key, JSON.stringify(openStates(document, drawn)));
      } catch {
        // Storage refused: nothing is kept, and the page still opens and closes.
      }
    };
    document.addEventListener('toggle', onToggle, { capture: true });
    return () => document.removeEventListener('toggle', onToggle, { capture: true });
  }, []);
  return null;
}
