// Erases a person of the scope's league in place (T-52, T-527), through
// public.empty_person (0034), which runs as the app's login and so only inside the
// league's fence: the person and any duplicate merged into them lose their name, the
// names kept from before a rename, birth date, contact email and profile link, and their
// name request becomes removed, so every page reads their lines as a nameless player
// (R-17); the rows stay, so the games, team totals and standings do not change. The
// league's invitations to their address that were never accepted lose it and are
// cancelled. False if the league has no such person. Who may, and the reason, are the
// command's (people.erase_person).
import { sql } from 'kysely';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function erasePerson(scope: LeagueScope, personId: string): Promise<boolean> {
  const { rows } = await sql<{ erased: boolean }>`
    select public.empty_person(${scope.leagueId}::uuid, ${personId}::uuid) as erased
  `.execute(transactionOf(scope));
  return rows[0]?.erased === true;
}
