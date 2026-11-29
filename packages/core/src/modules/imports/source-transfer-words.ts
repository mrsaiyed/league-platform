// The words of the source transfer's report (step 2.79): what it would make or made, what
// it found already there, what the product's commands refused, everything it could not
// place and every name for the founder to confirm, in plain words (T-187: the words live
// here, not in the script). Names come from the export and are only printed.
import type { NotPlaced, SourceTransferPlan } from './plan-source-transfer.ts';
import { echoValue } from './source-export-words.ts';

export type SourceTransferCounts = {
  readonly seasons: number;
  readonly divisions: number;
  readonly teams: number;
  readonly people: number;
  readonly rosterPlaces: number;
  readonly games: number;
  readonly results: number;
};

/** A command that said no, with what it was for. */
export type SourceTransferRefusal = {
  readonly what: 'season' | 'division' | 'team' | 'person' | 'roster' | 'schedule' | 'result';
  readonly name: string;
  readonly code: string;
};

export type SourceTransferDone = {
  /** Made now, or for a dry run what would be made. */
  readonly made: SourceTransferCounts;
  /** Already there from an earlier run, so left as it is. */
  readonly found: SourceTransferCounts;
  readonly refused: readonly SourceTransferRefusal[];
};

const notPlacedLine = (item: NotPlaced): string => {
  switch (item.kind) {
    case 'registration-on-no-team':
      return `${echoValue(item.name)} is registered in ${echoValue(item.season)} but on no team: not added for that season.`;
    case 'name-not-split':
      return `${echoValue(item.name)} (${echoValue(item.season)}) has one word for a name, and a person here needs a first and a last name: not added, and their game lines are left out.`;
    case 'captain-not-on-team':
      return `The captain of ${echoValue(item.team)}, "${echoValue(item.captain)}", matches no player on that team: nobody was made captain.`;
    case 'second-team-of-club':
      return `${echoValue(item.team)} is a second team of one club in ${echoValue(item.season)}: it starts as a team of its own, not linked to the club's earlier seasons.`;
    case 'number-not-kept':
      return `${echoValue(item.name)}'s number ${echoValue(item.number)} is not one the platform takes (0, 00 or 1 to 99): added with no number.`;
    case 'statistic-unknown':
      return `The statistic column "${echoValue(item.column)}" has no column here: its ${item.values} values were not brought.`;
    case 'statistic-not-shown':
      return `The statistic column "${echoValue(item.column)}" is kept in each box score (as ${item.key}), but the league's seasons do not show it until Statistics kept is changed.`;
    case 'value-not-kept':
      return `A value ${echoValue(item.value)} of "${echoValue(item.column)}" is not a whole number in range: left out.`;
    case 'game-without-day':
      return `A game of week ${item.week} of ${echoValue(item.season)} has no day, nor any game of its week: not added.`;
    case 'line-not-on-team':
      return `${echoValue(item.name)} has a game line in ${echoValue(item.season)} for a team they are not on: that line is left out.`;
    case 'did-not-play-with-stats':
      return `${echoValue(item.name)} is marked as not playing in a game of ${echoValue(item.season)} but has numbers in it: kept as playing.`;
    case 'forfeit-lines-left-out':
      return `A forfeit in ${echoValue(item.season)} has ${item.lines} statistic values: recorded as a forfeit, the values left out.`;
    case 'season-totals-left-out':
      return `${item.values} season totals typed in by hand were not brought (the platform counts totals from the games).`;
    case 'waiting':
      return `${echoValue(item.table)} (${item.rows} rows) is not brought by this transfer: it waits for a later step.`;
  }
};

const countsLine = (counts: SourceTransferCounts) =>
  `${counts.seasons} seasons, ${counts.divisions} divisions, ${counts.teams} teams, ${counts.people} people, ${counts.rosterPlaces} roster places, ${counts.games} games and ${counts.results} results`;

/** The report as lines: dry run or not, the same shape. */
export function describeSourceTransfer(
  plan: SourceTransferPlan,
  done: SourceTransferDone,
  dryRun: boolean,
): readonly string[] {
  const lines: string[] = [];
  lines.push(
    dryRun
      ? 'A dry run: nothing was changed. Run it again with --apply to make this.'
      : 'The transfer ran. The league is still unpublished: nothing was published.',
  );
  lines.push(`${dryRun ? 'Would make' : 'Made'}: ${countsLine(done.made)}.`);
  lines.push(`Already there from an earlier run, left as they are: ${countsLine(done.found)}.`);
  if (done.refused.length > 0) {
    lines.push('', 'The platform refused these:');
    for (const r of done.refused) lines.push(`- ${r.what} ${echoValue(r.name)}: ${r.code}`);
  }
  lines.push('', plan.notPlaced.length === 0 ? 'Everything was placed.' : 'Could not place:');
  for (const item of plan.notPlaced) lines.push(`- ${notPlacedLine(item)}`);
  lines.push('', 'For the founder to confirm (linked by the source’s own person id):');
  if (plan.acrossSeasons.length === 0) lines.push('- Nobody appears in more than one season.');
  for (const person of plan.acrossSeasons) {
    lines.push(
      `- One person in several seasons: ${person.names.map((n) => `${echoValue(n.name)} (${echoValue(n.season)})`).join(', ')}.`,
    );
  }
  if (plan.sameName.length === 0) lines.push('- No two different people share a name.');
  for (const same of plan.sameName) {
    lines.push(
      `- ${same.personSourceIds.length} different people are called ${echoValue(same.name)}: kept apart, never merged by name.`,
    );
  }
  return lines;
}
