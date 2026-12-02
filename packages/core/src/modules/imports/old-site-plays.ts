// The old site's play-by-play of one game (step 2.284, T-936), read in the one shape its
// writer has ever saved. The writer is the old site's tracker: its `admin-game-log`
// function stores `{ version: 1, events, names }` (version 1 is the only one it writes),
// where `events` are the tracker's own events already cut at its undo cursor (so an undone
// play is not in it, and there is no undo or redo to follow) and `names` maps a player id
// to a name. An event is `{ type, ...its fields, period, clock, elapsed, at }`: `clock` is
// the seconds left on the game clock, `at` the moment it was tapped (milliseconds), and its
// player ids are the season's registrations (the old site's `players.id`), its team ids
// the game's two teams. Its types and fields:
//   lineup {teamId, playerIds}   score {teamId, playerId, points 1|2|3}
//   foul {teamId, playerId}      unfoul {teamId, playerId}
//   sub {teamId, playerInId, playerOutId}   timeout {teamId}   period {period}
//   arrow {teamId} (the possession arrow)   stat (an old kind that counts for nothing)
// The events are played in order the way that tracker played them (its `deriveState`): one
// it refused (a sub for someone not on the floor, a foul taken back with none to take, a
// score with no player) counted for nothing there, so it is left out here, named by its
// place in the log (counting from 1) as an unreadable play, as is an event of no known
// type or a team that is not the game's. An arrow and an old `stat` are no play on the
// platform and no line of the old site's public log: they are left out unsaid.
//
// The plays come out in the platform's play words (`side`, `inId`, `outId`), stamped with
// the period, the clock and the moment, never replayed into the game's events: the box
// score stays the one the source transfer made from the lines (T-806). A play names a
// player by the id `personOf` gives, never by the `names` snapshot, which is never read
// (people's names, possibly children's). `personOf` is asked with the team of the event and
// matches only a player with a place on that team (a registration of the game's season):
// any other player, also one of the other team or of another season, is kept as no one
// (null), and the page says the play without a name (S-296). Plays past `oldSitePlaysMax`
// are counted, not kept; the places of unreadable plays are kept up to `unreadableListed`
// and counted beyond it, so no log can grow a row or a report line without end.

/** One play as kept: the platform's play and its stamp, every player id replaced. */
export type OldSitePlay = Readonly<Record<string, unknown>>;

export type OldSitePlaysReading =
  | { readonly ok: false; readonly problem: 'log-unreadable' }
  | {
      readonly ok: true;
      readonly plays: readonly OldSitePlay[];
      /** The first places in the log, counting from 1, of the events left out as unreadable. */
      readonly unreadable: readonly number[];
      /** How many events were left out as unreadable, listed or not. */
      readonly unreadableCount: number;
      /** How many readable plays came past the most a game keeps, and were left out. */
      readonly overMax: number;
      /** How many different players of the log were matched to no one. */
      readonly unmatched: number;
    };

/** The game's two teams, by the old site's team ids. */
export type OldSiteGameTeams = { readonly homeTeamId: string; readonly awayTeamId: string };

/** The most plays one game keeps: far above any game's, so a bad log cannot grow a row. */
export const oldSitePlaysMax = 2000;

/** The most places of unreadable plays a reading lists; the rest are counted. */
export const unreadableListed = 20;

/** The highest period a play may name: far above any game's overtimes. */
const PERIOD_MAX = 20;

/** Players on the floor per team, as the old tracker counted them. */
const LINEUP_SIZE = 5;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const idOf = (v: unknown): string | null =>
  typeof v === 'string' && v !== '' ? v.toLowerCase() : null;
const numberOf = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;

/** Reads one game's log into its plays. */
export function readOldSitePlays(
  log: unknown,
  teams: OldSiteGameTeams,
  /** The person of a player of the log on the game's team `teamId`, or null for no one. */
  personOf: (logPlayerId: string, teamId: string) => string | null,
): OldSitePlaysReading {
  if (!isRecord(log) || log['version'] !== 1 || !Array.isArray(log['events'])) {
    return { ok: false, problem: 'log-unreadable' };
  }
  const sideOf = (teamId: unknown): 'home' | 'away' | null => {
    const id = idOf(teamId);
    if (id === null) return null;
    if (id === teams.homeTeamId.toLowerCase()) return 'home';
    if (id === teams.awayTeamId.toLowerCase()) return 'away';
    return null;
  };
  const missed = new Set<string>();
  const teamIdOf = { home: teams.homeTeamId, away: teams.awayTeamId };
  const personOn =
    (side: 'home' | 'away') =>
    (id: string): string | null => {
      const found = personOf(id, teamIdOf[side]);
      if (found === null) missed.add(`${side}/${id}`);
      return found;
    };
  const onFloor = { home: [] as string[], away: [] as string[] };
  const foulsOf = new Map<string, number>();
  let period = 1;
  const plays: OldSitePlay[] = [];
  const unreadable: number[] = [];
  let unreadableCount = 0;
  let overMax = 0;

  log['events'].forEach((event, index) => {
    const place = index + 1;
    const play = playOf(event);
    if (play === 'none') return;
    if (play === null) {
      unreadableCount += 1;
      if (unreadable.length < unreadableListed) unreadable.push(place);
      return;
    }
    if (plays.length >= oldSitePlaysMax) {
      overMax += 1;
      return;
    }
    const stamp = isRecord(event) ? event : {};
    const clock = numberOf(stamp['clock']);
    const at = numberOf(stamp['at']);
    plays.push({
      ...play,
      id: `old-${place}`,
      period,
      clockMs: clock === null ? null : Math.round(clock * 1000),
      ...(at === null ? {} : { at }),
    });
  });

  /** The event as a platform play, `none` for no play, or null when it is refused. */
  function playOf(event: unknown): Record<string, unknown> | 'none' | null {
    if (!isRecord(event) || typeof event['type'] !== 'string') return null;
    const type = event['type'];
    if (type === 'stat' || type === 'arrow') return 'none';
    if (type === 'period') {
      const n = numberOf(event['period']);
      if (n === null || n < 1 || !Number.isInteger(n)) return 'none';
      if (n > PERIOD_MAX) return null;
      if (n === period) return 'none';
      period = n;
      return { type: 'period', period: n };
    }
    const side = sideOf(event['teamId']);
    if (side === null) return null;
    const playerId = idOf(event['playerId']);
    const person = personOn(side);
    switch (type) {
      case 'lineup': {
        if (!Array.isArray(event['playerIds'])) return null;
        const ids = [...new Set(event['playerIds'].map(idOf))]
          .filter((id): id is string => id !== null)
          .slice(0, LINEUP_SIZE);
        onFloor[side] = ids;
        return { type, side, playerIds: ids.map(person) };
      }
      case 'score': {
        const points = event['points'];
        if (playerId === null || (points !== 1 && points !== 2 && points !== 3)) return null;
        return { type, side, playerId: person(playerId), points };
      }
      case 'foul': {
        if (playerId === null) return null;
        foulsOf.set(playerId, (foulsOf.get(playerId) ?? 0) + 1);
        return { type, side, playerId: person(playerId) };
      }
      case 'unfoul': {
        if (playerId === null || (foulsOf.get(playerId) ?? 0) === 0) return null;
        foulsOf.set(playerId, (foulsOf.get(playerId) ?? 0) - 1);
        return { type, side, playerId: person(playerId) };
      }
      case 'sub': {
        const inId = idOf(event['playerInId']);
        const outId = idOf(event['playerOutId']);
        const out = outId === null ? -1 : onFloor[side].indexOf(outId);
        if (inId === null || outId === null || out === -1 || onFloor[side].includes(inId)) {
          return null;
        }
        onFloor[side] = onFloor[side].map((id, i) => (i === out ? inId : id));
        return { type, side, inId: person(inId), outId: person(outId) };
      }
      case 'timeout':
        return { type, side };
      default:
        return null;
    }
  }

  return { ok: true, plays, unreadable, unreadableCount, overMax, unmatched: missed.size };
}
