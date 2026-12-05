// The words of "You are signed out." for the address as it arrived (R-30, step 2.163): one of
// the sign-out notices in its `notice`, or null; anything else in the address is ignored.
// Worked out on the server from the address alone, never from who asks (step 2.176 part 2):
// SignedOutNotice (signed-out-notice.tsx) shows them only to someone signed out.
import { t } from '../../server/messages.ts';
import { noticeOf, notices } from '../../server/sign-in/problems.ts';

/** The notice's words for `path` (path and query), or null. */
export function signedOutWords(path: string): string | null {
  const notice = noticeOf(new URL(path, 'http://site.invalid').searchParams);
  if (notice !== 'signedOut' && notice !== 'signedOutEverywhere' && notice !== 'alreadySignedOut') {
    return null;
  }
  return t(notices[notice]);
}
