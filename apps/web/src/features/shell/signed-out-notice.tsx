'use client';
import { useAccountMenuHeard } from './use-account-menu.ts';

/**
 * "You are signed out." on the page a person signed out from (R-30, step 2.163), read from
 * the address as it arrived (its `notice`: the layout gives the words, signedOutWords) and
 * said only to someone who is signed out: a person who signs in again and comes back to the
 * same address is not told it. Since step 2.176 part 2 (T-995) who is signed in is read
 * after the page, from the league's account-menu read, so the page is the same for
 * everyone: where scripts run the notice waits, unseen, until the read has answered, and is
 * shown only when it says nobody is signed in (or failed); with scripts off it is shown, as
 * the address asks.
 */
export function SignedOutNotice({
  words,
  accountAddress,
}: {
  /** The notice's words, or null when the address carries no sign-out notice. */
  readonly words: string | null;
  /** The league's account-menu read (accountMenuAddress). */
  readonly accountAddress: string;
}) {
  const { heard, menu } = useAccountMenuHeard(accountAddress);
  if (words === null || (heard && menu !== null)) return null;
  return (
    <p
      className={heard ? 'site-notice' : 'site-notice signed-out-wait'}
      role="status"
      data-notice=""
    >
      {words}
    </p>
  );
}
