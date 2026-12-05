// The words of the source totals check (step 2.80, T-187): each difference in plain words
// with the season, the team or player and both numbers, and what explains it. Names come
// from the export and are only printed.
import { echoValue } from './source-export-words.ts';
import { notPlacedInWords } from './source-transfer-words.ts';
import type {
  SourceTotalsCheck,
  TotalsDifference,
  TotalsExplanation,
  TotalsWhat,
} from './compare-source-totals.ts';

/** An explanation in words: a forfeit game by its name (S-218), else what was not placed. */
const explanationInWords = (item: TotalsExplanation): string =>
  item.kind === 'forfeit-lines-not-counted'
    ? `In ${echoValue(item.season)}, ${echoValue(item.game)} was ruled a forfeit: the platform counts no statistic values of a forfeit, so this game's are not counted; the game keeps the old site's score as a note.`
    : notPlacedInWords(item);

const whatWords: Readonly<Record<string, string>> = {
  row: 'games counted',
  'games-played': 'games played',
  wins: 'wins',
  losses: 'losses',
  ties: 'ties',
  'points-for': 'points for',
  'points-against': 'points against',
  'seconds-played': 'seconds played',
  points: 'points',
  fg3: '3s made',
  fg2: '2s made',
  fg1: '1s made',
  fouls: 'fouls',
};
const whatInWords = (what: TotalsWhat) => whatWords[what] ?? what;

/** A player's numbers name their stage; a team's record is always the regular season's. */
const stageWords: Readonly<Record<string, string>> = {
  regular: ', regular season',
  playoff: ', playoffs',
};

function differenceLine(d: TotalsDifference): string {
  const stage = d.scope === 'player' ? (stageWords[d.stage] ?? '') : '';
  const who = `${echoValue(d.name)} (${echoValue(d.season)}${stage})`;
  const sentence =
    d.platform === null
      ? `${d.scope === 'team' ? 'Team' : 'Player'} ${who}: the export has ${d.source ?? 0} ${whatInWords(d.what)}, but the platform has no ${d.scope === 'team' ? 'standings row' : 'season totals'} for it.`
      : `${d.scope === 'team' ? 'Team' : 'Player'} ${who}, ${whatInWords(d.what)}: the export gives ${d.source ?? 0}, the platform has ${d.platform}.`;
  return d.explainedBy.length === 0
    ? sentence
    : `${sentence} Explained by the transfer's own list:`;
}

/** The check as lines for the person running it. */
export function describeSourceTotalsCheck(check: SourceTotalsCheck): readonly string[] {
  const lines: string[] = [
    `Checked ${check.teamsChecked} teams' records and points and ${check.playersChecked} players' season totals against the export, counted the way the source counts them (final games only; a forfeit is a win and a loss with no points; a team's record is its regular season, the weeks the old site marks playoffs left out; a player's totals are checked for all games and, where the platform gives them, for the regular season and the playoffs apart).`,
  ];
  if (check.ruledCountedAsPlayed > 0) {
    lines.push(
      `${check.ruledCountedAsPlayed === 1 ? 'One game the old site ruled a forfeit counts' : `${check.ruledCountedAsPlayed} games the old site ruled a forfeit count`} as played, as you chose: ${check.ruledCountedAsPlayed === 1 ? 'its' : 'their'} points count in both teams' points, the ruling sets the win and the loss.`,
    );
  }
  const unexplained = check.differences.filter((d) => d.explainedBy.length === 0);
  const explained = check.differences.filter((d) => d.explainedBy.length > 0);
  if (check.differences.length === 0) {
    lines.push('Everything matches: no difference.');
    return lines;
  }
  lines.push(
    check.agrees
      ? 'Every difference is explained: by something the transfer listed as not placed, or by a forfeit game named below.'
      : `${unexplained.length} differences have no explanation: the platform and the export disagree.`,
  );
  if (unexplained.length > 0) {
    lines.push('', 'Differences nothing explains:');
    for (const d of unexplained) lines.push(`- ${differenceLine(d)}`);
  }
  if (explained.length > 0) {
    lines.push(
      '',
      'Differences the transfer explains (what it could not place, or the forfeit game they come from):',
    );
    for (const d of explained) {
      lines.push(`- ${differenceLine(d)}`);
      for (const item of d.explainedBy) lines.push(`    - ${explanationInWords(item)}`);
    }
  }
  return lines;
}
