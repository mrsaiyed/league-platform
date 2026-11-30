import { PlayerPage } from '../../../../../features/player-pages/index.ts';

export default async function Page({
  params,
}: {
  readonly params: Promise<{ readonly league: string; readonly player: string }>;
}) {
  const { league, player } = await params;
  return <PlayerPage league={league} player={player} />;
}
