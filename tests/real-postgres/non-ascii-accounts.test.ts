// An address that is not plain ASCII has an account of its own on a real PostgreSQL
// (step 2.218, 0067), as app_login: account_for_sign_in compares addresses lower-cased
// A to Z only, so two addresses a Unicode lower() folds into one are two accounts, and
// neither sign-in user is ever handed the other's. This server's own collation is C,
// whose lower() folds nothing but A to Z; the folding is shown with ICU's collation, as a
// hosted database's en_US.UTF-8 would fold.
import {
  accountForSignIn,
  findAccountOfSignIn,
  isSignInLinkConflict,
  withTransaction,
} from '@srleagues/database';
import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { appDatabase, fresh, ownerSession } from './server.ts';

const db = appDatabase(2);
afterAll(() => db.close());

// U+212A, the Kelvin sign: a Unicode lower() folds it into k.
const kelvin = String.fromCharCode(0x212a);
const forSignIn = (signInId: string, email: string) =>
  withTransaction(db, {}, (scope) => accountForSignIn(scope, signInId, email));
const ofSignIn = (signInId: string) =>
  withTransaction(db, {}, (scope) => findAccountOfSignIn(scope, signInId));

describe('an address that is not plain ASCII, as app_login', () => {
  it('two addresses a Unicode lower() folds into one get two accounts, and neither signs in as the other', async () => {
    const word = `kept-${fresh()}`;
    const plain = `${word}@example.test`;
    const lookAlike = `${word.replace('k', kelvin)}@example.test`;
    const owner = await ownerSession();
    let premade: string;
    try {
      const { rows: folded } = await owner.query<{ same: boolean }>(
        'select lower($1::text collate "und-x-icu") = lower($2::text collate "und-x-icu") as same',
        [lookAlike, plain],
      );
      expect(folded).toEqual([{ same: true }]);
      // The plain address's account, made before its owner signed in (as the league
      // making tool or the seed makes one).
      const { rows } = await owner.query<{ id: string }>(
        'insert into public.accounts (email) values ($1) returning id::text as id',
        [plain],
      );
      premade = rows[0]?.id ?? '';
    } finally {
      await owner.close();
    }
    expect(premade).not.toBe('');
    const lookAlikeUser = randomUUID();
    const lookAlikeAccount = await forSignIn(lookAlikeUser, lookAlike);
    expect(lookAlikeAccount).not.toBe(premade);
    const plainUser = randomUUID();
    expect(await forSignIn(plainUser, plain.toUpperCase())).toBe(premade);
    // Each again, with the other address: always their own account.
    expect(await forSignIn(lookAlikeUser, plain)).toBe(lookAlikeAccount);
    expect(await forSignIn(plainUser, lookAlike)).toBe(premade);
    expect(await ofSignIn(lookAlikeUser)).toBe(lookAlikeAccount);
    expect(await ofSignIn(plainUser)).toBe(premade);
    // A third sign-in user at either address: a conflict, never one of the two.
    for (const email of [plain, lookAlike.toUpperCase()]) {
      const again: unknown = await forSignIn(randomUUID(), email).catch((error: unknown) => error);
      expect(isSignInLinkConflict(again)).toBe(true);
    }
  });

  it('a plain ASCII address still has one account whatever its capitals', async () => {
    const email = `Plain-${fresh()}@Example.test`;
    const user = randomUUID();
    const made = await forSignIn(user, email.toLowerCase());
    expect(await forSignIn(user, email)).toBe(made);
    const other: unknown = await forSignIn(randomUUID(), email.toUpperCase()).catch(
      (error: unknown) => error,
    );
    expect(isSignInLinkConflict(other)).toBe(true);
  });
});
