// A live game's play-by-play on the device (step 2.104, T-755). The page arrives with every
// play drawn on the server, as it stood; each live message then carries the game's recent
// plays (the latest 30, oldest first, T-753), and the page redraws that end of the list
// from them: a play tapped is added, one taken back by Undo is gone, one corrected is
// replaced. The rows older than the recent plays stay as the list last shown had them
// (followLivePlays). No network,
// no React: the play tables are drawn from what this returns.
import type { RecentPlay } from '@srleagues/contracts';
import type { PlayRow } from '@srleagues/ui';
import type { PlayPeriodView } from './build-game.ts';
import { formatClock } from './clock.ts';
import { fill, periodName, playSentence, playerText, type GameWords } from './game-words.ts';

export type LivePlaysInput = {
  /** The play-by-play as the server drew it, newest first; its rows are keyed by play ID. */
  readonly drawn: readonly PlayPeriodView[];
  /** The game's recent plays now, oldest first. */
  readonly recent: readonly RecentPlay[];
  readonly words: GameWords;
  readonly periods: 2 | 4;
  readonly teams: { readonly home: string; readonly away: string };
  readonly colors: { readonly home: string | null; readonly away: string | null };
  /** The score now: each basket's row says the score after it, counted back from this. */
  readonly score: { readonly home: number; readonly away: number };
  /** "{awayScore}–{homeScore}" and its spoken form, from the message file. */
  readonly scoreWords: { readonly text: string; readonly spoken: string };
};

type Row = { readonly title: string; readonly row: PlayRow };

/** What the play tables last drew from a message, so the next one builds on it. */
export type FollowedPlays = {
  readonly feed: Omit<LivePlaysInput, 'drawn'>;
  readonly periods: readonly PlayPeriodView[];
  readonly shown: readonly PlayPeriodView[];
};

/**
 * The play-by-play after a message: drawn from the list last shown, not from the one the
 * page arrived with, so the rows older than the recent plays stay however many plays have
 * come; only a message missed with more plays than it carries leaves a gap. The same
 * message and page give back the same list (`last`); a page read again starts over.
 */
export function followLivePlays(
  last: FollowedPlays | null,
  periods: readonly PlayPeriodView[],
  feed: Omit<LivePlaysInput, 'drawn'>,
): FollowedPlays {
  if (last !== null && last.periods === periods && last.feed === feed) return last;
  const drawn = last !== null && last.periods === periods ? last.shown : periods;
  return { feed, periods, shown: livePlays({ ...feed, drawn }) };
}

/** The play-by-play to draw now, newest first, grouped by period as the server groups it. */
export function livePlays(input: LivePlaysInput): readonly PlayPeriodView[] {
  const drawn: Row[] = input.drawn.flatMap((p) => p.rows.map((row) => ({ title: p.title, row })));
  const oldest = input.recent[0]?.playId;
  const at = oldest === undefined ? -1 : drawn.findIndex((d) => d.row.key === oldest);
  // Older than every recent play: as drawn. When the oldest recent play is not among the
  // rows drawn, more plays came than a message carries: the older rows are not shown
  // until the page is read again ("Show newer plays"), rather than shown out of order.
  const kept = at === -1 ? [] : drawn.slice(at + 1);
  const score = { ...input.score };
  const fresh: Row[] = [];
  for (const play of [...input.recent].reverse()) {
    const title = periodName(input.words, play.period, input.periods);
    const before = drawn.find((d) => d.row.key === play.playId);
    const after = { ...score };
    const side = play.side;
    if (side !== undefined && play.points !== undefined) {
      if (play.type === 'score') score[side] -= play.points;
      if (play.type === 'unscore') score[side] += play.points;
    }
    // A play the server drew keeps its row when the message says less (an "other", a
    // substitution named on the server). One it never drew is drawn from the message, a kind
    // the page does not know as a plain row (T-762).
    if (before !== undefined && (play.type === 'other' || play.type === 'sub')) {
      fresh.push({ title, row: before.row });
      continue;
    }
    const names = {
      away: input.teams.away,
      awayScore: after.away,
      home: input.teams.home,
      homeScore: after.home,
    };
    fresh.push({
      title,
      row: {
        key: play.playId,
        clock: formatClock(play.clockMs),
        text: playSentence(input.words, {
          type: play.type,
          team: side === undefined ? null : input.teams[side],
          player: playerText(input.words, play.playerName, play.jersey),
          points: play.points ?? null,
          period: title,
        }),
        ...(side === undefined ? {} : { team: { color: input.colors[side] } }),
        ...(play.type === 'score' || play.type === 'unscore'
          ? {
              score: {
                text: fill(input.scoreWords.text, names),
                spoken: fill(input.scoreWords.spoken, names),
              },
            }
          : {}),
      },
    });
  }
  const groups: { key: string; title: string; rows: PlayRow[] }[] = [];
  for (const { title, row } of [...fresh, ...kept]) {
    const last = groups.at(-1);
    if (last !== undefined && last.title === title) last.rows.push(row);
    else groups.push({ key: `${groups.length}-${title}`, title, rows: [row] });
  }
  return groups;
}
