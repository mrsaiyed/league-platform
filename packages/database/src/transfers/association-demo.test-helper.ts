// The made-up association (Larkvale) and its made-up tracker backup, shared by the practice
// run of docs/operations/association-demo.md (association-demo.test.ts, step 2.271) and its
// drill with the other schools' results (association-demo-other-schools.test.ts, step 2.332).
// Made-up data only (T-201).
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { basketball } from '@srleagues/sports';
import { writeDataFolder } from './data-folder.ts';

const schemaFile = fileURLToPath(new URL('../live-stats/001-schema.sql', import.meta.url));

/** The made-up structure file, as the page shows its shape. */
export const structure = {
  districts: [
    {
      name: 'Larkvale North District',
      schools: ['Larkvale Prep', 'North placeholder school 1', 'North placeholder school 2'],
    },
    {
      name: 'Larkvale South District',
      schools: ['South placeholder school 1', 'South placeholder school 2'],
    },
  ],
};
export const tracked = 'Larkvale Prep';
export const opponents = ['North placeholder school 1', 'North placeholder school 2'];
export const prepPlayers = ['Ada Example', 'Ben Sample', 'Cy Testing', 'Di Madeup', 'Ed Pretend'];

/** Four games of the tracked school, each against a placeholder, two a week apart. */
export const fixtures = Array.from({ length: 4 }, (_, g) => ({
  id: randomUUID(),
  opponent: opponents[g % 2]!,
  prepHome: g % 2 === 0,
  date: `2026-01-${String(6 + g * 7).padStart(2, '0')}`,
}));

/** The made-up backup: the tracked school's players and its games, as the tracker writes them. */
export async function makeBackup(teamIdOf: ReadonlyMap<string, string>, backup: string) {
  const b = new PGlite();
  try {
    await b.exec(await readFile(schemaFile, 'utf8'));
    for (const name of [tracked, ...opponents]) {
      await b.query(
        `INSERT INTO live_stats.teams(id, slug, name, school, tracked) VALUES ($1, $2, $3, '', $4)`,
        [teamIdOf.get(name), name.toLowerCase().replaceAll(' ', '-'), name, name === tracked],
      );
    }
    const players = prepPlayers.map((name, i) => ({ id: randomUUID(), name, jersey: `${i + 3}` }));
    for (const p of players) {
      await b.query(
        'INSERT INTO live_stats.players(id, team_id, name, jersey, active) VALUES ($1, $2, $3, $4, true)',
        [p.id, teamIdOf.get(tracked), p.name, p.jersey],
      );
    }
    const ids = players.map((p) => p.id);
    // The placeholders' players, as the tracker kept them: only their totals come in.
    const theirs = new Map<string, { id: string; name: string; jersey: string }[]>();
    for (const name of opponents) {
      const list = [1, 2, 3, 4, 5].map((n) => ({
        id: randomUUID(),
        name: `Visitor${n} Player`,
        jersey: `${20 + n}`,
      }));
      theirs.set(name, list);
      for (const p of list) {
        await b.query(
          'INSERT INTO live_stats.players(id, team_id, name, jersey, active) VALUES ($1, $2, $3, $4, true)',
          [p.id, teamIdOf.get(name), p.name, p.jersey],
        );
      }
      players.push(...list);
    }
    for (const f of fixtures) {
      const side = f.prepHome ? 'home' : 'away';
      const other = f.prepHome ? 'away' : 'home';
      const them = theirs.get(f.opponent)!.map((p) => p.id);
      const startsAt = `${f.date}T00:30:00Z`;
      const inputs: Parameters<typeof basketball.apply>[1][] = [
        { type: 'lineup', side, playerIds: ids },
        { type: 'lineup', side: other, playerIds: them },
        { type: 'start' },
        { type: 'score', side, playerId: ids[0]!, points: 2 },
        { type: 'score', side: other, playerId: them[0]!, points: 2 },
        { type: 'foul', side, playerId: ids[1]! },
        { type: 'start' },
        { type: 'score', side, playerId: ids[2]!, points: 3 },
        { type: 'pause' },
        { type: 'period', period: 2 },
        { type: 'start' },
        { type: 'score', side, playerId: ids[3]!, points: 2 },
        { type: 'pause' },
        { type: 'end' },
      ];
      let state = basketball.newGame(basketball.DEFAULT_RULES, Date.parse(startsAt) - 3_600_000);
      let at = Date.parse(startsAt);
      const events: unknown[][] = [];
      for (const [k, input] of inputs.entries()) {
        at += 20_000;
        const commandId = randomUUID();
        state = basketball.apply(state, input, { id: commandId, now: at });
        events.push([k + 1, commandId, JSON.stringify({ at, input }), new Date(at).toISOString()]);
      }
      const derived = basketball.derive(state);
      const home = f.prepHome ? tracked : f.opponent;
      const away = f.prepHome ? f.opponent : tracked;
      await b.query(
        `INSERT INTO live_stats.games(id, season, home_team_id, away_team_id, starts_at, source,
           source_ref, status, home_score, away_score, revision, state)
         VALUES ($1, '2025-26', $2, $3, $4, 'Made-up association', null, $5, $6, $7, $8, $9)`,
        [
          f.id,
          teamIdOf.get(home),
          teamIdOf.get(away),
          startsAt,
          state.status,
          derived.teams.home.score,
          derived.teams.away.score,
          events.length,
          JSON.stringify(state),
        ],
      );
      for (const event of events) {
        await b.query(
          `INSERT INTO live_stats.game_events(game_id, sequence, command_id, command, accepted_at)
           VALUES ($1, $2, $3, $4, $5)`,
          [f.id, ...event],
        );
      }
      for (const [playerId, line] of Object.entries(derived.players)) {
        const p = players.find((x) => x.id === playerId)!;
        await b.query(
          `INSERT INTO live_stats.player_game_lines(game_id, player_id, team_id, name, jersey,
             appeared, points, fg1, fg2, fg3, fouls, turnovers, ms)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
          [
            f.id,
            playerId,
            ids.some((id) => id === playerId) ? teamIdOf.get(tracked) : teamIdOf.get(f.opponent),
            p.name,
            p.jersey,
            line.appeared,
            line.points,
            line.fg1,
            line.fg2,
            line.fg3,
            line.fouls,
            line.turnovers,
            Math.round(line.ms),
          ],
        );
      }
    }
    await writeDataFolder(b, backup);
  } finally {
    await b.close();
  }
}
