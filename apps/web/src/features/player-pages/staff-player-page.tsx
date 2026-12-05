'use client';
// A player's page as the person signed in here may see it (step 2.176 part 3, T-997): as
// everyone gets it, drawn on the server for a visitor whoever asks, until the staff-numbers
// read says this person sees more (a league admin, or the staff of a team whose numbers are
// kept from the public); then the note and their copy, drawn by the same piece.
import type { ReactNode } from 'react';
import { StaffNumbersNote, useStaffNumbers } from '../staff-numbers/index.ts';
import type { PlayerPageDrawnView } from './load-player-page.ts';
import { PlayerPageDrawn } from './player-page-drawn.tsx';

export function StaffPlayerPage({
  address,
  toolbar,
  children,
}: {
  /** The signed-in request's address (staffNumbersAddress). */
  readonly address: string;
  readonly toolbar: ReactNode;
  /** The page as everyone gets it. */
  readonly children: ReactNode;
}) {
  const more = useStaffNumbers(address, 'player');
  if (more === null || more.page !== 'player') return children;
  // The server's own view, from this site only, checked for its kind (staff-numbers-reply.ts).
  const view = more.view as unknown as PlayerPageDrawnView;
  return (
    <PlayerPageDrawn
      view={view}
      toolbar={toolbar}
      note={<StaffNumbersNote notice={more.notice} />}
    />
  );
}
