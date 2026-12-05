// The one-time "Saved" notice (T-271, record 067). A form that saved something sends the
// browser to the screen again (post, redirect, get) and leaves this notice for the person
// who sent it, in this league: which screen, which thing was saved and what was done to it;
// for a refused schedule form (step 2.155 part 6), what was typed in it too, cut short, only
// ever put back into its own field. The screen takes it as it is drawn and says "Saved"
// beside that thing; taking it clears it, so a reload shows nothing old.
//
// It is kept on the server, not in a cookie or the address: with scripts on, Next.js draws
// the screen the browser is sent to inside the answer to the post, and that drawing does
// not see a cookie the post has just set. A notice nobody takes is gone after a minute.
// Since step 2.251 (T-986, ending T-444's exception to T-9) it is kept in the database,
// where every copy of the web app reads it, so a save posted to one copy is said by the
// page another draws; the made-up stand-in keeps it in its own memory, behind the same
// SavedNotices.
import { sharedFormAnswers, type FormAnswerStore } from './form-answer-store.ts';

/** The screens that say "Saved" from a notice. */
export const noticeScreens = [
  'admins',
  'games',
  'box-score',
  // A tracked game's box score edited in its grid (step 2.65): the plays it added.
  'tracked-grid',
  'schedule',
  // A round of the schedule marked "Playoffs" or not (step 2.302): said at the round.
  'playoffs',
  // A season's playoff bracket saved (step 2.304): said at the bracket.
  'bracket',
  'people',
  'person',
  'divisions',
  'venues',
  'season',
  'standings',
  'scorekeepers',
  'bin',
  // League settings → Profile (step 2.155 part 3).
  'settings',
  // League settings → the league's crest, its own form (step 2.274).
  'crest',
  'awards',
  // League settings → Your site → Sponsors (step 2.283).
  'sponsors',
  'teams',
  // The fixture import, each step's answer (step 2.155 part 6).
  'import',
  // League settings → Delete this league, why nothing was deleted (step 2.133, T-625).
  'delete-league',
  // Handing the league over and leaving it, what came of each (step 2.133 part 3).
  'hand-over',
  'leave-league',
  // The admin home's search box (step 2.129, T-870): the words searched, posted, as `name`.
  'search',
] as const;
export type NoticeScreen = (typeof noticeScreens)[number];

export type SavedNotice = {
  readonly screen: NoticeScreen;
  /** The id of the thing saved: a game, an invitation or a part of the Admins page (step 2.97), a person (step 2.50), a division, a venue or a court (step 2.49), or a season (Season settings, step 2.47). */
  readonly thing: string;
  /** What was done to it, as the last part of a message key: `final`, `reopen`, a part… */
  readonly said: string;
  /**
   * Other things the notice names, by id: the games that took a game's place since it was
   * called off, when it is put back (step 2.158); on the schedule, the round a game was
   * removed from (step 2.185). Ids only.
   */
  readonly about?: readonly string[];
  /**
   * The thing's name as stored, read from the store when it was done, never from the form:
   * a person, division or court just put in the bin cannot be read again to be named in
   * "Removed …" (steps 2.49 and 2.50). Held here for one look, as the rest.
   */
  readonly name?: string;
  /**
   * Where it is said, when a screen shows more than one: the schedule's season (step 2.155
   * part 6 fix round). Without it a notice is said where its `thing` is: a Teams page's team.
   */
  readonly place?: string;
};

/** Whose notices: one person in one league. `key` names the person and league. */
export type NoticeHolder = { readonly leagueId: string; readonly key: string };

export type SavedNotices = {
  /** Leaves the notice for this person in this league, in place of any before it. */
  readonly leave: (holder: NoticeHolder, notice: SavedNotice) => Promise<void>;
  /**
   * The notice left for this person and screen, taken: it is not there a second time. Given
   * `place`, a notice for another place (its `place`, else its `thing`) is neither given nor
   * taken: it waits for its own page.
   */
  readonly take: (
    holder: NoticeHolder,
    screen: NoticeScreen,
    place?: string,
  ) => Promise<SavedNotice | undefined>;
};

/** Whose notices: one person in one league. Undefined for a visitor, who saves nothing. */
export function noticeHolderOf(context: {
  readonly leagueId: string;
  readonly accountId: string | null;
}): NoticeHolder | undefined {
  return context.accountId === null
    ? undefined
    : { leagueId: context.leagueId, key: `${context.accountId}:${context.leagueId}` };
}

/** A notice as it is given back: only its own fields, each of its own kind. */
function noticeOf(found: Readonly<Record<string, unknown>>): SavedNotice | undefined {
  const { screen, thing, said, about, name, place } = found;
  if (!(noticeScreens as readonly unknown[]).includes(screen)) return undefined;
  if (typeof thing !== 'string' || typeof said !== 'string') return undefined;
  if (about !== undefined && !(Array.isArray(about) && about.every((a) => typeof a === 'string'))) {
    return undefined;
  }
  if (name !== undefined && typeof name !== 'string') return undefined;
  if (place !== undefined && typeof place !== 'string') return undefined;
  return {
    screen: screen as NoticeScreen,
    thing,
    said,
    ...(about === undefined ? {} : { about: about as string[] }),
    ...(name === undefined ? {} : { name }),
    ...(place === undefined ? {} : { place }),
  };
}

/** The notices in this server's memory: the made-up stand-in's, and the tests'. */
export function savedNotices(options: {
  /** How long a notice waits to be taken (ms). */
  readonly keepMs: number;
  /** The most notices kept; the oldest go first. */
  readonly most: number;
  readonly now?: () => number;
}): SavedNotices {
  const now = options.now ?? Date.now;
  const left = new Map<string, SavedNotice & { readonly at: number }>();
  return {
    leave: async ({ key }, notice) => {
      left.delete(key);
      for (const [held, entry] of left) {
        if (entry.at < now() - options.keepMs || left.size >= options.most) left.delete(held);
        else break;
      }
      left.set(key, { ...notice, at: now() });
    },
    take: async ({ key }, screen, place) => {
      const found = left.get(key);
      if (found === undefined || found.screen !== screen) return undefined;
      if (place !== undefined && (found.place ?? found.thing) !== place) return undefined;
      left.delete(key);
      if (found.at < now() - options.keepMs) return undefined;
      return noticeOf(found);
    },
  };
}

/** The notices in the store every copy shares (form-answer-store.ts, step 2.251). */
export function sharedSavedNotices(store: FormAnswerStore, keepMs: number): SavedNotices {
  const keepSeconds = Math.ceil(keepMs / 1000);
  return {
    leave: (holder, notice) =>
      store.leaveNotice(holder.leagueId, holder.key, noticeOf(notice), keepSeconds),
    take: async (holder, screen, place) => {
      const found = await store.takeNotice(holder.leagueId, holder.key, screen, place);
      if (typeof found !== 'object' || found === null) return undefined;
      const notice = noticeOf(found as Record<string, unknown>);
      // Read again by its own rules: another screen's or place's is never given here.
      if (notice?.screen !== screen) return undefined;
      if (place !== undefined && (notice.place ?? notice.thing) !== place) return undefined;
      return notice;
    },
  };
}

const key = '__srleaguesSavedNotices';
type Holder = { [key]?: SavedNotices };
const keepMs = 60_000;

/**
 * This server's notices: in the store every copy shares when the app has one (the
 * database, step 2.251), else in this server's memory (the made-up stand-in). Kept on
 * globalThis, not in this module: Next.js may load a file more than once in one process
 * (container.ts), and the form and the screen must share it.
 */
export function savedNoticesHere(): SavedNotices {
  const shared = sharedFormAnswers();
  if (shared !== undefined) return sharedSavedNotices(shared, keepMs);
  const holder = globalThis as Holder;
  holder[key] ??= savedNotices({ keepMs, most: 5000 });
  return holder[key];
}
