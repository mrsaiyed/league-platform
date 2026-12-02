// The programs of the league in scope as the account set for the transaction may learn them
// (the look of step 2.292, finding 1): the account's "Your leagues" shows each league's
// sports. The league's programs are fenced by league alone, so this read adds the person's
// own fence: someone who belongs to the league (its owner, a role in force, a current roster
// place: public.my_leagues, 0018, which answers for the scope's account only), or anyone
// when the league is public anyway (published or archived). Anyone else, a stranger asking
// about a draft or suspended league included, and no account at all, learns nothing.
import { sql } from 'kysely';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';
import { listPrograms } from './list-programs.ts';
import type { ProgramSummary } from './program-summary.ts';

export async function listProgramsSeenByAccount(scope: LeagueScope): Promise<ProgramSummary[]> {
  if (scope.accountId === null) return [];
  // Bounded: one row, a yes or no about the league in scope.
  const { rows } = await sql<{ seen: boolean }>`
    select (
      exists (select 1 from public.my_leagues() m where m.league_id = ${scope.leagueId})
      or exists (
        select 1 from public.leagues l
        where l.id = ${scope.leagueId} and l.status in ('live', 'archived')
      )
    ) as seen
  `.execute(transactionOf(scope));
  if (rows[0]?.seen !== true) return [];
  return listPrograms(scope);
}
