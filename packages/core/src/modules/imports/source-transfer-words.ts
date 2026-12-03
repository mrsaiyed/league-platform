// The words of the source transfer's report (step 2.79): what it would make or made, what
// it found already there, what the product's commands refused, everything it could not
// place and every name for the founder to confirm, in plain words (T-187: the words live
// here, not in the script). Names come from the export and are only printed.
import { sponsorsPerSeasonMax } from '../content/index.ts';
import type { NotPlaced, SourceTransferPlan } from './plan-source-transfer.ts';
import type { SiteTextField, SiteTextGroup, SiteTextUnusable } from './plan-site-texts.ts';
import { oldSitePlaysMax, unreadableListed } from './old-site-plays.ts';
import { echoValue } from './source-export-words.ts';
import type { StartingPageOutcome, StartingPagesPublish } from './starting-pages.ts';
import { describeLeftBehind, type LeftBehind } from './left-behind-words.ts';

/**
 * A sponsor's tier when the old site gave it no label (T-935): stored as the league's own
 * words, which its admin may change; kept here with the transfer's other words (T-187).
 */
export const sponsorTierWords = { title: 'Title sponsor', division: 'Division sponsor' } as const;

export type SourceTransferCounts = {
  readonly seasons: number;
  readonly divisions: number;
  readonly teams: number;
  readonly people: number;
  readonly rosterPlaces: number;
  readonly games: number;
  readonly results: number;
  /** Awards given (step 2.282). */
  readonly awards: number;
  /** Sponsors (step 2.283). */
  readonly sponsors: number;
  /** Games whose play-by-play the old site kept (step 2.284). */
  readonly plays: number;
};

/**
 * A command that said no, or something left out because of it, with what it was for: a
 * game's line left out of its box score (the box score is recorded without it), or a team
 * that could not continue its club's earlier team.
 */
export type SourceTransferRefusal = {
  readonly what:
    | 'season'
    | 'division'
    | 'team'
    | 'person'
    | 'roster'
    | 'schedule'
    | 'result'
    | 'line'
    | 'lineage'
    | 'award'
    | 'sponsor'
    | 'plays';
  /** What it was, named so the founder can find it in the export (a game by season, week and teams). */
  readonly name: string;
  readonly code: string;
};

/** What became of one of the league's own words the old site's text fills (step 2.286). */
export type SiteTextOutcome = {
  readonly field: SiteTextField;
  readonly key: string;
  readonly season: string | null;
  /** Filled now (or would be); already the same; the owner's own words kept; refused. */
  readonly outcome: 'filled' | 'already' | 'kept-yours' | 'emptied-by-you' | 'refused';
  readonly code?: string;
};

export type SourceTransferDone = {
  /** Made now, or for a dry run what would be made. */
  readonly made: SourceTransferCounts;
  /** Already there from an earlier run, so left as it is. */
  readonly found: SourceTransferCounts;
  /** Not made because what it needs is missing (a team or person refused or not made). */
  readonly skipped: SourceTransferCounts;
  readonly refused: readonly SourceTransferRefusal[];
  /**
   * Walk-ups the transfer brought (S-217) in a league whose audience can hold children: each
   * as "name (season)". Their age is not known; the admin checks them (S-219). Empty in an
   * adults' league, where they are shown as any registered adult player is.
   */
  readonly ageNotKnown: readonly string[];
  /**
   * The seasons the run opened (a dry run: would open) so they show once the league is
   * published (S-226): given the league's starting rules where they had none, standings
   * worked out, each running, the export's current one also the league's current season.
   * The transfer never finishes a season.
   */
  readonly seasonsShown: readonly string[];
  /**
   * The past seasons among those opened, left running: finishing one cannot be undone
   * (O-12), so the admin finishes each in League settings once they have checked it.
   */
  readonly seasonsLeftRunning: readonly string[];
  /** The league's own words the old site's text fills, each as it went (step 2.286). */
  readonly siteTexts: readonly SiteTextOutcome[];
  /** The starting Home and Awards pages in the league's draft, each as it went (step 2.309). */
  readonly startingPages: readonly StartingPageOutcome[];
  /**
   * Whether those pages were published too (T-956): only while no person has shaped the
   * site's pages. Absent in a run that placed no starting pages.
   */
  readonly startingPagesPublish?: {
    readonly outcome: StartingPagesPublish;
    readonly code?: string;
  };
};

/** The platform's refusal codes the transfer meets, in plain words (M3 of the review). */
const refusalWords: Readonly<Record<string, string>> = {
  'season-slug-taken': 'another season already has this short name',
  'winner-not-ready':
    'the player or team it was given to was not added in this run: run the transfer again once they are',
  'round-not-ready':
    'its week was not added in this run: run the transfer again once the schedule is',
  'not-in-season': 'a week or team it names is not of this season',
  'winner-not-in-season':
    'the player it was given to holds no roster place in this season: brought with no winner',
  'winner-place-gone':
    'the player it was given to no longer holds the roster place this season gave them: put them back on the team, then run the transfer again',
  'season-slug-in-other-program':
    'another program of the league already has a season with this short name',
  'division-name-taken': 'another division of the season already has this name',
  'team-short-name-taken': 'another team of the season already has this short name',
  'team-name-taken': 'another team of the season already has this name',
  'same-team-not-found': 'the club’s team of the season before is not there',
  'same-team-in-season': 'the club’s team is already in this season',
  'earlier-team-missing':
    'the club’s team of the season before was not made, so this one starts a club of its own',
  'jersey-taken': 'another player of the team has this number: added with no number',
  'already-on-team': 'already on the team',
  'person-not-found': 'the person is not there',
  'team-not-found': 'the team is not there',
  'player-not-on-team':
    'the player’s roster place was not made: the box score is recorded without this line',
  'game-exists': 'a game with this id is already in the schedule draft',
  'tie-not-allowed': 'a tie, and the league’s rules do not allow ties',
  'season-archived': 'the season is archived',
  'invalid-input': 'a value the platform does not take',
  'not-allowed': 'the account the transfer acts as may not do this',
};

/** A refusal code in words; one not listed is spelled out with spaces. */
export const refusalInWords = (code: string): string =>
  refusalWords[code] ?? code.replaceAll('-', ' ');

const what: Readonly<Record<SourceTransferRefusal['what'], string>> = {
  season: 'Season',
  division: 'Division',
  team: 'Team',
  person: 'Person',
  roster: 'Roster place of',
  schedule: 'Game',
  result: 'Result of',
  line: 'Game line of',
  lineage: 'Team',
  award: 'Award',
  sponsor: 'Sponsor',
  plays: 'Play-by-play of',
};

export const notPlacedInWords = (item: NotPlaced): string => {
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
      return `In ${echoValue(item.season)}, ${echoValue(item.game)}: a value ${echoValue(item.value)} of "${echoValue(item.column)}" is not a whole number in range: left out.`;
    case 'game-without-day':
      return `In ${echoValue(item.season)}, ${echoValue(item.game)} has no day, nor any game of its week: not added.`;
    case 'line-not-on-team':
      return `In ${echoValue(item.season)}, ${echoValue(item.game)}: ${echoValue(item.name)} has a game line for a team they are not on: that line is left out.`;
    case 'did-not-play-with-stats':
      return `In ${echoValue(item.season)}, ${echoValue(item.game)}: ${echoValue(item.name)} is marked as not playing but has numbers: kept as playing.`;
    case 'did-not-play-not-placed':
      return `In ${echoValue(item.season)}, ${echoValue(item.game)}: a "did not play" mark of ${item.name === null ? 'a player the export does not hold' : `${echoValue(item.name)}, who is on neither team`}: not brought.`;
    case 'forfeit-lines-left-out':
      return `In ${echoValue(item.season)}, ${echoValue(item.game)} is a forfeit with ${item.lines} statistic values: recorded as a forfeit, the values left out.`;
    case 'season-totals-left-out':
      return `${item.values} season totals typed in by hand were not brought (the platform counts totals from the games).`;
    case 'award-name-kept':
      return `In ${echoValue(item.season)}, ${awardWeekWords(item.week)}, ${echoValue(item.award)}: "${echoValue(item.name)}" matches no one player or team of the season: the award is brought with the name kept as a note.`;
    case 'award-name-cut':
      return `In ${echoValue(item.season)}, ${awardWeekWords(item.week)}, ${echoValue(item.award)}: the name kept is longer than ${item.limit} characters: only its first ${item.limit} are kept.`;
    case 'sponsor-logo-not-brought':
      return `In ${echoValue(item.season)}, the sponsor ${echoValue(item.name)}: logo not brought: add it in League settings when sponsors can carry a picture.`;
    case 'sponsor-division-not-found':
      return `In ${echoValue(item.season)}, the sponsor ${echoValue(item.name)} is of the conference "${echoValue(item.division)}", which matches no division of the season: brought as a sponsor of the whole season (set its division in League settings).`;
    case 'sponsor-division-ambiguous':
      return `In ${echoValue(item.season)}, the sponsor ${echoValue(item.name)}: division "${echoValue(item.division)}" matched more than one: brought as a sponsor of the whole season: set it in League settings.`;
    case 'sponsor-name-cut':
      return `In ${echoValue(item.season)}, a sponsor's name is longer than ${item.limit} characters: only its first ${item.limit} are kept (${echoValue(item.name)}).`;
    case 'sponsors-over-limit':
      return `In ${echoValue(item.season)}, ${item.left} sponsors after the first ${sponsorsPerSeasonMax} were not brought: a season keeps at most ${sponsorsPerSeasonMax}.`;
    case 'sponsors-of-unknown-season':
      return `${item.rows} sponsors of a season not in the export: not brought.`;
    case 'plays-unreadable':
      return `In ${echoValue(item.season)}, ${echoValue(item.game)}: ${item.count} ${item.count === 1 ? 'play' : 'plays'} of its play-by-play could not be read (${item.count === 1 ? 'play' : 'plays'} ${item.places.slice(0, unreadableListed).join(', ')}${item.count > Math.min(item.places.length, unreadableListed) ? ` and ${item.count - Math.min(item.places.length, unreadableListed)} more` : ''} of its log): left out; the rest of its plays are brought.`;
    case 'plays-over-limit':
      return `In ${echoValue(item.season)}, ${echoValue(item.game)}: ${item.left} ${item.left === 1 ? 'play' : 'plays'} of its play-by-play beyond the ${oldSitePlaysMax} a game keeps: left out.`;
    case 'play-log-unreadable':
      return `In ${echoValue(item.season)}, ${echoValue(item.game)}: its play-by-play log could not be read: not brought.`;
    case 'play-players-not-matched':
      return `In ${echoValue(item.season)}, ${echoValue(item.game)}: ${item.players} ${item.players === 1 ? 'player' : 'players'} of its play-by-play matched no one brought: their plays are shown without a name.`;
    case 'play-logs-of-unknown-game':
      return `${item.rows} play-by-play ${item.rows === 1 ? 'log' : 'logs'} of a game not brought: not brought.`;
    case 'play-logs-of-a-game-again':
      return `${item.rows} second play-by-play ${item.rows === 1 ? 'log' : 'logs'} of a game whose first log was read: not brought.`;
    case 'sponsor-without-name':
      return `In ${echoValue(item.season)}, a sponsor has no name: not brought.`;
    case 'site-text-left':
      return `${siteTextGroupWords[item.group].title}: ${echoValue(item.key)} (${item.seasons} ${item.seasons === 1 ? 'season' : 'seasons'}): ${siteTextGroupWords[item.group].why}.`;
    case 'site-text-unusable':
      return `The old site's ${echoValue(item.key)}${item.season === null ? '' : ` of ${echoValue(item.season)}`} ${siteTextWhyWords[item.why]}: not brought; type it in League settings → Your site.`;
    case 'waiting':
      return `${echoValue(item.table)} (${item.rows} rows) is not brought by this transfer: it waits for a later step.`;
  }
};

/** What each group of the old site's left-behind text keys was for (step 2.286). */
export const siteTextGroupWords: Readonly<
  Record<SiteTextGroup, { readonly title: string; readonly why: string }>
> = {
  draft: { title: 'Draft', why: 'the draft is not on the platform yet' },
  media: { title: 'Media', why: 'the platform has no media page yet' },
  playoffs: { title: 'Playoffs', why: 'playoffs are not on the platform yet' },
  schedule: { title: 'Schedule', why: 'the platform keeps the schedule in its games, not as text' },
  rankings: { title: 'Rankings', why: 'the platform has no rankings page of its own words yet' },
  other: { title: 'Other', why: 'the platform has no place for it yet' },
};

const siteTextWhyWords: Readonly<Record<SiteTextUnusable['why'], string>> = {
  json: 'is settings written as code, not words',
  'too-long': 'is longer than its place on the platform takes',
  'not-a-link': 'is not a web address',
};

const fieldWords: Readonly<Record<SiteTextField, string>> = {
  description: 'Description',
  about: 'About',
  contactLink: 'Contact link',
};

/** The one line about each of the league's own words the old site's text fills. */
export const siteTextOutcomeWords = (t: SiteTextOutcome, dryRun: boolean): string => {
  const from = `the old site's ${echoValue(t.key)}${t.season === null ? '' : ` (${echoValue(t.season)})`}`;
  switch (t.outcome) {
    case 'filled':
      return `${fieldWords[t.field]}: ${dryRun ? 'would be filled' : 'filled'} from ${from}.`;
    case 'already':
      return `${fieldWords[t.field]}: already holds ${from}, left as it is.`;
    case 'kept-yours':
      return `${fieldWords[t.field]}: kept your own words; ${from} was not brought.`;
    case 'emptied-by-you':
      return `${fieldWords[t.field]}: left empty, as it was emptied after it was filled or edited; ${from} was not brought again.`;
    case 'refused':
      return `${fieldWords[t.field]}: ${from} was refused by the platform (${refusalInWords(t.code ?? 'invalid-input')}); type it in League settings → Your site.`;
  }
};

const startingPageWords: Readonly<Record<StartingPageOutcome['page'], string>> = {
  home: 'Home',
  awards: 'Awards',
};

/** The one line about each starting page the transfer leaves in the draft (step 2.309, T-950). */
export const startingPageOutcomeWords = (p: StartingPageOutcome, dryRun: boolean): string => {
  const page = startingPageWords[p.page];
  switch (p.outcome) {
    case 'written':
      return `${page}: ${dryRun ? 'would be laid out' : 'laid out'} in the old site's order in Edit site's draft.`;
    case 'already':
      return `${page}: the draft already holds the old site's order, left as it is.`;
    case 'kept-yours':
      return `${page}: the draft already holds this page; your own page was kept.`;
    case 'no-site':
      return `${page}: the league has no site yet, so no draft was written.`;
    case 'refused':
      return `${page}: the old site's order was refused by the platform (${refusalInWords(p.code ?? 'invalid-input')}); lay it out in Edit site.`;
  }
};

/** The line about publishing the starting pages (T-956). */
export const startingPagesPublishWords = (
  p: NonNullable<SourceTransferDone['startingPagesPublish']>,
  dryRun: boolean,
): string => {
  switch (p.outcome) {
    case 'published':
      return dryRun
        ? "Home and Awards would be published, so a visitor sees the old site's order."
        : "Home and Awards were published, so a visitor sees the old site's order.";
    case 'already-published':
      return "Home and Awards were already published as the old site's order.";
    case 'not-yours-to-publish':
      return "Your site's pages were already changed or published by a person, so nothing was published: publish from Edit site when you are ready.";
    case 'no-site':
      return 'The league has no site yet, so nothing was published.';
    case 'refused':
      return `Publishing was refused by the platform (${refusalInWords(p.code ?? 'invalid-input')}); publish from Edit site.`;
  }
};

/** The reason of the standings adjustment that sets a ruled forfeit's result (S-300). */
export const ruledForfeitReason = (game: string): string =>
  `Ruled a forfeit by the league (${game}); the numbers count as played`;

const countsLine = (counts: SourceTransferCounts) =>
  `${counts.seasons} seasons, ${counts.divisions} divisions, ${counts.teams} teams, ${counts.people} people, ${counts.rosterPlaces} roster places, ${counts.games} games, ${counts.results} results, ${counts.awards} awards, ${counts.sponsors} sponsors and the play-by-play of ${counts.plays} games`;

/** The one line on what publishing the league will show (S-226). */
const shownLine = (
  shown: readonly string[],
  leftRunning: readonly string[],
  dryRun: boolean,
): string => {
  if (shown.length === 0) {
    return 'No season was opened: each keeps the rules and state it has (League settings, the season).';
  }
  const names = (list: readonly string[]) => list.map(echoValue).join(', ');
  const past =
    leftRunning.length === 0
      ? ''
      : ` ${names(leftRunning)} ${leftRunning.length === 1 ? 'is a past season' : 'are past seasons'} left running: finish each in League settings (the season) once you have checked it.`;
  return `${dryRun ? 'Would open' : 'Opened'} ${shown.length} ${shown.length === 1 ? 'season' : 'seasons'} (${names(shown)}) so publishing the league shows them: the league's starting rules where a season had none, its standings worked out, each one running, the export's current season also the league's current one. ${dryRun ? 'Nothing would be finished.' : 'Nothing was finished.'}${past} Each season's rules, state and the current season stay yours to change in League settings.`;
};

/** The report as lines: dry run or not, the same shape. */
export function describeSourceTransfer(
  plan: SourceTransferPlan,
  done: SourceTransferDone,
  dryRun: boolean,
  /** What the reader kept and counted (step 2.288): the report then ends with its part. */
  leftBehind?: LeftBehind,
): readonly string[] {
  const lines: string[] = [];
  lines.push(
    dryRun
      ? 'A dry run: nothing was changed. Run it again with --apply to make this.'
      : 'The transfer ran. The league is still unpublished: nothing was published.',
  );
  lines.push(`${dryRun ? 'Would make' : 'Made'}: ${countsLine(done.made)}.`);
  lines.push(`Already there from an earlier run, left as they are: ${countsLine(done.found)}.`);
  lines.push(
    `${dryRun ? 'Would skip' : 'Skipped'}, because what they need was not made: ${countsLine(done.skipped)}.`,
  );
  lines.push(shownLine(done.seasonsShown, done.seasonsLeftRunning, dryRun));
  if (done.refused.length > 0) {
    lines.push('', 'The platform refused these, or left them out:');
    for (const r of done.refused) {
      lines.push(`- ${what[r.what]} ${echoValue(r.name)}: ${refusalInWords(r.code)}.`);
    }
  }
  if (done.siteTexts.length > 0) {
    lines.push(
      '',
      "The old site's text, in your league's own words (League settings → Your site):",
    );
    for (const t of done.siteTexts) lines.push(`- ${siteTextOutcomeWords(t, dryRun)}`);
  }
  if (done.startingPages.length > 0) {
    lines.push('', "Your site's starting pages (Admin → Edit site):");
    for (const p of done.startingPages) lines.push(`- ${startingPageOutcomeWords(p, dryRun)}`);
    if (done.startingPagesPublish !== undefined) {
      lines.push(`- ${startingPagesPublishWords(done.startingPagesPublish, dryRun)}`);
    }
  }
  lines.push('', plan.notPlaced.length === 0 ? 'Everything was placed.' : 'Could not place:');
  for (const item of plan.notPlaced) lines.push(`- ${notPlacedInWords(item)}`);
  const noDay = plan.games.filter((g) => g.dayNotRecorded === true);
  if (noDay.length > 0) {
    lines.push(
      '',
      'Brought with a day worked out, marked "day not recorded" (the admin can correct it):',
    );
    const seasonName = new Map(plan.seasons.map((s) => [s.sourceId, s.name]));
    for (const game of noDay) {
      lines.push(
        `- In ${echoValue(seasonName.get(game.seasonSourceId) ?? '')}, ${echoValue(game.label)}: ${game.date}.`,
      );
    }
  }
  const keptScores = plan.games.flatMap((g) =>
    g.result.kind === 'forfeit' && g.result.oldScore !== undefined
      ? [{ game: g, old: g.result.oldScore }]
      : [],
  );
  if (keptScores.length > 0) {
    lines.push(
      '',
      "Brought as the forfeit the source says, the old site's score kept as a note on the game and its statistic values not counted (the admin can reopen it and record it as played):",
    );
    const seasonName = new Map(plan.seasons.map((s) => [s.sourceId, s.name]));
    for (const { game, old } of keptScores) {
      lines.push(
        `- In ${echoValue(seasonName.get(game.seasonSourceId) ?? '')}, ${echoValue(game.label)}: the old score ${old.home} to ${old.away}, ${old.lines} statistic values not counted.`,
      );
    }
  }
  const ruledCounted = plan.games.filter(
    (g) => g.result.kind === 'box-score' && g.result.ruledForfeit !== undefined,
  );
  if (ruledCounted.length > 0) {
    lines.push(
      '',
      'Count the old site\'s numbers for a game it scored and then ruled a forfeit? As the old site counted (the default; --forfeit-numbers not-counted brings each as the forfeit, its numbers not counted). Brought as played, its numbers counting, its result set to the forfeit by a standings adjustment; its page says "Ruled a forfeit by the league; the numbers count as played":',
    );
    const seasonName = new Map(plan.seasons.map((s) => [s.sourceId, s.name]));
    for (const game of ruledCounted) {
      lines.push(
        `- In ${echoValue(seasonName.get(game.seasonSourceId) ?? '')}, ${echoValue(game.label)}.`,
      );
    }
  }
  if (done.ageNotKnown.length > 0) {
    lines.push(
      '',
      'Brought as walk-ups of a game they played, age not known: check them (the admin chooses "An adult", "A child" or a birth date in Admin → People):',
    );
    for (const name of done.ageNotKnown) lines.push(`- ${echoValue(name)}: age not known.`);
  }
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
  if (leftBehind !== undefined) lines.push(...describeLeftBehind(plan, leftBehind, dryRun));
  return lines;
}

/** Where an award was typed: its week, or the season's own site text (step 2.305). */
export function awardWeekWords(week: number | null): string {
  return week === null ? 'season awards' : `week ${week}`;
}
