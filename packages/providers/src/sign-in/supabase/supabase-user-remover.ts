// Removing a sign-in user at Supabase after our erasure (step 2.133 part 2, T-695): the
// worker's side of the removal the erasure queued. Our store's rows went with the erasure,
// so only Supabase's own user is left: removed, already gone (a 404 with Supabase's code
// user_not_found, T-701), or not removed.
import { createGoTrueClient, isUserNotFound, type FetchLike } from './gotrue-client.ts';

export type UserRemovalAnswer = 'removed' | 'already-gone' | 'not-removed';

/** Removes one sign-in user by its id; it rejects when the call failed (a timeout, a 5xx). */
export type SignInUserRemover = (userId: string) => Promise<UserRemovalAnswer>;

export function createSupabaseUserRemover(options: {
  readonly projectUrl: string;
  readonly secretKey: string;
  readonly fetch: FetchLike;
}): SignInUserRemover {
  const auth = createGoTrueClient(options);
  return async (userId) => {
    const answer = await auth.deleteUser(userId);
    if (answer.ok) return 'removed';
    if (isUserNotFound(answer)) return 'already-gone';
    return 'not-removed';
  };
}
