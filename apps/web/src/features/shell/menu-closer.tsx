'use client';
// The header's open panels close when the page is tapped (step 2.172, audit 2.106 L8): the
// phone menu and the account panel are plain disclosures (site-header.tsx), which close only
// with their own button. With scripts on, a tap anywhere outside an open one, or the Escape
// key, closes it as well. Without scripts they work as before.
import { useEffect } from 'react';

const panels = 'details.site-menu[open], details.site-account[open]';

/** Closes each open header panel that `target` is not inside; all of them for null. */
export function closePanelsOutside(root: ParentNode, target: Node | null): void {
  for (const panel of root.querySelectorAll(panels)) {
    if (target === null || !panel.contains(target)) panel.removeAttribute('open');
  }
}

export function MenuCloser() {
  useEffect(() => {
    const onTap = (event: Event) => {
      closePanelsOutside(document, event.target instanceof Node ? event.target : null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      const open = document.querySelector<HTMLElement>(panels);
      if (open === null) return;
      closePanelsOutside(document, null);
      open.querySelector('summary')?.focus();
    };
    document.addEventListener('click', onTap, { capture: true });
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('click', onTap, { capture: true });
      document.removeEventListener('keydown', onKey);
    };
  }, []);
  return null;
}
