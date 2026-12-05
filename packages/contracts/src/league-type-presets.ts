// The kinds of league and their presets (S-228, T-814; designed in step 2.270,
// `docs/design/league-types-and-presets.md` section 2; used by step 2.269's set-up).
// A preset is data: a named bundle of starting values that fills League settings when an
// admin chooses the kind. No league is named here and no code branches on a league's
// kind: the kind only chooses which bundle fills the settings, and every value stays the
// admin's to change. Applying one never does more than the admin could do by hand: its
// words go through the league's words, its game rules through the season's rules, and who
// plays through "Save who plays" with its own confirmations (S-234: choosing a kind again
// never changes who plays or names in that tap).
import { seasonRulesPreset, defaultSeasonRules, type SeasonRules } from './season-rules.ts';
import type { LeagueWord } from './league-wording.ts';
import { startingDesign, type DesignDocument, type StartingDesignKey } from './site-design.ts';

/** The four answers to "What kind of league is it?", in the order they are offered. */
export const leagueTypes = ['recreational', 'school', 'youth', 'own'] as const;
export type LeagueType = (typeof leagueTypes)[number];

/**
 * The designs a preset may start a league in (step 2.311, T-954, T-958): the first starting
 * design, and the association's own. Both are starting designs (`startingDesignKeys`), so
 * every picker, picture and release takes them as it takes any other.
 */
export const presetDesignKeys = [
  'crest',
  'association',
] as const satisfies readonly StartingDesignKey[];
export type PresetDesignKey = (typeof presetDesignKeys)[number];

/** The values of a preset's starting design (a fresh copy, checked). */
export function presetDesign(key: PresetDesignKey): DesignDocument {
  return startingDesign(key);
}

/**
 * The sets of starting pages a preset may put in a new league's draft (step 2.311, S-314):
 * the recreational set (home in the order a rec league's site has, and an Awards page) and
 * the association set (the schedule and the standings first). Their blocks are drawn up in
 * core (`modules/imports/starting-pages.ts`), beside the pages a transfer starts.
 */
export const startingPageSets = ['recreational', 'association'] as const;
export type StartingPageSet = (typeof startingPageSets)[number];

/** Who plays, as the preset suggests it (the leagues table's audience values). */
export type PresetAudience = 'adult' | 'youth';

export type LeagueTypePreset = {
  readonly type: LeagueType;
  /** The league's word for a group of teams; null keeps ours ("Division"). */
  readonly divisionWord: LeagueWord | null;
  /** How many groups the divisions screen starts at (the admin changes it; 0 is none). */
  readonly startingDivisions: number;
  /** The season's game rules, statistics and standings to start from. */
  readonly seasonRules: SeasonRules;
  /**
   * The season's own named list of statistics to keep, when the kind names one (step 2.269,
   * fix 3, H1). Left out (as every kind is today), choosing the kind keeps the season's list.
   */
  readonly statKeys?: readonly string[];
  /** Who plays, suggested; null leaves it unanswered (treated as under-18s). */
  readonly audience: PresetAudience | null;
  /** The design a new league of this kind starts in (step 2.311). */
  readonly startingDesign: PresetDesignKey;
  /** The pages put in a new league's draft; null leaves every page in its default. */
  readonly startingPages: StartingPageSet | null;
};

/** Whether a stored or sent value is one of the kinds. */
export function isLeagueType(value: unknown): value is LeagueType {
  return typeof value === 'string' && (leagueTypes as readonly string[]).includes(value);
}

/** A fresh preset for a kind: a new object each call, safe to change. */
export function leagueTypePreset(type: LeagueType): LeagueTypePreset {
  switch (type) {
    // Adult league [R1 to R5]: the platform's starting rules are the rec-league format.
    case 'recreational':
      return {
        type,
        divisionWord: { one: 'Conference', many: 'Conferences' },
        startingDivisions: 2,
        seasonRules: seasonRulesPreset('rec-league'),
        audience: 'adult',
        startingDesign: 'crest',
        startingPages: 'recreational',
      };
    // School league [S1 to S11]: the "High school" season preset, final scores.
    case 'school':
      return {
        type,
        divisionWord: { one: 'District', many: 'Districts' },
        startingDivisions: 1,
        seasonRules: { ...seasonRulesPreset('high-school'), recording: 'final-score' },
        audience: 'youth',
        startingDesign: 'association',
        startingPages: 'association',
      };
    // Youth league [Y1 to Y3]: shorter quarters, final scores with points and fouls.
    case 'youth': {
      const school = seasonRulesPreset('high-school');
      return {
        type,
        divisionWord: { one: 'Age group', many: 'Age groups' },
        startingDivisions: 1,
        seasonRules: {
          ...school,
          gameFormat: { periods: 4, periodSeconds: 360, overtimeSeconds: 180 },
          recording: 'final-score',
          statistics: 'points-fouls',
        },
        audience: 'youth',
        startingDesign: 'crest',
        startingPages: 'recreational',
      };
    }
    // "I'll set it all myself" [M1]: the platform's plain starting values.
    case 'own':
      return {
        type,
        divisionWord: null,
        startingDivisions: 0,
        seasonRules: defaultSeasonRules(),
        audience: null,
        startingDesign: 'crest',
        startingPages: null,
      };
  }
}
