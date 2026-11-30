'use client';
// A live game's play tables (step 2.104, T-755): as the server drew them until the live
// part of the page has a message's recent plays, then redrawn from them on each one
// (live-plays.ts), without the page being read again.
import { EmptyPanel, PlayTable, type PlayTableLabels } from '@srleagues/ui';
import { useSyncExternalStore } from 'react';
import type { PlayPeriodView } from './build-game.ts';
import { livePlays } from './live-plays.ts';
import { livePlaysNow, onLivePlays } from './live-plays-feed.ts';

export function LivePlayTables({
  gameId,
  periods,
  labels,
  noneText,
  note,
}: {
  /** The game the rows are of: a feed for another game is not taken. */
  readonly gameId: string | undefined;
  readonly periods: readonly PlayPeriodView[];
  readonly labels: PlayTableLabels;
  readonly noneText: string;
  /** "These are the plays up to when you opened this page.": not said once they follow. */
  readonly note: string | null;
}) {
  const feed = useSyncExternalStore(onLivePlays, livePlaysNow, () => null);
  const following = feed !== null && gameId !== undefined && feed.gameId === gameId;
  const shown = following ? livePlays({ ...feed, drawn: periods }) : periods;
  return (
    <>
      {note === null || following ? null : <p className="ui-section-note">{note}</p>}
      {shown.length === 0 ? (
        <EmptyPanel text={noneText} />
      ) : (
        <div className="game-tables">
          {shown.map((period) => (
            <PlayTable key={period.key} title={period.title} rows={period.rows} labels={labels} />
          ))}
        </div>
      )}
    </>
  );
}
