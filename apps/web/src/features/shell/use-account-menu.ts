// The read after the page of who is signed in on this device (step 2.176, T-989), shared by
// every slot of the page that shows it: the header's account button (account-slot.tsx) and
// the refusal screen's line (signed-in-line.tsx). A file of its own, so the refusal screen
// Next.js draws into every page does not bring the account button's code with it (the
// public-page size budget, T-161).
//
// It is asked again, as whoever is signed in by then, each time the page is shown again:
// when its tab comes back into view and when the browser brings the page back from its
// memory after Back or Forward. Before the browser keeps a page it is leaving, the answer is
// taken off, so no page kept in that memory holds the person's address or initial.
import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  browserReadAccountMenu,
  type ReadAccountMenu,
  type ShownAccountMenu,
} from './account-menu-reply.ts';

/** The newest answer for each address, shared by every slot of the page. */
type Shared = {
  asked: number;
  pending: boolean;
  menu: ShownAccountMenu | null;
  listeners: Set<() => void>;
};
const shared = new Map<string, Shared>();

function sharedOf(address: string): Shared {
  const found = shared.get(address);
  if (found !== undefined) return found;
  const made: Shared = { asked: 0, pending: false, menu: null, listeners: new Set() };
  shared.set(address, made);
  return made;
}

/**
 * The menu of the person signed in on this device now, or null (a visitor, a read not
 * answered yet, a read that failed). Every slot with the same address shares one read.
 */
export function useAccountMenu(
  address: string,
  read: ReadAccountMenu = browserReadAccountMenu,
): ShownAccountMenu | null {
  const [menu, setMenu] = useState<ShownAccountMenu | null>(null);
  useEffect(() => {
    const state = sharedOf(address);
    const update = () => setMenu(state.menu);
    // Every slot listens for the page being shown again; the first to hear asks, and the
    // others are given its answer.
    const ask = () => {
      if (state.pending) return;
      state.pending = true;
      const mine = ++state.asked;
      void read(address)
        .catch(() => null)
        .then((reply) => {
          // Only the newest answer counts.
          if (mine !== state.asked) return;
          state.pending = false;
          state.menu = reply;
          for (const listener of state.listeners) listener();
        });
    };
    const leaving = () => {
      // Taken off before the browser keeps the page, so it is not kept with it.
      state.asked += 1;
      state.pending = false;
      state.menu = null;
      flushSync(() => setMenu(null));
    };
    const shown = (event: PageTransitionEvent) => {
      if (event.persisted) ask();
    };
    const seen = () => {
      if (document.visibilityState === 'visible') ask();
    };
    state.listeners.add(update);
    // The first slot asks; another is given the same answer (or waits for it).
    if (state.listeners.size === 1) ask();
    update();
    window.addEventListener('pagehide', leaving);
    window.addEventListener('pageshow', shown);
    document.addEventListener('visibilitychange', seen);
    return () => {
      state.listeners.delete(update);
      if (state.listeners.size === 0) shared.delete(address);
      window.removeEventListener('pagehide', leaving);
      window.removeEventListener('pageshow', shown);
      document.removeEventListener('visibilitychange', seen);
    };
  }, [address, read]);
  return menu;
}
