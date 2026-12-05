// One connection per page to a league's live scores, however many lists of games the page
// holds (the home page has two when a game is under way: "Live now" and "The next matchups").
// Each list asks to listen; the first opens the connection, the others share it, and it is
// closed when the last one stops. Subscribing only; nothing here can publish (T-120).
//
// Which service (step 2.124, T-991): where the web app runs on the real service, the page
// carries its Realtime address and public key (live-service-mark.tsx) and listens there;
// elsewhere it listens to the app's own local hub (`GET /api/v1/live`, record 021). Whenever
// that connection is not open (being made, refused, lost, or no service at all, as on the
// database without the real service) the page asks again every 5 seconds for the snapshot
// of each game its lists watch, as a game's page does (T-119), and stops when it opens.
import { GameSnapshotReading, LeagueScoreMessage, type GameSnapshot } from '@srleagues/contracts';
import {
  serverSentEventsSubscriber,
  supabaseRealtimeSubscriber,
  webLiveAddress,
  type LiveConnection,
  type LiveSubscriber,
  type LiveSubscription,
} from '../live-updates/index.ts';
import { liveServiceOnPage, type LiveServiceOnPage } from './live-service-on-page.ts';

type Listener = (message: LeagueScoreMessage) => void;

/** A game a list watches, and the address of its snapshot (leagueApiUrl, on the server). */
export type WatchedSnapshots = Readonly<Record<string, string>>;

/** Opens the one connection for a league; what the page's lists share. */
export type OpenLeagueScores = (
  leagueId: string,
  onMessage: Listener,
  onConnection?: (state: LiveConnection) => void,
) => LiveSubscription;

/** The subscriber a page uses: the real service where the page names one, else the local hub. */
export function subscriberFor(service: LiveServiceOnPage | null): LiveSubscriber {
  return service === null
    ? serverSentEventsSubscriber({ address: webLiveAddress })
    : supabaseRealtimeSubscriber({ url: service.url, publishableKey: service.publishableKey });
}

/** Opens through the subscriber chosen once, when the page first listens. */
export function openThrough(choose: () => LiveSubscriber): OpenLeagueScores {
  let subscriber: LiveSubscriber | undefined;
  return (leagueId, onMessage, onConnection) => {
    subscriber ??= choose();
    return subscriber.subscribeLeagueScores(leagueId, {
      onMessage,
      ...(onConnection === undefined ? {} : { onConnection }),
    });
  };
}

const openOnThisPage: OpenLeagueScores = openThrough(() =>
  subscriberFor(typeof document === 'undefined' ? null : liveServiceOnPage(document)),
);

/** A game's score as its snapshot says it, in the league channel's shape; null if unreadable. */
export function scoreFromSnapshot(snapshot: GameSnapshot): LeagueScoreMessage | null {
  const parsed = LeagueScoreMessage.safeParse({
    gameId: snapshot.gameId,
    sequence: snapshot.sequence,
    sentAt: snapshot.sentAt,
    status: snapshot.status,
    score: { home: snapshot.score.home, away: snapshot.score.away },
    period: snapshot.period,
  });
  return parsed.success ? parsed.data : null;
}

/** Asks for one snapshot; null when it could not be had (asked again next time). */
export async function fetchScore(address: string): Promise<LeagueScoreMessage | null> {
  try {
    const answer = await fetch(address, { headers: { accept: 'application/json' } });
    if (!answer.ok) return null;
    const parsed = GameSnapshotReading.safeParse(await answer.json());
    return parsed.success ? scoreFromSnapshot(parsed.data) : null;
  } catch {
    return null;
  }
}

export type PollOptions = {
  /** How often to ask while the connection is not open. Default 5 s (T-119). */
  readonly pollMs?: number;
  /** Most games asked for in one round, so a long schedule cannot flood the site. Default 12. */
  readonly maxGames?: number;
  readonly fetchScore?: (address: string) => Promise<LeagueScoreMessage | null>;
  readonly setTimeout?: (run: () => void, ms: number) => unknown;
  readonly clearTimeout?: (handle: unknown) => void;
  /** Whether the page is out of sight (a tab in the background): then nothing is asked. */
  readonly hidden?: () => boolean;
  /** Calls `run` each time the page comes back into sight. Default: the page's own event. */
  readonly onVisible?: (run: () => void) => void;
};

const pageHidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden';

const whenPageVisible = (run: () => void) => {
  if (typeof document === 'undefined') return;
  document.addEventListener('visibilitychange', () => {
    if (!pageHidden()) run();
  });
};

export type SharedLeagueScores = {
  /**
   * Starts handing `listener` the league's score messages; returns the way to stop.
   * `snapshots`: the games this list watches, asked for while the connection is not open.
   */
  readonly listen: (
    leagueId: string,
    listener: Listener,
    snapshots?: WatchedSnapshots,
  ) => () => void;
};

type Shared = {
  readonly listeners: Map<Listener, WatchedSnapshots>;
  connection: LiveSubscription;
  state: LiveConnection;
  timer: unknown;
  asking: boolean;
};

/** A set of shared connections, one a league. `open` is how a connection is made. */
export function sharedLeagueScores(
  open: OpenLeagueScores = openOnThisPage,
  poll: PollOptions = {},
): SharedLeagueScores {
  const pollMs = poll.pollMs ?? 5_000;
  const maxGames = Math.max(1, poll.maxGames ?? 12);
  const fetchOne = poll.fetchScore ?? fetchScore;
  const later = poll.setTimeout ?? ((run, ms) => globalThis.setTimeout(run, ms));
  const cancel =
    poll.clearTimeout ??
    ((handle) => globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>));
  const leagues = new Map<string, Shared>();
  const hidden = poll.hidden ?? pageHidden;
  const onVisible = poll.onVisible ?? whenPageVisible;
  // A page out of sight asks nothing (review of step 2.124): back in sight, it asks again.
  let watchingSight = false;
  const watchSight = () => {
    if (watchingSight) return;
    watchingSight = true;
    onVisible(() => {
      for (const shared of leagues.values()) {
        if (shared.timer === undefined && !shared.asking) void ask(shared);
      }
    });
  };

  const hand = (shared: Shared, message: LeagueScoreMessage) => {
    // Every list hears every message; each keeps the games that are its own.
    for (const each of [...shared.listeners.keys()]) each(message);
  };

  function stopAsking(shared: Shared): void {
    if (shared.timer !== undefined) cancel(shared.timer);
    shared.timer = undefined;
  }

  /** Asks again in `pollMs` while the connection is not open and a list watches a game. */
  function plan(shared: Shared): void {
    if (shared.timer !== undefined || shared.asking) return;
    if (shared.state === 'open' || hidden()) return;
    if (![...shared.listeners.values()].some((each) => Object.keys(each).length > 0)) return;
    shared.timer = later(() => {
      shared.timer = undefined;
      void ask(shared);
    }, pollMs);
  }

  async function ask(shared: Shared): Promise<void> {
    if (shared.state === 'open' || shared.listeners.size === 0 || hidden()) return;
    const addresses = new Set<string>();
    for (const snapshots of shared.listeners.values()) {
      for (const address of Object.values(snapshots)) addresses.add(address);
    }
    shared.asking = true;
    try {
      // One at a time: the snapshot is kept 2 s in front of the site, so this costs little.
      for (const address of [...addresses].slice(0, maxGames)) {
        if (hidden()) break;
        const message = await fetchOne(address);
        if (message !== null && shared.listeners.size > 0) hand(shared, message);
      }
    } finally {
      shared.asking = false;
    }
    plan(shared);
  }

  return {
    listen(leagueId, listener, snapshots = {}) {
      watchSight();
      let shared = leagues.get(leagueId);
      if (shared === undefined) {
        const made: Shared = {
          listeners: new Map(),
          connection: { close: () => {} },
          state: 'connecting',
          timer: undefined,
          asking: false,
        };
        leagues.set(leagueId, made);
        made.connection = open(
          leagueId,
          (message) => hand(made, message),
          (state) => {
            made.state = state;
            if (state === 'open') stopAsking(made);
            else plan(made);
          },
        );
        shared = made;
      }
      const mine = shared;
      mine.listeners.set(listener, snapshots);
      plan(mine);
      let stopped = false;
      return () => {
        if (stopped) return;
        stopped = true;
        mine.listeners.delete(listener);
        if (mine.listeners.size === 0) {
          stopAsking(mine);
          mine.connection.close();
          if (leagues.get(leagueId) === mine) leagues.delete(leagueId);
        }
      };
    },
  };
}

/** The page's own: every list of games on a page listens through this one. */
export const pageLeagueScores = sharedLeagueScores();
