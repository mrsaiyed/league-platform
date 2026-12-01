// THE SEARCH BOX OF THE ONE MADE-UP WORLD. FOR LOCAL WORK AND TESTS ONLY.
//
// Core's NameSearchStore (step 2.129, T-869) over one league's world, as
// packages/database's search-by-name.ts reads the tables: people by name, teams by
// theirs, games by either team's; none in the bin; only the kinds asked for, and teams
// and games only in the programs asked for (T-870).
import type { NameSearchFound, NameSearchPrograms, NameSearchStore } from '@srleagues/core';
import type { LeagueWorld } from './stand-in-world-state.ts';

/** Whether `programs` (as core hands them in) takes the program `programId`. */
const takes = (programs: NameSearchPrograms, programId: string) =>
  programs === 'every' || (programs !== null && programs.includes(programId));

const plain = (text: string) => text.replace(/[‘’]/g, "'").toLowerCase();

export function worldNameSearchStore(s: LeagueWorld): NameSearchStore {
  return {
    byName: async (words, kinds, limit): Promise<NameSearchFound> => {
      const wanted = plain(words);
      const has = (...names: readonly (string | null)[]) =>
        names.some((name) => name !== null && plain(name).includes(wanted));
      const seasonOf = (id: string) => s.seasons.find((season) => season.id === id);
      const teamName = (id: string) => s.teams.find((team) => team.id === id)?.name ?? '';
      const people = kinds.people
        ? s.people
            .filter(
              (p) =>
                !p.binned &&
                has(`${p.firstName} ${p.lastName}`, `${p.lastName} ${p.firstName}`, p.publicName),
            )
            .sort(
              (a, b) =>
                a.lastName.toLowerCase().localeCompare(b.lastName.toLowerCase()) ||
                a.firstName.toLowerCase().localeCompare(b.firstName.toLowerCase()) ||
                a.id.localeCompare(b.id),
            )
            .slice(0, limit)
            .map(({ id, firstName, lastName }) => ({ id, firstName, lastName }))
        : [];
      const teams =
        kinds.teams !== null
          ? s.teams
              .filter((t) => !t.binned && has(t.name))
              .flatMap((t) => {
                const season = seasonOf(t.seasonId);
                return season === undefined || !takes(kinds.teams, season.programId)
                  ? []
                  : [
                      {
                        id: t.id,
                        name: t.name,
                        seasonId: t.seasonId,
                        seasonName: season.name,
                        programId: season.programId,
                      },
                    ];
              })
              .sort(
                (a, b) =>
                  a.name.toLowerCase().localeCompare(b.name.toLowerCase()) ||
                  a.seasonName.localeCompare(b.seasonName) ||
                  a.id.localeCompare(b.id),
              )
              .slice(0, limit)
          : [];
      const games =
        kinds.games !== null
          ? s.games
              .filter((g) => !g.binned && has(teamName(g.homeTeamId), teamName(g.awayTeamId)))
              .flatMap((g) => {
                const season = seasonOf(g.seasonId);
                return season === undefined || !takes(kinds.games, season.programId)
                  ? []
                  : [
                      {
                        id: g.id,
                        seasonId: g.seasonId,
                        seasonName: season.name,
                        programId: season.programId,
                        startsAt: g.startsAt,
                        homeTeamName: teamName(g.homeTeamId),
                        awayTeamName: teamName(g.awayTeamId),
                      },
                    ];
              })
              // The newest first; a game with no time yet before them all.
              .sort(
                (a, b) =>
                  (b.startsAt ?? '9999').localeCompare(a.startsAt ?? '9999') ||
                  a.id.localeCompare(b.id),
              )
              .slice(0, limit)
          : [];
      return { people, teams, games };
    },
  };
}
