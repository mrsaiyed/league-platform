import type { Metadata } from 'next';
import { GamePage, gamePreview } from '../../../../../features/live-game/index.ts';
import { LiveServiceMark } from '../../../../../features/schedule-pages/index.ts';

type GameRouteProps = {
  readonly params: Promise<{ readonly league: string; readonly game: string }>;
};

/** Both teams in the tab, and a preview with both teams, the score and the league (step 2.134). */
export async function generateMetadata({ params }: GameRouteProps): Promise<Metadata> {
  const { league, game } = await params;
  return gamePreview(league, game);
}

export default async function Page({ params }: GameRouteProps) {
  const { league, game } = await params;
  // Where the app runs on the real service, the game is followed there (step 2.116, T-996).
  return (
    <>
      <GamePage league={league} game={game} />
      <LiveServiceMark />
    </>
  );
}
