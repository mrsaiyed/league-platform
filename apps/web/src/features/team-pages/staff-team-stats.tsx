'use client';
// A team's statistics as the person signed in here may see them (step 2.46): as everyone
// gets them, drawn on the server, until the signed-in request says this person may see the
// team's players (its coach or captain, or the league's admin); then the note that these are
// not public and the team's numbers read for them, drawn by the same piece.
import { lazy, Suspense, type ReactNode } from 'react';
import { StaffNumbersNote, useStaffNumbers } from '../staff-numbers/index.ts';
import type { TeamStatsDrawnView } from './team-stats-view.ts';

// The table for a signed-in person allowed more is fetched only when the read says so (step
// 2.364, T-1151): everyone else's page never loads it, and stays inside the size budget.
const TeamStatsDrawn = lazy(() =>
  import('./team-stats-drawn.tsx').then(({ TeamStatsDrawn: drawn }) => ({ default: drawn })),
);

export function StaffTeamStats({
  address,
  children,
}: {
  /** The signed-in request's address (staffNumbersAddress). */
  readonly address: string;
  /** The team's statistics as everyone gets them. */
  readonly children: ReactNode;
}) {
  const more = useStaffNumbers(address, 'team');
  if (more === null || more.page !== 'team') return children;
  // The server's own view, from this site only, checked for its kind (staff-numbers-reply.ts).
  const view = more.view as unknown as TeamStatsDrawnView;
  return (
    <>
      <StaffNumbersNote notice={more.notice} />
      <Suspense fallback={children}>
        <TeamStatsDrawn view={view} />
      </Suspense>
    </>
  );
}
