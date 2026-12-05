import { Suspense, type ReactNode } from 'react';
import type { LeagueRouteProps } from '../../../features/shell/index.ts';
import { StaffFrame } from '../../../features/staff/index.ts';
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
  // Step 2.217: "you do not have access" for someone signed in (the proxy has set 403 and
  // the page still calls `forbidden()`) is drawn by the server as this boundary's fallback,
  // the screen `forbidden.tsx` draws once scripts run, with its own frame (so none here).
  const { view, refusal } = await leagueViewAndRefusal((await params).league, 'admin');
  if (refusal === 403) return <Suspense fallback={<Forbidden />}>{children}</Suspense>;
  if (view === null) return children;
  return <StaffFrame view={view}>{children}</StaffFrame>;
}
