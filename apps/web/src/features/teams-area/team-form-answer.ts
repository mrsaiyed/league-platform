// What a refused form of a team's own page marks and says (step 2.155; A-4): the box the
// refusal is about, and a sentence from the message files that names that box ("Name:
// Another team of this season already has that name."). The fixed words of a command's
// error only, never anything typed (T-187).
import { t, type TextKey } from '../../server/messages.ts';
import { problemKey } from './answer.ts';
import type { Fields } from './form-input.ts';
import type { Taken } from './taken-name.ts';

/** The forms of a team's page that answer in the response to the post. */
export type TeamFormName =
  | 'details'
  | 'newPlayer'
  | 'stats'
  | 'rosterShown'
  | 'fromList'
  | 'entry'
  | 'logo'
  | 'logoRemove';

/** Each form's boxes, in the order they are on the screen, with their labels. */
const boxesOf: Readonly<Record<TeamFormName, Readonly<Record<string, TextKey>>>> = {
  details: {
    name: 'adminTeams.field.name',
    shortName: 'adminTeams.field.shortName',
    color: 'adminTeams.field.color',
    divisionId: 'adminTeams.field.division',
  },
  newPlayer: {
    firstName: 'adminTeams.newPerson.firstName',
    lastName: 'adminTeams.newPerson.lastName',
    jerseyNumber: 'adminTeams.add.number',
    role: 'adminTeams.roster.role',
  },
  stats: { statsVisibility: 'adminTeams.field.statsVisibility' },
  rosterShown: { rosterVisibility: 'adminTeams.field.rosterVisibility' },
  fromList: {
    personId: 'adminTeams.add.person',
    jerseyNumber: 'adminTeams.add.number',
    role: 'adminTeams.roster.role',
  },
  entry: {
    jerseyNumber: 'adminTeams.roster.number',
    role: 'adminTeams.roster.role',
  },
  logo: { logo: 'adminTeams.logo.field' },
  logoRemove: {},
};

/** A refusal a command gives for one box, by its code. */
const boxOfCode: Readonly<Record<string, string>> = {
  'team-name-taken': 'name',
  'team-short-name-taken': 'shortName',
  'short-name-needed': 'shortName',
  'division-not-found': 'divisionId',
  'jersey-taken': 'jerseyNumber',
  'person-not-found': 'personId',
  'already-on-team': 'personId',
  'logo-not-png': 'logo',
  'logo-too-big': 'logo',
  'logo-wrong-size': 'logo',
};

/**
 * The rule a box the input check refused is held to (step 2.170, 2.106 audit L11): said
 * beside it in place of "not valid", so the admin knows what it takes.
 */
const ruleOf: Readonly<Record<string, TextKey>> = {
  name: 'adminTeams.create.problem.name',
  shortName: 'adminTeams.create.problem.shortName',
  color: 'adminTeams.create.problem.color',
  divisionId: 'error.teams.create_team.division-not-found',
  firstName: 'adminTeams.rule.personName',
  lastName: 'adminTeams.rule.personName',
  jerseyNumber: 'adminTeams.rule.jerseyNumber',
  role: 'adminTeams.rule.role',
  personId: 'adminTeams.rule.person',
  statsVisibility: 'adminTeams.rule.statsVisibility',
  rosterVisibility: 'adminTeams.rule.rosterVisibility',
};

/** The jersey number core's roster-fields.ts accepts: 0 to 99, or 00. */
const jerseyShape = /^(0|00|[1-9][0-9]?)$/;

export type TeamFormRefusal = { readonly wrong: readonly string[]; readonly said: string };

/**
 * The boxes to mark and the sentence to say beside the first. A refusal about no one box
 * (the team changed meanwhile, say) marks none and is said beside the button.
 */
export function teamFormRefusal(
  form: TeamFormName,
  command: string,
  code: string,
  typed: Fields,
  issues: readonly { readonly path: string }[] = [],
  /** A taken name or short name, said naming the team it clashes with (step 2.170). */
  taken?: Taken,
): TeamFormRefusal {
  const boxes = boxesOf[form];
  const key = problemKey({ problem: `${command}.${code}` }) ?? 'error.unknown';
  // Changed meanwhile: the screen keeps what was typed with "Saved now" beside it, so the
  // sentence says that, not the general "the page now shows the latest" ("Team details"
  // has its own sentence that says the same).
  let why = t(key === 'error.changed-since-read' ? 'adminTeams.changedMeanwhile' : key);
  let wrong = Object.keys(boxes).filter((box) =>
    issues.some((issue) => issue.path === box || issue.path.startsWith(`${box}.`)),
  );
  const own = boxOfCode[code];
  if (own !== undefined && own in boxes) wrong = [own];
  // A number that is not one: the box a form with a number is refused for when the
  // command names none (a new player is checked before anyone is made).
  const number = (typed['jerseyNumber'] ?? '').trim();
  if (wrong.length === 0 && code === 'invalid-input' && 'jerseyNumber' in boxes && number !== '') {
    if (!jerseyShape.test(number)) wrong = ['jerseyNumber'];
  }
  if (taken !== undefined && taken.box in boxes) {
    wrong = [taken.box];
    why = taken.why;
  }
  const first = wrong[0];
  const rule = first === undefined ? undefined : ruleOf[first];
  if (code === 'invalid-input' && rule !== undefined) why = t(rule);
  const label = first === undefined ? undefined : boxes[first];
  return {
    wrong,
    said: label === undefined ? why : t('adminTeams.fieldRefused', { field: t(label), why }),
  };
}
