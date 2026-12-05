import type { ReactNode } from 'react';
import { leagueViewAndRefusal } from '../../../../server/load-league-page.ts';
import { ForbiddenScreen } from '../../../forbidden-screen.tsx';

type GameLayoutProps = {
  readonly params: Promise<{ readonly league: string; readonly game: string }>;
  readonly children: ReactNode;
};

/**
 * The tracker's pages (the game, its upload). Step 2.217 part 2 (record 108, T-988): "you
 * do not have access" for someone signed in, on a whole page the proxy has answered 403, is
 * drawn here in place of the page, an ordinary page the server draws, so it shows with
 * scripts off: the screen `forbidden.tsx` draws, with no admin stylesheet (a tracker address
 * is no admin address, so the admin's frame is never part of it). Anything else is the
 * page's own, as before.
 */
export default async function TrackerGameLayout({ params, children }: GameLayoutProps) {
  const { refusal } = await leagueViewAndRefusal((await params).league, 'score');
  if (refusal === 403) return <ForbiddenScreen />;
  return children;
}
