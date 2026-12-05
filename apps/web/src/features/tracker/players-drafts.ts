// Where the Players panel keeps its half-typed lines on the device (step 2.118), and
// forgetting them all at sign-out (step 2.325). A leaf with no imports: the sign-out
// form is on every page, and must not bring the tracker's roster code with it (T-161).

/**
 * Whose drafts: a game's, typed by one person. Kept per person too (T-327): someone else
 * signed in on the same device never sees what the last scorer half typed.
 */
export type DraftsOwner = { readonly gameId: string; readonly accountId: string };

const draftsPrefix = 'srleagues.tracker.players-drafts.';

/** The place a person's drafts of a game are kept on this device (losing it loses only typing). */
export const draftsKey = (owner: DraftsOwner) =>
  `${draftsPrefix}${owner.accountId}.${owner.gameId}`;

/**
 * Forgets every Players panel draft this device keeps, of every person and game (step
 * 2.325): signing out leaves nobody signed in here, so a half-typed name never waits on
 * a shared device for the next scorer. A storage that cannot be read keeps nothing to
 * forget that it could show, so its failure is let go.
 */
export function forgetAllDrafts(
  store: Pick<Storage, 'length' | 'key' | 'removeItem'> | null,
): void {
  try {
    if (store === null) return;
    const keys: string[] = [];
    for (let i = 0; i < store.length; i += 1) {
      const key = store.key(i);
      if (key?.startsWith(draftsPrefix) === true) keys.push(key);
    }
    for (const key of keys) store.removeItem(key);
  } catch {
    // Private windows and blocked storage keep no drafts to forget.
  }
}
