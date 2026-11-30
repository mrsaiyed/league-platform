// A signed-in person deleting their own account (O-11, step 2.133 part 2). The account
// belongs to no league, so this takes the account from the session (T-23) and no league,
// as the people module's own name does (own-name.ts). The erasure itself is the
// database's erase_account (0012, 0035, 0039); this module says in which order the
// account page asks for it and what it answers.

/** Who is asking: the session's account, never one from the request (T-23). */
export type OwnAccountContext = { readonly accountId: string; readonly requestId: string };

/** A league the account owns, as the page names it. */
export type OwnedLeague = {
  readonly leagueId: string;
  readonly slug: string;
  readonly name: string;
};

/**
 * The leagues the account owns, as deleting it sees them: `running`, not deleted, each of
 * which refuses the erasure (O-11); `restorable`, deleted with their 30 days still
 * running, which the erasure ends (S-150, T-630). A deleted league past its 30 days is in
 * neither: nothing the person does changes it.
 */
export type OwnedLeagues = {
  readonly running: readonly OwnedLeague[];
  readonly restorable: readonly OwnedLeague[];
};

/** What one erasure, in one transaction, came to. */
export type OwnAccountErasure =
  | { readonly kind: 'erased'; readonly endedRestore: readonly OwnedLeague[] }
  | { readonly kind: 'owns-a-league'; readonly leagues: readonly OwnedLeague[] };

export type OwnAccountStore = {
  /** In one transaction set to the account only (my_owned_leagues, 0041). */
  readonly ownedLeagues: (accountId: string) => Promise<OwnedLeagues>;
  /**
   * In one transaction set to the account only: the leagues it owns read, then
   * erase_account; refused, changing nothing, while it owns a league not deleted, which
   * is then read again in the same transaction so a hand-over that landed meanwhile is
   * named (T-693).
   */
  readonly erase: (accountId: string) => Promise<OwnAccountErasure>;
};

/** The password typed on the form, as the sign-in service checked it (T-70, T-625). */
export type PasswordAgainAnswer =
  | { readonly kind: 'confirmed' }
  | { readonly kind: 'wrong-password' }
  | { readonly kind: 'no-password' }
  | { readonly kind: 'too-many-attempts'; readonly retryAfterSeconds: number }
  | { readonly kind: 'sign-in-again' };

export type OwnAccountDeps = {
  readonly ownAccount: OwnAccountStore;
  /** The sign-in service's confirmPassword for this session, its wrong guesses counted. */
  readonly passwordAgain: (password: string) => Promise<PasswordAgainAnswer>;
  /**
   * Ends the session's user at the sign-in service (removeUser), after the erasure:
   * false when the service could not be reached or refused, and our erasure stands; a
   * throw counts as false. The erasure queued the removal, which the worker retries (T-695).
   */
  readonly removeSignInUser: () => Promise<boolean>;
};
