// A team's page in parts (step 2.184): it opens on its roster, and a short row at its top
// reaches the other parts, each drawn on its own: adding a player (a new person, or one
// from the league list; an add's answer stays there, so a team is entered in one go,
// S-330), the details (name, colors, division,
// logo, leaving the league), who sees the numbers, and removing the team. Which part is
// open is said in the address (`?part=…`), so every part is a plain link and works with
// scripts switched off; a save comes back to the part it was made in.
import {
  addPlayerAnchor,
  fromListAnchor,
  removeTeamAnchor,
  teamDetailsAnchor,
  teamLogoAnchor,
  teamRosterShownAnchor,
  teamStatsAnchor,
  type Answer,
} from './answer.ts';

/** The parts, in the order the row at the top shows them; the roster is the page's own. */
export const teamParts = ['roster', 'add', 'details', 'numbers', 'remove'] as const;
export type TeamPart = (typeof teamParts)[number];

/** The address's name for the part shown, and for the roster line opened for editing. */
export const partParam = 'part';
export const editParam = 'edit';

/** Where the browser lands on the team page: the panel of a team leaving the league. */
export const leftLeagueAnchor = 'left-league';

/** The answers of the "leaving the league" panel, which is in the details part. */
const leftLeagueDone: readonly string[] = ['teamLeft', 'teamBack'];

/** Each place on the page that is not on the roster, and the part it is in. */
const partOfPlace: Readonly<Record<string, TeamPart>> = {
  [addPlayerAnchor]: 'add',
  [fromListAnchor]: 'add',
  [teamDetailsAnchor]: 'details',
  [teamLogoAnchor]: 'details',
  [leftLeagueAnchor]: 'details',
  [teamStatsAnchor]: 'numbers',
  [teamRosterShownAnchor]: 'numbers',
  [removeTeamAnchor]: 'remove',
};

type Query = Readonly<Record<string, string | string[] | undefined>>;

const only = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

/** The part the address asks for; the roster for anything else. */
export function teamPartOf(query: Query): TeamPart {
  const asked = only(query[partParam]);
  return teamParts.find((part) => part === asked) ?? 'roster';
}

/** The address's query for a part: nothing for the roster, the page's own. */
export function teamPartQuery(part: TeamPart): Readonly<Record<string, string>> {
  return part === 'roster' ? {} : { [partParam]: part };
}

/** The part a place on the page is in (`team-details` or `#team-details`). */
export function partOfAnchor(anchor: string): TeamPart {
  return partOfPlace[anchor.replace(/^#/, '')] ?? 'roster';
}

/**
 * Where an answer of a team's page is said: its part, and the place in it. The leaving
 * panel's answers carry no place of their own, so they land on the panel; one of its
 * refusals is known by its command (`leftLeagueCommands`).
 */
export function partOfAnswer(
  answer: Answer,
  anchor: string,
  leftLeagueCommands: readonly string[],
): { readonly part: TeamPart; readonly anchor: string } {
  const leftLeague =
    answer.kind === 'done'
      ? leftLeagueDone.includes(answer.done)
      : leftLeagueCommands.includes(answer.command);
  if (leftLeague && anchor === '') return { part: 'details', anchor: `#${leftLeagueAnchor}` };
  return { part: partOfAnchor(anchor), anchor };
}

/** The roster line opened for editing, when the address names one of the team's own. */
export function editedEntryOf(query: Query, entries: readonly string[]): string | undefined {
  const asked = only(query[editParam])?.toLowerCase();
  return entries.find((entry) => entry === asked);
}
