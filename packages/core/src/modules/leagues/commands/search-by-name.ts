// The admin home's search box (step 2.129, T-869): a person, a team or a game by name.
// It changes nothing, but runs in the same shape as a command (record 014). Anyone
// signed in may ask; each is given only what they may read elsewhere: people with
// `people.read` league-wide (people are the league's own, people/policy.ts), a team
// with `teams.manage` at its season's program, a game with `schedule.read` at its
// season's program (the rule the schedule's own reads keep). A kind the person may
// read nowhere is not read at all; teams and games are read only in the programs the
// person may read them in, so the read's own limit counts only what they may see (T-870).
import { z } from 'zod';
import { defineCommand, ok, type Result } from '../../../command/index.ts';
import {
  accessOfAccount,
  allows,
  leagueScope,
  type AccessHolder,
  type Permission,
} from '../../access/index.ts';
import type { NameSearchPrograms, NameSearchTx } from '../ports.ts';

/** How many of each kind the box shows. */
export const nameSearchShown = 10;

export type NameSearchResult = {
  readonly people: readonly {
    readonly id: string;
    readonly firstName: string;
    readonly lastName: string;
  }[];
  readonly teams: readonly {
    readonly id: string;
    readonly name: string;
    readonly seasonId: string;
    readonly seasonName: string;
  }[];
  readonly games: readonly {
    readonly id: string;
    readonly seasonId: string;
    readonly seasonName: string;
    readonly startsAt: string | null;
    readonly homeTeamName: string;
    readonly awayTeamName: string;
  }[];
};

const nothing: NameSearchResult = { people: [], teams: [], games: [] };

/**
 * Where `holder` holds `permission`: every program (the league's own), the programs of
 * their grants that give it, or nowhere (`null`).
 */
const programsOf = (holder: AccessHolder, permission: Permission): NameSearchPrograms => {
  if (allows(holder, permission, leagueScope)) return 'every';
  const ids = [
    ...new Set(
      holder.grants.flatMap((grant) =>
        grant.revokedAt === null &&
        grant.scope.type === 'program' &&
        allows(holder, permission, grant.scope)
          ? [grant.scope.id]
          : [],
      ),
    ),
  ].sort();
  return ids.length === 0 ? null : ids;
};

const inProgram = (holder: AccessHolder, permission: Permission, programId: string) =>
  allows(holder, permission, { type: 'program', id: programId });

export const searchByName = defineCommand({
  name: 'leagues.search_by_name',
  permission: 'signed-in',
  input: z.object({ words: z.string().trim().min(1).max(100) }),
  allowed: async (context, _input, tx: NameSearchTx) =>
    context.accountId !== null && (await tx.access.ownerAccountId()) !== undefined,
  run: async ({ context, input, tx }): Promise<Result<NameSearchResult, never>> => {
    const holder =
      context.accountId === null ? undefined : await accessOfAccount(tx, context.accountId);
    if (holder === undefined) return ok(nothing);
    const kinds = {
      people: allows(holder, 'people.read', leagueScope),
      teams: programsOf(holder, 'teams.manage'),
      games: programsOf(holder, 'schedule.read'),
    };
    if (!kinds.people && kinds.teams === null && kinds.games === null) return ok(nothing);
    // A curly apostrophe (as a phone types "o’neill") is a plain one, as People's search.
    const words = input.words.replace(/[‘’]/g, "'");
    const found = await tx.search.byName(words, kinds, nameSearchShown);
    return ok({
      people: kinds.people
        ? found.people
            .slice(0, nameSearchShown)
            .map(({ id, firstName, lastName }) => ({ id, firstName, lastName }))
        : [],
      teams: found.teams
        // The read cut them already; kept here so a store that did not still shows none.
        .filter((team) => kinds.teams !== null && inProgram(holder, 'teams.manage', team.programId))
        .slice(0, nameSearchShown)
        .map(({ id, name, seasonId, seasonName }) => ({ id, name, seasonId, seasonName })),
      games: found.games
        .filter(
          (game) => kinds.games !== null && inProgram(holder, 'schedule.read', game.programId),
        )
        .slice(0, nameSearchShown)
        .map(({ id, seasonId, seasonName, startsAt, homeTeamName, awayTeamName }) => ({
          id,
          seasonId,
          seasonName,
          startsAt,
          homeTeamName,
          awayTeamName,
        })),
    });
  },
});
