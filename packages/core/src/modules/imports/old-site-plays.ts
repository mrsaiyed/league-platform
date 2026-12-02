// The old site's play-by-play of one game (step 2.284, T-936): its log, `{ version: 1,
// events: [...], names: {...} }`, holds the old tracker's own actions, the shape the
// Al-Hadi tracker writes. Each action is read through the tracker transfer's own reader
// (readStoredAction) and played through the engine here, so undo, redo and a reset count
// as they did on the old site, and the plays come out in the platform's play words. It is
// never replayed into the game's events: the box score stays the one the source transfer
// made from the lines (T-806).
//
// A play names a player by the id `personOf` gives (the platform person's, or the source
// person's for the plan), never by the log's `names` snapshot, which is never read: those
// are people's names, possibly children's. A player the log names whom `personOf` cannot
// match is kept as no one (null), and the page says the play without a name (S-296).
// An action that cannot be read, or that the engine refuses, is left out and named by its
// place in the log (counting from 1); the rest of the game's plays still come.
import { basketball } from '@srleagues/sports';
import { readStoredAction, type TrackerInput } from './tracker-replay.ts';

/** One play as kept: the engine's play and its stamp, every player id replaced. */
export type OldSitePlay = Readonly<Record<string, unknown>>;

export type OldSitePlaysReading =
  | { readonly ok: false; readonly problem: 'log-unreadable' }
  | {
      readonly ok: true;
      readonly plays: readonly OldSitePlay[];
      /** The places in the log, counting from 1, of the actions left out. */
      readonly unreadable: readonly number[];
      /** How many different players of the log were matched to no one. */
      readonly unmatched: number;
    };

/** The most plays one game keeps: far above any game's, so a bad log cannot grow a row. */
export const oldSitePlaysMax = 2000;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** An event as a log may hold it: a stored row, an envelope, `{ at, input }`, or the input. */
function actionOf(event: unknown): { input: TrackerInput; at: number | null } | null {
  if (isRecord(event) && Object.hasOwn(event, 'command')) {
    const read = readStoredAction(event['command']);
    if (read === null) return null;
    const accepted =
      typeof event['acceptedAt'] === 'string' ? Date.parse(event['acceptedAt']) : Number.NaN;
    return { input: read.input, at: read.at ?? (Number.isNaN(accepted) ? null : accepted) };
  }
  if (isRecord(event) && Object.hasOwn(event, 'commandId') && Object.hasOwn(event, 'input')) {
    return readStoredAction({ at: event['at'], input: event['input'] });
  }
  return readStoredAction(event);
}

const PLAYER_KEYS = ['playerId', 'fromId', 'inId', 'outId'] as const;

/** Reads one game's log into its plays. */
export function readOldSitePlays(
  log: unknown,
  personOf: (logPlayerId: string) => string | null,
): OldSitePlaysReading {
  if (!isRecord(log) || log['version'] !== 1 || !Array.isArray(log['events'])) {
    return { ok: false, problem: 'log-unreadable' };
  }
  let state = basketball.newGame(basketball.DEFAULT_RULES, 0);
  const unreadable: number[] = [];
  log['events'].forEach((event, index) => {
    const place = index + 1;
    const action = actionOf(event);
    if (action === null) {
      unreadable.push(place);
      return;
    }
    try {
      state = basketball.apply(state, action.input as basketball.Command, {
        id: `old-${place}`,
        now: action.at ?? state.lastAt,
      });
    } catch (thrown) {
      if (!(thrown instanceof basketball.TrackerError)) throw thrown;
      unreadable.push(place);
    }
  });
  const missed = new Set<string>();
  const person = (id: unknown): string | null => {
    if (typeof id !== 'string') return null;
    const found = personOf(id.toLowerCase());
    if (found === null) missed.add(id.toLowerCase());
    return found;
  };
  const plays = state.plays.slice(0, oldSitePlaysMax).map((play) => {
    const kept: Record<string, unknown> = { ...play };
    for (const key of PLAYER_KEYS) {
      if (Object.hasOwn(kept, key)) kept[key] = person(kept[key]);
    }
    if (Array.isArray(kept['playerIds'])) {
      kept['playerIds'] = (kept['playerIds'] as unknown[]).map(person);
    }
    return kept;
  });
  return { ok: true, plays, unreadable, unmatched: missed.size };
}
