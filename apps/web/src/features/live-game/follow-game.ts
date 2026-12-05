// Following one game on a viewer's page (step 2.45; T6 §6; T-117 to T-119, T-255). The
// page arrives drawn from a snapshot; this then listens to the game's channel and applies
// each message by step 2.6's rules (viewer-state.ts), and fetches a fresh snapshot when
// those rules say so. No drawing and no React: the page hands it a subscriber, a way to
// fetch the snapshot and a place to send each change, and tests hand it stand-ins.
//
// When a snapshot is fetched (record 051):
// - at once, on a gap in the numbers (T-118), and each time the live connection opens,
//   since messages may have been missed while it was connecting or lost;
// - every 5 seconds while the live connection is not open and the game is live (T-119),
//   or while the latest snapshot could not be had, the connection open or not (T-756),
//   and only every 60 seconds for a game not live (scheduled, postponed, cancelled),
//   which is enough to see it start;
// - again after 2 seconds while a snapshot is behind messages already seen (the
//   snapshot address is cached for 2 seconds, T-119);
// - at most every 5 seconds while the players shown are older than the score, because
//   messages carry the score and not the players;
// - every 30 seconds while the live connection is open and the game is quiet or not
//   started, because a lost LAST message (or the one that starts it) leaves no later one
//   to show the gap;
// - every 5 seconds, as if the connection were not open, once a snapshot fetched while
//   it is open shows plays no message brought: the connection says it is open but is
//   not delivering. This lasts until a message arrives again.
// While the page is out of sight (a tab in the background), no timed fetch is made, as on
// the home and schedule pages (step 2.116, T-996); back in sight, the snapshot is fetched at
// once and the timings above resume. Messages and a gap's fetch still come while hidden.
// One fetch at a time. A final game is not listened to, but its snapshot is fetched
// every 30 seconds for 10 minutes after the page first sees it final, so a game the
// scorekeeper reopens shows; if it does, the page listens again.
import type { GameSnapshot, LiveMessage } from '@srleagues/contracts';
import type { LiveConnection, LiveSubscriber, LiveSubscription } from '../live-updates/index.ts';
import { largestOffsetMs, serverOffsetMs } from './clock.ts';
import {
  applyMessage,
  applySnapshot,
  playersAreCurrent,
  startViewing,
  type ViewerGame,
  type ViewerState,
} from './viewer-state.ts';

/** What the page draws: the game, the connection, and how far this device's clock is out. */
export type FollowedGame = {
  readonly game: ViewerGame;
  readonly connection: LiveConnection;
  /** Server time minus this device's time (clock.ts): the largest measured (largestOffsetMs). */
  readonly offsetMs: number;
  /** Present, and true, while the latest snapshot could not be had (step 2.104). */
  readonly fetchFailed?: true;
};

/** The timers and the device's clock, so tests can stand in for them. */
export type FollowTimers = {
  readonly setTimeout: (run: () => void, ms: number) => unknown;
  readonly clearTimeout: (handle: unknown) => void;
  readonly now: () => number;
};

export type FollowGameOptions = {
  readonly leagueId: string;
  readonly gameId: string;
  /** The snapshot the page was drawn from. */
  readonly initial: GameSnapshot;
  /** This device's time when that snapshot arrived. */
  readonly initialReceivedAt: number;
  readonly subscriber: LiveSubscriber;
  /** The game's snapshot now; null when it could not be had (the next try comes later). */
  readonly fetchSnapshot: () => Promise<GameSnapshot | null>;
  readonly onChange: (followed: FollowedGame) => void;
  readonly timers?: FollowTimers;
  /** Re-fetch while the live connection is not open and the game is live. Default 5 s (T-119). */
  readonly pollMs?: number;
  /** Re-fetch while the live connection is not open and the game is not live. Default 60 s. */
  readonly slowPollMs?: number;
  /** Re-fetch while a snapshot is behind the messages seen. Default 2 s. */
  readonly retryMs?: number;
  /** Re-fetch while the players are older than the score. Default 5 s. */
  readonly playersMs?: number;
  /** Re-fetch while a live game is quiet. Default 30 s. */
  readonly quietMs?: number;
  /** Re-fetch a final game, in case it is reopened. Default 30 s. */
  readonly finalPollMs?: number;
  /** For how long after the page first sees the game final. Default 10 minutes. */
  readonly finalWatchMs?: number;
  /** Whether the page is out of sight: then no timed fetch. Default: the page's own state. */
  readonly hidden?: () => boolean;
  /** Calls `run` each time the page comes back into sight; returns the way to stop. */
  readonly onVisible?: (run: () => void) => () => void;
};

export type FollowedGameHandle = {
  /** Stops listening and fetching. Nothing is sent to onChange after this. */
  readonly close: () => void;
};

const deviceTimers: FollowTimers = {
  setTimeout: (run, ms) => globalThis.setTimeout(run, ms),
  clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>),
  now: () => Date.now(),
};

const pageHidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden';

const whenPageVisible = (run: () => void): (() => void) => {
  if (typeof document === 'undefined') return () => {};
  const seen = () => {
    if (!pageHidden()) run();
  };
  document.addEventListener('visibilitychange', seen);
  return () => document.removeEventListener('visibilitychange', seen);
};

export function followGame(options: FollowGameOptions): FollowedGameHandle {
  const timers = options.timers ?? deviceTimers;
  const pollMs = options.pollMs ?? 5_000;
  const slowPollMs = options.slowPollMs ?? 60_000;
  const retryMs = options.retryMs ?? 2_000;
  const playersMs = options.playersMs ?? 5_000;
  const quietMs = options.quietMs ?? 30_000;
  const finalPollMs = options.finalPollMs ?? 30_000;
  const finalWatchMs = options.finalWatchMs ?? 600_000;
  const hidden = options.hidden ?? pageHidden;

  let state: ViewerState = applySnapshot(startViewing(options.gameId), options.initial).state;
  let connection: LiveConnection = 'connecting';
  let offsetMs = serverOffsetMs(options.initial.sentAt, options.initialReceivedAt);
  let stopped = false;
  let fetchFailed = false;
  let fetching = false;
  let fetchAgain = false;
  let lastFetchAt = timers.now();
  /** The next fetch is the catch-up on the connection opening. */
  let catchingUp = false;
  /** The connection is open but a snapshot showed plays no message brought. */
  let messagesBehind = false;
  let timer: unknown;
  let timerSet = false;
  let subscription: LiveSubscription | undefined;
  let subscribing = false;
  /** This device's time when the page first saw the game final; undefined while not final. */
  let finalSince: number | undefined;

  const emit = () => {
    if (stopped || state.game === null) return;
    options.onChange({
      game: state.game,
      connection,
      offsetMs,
      ...(fetchFailed ? { fetchFailed: true as const } : {}),
    });
  };

  /** A final game with nothing awaited: nothing more will come. */
  const finished = () => state.game?.status === 'final' && !state.awaitingSnapshot;

  const clearTimer = () => {
    if (timerSet) timers.clearTimeout(timer);
    timerSet = false;
  };

  /** How long after the last fetch the next one is due; undefined when none is. */
  function nextWait(): number | undefined {
    const game = state.game;
    if (stopped || game === null) return undefined;
    if (state.awaitingSnapshot) return retryMs;
    if (finished()) {
      const watchEnds = (finalSince ?? lastFetchAt) + finalWatchMs;
      return lastFetchAt + finalPollMs <= watchEnds ? finalPollMs : undefined;
    }
    // A snapshot that could not be had is asked again soon even while the connection says
    // it is open: a connection can say so and bring nothing (T-756).
    if (connection !== 'open' || messagesBehind || fetchFailed) {
      return game.status === 'live' ? pollMs : slowPollMs;
    }
    if (game.status === 'live' && !playersAreCurrent(game)) return playersMs;
    // Quiet, or not started: a lost message (the one that starts the game, say) leaves
    // no later one to show the gap.
    return quietMs;
  }

  /** Listens while the game is not final, and stops once it is. */
  function listenWhileNotFinal(): void {
    if (finished()) {
      finalSince ??= timers.now();
      const closing = subscription;
      subscription = undefined;
      closing?.close();
      return;
    }
    finalSince = undefined;
    if (subscription !== undefined || subscribing) return;
    subscribing = true;
    connection = 'connecting';
    subscription = options.subscriber.subscribeGame(options.leagueId, options.gameId, {
      onMessage,
      onConnection,
    });
    subscribing = false;
  }

  function plan(): void {
    if (stopped) return;
    listenWhileNotFinal();
    clearTimer();
    const wait = nextWait();
    if (wait === undefined || fetching || hidden()) return;
    timer = timers.setTimeout(
      () => {
        timerSet = false;
        void fetchNow();
      },
      Math.max(0, lastFetchAt + wait - timers.now()),
    );
    timerSet = true;
  }

  async function fetchNow(): Promise<void> {
    if (stopped) return;
    if (fetching) {
      fetchAgain = true;
      return;
    }
    fetching = true;
    const catchUp = catchingUp;
    const openAtStart = connection === 'open';
    catchingUp = false;
    clearTimer();
    lastFetchAt = timers.now();
    let snapshot: GameSnapshot | null;
    try {
      snapshot = await options.fetchSnapshot();
    } catch {
      snapshot = null;
    }
    fetching = false;
    if (stopped) return;
    if (fetchFailed !== (snapshot === null)) {
      fetchFailed = snapshot === null;
      emit();
    }
    if (snapshot !== null) {
      // A cached snapshot was sent earlier than it arrived, so it can only under-measure
      // the offset; keeping the largest measurement makes it harmless.
      const before = offsetMs;
      offsetMs = largestOffsetMs(offsetMs, snapshot.sentAt, timers.now());
      // Ahead of every message seen while the connection was open, other than on its
      // opening (messages sent while it connected never come): it is not delivering.
      if (
        openAtStart &&
        connection === 'open' &&
        !catchUp &&
        snapshot.sequence > state.seenSequence
      ) {
        messagesBehind = true;
      }
      const adopted = applySnapshot(state, snapshot).state;
      if (adopted !== state || offsetMs !== before) {
        state = adopted;
        emit();
      }
    }
    if (fetchAgain) {
      fetchAgain = false;
      void fetchNow();
      return;
    }
    plan();
  }

  function onMessage(message: LiveMessage): void {
    if (stopped) return;
    const { state: next, outcome } = applyMessage(state, message);
    state = next;
    if (outcome !== 'ignored') messagesBehind = false;
    if (outcome === 'applied') {
      offsetMs = largestOffsetMs(offsetMs, message.sentAt, timers.now());
      emit();
      plan();
    } else if (outcome === 'ask-for-snapshot') {
      void fetchNow();
    }
  }

  function onConnection(next: LiveConnection): void {
    if (stopped) return;
    const before = connection;
    connection = next;
    if (next !== before) emit();
    if (next !== 'open') messagesBehind = false;
    if (next === 'open' && before !== 'open') {
      catchingUp = true;
      void fetchNow();
    } else plan();
  }

  plan();
  // Back in sight: what was not fetched while hidden is fetched now.
  const stopWatchingSight = (options.onVisible ?? whenPageVisible)(() => {
    if (!stopped && !fetching && nextWait() !== undefined) void fetchNow();
  });

  return {
    close: () => {
      stopped = true;
      stopWatchingSight();
      clearTimer();
      subscription?.close();
      subscription = undefined;
    },
  };
}
