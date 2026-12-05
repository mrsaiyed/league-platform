// Where a page listens for live scores (step 2.124, T-991): the real service's Realtime
// address and its public key, which the server writes into the page only where the web app
// runs on the real service (live-service-mark.tsx). No mark, or one that does not read as
// an https address and a key: the page listens to the app's own local hub, and asks for
// snapshots again every 5 seconds while that is not open (T-119).

/** The mark's own id: one a page. */
export const liveServiceMarkId = 'live-service';

/** The real service, as a page reads it. The key is public by design, never the secret one. */
export type LiveServiceOnPage = { readonly url: string; readonly publishableKey: string };

const keyShape = /^[A-Za-z0-9._-]{20,400}$/;

/** Reads a mark's two values; null unless both are sound. */
export function readLiveService(
  url: string | null | undefined,
  publishableKey: string | null | undefined,
): LiveServiceOnPage | null {
  if (url == null || publishableKey == null || !keyShape.test(publishableKey)) return null;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' || parsed.username !== '' || parsed.password !== '') return null;
  return { url: parsed.origin, publishableKey };
}

/** The page's mark, if it has one. */
export function liveServiceOnPage(
  page: Pick<Document, 'getElementById'>,
): LiveServiceOnPage | null {
  const mark = page.getElementById(liveServiceMarkId);
  if (mark === null) return null;
  return readLiveService(mark.getAttribute('data-url'), mark.getAttribute('data-key'));
}
