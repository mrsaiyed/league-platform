// Erases a person of the scope's league in place (T-52, T-527), through
// public.empty_person (0035), only for the league set for the transaction and only when
// its account is the league's owner or an admin (T-551): the person and any duplicate merged into them lose their name, the
// names kept from before a rename, birth date, contact email and profile link, and their
// name request becomes removed, so every page reads their lines as a nameless player
// (R-17); the rows stay, so the games, team totals and standings do not change. The
// league's invitations to their address that were never accepted lose it and are
// cancelled; the family profile that was linked goes once no person links to it (S-141).
// 'already-erased' when nothing was left to empty (T-550), 'not-found' if the league has
// no such person. Who may, and the reason, are the
// command's (people.erase_person). Every people-import preview not yet applied loses its
// rows too (step 2.75 fix 1): a copy of the name never outlives the erasure.
//
// The person is picked by its own league filter first (T-28), and empty_person is
// handed the league of the row found, so the query names its league like any other:
// without the filter a person of another league would be found and emptied, which the
// two-league test's code-only run catches (T-65, T-294).
import { sql } from 'kysely';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';
import { erasePeoplePreviews } from './erase-people-previews.ts';

export type PersonErasure = 'erased' | 'already-erased' | 'not-found';

export async function erasePerson(scope: LeagueScope, personId: string): Promise<PersonErasure> {
  // Bounded: one row, the person named by id.
  const { rows } = await sql<{ erased: PersonErasure }>`
    select public.empty_person(p.league_id, p.id) as erased
    from public.people p
    where p.league_id = ${scope.leagueId}
      and p.id = ${personId}
  `.execute(transactionOf(scope));
  const erased = rows[0]?.erased ?? 'not-found';
  // Step 2.75 fix 1: no people-import preview keeps a copy of the erased name.
  if (erased === 'erased') await erasePeoplePreviews(scope, 'all');
  return erased;
}
