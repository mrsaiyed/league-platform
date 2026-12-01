// The admin home's search box (step 2.129, T-869): people by their name, teams by
// theirs, games by the name of either team; none in the bin, each team and game with
// its season and program. Only the kinds asked for are read at all, and teams and games
// only in the programs core hands in (the ones the person may read them in), so the
// limit counts only what they may see (T-870). A season and a team are found by their id from a row
// of the league, so each is the league's own: the one league filter is the row's.
import type { NameSearchFound, NameSearchKinds, NameSearchPrograms } from '@srleagues/core';
import { sql } from 'kysely';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

/** Makes `%`, `_` and `\` in what someone typed match themselves. */
const likePattern = (text: string) => `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

/** Whether a kind is read at all: not when it is asked in no program. */
const readsIn = (programs: NameSearchPrograms): programs is 'every' | readonly string[] =>
  programs === 'every' || (programs !== null && programs.length > 0);

const curly = '‘’';
const plain = "''";

export async function searchByName(
  scope: LeagueScope,
  words: string,
  kinds: NameSearchKinds,
  limit: number,
): Promise<NameSearchFound> {
  const tx = transactionOf(scope);
  const pattern = likePattern(words);
  const people = kinds.people
    ? await tx
        .selectFrom('people')
        .select(['id', 'first_name', 'last_name'])
        .where('league_id', '=', scope.leagueId)
        .where('deleted_at', 'is', null)
        .where('merged_into_id', 'is', null)
        .where((eb) =>
          eb.or([
            sql<boolean>`translate(first_name || ' ' || last_name, ${curly}, ${plain}) ilike ${pattern}`,
            sql<boolean>`translate(last_name || ' ' || first_name, ${curly}, ${plain}) ilike ${pattern}`,
            sql<boolean>`translate(coalesce(public_name, ''), ${curly}, ${plain}) ilike ${pattern}`,
          ]),
        )
        .orderBy(sql`lower(last_name)`)
        .orderBy(sql`lower(first_name)`)
        .orderBy('id')
        .limit(limit)
        .execute()
    : [];
  const teamPrograms = kinds.teams;
  const gamePrograms = kinds.games;
  const teams = readsIn(teamPrograms)
    ? await tx
        .selectFrom('teams')
        .innerJoin('seasons', 'seasons.id', 'teams.season_id')
        .select([
          'teams.id',
          'teams.name',
          'teams.season_id',
          'seasons.name as season_name',
          'seasons.program_id',
        ])
        .where('teams.league_id', '=', scope.leagueId)
        .where('teams.deleted_at', 'is', null)
        .where('seasons.deleted_at', 'is', null)
        .where(sql<boolean>`translate(teams.name, ${curly}, ${plain}) ilike ${pattern}`)
        .$if(teamPrograms !== 'every', (q) =>
          q.where('seasons.program_id', 'in', teamPrograms === 'every' ? [] : teamPrograms),
        )
        .orderBy(sql`lower(teams.name)`)
        .orderBy('seasons.name')
        .orderBy('teams.id')
        .limit(limit)
        .execute()
    : [];
  const games = readsIn(gamePrograms)
    ? await tx
        .selectFrom('games')
        .innerJoin('seasons', 'seasons.id', 'games.season_id')
        .innerJoin('teams as home', 'home.id', 'games.home_team_id')
        .innerJoin('teams as away', 'away.id', 'games.away_team_id')
        .select([
          'games.id',
          'games.season_id',
          'seasons.name as season_name',
          'seasons.program_id',
          'games.starts_at',
          'home.name as home_name',
          'away.name as away_name',
        ])
        .where('games.league_id', '=', scope.leagueId)
        .where('games.deleted_at', 'is', null)
        .where('seasons.deleted_at', 'is', null)
        .where((eb) =>
          eb.or([
            sql<boolean>`translate(home.name, ${curly}, ${plain}) ilike ${pattern}`,
            sql<boolean>`translate(away.name, ${curly}, ${plain}) ilike ${pattern}`,
          ]),
        )
        .$if(gamePrograms !== 'every', (q) =>
          q.where('seasons.program_id', 'in', gamePrograms === 'every' ? [] : gamePrograms),
        )
        // The newest first; a game with no time yet before them all.
        .orderBy(sql`games.starts_at desc nulls first`)
        .orderBy('games.id')
        .limit(limit)
        .execute()
    : [];
  return {
    people: people.map((p) => ({ id: p.id, firstName: p.first_name, lastName: p.last_name })),
    teams: teams.map((t) => ({
      id: t.id,
      name: t.name,
      seasonId: t.season_id,
      seasonName: t.season_name,
      programId: t.program_id,
    })),
    games: games.map((g) => ({
      id: g.id,
      seasonId: g.season_id,
      seasonName: g.season_name,
      programId: g.program_id,
      startsAt: g.starts_at === null ? null : new Date(g.starts_at).toISOString(),
      homeTeamName: g.home_name,
      awayTeamName: g.away_name,
    })),
  };
}
