// The one-time "Saved" notice (T-271, record 067). A form that saved something sends the
// browser to the screen again (post, redirect, get) and leaves this notice for the person
// who sent it, in this league: which screen, which thing was saved and what was done to it;
// for a refused schedule form (step 2.155 part 6), what was typed in it too, cut short, only
// ever put back into its own field. The screen takes it as it is drawn and says "Saved"
// beside that thing; taking it clears it, so a reload shows nothing old.
//
// It is kept in this server's memory, not in a cookie or the address: with scripts on,
// Next.js draws the screen the browser is sent to inside the answer to the post, and that
// drawing does not see a cookie the post has just set. A notice nobody takes is gone after
// a minute. This is the named exception to T-9 (T-444): the web app runs as one copy, and
// before a second is run this store, and same-request.ts's, moves to one both share (step
// 2.251); only savedNoticesHere's store changes.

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

export type SavedNotices = {
  /** Leaves the notice for this person in this league, in place of any before it. */
  readonly leave: (holder: string, notice: SavedNotice) => void;
  /**
   * The notice left for this person and screen, taken: it is not there a second time. Given
   * `place`, a notice for another place (its `place`, else its `thing`) is neither given nor
   * taken: it waits for its own page.
   */
  readonly take: (holder: string, screen: NoticeScreen, place?: string) => SavedNotice | undefined;
};

/** Whose notices: one person in one league. Undefined for a visitor, who saves nothing. */
export function noticeHolderOf(context: {
  readonly leagueId: string;
  readonly accountId: string | null;
}): string | undefined {
  return context.accountId === null ? undefined : `${context.accountId}:${context.leagueId}`;
}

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
    leave: (holder, notice) => {
      left.delete(holder);
      for (const [key, entry] of left) {
        if (entry.at < now() - options.keepMs || left.size >= options.most) left.delete(key);
        else break;
      }
      left.set(holder, { ...notice, at: now() });
    },
    take: (holder, screen, place) => {
      const found = left.get(holder);
      if (found === undefined || found.screen !== screen) return undefined;
      if (place !== undefined && (found.place ?? found.thing) !== place) return undefined;
      left.delete(holder);
      if (found.at < now() - options.keepMs) return undefined;
      return {
        screen: found.screen,
        thing: found.thing,
        said: found.said,
        ...(found.about === undefined ? {} : { about: found.about }),
        ...(found.name === undefined ? {} : { name: found.name }),
        ...(found.place === undefined ? {} : { place: found.place }),
      };
    },
  };
}

const key = '__srleaguesSavedNotices';
type Holder = { [key]?: SavedNotices };

/**
 * This server's notices. Kept on globalThis, not in this module: Next.js may load a file
 * more than once in one process (container.ts), and the form and the screen must share it.
 */
export function savedNoticesHere(): SavedNotices {
  const holder = globalThis as Holder;
  holder[key] ??= savedNotices({ keepMs: 60_000, most: 5000 });
  return holder[key];
}
