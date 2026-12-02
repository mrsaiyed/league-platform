// Which of a league's sports one person is shown in their lists (review of step 2.292, L7a).
// A role held for one program or a few learns only those programs' sports; anyone else in
// the league (its owner, a role for the whole league, a club's or a team's, a player) sees
// what the league's programs are, as its staff and its public pages already do.
import type { AccessHolder } from '@srleagues/core';

/** One program of the league: its id and its sport's key. */
export type ProgramSport = { readonly id: string; readonly sportKey: string };

/** The sports of `programs` that `holder` is shown, each once, in the programs' order. */
export function sportsSeenBy(
  programs: readonly ProgramSport[],
  holder: AccessHolder | undefined,
): readonly string[] {
  const grants = (holder?.grants ?? []).filter((grant) => grant.revokedAt === null);
  const onlyPrograms =
    holder !== undefined &&
    !holder.isOwner &&
    grants.length > 0 &&
    grants.every((grant) => grant.scope.type === 'program');
  const theirs = onlyPrograms
    ? new Set(grants.flatMap((grant) => (grant.scope.type === 'program' ? [grant.scope.id] : [])))
    : null;
  return [
    ...new Set(
      programs
        .filter((program) => theirs === null || theirs.has(program.id))
        .map((program) => program.sportKey),
    ),
  ];
}
