import type { ReactNode } from 'react';
import type { LeagueRouteProps } from '../../../features/shell/index.ts';
import { StaffFrame, StaffNotFound } from '../../../features/staff/index.ts';
import { leagueViewAndRefusal } from '../../../server/load-league-page.ts';
import Forbidden from '../../forbidden.tsx';
// The staff area's own stylesheets: only the admin's pages carry them (step 2.103). The
// frame and the shared staff pieces first, then what each page needs beyond them.
import './staff.css';
import './staff-pages.css';

/**
 * The admin (P4): its own frame around every one of its pages (step 2.103), with the menu
 * trimmed to what this person can use. The league's layout leaves the public header, tabs
 * and footer off these addresses for anyone the admin is open to.
 */
export default async function AdminLayout({
  children,
  params,
}: LeagueRouteProps & { readonly children: ReactNode }) {
  // The frame only for someone the admin is open to; each area checks itself, and a page
  // that refuses replaces this (load-league-page.ts).
  // Step 2.217: "you do not have access" for someone signed in, on a whole page the proxy
  // has answered 403, is drawn here in place of the page: the screen `forbidden.tsx` draws,
  // with its own frame (so none here), as an ordinary page, so it shows with scripts off.
  // Not as a Suspense fallback around a page that still calls `forbidden()`: with scripts
  // on, Next.js 16.4 then reloads that page without end (fix round 1).
  const { view, refusal } = await leagueViewAndRefusal((await params).league, 'admin');
  if (refusal === 403) return <Forbidden />;
  if (view === null) return children;
  // Part 3 (T-992): an address under the admin that is no page, answered 404 by the proxy,
  // draws `admin/not-found.tsx`'s screen for someone the admin is open to in place of the
  // page, inside the admin's frame. Anyone else got the league's own from the league layout.
  return (
    <StaffFrame view={view}>
      {refusal === 404 ? <StaffNotFound league={view.context.league} /> : children}
    </StaffFrame>
  );
}
