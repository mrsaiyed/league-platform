import { leagueUrl, publicViewer } from '@srleagues/core';
import { displayLabels } from '@srleagues/site';
import { FilterToolbar, OptionPicker } from '@srleagues/ui';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { webPorts } from '../../server/container.ts';
import { loadLeaguePage } from '../../server/load-league-page.ts';
import { t } from '../../server/messages.ts';
import { playerAddress } from '../../server/player-address.ts';
import { staffNumbersAddress } from '../staff-numbers/index.ts';
import {
  firstValue,
  parseStage,
  stageOptions,
  stageParam,
  type SearchParams,
} from '../stats-pages/index.ts';
import { loadPlayerPage } from './load-player-page.ts';
import { PlayerPageDrawn } from './player-page-drawn.tsx';
import { StaffPlayerPage } from './staff-player-page.tsx';

/**
 * `/{league}/players/{player}` (step 2.131, P2, P7 "Player pages"): a player's games,
 * season totals and career in this league, as core's readPlayerPage gives them (T-758,
 * T-759). Since step 2.176 part 3 (T-997) the page is read for a visitor whoever asks, so
 * its HTML is the same for everyone and holds nothing the public may not see; a league
 * admin's or a team's staff's copy (a staff-only team's lines, a name the public is not
 * shown) is read after the page by the staff-numbers read and drawn in its place. A player
 * of staff-only teams only is "not found" in the page for everyone (S-350), as is every
 * player while the league's player pages are off. "Not found" is the site's
 * ordinary page, saying nothing of why. A league that holds a child asks not to be indexed
 * on every page, this one too (the league's layout, league-search-marks.ts).
 */
export async function PlayerPage({
  league,
  player,
  search,
}: {
  /** The route's `[league]` value. */
  readonly league: string;
  /** The route's `[player]` value: the sealed person id (player-address.ts). */
  readonly player: string;
  readonly search: SearchParams;
}) {
  const view = await loadLeaguePage(league, 'site');
  const addressee = view.context.league;
  const personId = playerAddress.personOf(addressee.id, player);
  if (personId === undefined) return notFound();
  const ports = await webPorts();
  const stage = parseStage(firstValue(search[stageParam]));
  const clock = await ports.publicSchedule.clockOf(addressee.id);
  const page = await loadPlayerPage(
    ports,
    clock.timeZone,
    addressee,
    personId,
    publicViewer(addressee.id),
    stage,
  );
  if (page === undefined) return notFound();
  const toolbar = (
    <FilterToolbar label={displayLabels(t).filters}>
      <OptionPicker
        id="player-stage"
        name={stageParam}
        label={t('stats.showStage')}
        submitLabel={displayLabels(t).show}
        action={leagueUrl(addressee, 'player', { player })}
        value={stage}
        options={stageOptions()}
      />
    </FilterToolbar>
  );
  return (
    <main className="player-page">
      <StaffPlayerPage
        address={staffNumbersAddress(addressee, { page: 'player', player, stage })}
        toolbar={toolbar}
      >
        <PlayerPageDrawn view={page} toolbar={toolbar} />
      </StaffPlayerPage>
    </main>
  );
}

/**
 * The league's "not found" at a player's address, with the staff's copy of the page drawn
 * in its place for a league admin or a team's staff (players/[player]/not-found.tsx).
 */
export function StaffPlayerNotFound({
  league,
  player,
  children,
}: {
  readonly league: { readonly id: string };
  readonly player: string;
  readonly children: ReactNode;
}) {
  return (
    <StaffPlayerPage
      address={staffNumbersAddress(league, {
        page: 'player',
        player,
        stage: parseStage(undefined),
      })}
      toolbar={null}
    >
      {children}
    </StaffPlayerPage>
  );
}
