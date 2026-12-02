'use client';
// The header's open panels close when the page is tapped (step 2.172, audit 2.106 L8): the
// phone menu and the account panel are plain disclosures (site-header.tsx), which close only
// with their own button. With scripts on, a tap anywhere outside an open one, or the Escape
// key, closes it as well. Without scripts they work as before. A tap is heard as it starts
// (pointerdown, fix 1): iPhone Safari sends no click for a tap on plain text.
import { useEffect } from 'react';

const panels = 'details.site-menu[open], details.site-account[open]';

/** Closes each open header panel that `target` is not inside; all of them for null. */
export function closePanelsOutside(root: ParentNode, target: Node | null): void {
  for (const panel of root.querySelectorAll(panels)) {
    if (target === null || !panel.contains(target)) panel.removeAttribute('open');
  }
}

/**
 * Escape: closes every open header panel, and gives back the panel's button to move focus to
 * only when focus was inside the panel that closed (a field elsewhere on the page keeps it).
 */
export function escapePanels(root: ParentNode, active: Node | null): HTMLElement | null {
  const open = root.querySelector<HTMLElement>(panels);
  if (open === null) return null;
  const hadFocus = active !== null && open.contains(active);
  closePanelsOutside(root, null);
  return hadFocus ? open.querySelector<HTMLElement>('summary') : null;
}

export function MenuCloser() {
  useEffect(() => {
    const onTap = (event: Event) => {
      closePanelsOutside(document, event.target instanceof Node ? event.target : null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      escapePanels(document, document.activeElement)?.focus();
    };
    document.addEventListener('pointerdown', onTap, { capture: true });
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onTap, { capture: true });
      document.removeEventListener('keydown', onKey);
    };
  }, []);
  return null;
}
