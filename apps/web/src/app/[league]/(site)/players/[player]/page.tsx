import { PlayerPage } from '../../../../../features/player-pages/index.ts';

export default async function Page({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly league: string; readonly player: string }>;
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { league, player } = await params;
  return <PlayerPage league={league} player={player} search={await searchParams} />;
}
