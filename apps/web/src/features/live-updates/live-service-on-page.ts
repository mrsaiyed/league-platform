// Where a page listens for live updates (step 2.124, T-991; the game page since step 2.116,
// T-996): the real service's Realtime address and its public key, which the server writes
// into the page only where the web app runs on the real service (schedule-pages'
// live-service-mark.tsx). No mark, or one that does not read as an https address and a key:
// the page listens to the app's own local hub, and asks for snapshots again every 5 seconds
// while that is not open (T-119). The one choice for every page that listens.
import type { LiveHandlers, LiveSubscriber, LiveSubscription } from './live-subscriber.ts';
import { serverSentEventsSubscriber, webLiveAddress } from './server-sent-events-subscriber.ts';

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

/**
 * The subscriber a page uses: the real service where the page names one, else the local hub
 * at `address` (the app's own live address unless a test gives another).
 */
export function subscriberFor(
  service: LiveServiceOnPage | null,
  address: string = webLiveAddress,
): LiveSubscriber {
  return service === null
    ? serverSentEventsSubscriber({ address })
    : laterSubscriber(() =>
        import('./supabase-realtime-subscriber.ts').then(({ supabaseRealtimeSubscriber }) =>
          supabaseRealtimeSubscriber({ url: service.url, publishableKey: service.publishableKey }),
        ),
      );
}

/**
 * A subscriber whose code is fetched when it is first used (step 2.116, T-996): the real
 * service's code reaches only a page that carries its mark, so no page grows by it. Until it
 * arrives the channel is "connecting"; if it cannot be had, "unavailable", and the page asks
 * for snapshots as it does whenever the connection is not open (T-119).
 */
export function laterSubscriber(load: () => Promise<LiveSubscriber>): LiveSubscriber {
  let loading: Promise<LiveSubscriber> | undefined;
  const through = <M>(
    handlers: LiveHandlers<M>,
    start: (subscriber: LiveSubscriber) => LiveSubscription,
  ): LiveSubscription => {
    let closed = false;
    let inner: LiveSubscription | undefined;
    loading ??= load();
    loading.then(
      (subscriber) => {
        if (!closed) inner = start(subscriber);
      },
      () => {
        loading = undefined;
        if (!closed) handlers.onConnection?.('unavailable');
      },
    );
    return {
      close: () => {
        closed = true;
        inner?.close();
      },
    };
  };
  return {
    subscribeGame: (leagueId, gameId, handlers) =>
      through(handlers, (s) => s.subscribeGame(leagueId, gameId, handlers)),
    subscribeLeagueScores: (leagueId, handlers) =>
      through(handlers, (s) => s.subscribeLeagueScores(leagueId, handlers)),
  };
}

/** The subscriber for this page as it is drawn on the device; the local hub off the device. */
export function subscriberOnThisPage(address: string = webLiveAddress): LiveSubscriber {
  return subscriberFor(
    typeof document === 'undefined' ? null : liveServiceOnPage(document),
    address,
  );
}
