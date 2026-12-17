// Development-only (T-195, T-201), step 2.294: a made-up association of school leagues, for
// testing the practice site as an association's owner. Made-up data only: it takes a PGlite,
// never an address.
//
// One person ("Association Owner") owns every league. Each league is one sport from the
// sports list (contracts' sports.ts, step 2.290; no sport is named here), the school kind of
// league (its "District" word, the school preset's rules with the sport's starting values,
// and under-18s: every player is made a minor, so the league's rule for children's names
// holds), with the same schools in every league, split into districts. The first league
// (the list's first sport, the one with a live tracker) has two programs, each its own
// season of the same schools; its tracked games are scored play by play, so they have box
// scores; every other game takes its final score. Each league and program is played by
// step 2.236's simulation (simulate-league.ts) and checked by its check, extended.
import type { PGlite } from '@electric-sql/pglite';
import { sports, type SportKey } from '@srleagues/contracts';
import {
  planSimulation,
  type SimulationOptions,
  type SimulationPlan,
  type SimulationShape,
} from './simulate-league-plan.ts';
import { madeUpZip, placeSchoolsInto, simulatedMiles, type SchoolToPlace } from './demo-places.ts';
import { simulateLeagueInto, type PlayedLeague } from './simulate-league.ts';

export type AssociationOptions = {
  /** The schools; each league has one team of each school (in each program). */
  readonly schools: number;
  readonly leagues: number;
  readonly districts: number;
  /** The rounds played in every league so far. */
  readonly rounds: number;
  /** The games scored play by play in each program of the first league. */
  readonly tracked: number;
  readonly seed: number;
};

/** `LOCAL_SIMULATED_ASSOCIATION=on`: 6 leagues of 28 schools in 4 districts of 7. */
export const associationOn: AssociationOptions = {
  schools: 28,
  leagues: 6,
  districts: 4,
  rounds: 3,
  tracked: 2,
  seed: 1,
};

/** The size's names, as the setting takes them: `--schools 40 --leagues 6 …`. */
export const associationOptionNames = [
  'schools',
  'leagues',
  'districts',
  'rounds',
  'tracked',
  'seed',
] as const;

/** The made-up person who owns every league of the association ("Be Association Owner"). */
export const associationOwner = {
  email: 'owner@simulated-association.example.test',
  displayName: 'Association Owner',
} as const;

/** The sports an association's leagues are made for: the list's, less "Another sport". */
const associationSports: readonly SportKey[] = sports
  .filter((sport) => !sport.typedName)
  .map((sport) => sport.key);

/** The two programs of the first league, each with its own season short name (2.293). */
const firstLeaguePrograms = [
  { slug: 'boys', name: 'Boys', default: true },
  { slug: 'girls', name: 'Girls', default: false },
] as const;

/** Why options cannot make an association, in a sentence; null when they can. */
export function associationProblem(o: AssociationOptions): string | null {
  const values = associationOptionNames.map((name) => o[name]);
  if (!values.every((n) => Number.isInteger(n) && n >= 0)) {
    return 'Every number must be a whole number, 0 or more.';
  }
  if (o.leagues < 1 || o.leagues > associationSports.length) {
    return `Between 1 and ${associationSports.length} leagues (one a sport).`;
  }
  if (o.districts < 1 || o.districts > 16) return 'Between 1 and 16 districts.';
  if (o.schools < 2 * o.districts) return 'Each district needs at least 2 schools.';
  if (o.schools > 200) return 'At most 200 schools.';
  if (o.rounds < 1 || o.rounds > 30) return 'Between 1 and 30 rounds.';
  if (o.tracked > 50) return 'At most 50 tracked games.';
  return null;
}

/**
 * The size in the setting's words (`--schools 40 --leagues 6 --districts 4 --rounds 3
 * --tracked 2 --seed 1`), each number optional, over `base`; or one plain sentence on what
 * could not be read.
 */
export function associationOptionsFrom(
  args: readonly string[],
  base: AssociationOptions = associationOn,
): AssociationOptions | string {
  const options: Record<(typeof associationOptionNames)[number], number> = { ...base };
  for (let k = 0; k < args.length; k += 2) {
    const name = associationOptionNames.find((n) => `--${n}` === args[k]);
    const value = Number(args[k + 1]);
    if (name === undefined || args[k + 1] === undefined || !Number.isFinite(value)) {
      return `Not understood: ${args.slice(k, k + 2).join(' ')}. Use ${associationOptionNames.map((n) => `--${n} <number>`).join(' ')}.`;
    }
    options[name] = value;
  }
  return associationProblem(options) ?? options;
}

/** A sport key as words in a made-up league's name: each part capitalized, `_` a space. */
function titled(key: string): string {
  return key
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

/** Every league's plan; the first league's two programs are two plans of the same slug. */
export function planAssociation(options: AssociationOptions): SimulationPlan[] {
  const problem = associationProblem(options);
  if (problem !== null) throw new Error(problem);
  const plans: SimulationPlan[] = [];
  for (const [k, sportKey] of associationSports.slice(0, options.leagues).entries()) {
    const tracker = sports.find((sport) => sport.key === sportKey)?.tracker === true;
    const slug = `association-${sportKey.replace(/_/g, '-')}`;
    const size: SimulationOptions = {
      teams: options.schools,
      divisions: options.districts,
      rounds: options.rounds,
      tracked: tracker ? options.tracked : 0,
      seed: options.seed * 100 + k,
    };
    const shape: Partial<SimulationShape> = {
      slug,
      name: `Made-up Schools ${titled(sportKey)}`,
      sportKey,
      owner: associationOwner,
      audience: 'youth',
      leagueType: 'school',
      scores: tracker ? 'points' : 'small',
      // The same schools in every league of the association.
      schoolSeed: options.seed,
      firstGameNumber: 1001,
      program: null,
      season: { slug: '2025-26', name: '2025–26' },
    };
    if (k > 0) {
      plans.push(planSimulation(size, shape));
      continue;
    }
    for (const [p, program] of firstLeaguePrograms.entries()) {
      plans.push(
        planSimulation(
          { ...size, seed: size.seed + 50 * p },
          {
            ...shape,
            program,
            firstGameNumber: 1001 + 1000 * p,
            // Unique across the league's programs, so `?season=` names one season.
            season: { slug: `${program.slug}-2025-26`, name: `${program.name} 2025–26` },
          },
        ),
      );
    }
  }
  return plans;
}

/**
 * A plan's schools, each with its made-up place. A school's place follows its name's place in
 * the sorted names, so the same school sits at the same point in every program and league.
 */
export function schoolsToPlace(plan: SimulationPlan): SchoolToPlace[] {
  const teams = plan.divisions.flatMap((d) => d.teams);
  const sorted = teams.map((t) => t.name).sort();
  return teams.map((t) => ({
    name: t.name,
    shortName: t.shortName,
    venueName: t.venue.name,
    teamName: t.name,
    miles: simulatedMiles(sorted.indexOf(t.name)),
    postalCode: madeUpZip(sorted.indexOf(t.name)),
  }));
}

export type PlayedAssociation = {
  /** One a season: the first league's two programs, then each other league. */
  readonly played: readonly PlayedLeague[];
  readonly seconds: number;
};

/** Makes and plays the association (above), league by league. */
export async function simulateAssociationInto(
  pglite: PGlite,
  options: AssociationOptions,
): Promise<PlayedAssociation> {
  const started = performance.now();
  const played: PlayedLeague[] = [];
  const leagueOf = new Map<string, string>();
  for (const plan of planAssociation(options)) {
    const made = await simulateLeagueInto(pglite, plan, leagueOf.get(plan.slug));
    leagueOf.set(plan.slug, made.leagueId);
    // Every school is placed at a made-up point, written straight in (step 2.361).
    const schools = schoolsToPlace(plan);
    const placed = await placeSchoolsInto(pglite, made.leagueId, schools);
    if (placed !== schools.length) {
      throw new Error(`${plan.slug}: ${placed} of ${schools.length} schools placed.`);
    }
    played.push(made);
  }
  return { played, seconds: Math.round(performance.now() - started) / 1000 };
}
