// A player's page as drawn from its view (player-page-view.ts): by the server for
// everyone, and by the page's script for a league admin or a team's staff once the
// staff-numbers read gives their copy (staff-player-page.tsx; step 2.176 part 3). No
// `use client`: the server draws it too.
import { EmptyPanel, PageHead, Section, SortableStatsTable, TableKey } from '@srleagues/ui';
import type { ReactNode } from 'react';
import type { PlayerPageDrawnView } from './load-player-page.ts';
import type { PlayerTableView } from './player-page-view.ts';

function PlayerTable({
  table,
  view,
}: {
  readonly table: PlayerTableView;
  readonly view: PlayerPageDrawnView;
}) {
  return (
    <Section title={table.title} note={table.note ?? undefined}>
      <SortableStatsTable
        caption={table.title}
        captionHidden
        columns={table.columns}
        rows={table.rows}
        initialSort={null}
        locale={view.locale}
        labels={view.labels}
      />
      <TableKey columns={table.columns} />
    </Section>
  );
}

export function PlayerPageDrawn({
  view,
  toolbar,
  note,
}: {
  readonly view: PlayerPageDrawnView;
  /** The page's "Games counted" picker, under its title. */
  readonly toolbar: ReactNode;
  /** The staff's note, above the title, where the page is their copy. */
  readonly note?: ReactNode;
}) {
  return (
    <>
      {note}
      <PageHead title={view.name} kicker={view.kicker} sub={view.sub} />
      {toolbar}
      {view.seasons.map((season) => (
        <section key={season.key} className="player-season" aria-label={season.title}>
          <h2>{season.title}</h2>
          <p className="ui-section-note">{season.teams}</p>
          {season.games === null ? (
            <EmptyPanel text={season.gamesNone} />
          ) : (
            <PlayerTable table={season.games} view={view} />
          )}
          <PlayerTable table={season.totals} view={view} />
        </section>
      ))}
      <PlayerTable table={view.career} view={view} />
    </>
  );
}
