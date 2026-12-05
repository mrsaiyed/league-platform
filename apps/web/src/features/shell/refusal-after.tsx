'use client';
// "You do not have access" inside every page Next.js sends (step 2.176 part 2, T-995). Next.js
// draws the refusal screen into each page before it is known whether the page refuses, so
// whatever that copy holds is in the HTML of every page, for everyone: since this step it
// holds nothing of the person (no kind, roles, name or admin frame), and the page is the same
// for a visitor and a signed-in person. When it comes into view after the browser moved on
// without a whole page (a link inside the app, a form sent), this asks for the whole page
// once: the proxy then answers 403 and the server draws the screen for whoever is signed in
// now (record 108; app/forbidden-screen.tsx), never kept by a cache. Until then nothing is
// drawn, so a stale or wrong screen never shows. A whole page that refused without the
// proxy's 403 (the page's own gate disagreeing with the proxy's: it should not happen) is
// drawn at once as `children`, the screen a visitor reads; it never asks again, so it
// cannot go round. With scripts off nothing moves inside the app, so this is never needed.
import { useEffect, useState, type ReactNode } from 'react';
import { documentWasShown } from './refusal-fresh.tsx';

export function RefusalAfter({ children }: { readonly children: ReactNode }) {
  const [reload] = useState(() => typeof window !== 'undefined' && documentWasShown());
  useEffect(() => {
    if (reload) window.location.replace(window.location.href);
  }, [reload]);
  return reload ? null : <>{children}</>;
}
