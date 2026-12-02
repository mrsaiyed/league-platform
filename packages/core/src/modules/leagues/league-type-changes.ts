// What choosing a kind of league would change (step 2.269, fix 1, S-227): every setting its
// preset sets that differs from what the league and its current season hold now, setting
// by setting, under the Season settings section it is changed in (and the league's words).
// The set-up's "what would change" screen lists exactly these, and says "Your settings
// already match it." only when there are none, so "Use these settings" never changes a
// setting it did not show. Values are compared as the season reads them (team fouls as
// they are counted, the stop-clock part as read when absent), and given exactly (seconds,
// never rounded), for the screen to put into words.
import {
  defaultSeasonRules,
  leagueTypePreset,
  leagueTypes,
  sportOf,
  teamFoulsCounted,
  withSportRules,
  type LeagueType,
  type LeagueWording,
  type SeasonRules,
} from '@srleagues/contracts';

/** Where a setting is changed: the league's words, or a section of Season settings. */
export type SettingSection = 'words' | 'game' | 'recording' | 'standings' | 'rosters';

/** A setting's value as kept: a count (seconds for a length), a choice, yes or no, or none. */
export type ChangeValue = number | string | boolean | null | readonly string[];

/** One setting the kind would change: its section, its name (Season settings' field), now and after. */
export type SettingChange = {
  readonly section: SettingSection;
  readonly field: string;
  readonly now: ChangeValue;
  readonly after: ChangeValue;
};

type Field = readonly [SettingSection, string, (rules: SeasonRules) => ChangeValue];

/** Every value of the season's rules, in Season settings' order, named as its form names it. */
const ruleFields: readonly Field[] = [
  ['game', 'periods', (r) => r.gameFormat.periods],
  ['game', 'periodMinutes', (r) => r.gameFormat.periodSeconds],
  ['game', 'overtimeMinutes', (r) => r.gameFormat.overtimeSeconds],
  ['game', 'clockMode', (r) => r.clock.mode],
  ['game', 'lastMinutes', (r) => r.clock.stopClockLastSeconds],
  ['game', 'stopClockScope', (r) => r.clock.stopClockScope ?? 'half'],
  ['game', 'mercyLead', (r) => r.clock.mercyLead],
  ['game', 'teamFoulsReset', (r) => teamFoulsCounted(r)],
  ['game', 'bonusFouls', (r) => r.fouls.bonusFouls],
  ['game', 'doubleBonusFouls', (r) => r.fouls.doubleBonusFouls],
  ['game', 'playerFoulLimit', (r) => r.fouls.playerFoulLimit],
  ['game', 'fullTimeouts', (r) => r.timeouts.full],
  ['game', 'shortTimeouts', (r) => r.timeouts.short],
  ['game', 'timeoutsPer', (r) => r.timeouts.per],
  ['game', 'overtimeTimeouts', (r) => r.timeouts.overtime],
  ['game', 'timeoutsCarry', (r) => r.timeouts.carry],
  ['recording', 'recording', (r) => r.recording],
  ['recording', 'statistics', (r) => r.statistics],
  ['standings', 'rankBy', (r) => r.standings.rankBy],
  ['standings', 'pointsPerWin', (r) => r.standings.pointsPerWin],
  ['standings', 'pointsPerTie', (r) => r.standings.pointsPerTie],
  ['standings', 'pointsPerLoss', (r) => r.standings.pointsPerLoss],
  ['standings', 'columns', (r) => r.standings.columns],
  ['standings', 'tiebreakers', (r) => r.tiebreakers],
  ['standings', 'allowTies', (r) => r.allowTies],
  ['standings', 'forfeitWinner', (r) => r.forfeit.winnerScore],
  ['standings', 'forfeitLoser', (r) => r.forfeit.loserScore],
  ['standings', 'forfeitInDifference', (r) => r.forfeit.countsInPointDifference],
  ['rosters', 'rosterMin', (r) => r.rosters.minSize],
  ['rosters', 'rosterMax', (r) => r.rosters.maxSize],
  ['rosters', 'locksOn', (r) => r.rosters.locksOn],
  ['rosters', 'uniqueJerseys', (r) => r.rosters.uniqueJerseys],
];

const same = (a: ChangeValue, b: ChangeValue): boolean =>
  Array.isArray(a) && Array.isArray(b)
    ? a.length === b.length && a.every((value, at) => value === b[at])
    : a === b;

/**
 * Whether the league's word for a group of teams is one the admin typed (fix 2, M2): it has
 * a word of its own, and it is no kind's word (a word a kind set is the starting word of
 * that kind, replaced by the next kind chosen).
 */
export function hasOwnDivisionWord(wording: LeagueWording): boolean {
  const ours = wording.division;
  if (ours === undefined) return false;
  return !leagueTypes.some((type) => {
    const theirs = leagueTypePreset(type).divisionWord;
    return theirs !== null && theirs.one === ours.one && theirs.many === ours.many;
  });
}

/**
 * The league's words once `type` is chosen: the kind's word for a group of teams (ours
 * where it has none), except that before the league is set up a word the admin typed is
 * kept (fix 2, M2). Once set up, the kind is chosen on the "what would change" screen,
 * which shows the word that goes, so the kind's word is taken.
 */
export function wordingAfterType(
  wording: LeagueWording,
  type: LeagueType,
  setUp: boolean,
): LeagueWording {
  if (!setUp && hasOwnDivisionWord(wording)) return wording;
  const word = leagueTypePreset(type).divisionWord;
  const { division: _ours, ...others } = wording;
  return word === null ? others : { ...others, division: word };
}

/**
 * Every setting choosing `type` would change: the league's word for a group of teams
 * (its own word now, or null for ours; kept before set-up when the admin typed it), then
 * each rule of the current season, then its named list of statistics when the kind names
 * one (none when the league has no season yet: the season
 * the set-up makes starts with the preset's).
 */
export function leagueTypeChanges(
  now: {
    readonly rules: SeasonRules | null;
    /** The season's own named list of statistics (none when left out). */
    readonly statKeys?: readonly string[];
    readonly wording: LeagueWording;
    /** The league is set up (the default): its own word is replaced too. */
    readonly setUp?: boolean;
  },
  type: LeagueType,
  /** The league's sport (step 2.290): a sport without a tracker changes the preset's rules. */
  sportKey?: string,
): readonly SettingChange[] {
  const changes: SettingChange[] = [];
  const ours = now.wording.division;
  const theirs = wordingAfterType(now.wording, type, now.setUp ?? true).division;
  if (ours?.one !== theirs?.one || ours?.many !== theirs?.many) {
    changes.push({
      section: 'words',
      field: 'division',
      now: ours?.one ?? null,
      after: theirs?.one ?? null,
    });
  }
  const rules = now.rules;
  if (rules === null) return changes;
  const preset = leagueTypePreset(type);
  changes.push(...ruleChanges(rules, withSportRules(preset.seasonRules, sportOf(sportKey ?? ''))));
  // "Statistics kept", the named list: compared only when the kind names its own; else the
  // season's list is kept as it is (fix 3, H1).
  const statKeysNow = now.statKeys ?? [];
  if (preset.statKeys !== undefined && !same(statKeysNow, preset.statKeys)) {
    changes.push({
      section: 'recording',
      field: 'statKeys',
      now: statKeysNow,
      after: preset.statKeys,
    });
  }
  return changes;
}

/** Each rule value that differs between two sets of rules, compared as the season reads them. */
function ruleChanges(now: SeasonRules, after: SeasonRules): SettingChange[] {
  const changes: SettingChange[] = [];
  for (const [section, field, read] of ruleFields) {
    const before = read(now);
    const next = read(after);
    if (!same(before, next)) changes.push({ section, field, now: before, after: next });
  }
  return changes;
}

/**
 * Whether choosing a kind first shows what would change (S-227; fix 3, Low 4), the one
 * decision the set-up's screen and its test use. Never when nothing would change and no
 * decided game would move; always when a decided game would move. Otherwise when the league
 * is set up, a game has been decided, or a rule would change and the season's rules (read
 * as the season reads them) are not the platform's starting values: the admin may have set them.
 */
export function typeAskNeeded(now: {
  readonly changes: readonly SettingChange[];
  readonly setUp: boolean;
  /** The current season's rules; null when the league has no season yet. */
  readonly rules: SeasonRules | null;
  readonly gamesDecided: boolean;
  /** How many teams a decided game would move. */
  readonly moves: number;
}): boolean {
  if (now.moves > 0) return true;
  if (now.changes.length === 0) return false;
  if (now.setUp || now.gamesDecided) return true;
  // Before set-up the kind's word alone is no reason: the word is the kind's own choice.
  const rulesChange = now.changes.some((change) => change.section !== 'words');
  return (
    rulesChange && now.rules !== null && ruleChanges(now.rules, defaultSeasonRules()).length > 0
  );
}
