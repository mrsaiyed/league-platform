// The settings stage 2 declares (T5 §6). Each is declared once, here; the admin
// screen, the lookup and the command that sets one all read this list (T-98).
//
// Declared:
//   - the start page for members (U-5; P2 §3 makes "league home" the default);
//   - whether scorekeepers may score any game or only games assigned to them (P4 §4;
//     A-13: a new league starts with any game and can tighten it. The founder left
//     that starting value to the lead on 2026-11-13, who kept the recommendation);
//   - how long after the end the scorekeeper who ended a game may reopen it (S-36);
//   - whether scorekeepers may change a game's format before it starts (S-35: on to
//     begin with; an admin may always give a game its own format, step 2.119);
//   - the statistics level a new team starts with (S-22; S-23, the founder: everyone
//     can see its players' statistics), and whether teams may choose their own (S-24:
//     yes, the league can switch it off);
//   - the least games a player needs to be ranked among the leaders (P7 §6; 3 to start,
//     decided for you at step 2.93 part 3);
//   - how names show on public pages (R-24, R-29: full names, first name and last
//     initial, or hidden, followed for every player; every league starts on full
//     names), whether the admin has confirmed the parents' agreement to children's
//     full names (R-14, R-29: a setting of its own, no to start; giving it asks the
//     admin to tick the confirmation, record 065), and whether an adult may ask to
//     appear as initials (R-15: off to start; R-25: a child always may). The people
//     module reads all three (readNamePolicy, T-81);
//   - the feature switches (P4 §6, step 2.174, S-331): player pages, awards, sponsors and
//     live stats, each naming its `feature`, all listed in League settings → Features.
import { z } from 'zod';
import { defineSetting, settingRegistry } from './define-setting.ts';

export const startPageChoices = ['leagueHome', 'myTeam'] as const;

export const membersStartPage = defineSetting({
  key: 'members.startPage',
  type: z.enum(startPageChoices),
  default: 'leagueHome',
  levels: ['league'],
  permission: 'league.settings',
  label: 'setting.members.startPage.label',
});

/**
 * Who may score a game (P4 §4, P7 §5.1): any scorekeeper of the league, or only the
 * scorekeepers assigned to it. Owners, admins and schedulers may score any game they
 * reach whatever this says; it limits the scorekeeper role only (the games module).
 */
export const whoMayScoreChoices = ['anyScorekeeper', 'assignedOnly'] as const;

export const whoMayScore = defineSetting({
  key: 'games.whoMayScore',
  type: z.enum(whoMayScoreChoices),
  default: 'anyScorekeeper',
  levels: ['league'],
  permission: 'league.settings',
  label: 'setting.games.whoMayScore.label',
});

/**
 * How long after the end the scorekeeper who ended a tracked game may reopen it, with a
 * reason (S-36, decided for you: 30 minutes to begin with; P7 §5.5). 0 means never:
 * then only those who may correct games reopen one, as they may at any time. At most a
 * day (1440 minutes): past that a reopening is an admin's correction, not an undo of
 * one wrong tap (record 060, T-263). The games module reads it (reopen-tracked-game.ts).
 */
export const scorekeeperReopenMinutes = defineSetting({
  key: 'games.scorekeeperReopenMinutes',
  type: z.number().int().min(0).max(1440),
  default: 30,
  levels: ['league'],
  permission: 'league.settings',
  label: 'setting.games.scorekeeperReopenMinutes.label',
});

/**
 * Whether a scorekeeper at the table may change a game's format before its first play
 * (P7 §5.1, S-35, decided for you: on to begin with, as Al-Hadi's games are run). Off,
 * the scorekeeper asks an admin, who may always give a game its own format from the
 * games area. The games module reads it (game-format.ts, step 2.119).
 */
export const scorekeepersMayChangeFormat = defineSetting({
  key: 'games.scorekeepersMayChangeFormat',
  type: z.boolean(),
  default: true,
  levels: ['league'],
  permission: 'league.settings',
  label: 'setting.games.scorekeepersMayChangeFormat.label',
});

/**
 * Whether players may be added at the scorer's table (S-6, P7 §5.2; step 2.71): allowed
 * and marked for an admin to review (the starting setting, so game night is never
 * blocked by paperwork), allowed with no mark, or not allowed, so only a team's own
 * roster is scored. The games module reads it (table-players.ts) and the tracker hides
 * its Add when it says not allowed. With no mark a player counts as confirmed, and the
 * table no longer renames or takes them off (S-45); a number already worn is still
 * taken, never refused, and that one player waits for review (S-44; S-260, decided for you).
 */
export const tablePlayersChoices = ['allowedFlagged', 'allowed', 'notAllowed'] as const;

export const tablePlayers = defineSetting({
  key: 'games.tablePlayers',
  type: z.enum(tablePlayersChoices),
  default: 'allowedFlagged',
  levels: ['league'],
  permission: 'league.settings',
  label: 'setting.games.tablePlayers.label',
});

/**
 * Who sees a team's players' statistics (S-22) that can be chosen today: everyone, or
 * the team's staff and the league's admins. The two levels between (the league's
 * signed-in members, the team's own players and parents) arrive with accounts in stage 4.
 */
export const statsLevelChoices = ['everyone', 'staff'] as const;

/** The level a team added without one starts at (S-22, S-23: everyone). */
export const startingStatsLevel = defineSetting({
  key: 'teams.startingStatsLevel',
  type: z.enum(statsLevelChoices),
  default: 'everyone',
  levels: ['league'],
  permission: 'league.settings',
  label: 'setting.teams.startingStatsLevel.label',
});

/**
 * Whether a team's own people may choose who sees its players' statistics (S-22,
 * S-24: yes). When it is switched off, only the league's owner and admins change a
 * team's level.
 */
export const teamsMayChooseStatsLevel = defineSetting({
  key: 'teams.mayChooseStatsLevel',
  type: z.boolean(),
  default: true,
  levels: ['league'],
  permission: 'league.settings',
  label: 'setting.teams.mayChooseStatsLevel.label',
});

/**
 * How every player's name shows on public pages (R-24, R-29, T-81): full names, first
 * name and last initial, or hidden (by jersey number only). Every league starts on full
 * names. Full names show a child (and, in a youth or mixed league, a person whose age is
 * not known) by first name and last initial unless the confirmation below is given too
 * (R-14), so the start is what every league showed before step 2.162: adults in full,
 * children by first name and last initial (record 065). A person's own recorded request
 * for less always wins (R-25, R-27).
 */
export const publicNamesChoices = ['fullName', 'firstNameLastInitial', 'hidden'] as const;

export const publicNames = defineSetting({
  key: 'privacy.publicNames',
  type: z.enum(publicNamesChoices),
  default: 'fullName',
  levels: ['league'],
  permission: 'league.settings',
  label: 'setting.privacy.publicNames.label',
  // R-26: from the most shown to the least; a move down the list works even while the
  // league is archived or suspended.
  protectiveOrder: ['fullName', 'firstNameLastInitial', 'hidden'],
});

/**
 * R-14, R-29: the admin's confirmation that the parents or guardians of the children in
 * the league agreed to their full names being shown. A setting of its own (record 065),
 * no to start, so that "full names" can be chosen without it and a second writer of the
 * names setting can never show a child in full. Children are in full only where names
 * are full names AND this is yes. Saying yes asks the admin to tick the confirmation
 * (`setting.privacy.childrenInFullConfirmed.confirm`), and the activity entry says so;
 * taking it back shows less, so it works even in an archived or suspended league (R-26).
 */
export const childrenInFullConfirmed = defineSetting({
  key: 'privacy.childrenInFullConfirmed',
  type: z.boolean(),
  default: false,
  levels: ['league'],
  permission: 'league.settings',
  label: 'setting.privacy.childrenInFullConfirmed.label',
  confirm: [true],
  protectiveOrder: [true, false],
});

/**
 * R-15: whether an adult may ask to appear as initials. Off until the league switches it
 * on. A request for a child always takes effect, whatever this says (R-25). It decides
 * only whether a new adult request may be recorded: switching it off takes no one's
 * recorded initials away (R-27).
 */
export const playersMayAskForInitials = defineSetting({
  key: 'privacy.playersMayAskForInitials',
  type: z.boolean(),
  default: false,
  levels: ['league'],
  permission: 'league.settings',
  label: 'setting.privacy.playersMayAskForInitials.label',
});

/**
 * R-33: whether the scoring screens (the scorer's rosters, the score page, the box score
 * sheet) show players in full. Off to start: they show the name the public sees
 * (scoringNames, games module). On, everyone shows in full except a person whose own
 * request is "initials" or "removed", which always holds there (R-25). Only the league's
 * owner and admins change it, like every privacy setting; a stored value that cannot be
 * read counts as off (readScoringNameView).
 */
export const scorekeepersSeeFullNames = defineSetting({
  key: 'privacy.scorekeepersSeeFullNames',
  type: z.boolean(),
  default: false,
  levels: ['league'],
  permission: 'league.settings',
  label: 'setting.privacy.scorekeepersSeeFullNames.label',
  protectiveOrder: [true, false],
});

/**
 * The least number of games a player needs to be ranked among the leaders (P7 §6: a rule
 * the league sets). It starts at 0, no minimum: a player is ranked from their first game
 * (S-63 as changed by the founder on 2026-11-30, step 2.263). It started at 3 until then;
 * migration 0048 saved 3 for every league that already had a season, so a league made
 * before keeps 3, for its current and new seasons (S-248, T-856). At most 1000, as core's leaders read allows (readStatLeaders).
 * A player below it stays in the full table.
 */
export const minimumGamesToRank = defineSetting({
  key: 'statistics.minimumGamesToRank',
  type: z.number().int().min(0).max(1000),
  default: 0,
  levels: ['league'],
  permission: 'league.settings',
  label: 'setting.statistics.minimumGamesToRank.label',
});

/**
 * Whether fouls and turnovers get a leaders card (step 2.169, S-48): off to start, so they
 * stay in the full tables and nobody is shown as leading them, on the statistics page or
 * the home page. The admin switches them on. A stored value that cannot be read counts as
 * off (lookupSetting gives the start).
 */
export const leadersForFoulsAndTurnovers = defineSetting({
  key: 'statistics.leadersForFoulsAndTurnovers',
  type: z.boolean(),
  default: false,
  levels: ['league'],
  permission: 'league.settings',
  label: 'setting.statistics.leadersForFoulsAndTurnovers.label',
});

/**
 * The league's site notice (step 2.60, F-10, P9 §3): one short line of the admin's own
 * words shown at the top of every public page of the league, such as "Unofficial demo,
 * not run by …". Empty, the start, shows none. Plain text: the page draws it as text,
 * never as markup, like every other free text. At most 200 characters, so it stays a
 * line or two on a phone.
 */
export const siteNotice = defineSetting({
  key: 'site.notice',
  type: z.string().trim().max(200),
  default: '',
  levels: ['league'],
  permission: 'league.settings',
  label: 'setting.site.notice.label',
});

/**
 * Whether the league asks search engines not to index its public pages (U-10: any league
 * may). Off to start. A league that holds a child (youth, mixed, or an adult league with a
 * recorded child) is never indexed whatever this says (U-18, readSiteFacts). Switching it on shows less, so
 * it works even in an archived or suspended league (R-26).
 */
export const siteDoNotIndex = defineSetting({
  key: 'site.doNotIndex',
  type: z.boolean(),
  default: false,
  levels: ['league'],
  permission: 'league.settings',
  label: 'setting.site.doNotIndex.label',
  protectiveOrder: [false, true],
});

/**
 * Whether the league shows a page for each player (step 2.131, A-15 as changed by the 2.111
 * audit, decided for you): one of the league's feature switches (P4 §6). `byAudience`, the
 * start, is off in a league of under-18s (youth or mixed) and on in an adult league; the
 * admin switches it `on` or `off` either way (T-757). Off, every player page is "not found"
 * and no name links to one. Switching toward off shows less, so it works even in an archived
 * or suspended league (R-26). readPlayerPages reads it with the league's audience.
 */
export const playerPagesChoices = ['byAudience', 'on', 'off'] as const;

export const playerPages = defineSetting({
  key: 'site.playerPages',
  type: z.enum(playerPagesChoices),
  default: 'byAudience',
  levels: ['league'],
  permission: 'league.settings',
  label: 'setting.site.playerPages.label',
  feature: 'playerPages',
  // From the most shown to the least: `byAudience` is `on` or `off`, never more than `on`.
  protectiveOrder: ['on', 'byAudience', 'off'],
});

/**
 * Whether the league shows its awards (step 2.282, T-921, decided for you): one of the
 * league's feature switches (P4 §6, the `awards` feature). On to start, so awards brought
 * from an old site show at once; the season's "Awards" link and page appear only when the
 * season has awards. Off, the awards page is "not found". Switching it off shows less, so it
 * works even in an archived or suspended league (R-26).
 */
export const siteAwards = defineSetting({
  key: 'site.awards',
  type: z.boolean(),
  default: true,
  levels: ['league'],
  permission: 'league.settings',
  label: 'setting.site.awards.label',
  feature: 'awards',
  protectiveOrder: [true, false],
});

/**
 * Whether the league shows its sponsors (step 2.283, T-935, decided for you): the `sponsors`
 * feature switch (P4 §6). On to start, so sponsors brought from an old site show at once;
 * the home's list and the sponsors page appear only when the season shown has sponsors.
 * Off, the sponsors page is "not found". Read the protective way, as `site.awards` is.
 */
export const siteSponsors = defineSetting({
  key: 'site.sponsors',
  type: z.boolean(),
  default: true,
  levels: ['league'],
  permission: 'league.settings',
  label: 'setting.site.sponsors.label',
  feature: 'sponsors',
  protectiveOrder: [true, false],
});

/**
 * Whether the league's games are scored live at the table (step 2.174, S-331, decided for
 * you): the `liveStats` feature switch (P4 §6, T6). On to start, as every league scores today.
 * Off, a game not yet under way is not offered "Live" anywhere and its scoring session is
 * refused (`live-stats-off`): its result is entered in Games, as a box score or a final
 * score. A game already under way is finished live, so switching off strands no scorer, and
 * every play already kept stays and counts (switching on again offers "Live" again).
 */
export const siteLiveStats = defineSetting({
  key: 'site.liveStats',
  type: z.boolean(),
  default: true,
  levels: ['league'],
  permission: 'league.settings',
  label: 'setting.site.liveStats.label',
  feature: 'liveStats',
});

/**
 * How far a trip must be to count as a long one (step 2.356, T-1100, S-408): whole miles,
 * 5 to 300, 30 to start. The divisions check and the schedule maker read it. It is the
 * league's own figure, set under Season; clearing it gives the start back.
 */
export const travelLongTripMiles = defineSetting({
  key: 'travel.longTripMiles',
  type: z.number().int().min(5).max(300),
  default: 30,
  levels: ['league'],
  permission: 'league.settings',
  label: 'setting.travel.longTripMiles.label',
});

/**
 * The nights teams should not have a long trip (step 2.356, T-1100, S-410): days of the
 * week, 0 for Sunday to 6 for Saturday, each at most once. Empty, the start, is off: no
 * night is kept free of long trips.
 */
export const travelSchoolNights = defineSetting({
  key: 'travel.schoolNights',
  type: z
    .array(z.number().int().min(0).max(6))
    .max(7)
    .refine((days) => new Set(days).size === days.length, 'each day once'),
  default: [] as number[],
  levels: ['league'],
  permission: 'league.settings',
  label: 'setting.travel.schoolNights.label',
});

export const declaredSettings = settingRegistry([
  membersStartPage,
  whoMayScore,
  scorekeeperReopenMinutes,
  scorekeepersMayChangeFormat,
  tablePlayers,
  startingStatsLevel,
  teamsMayChooseStatsLevel,
  minimumGamesToRank,
  leadersForFoulsAndTurnovers,
  publicNames,
  childrenInFullConfirmed,
  playersMayAskForInitials,
  scorekeepersSeeFullNames,
  siteNotice,
  siteDoNotIndex,
  playerPages,
  siteAwards,
  siteSponsors,
  siteLiveStats,
  travelLongTripMiles,
  travelSchoolNights,
]);

/**
 * The league's feature switches (P4 §6, step 2.174): every declared setting that names the
 * optional part it switches, in the order declared. League settings → Features lists them.
 */
export const featureSwitches = declaredSettings.all().filter((s) => s.feature !== undefined);
