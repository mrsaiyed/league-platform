// "Start a league" on the account page (step 2.289, T-923, S-284): a signed-in person makes
// a league of their own, in draft, owned by them, with nothing else in it. The same store
// call as our staff's createLeague (one transaction, T-260: the league and its hidden default
// program, or nothing), but the owner is always the context's own account, from the
// server's session, never one from the input: nobody can start a league into another
// person's name. No first season: the set-up (step 2.269) asks for it, and the league is
// left "not set up" so its owner is taken there. Who plays starts as under-18s, the
// strictest, as for an empty league made by our tool (planNewLeague), until the set-up asks.
// The context's league id is the NEW league's id, picked by the caller first (record 008).
// The activity entry is `leagues.create`, as for a league our staff make, so every reader
// of who made a league (the staff removal tool among them) finds it; it names the person
// as the one who did it, for themselves (`forOwnerAccountId`).
// Whether starting a league is offered at all is the web app's setting (START_A_LEAGUE),
// checked before this runs. How many a day (START_A_LEAGUE_PER_DAY) is given by the server,
// never by the form, and checked here, in the same transaction as the insert: the store
// first holds the person's starting lock and counts their own starts of the last 24 hours
// (their `leagues.create` entries with `startedBy: 'owner'`, which survive a hand-over or a
// rename), so N starts sent at once make at most the limit (T-923).
import {
  sportKeys,
  sportNameMax,
  sportOf,
  startingDesignKeys,
  startingDesignWith,
} from '@srleagues/contracts';
import { z } from 'zod';
import { nameHasNoHiddenCharacters } from '../rules/start-league-plan.ts';
import { recordActivity } from '../../access/index.ts';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { leagueCreated } from '../events.ts';
import { defaultProgramSlug, listedByDefault } from '../league-values.ts';
import type { LeagueRecord, LeaguesTx } from '../ports.ts';
import { isBlockedShortName, isSystemShortName, shortNameSchema } from '../short-names.ts';
import { isOfferedTimeZone } from '../time-zone-choices.ts';

export type StartLeagueError = {
  readonly code:
    | 'short-name-blocked'
    | 'short-name-taken'
    | 'league-exists'
    | 'owner-not-found'
    | 'too-many';
};

/** Until the set-up asks who plays: the strictest, as an empty league of our tool. */
const startingAudience = 'youth';

export const startLeague = defineCommand({
  name: 'leagues.start',
  permission: 'signed-in',
  input: z
    .object({
      slug: shortNameSchema,
      name: z
        .string()
        .trim()
        .min(1)
        .max(120)
        .refine(nameHasNoHiddenCharacters, 'no control or direction characters'),
      // One of the fixed list's names, kept as written: never a name the runtime turns into
      // an old one (Asia/Kolkata into Asia/Calcutta, T-923).
      timeZone: z.string().max(64).refine(isOfferedTimeZone, 'not an offered time zone'),
      // The same sports as the set-up offers (step 2.290, S-285).
      sportKey: z.enum(sportKeys),
      /** "Another sport": the name the person typed; left out for a sport of the list. */
      sportName: z.string().trim().min(1).max(sportNameMax).optional(),
      /** The day's limit, the server's setting (never from the form). */
      perDay: z.number().int().min(1).max(50),
    })
    // "Another sport" takes the name typed; every sport of the list takes none.
    .refine((i) => (i.sportName !== undefined) === (sportOf(i.sportKey)?.typedName === true)),
  // Anyone signed in: the owner is the context's own account (no one else's can be named).
  allowed: async (context, _input, _tx: LeaguesTx) => context.accountId !== null,
  run: async ({ context, input, tx, emit }): Promise<Result<LeagueRecord, StartLeagueError>> => {
    const owner = context.accountId;
    if (owner === null) throw new Error('leagues.start: no account.');
    if (isSystemShortName(input.slug) || isBlockedShortName(input.slug)) {
      return fail({ code: 'short-name-blocked' });
    }
    if ((await tx.leagues.leaguesStartedToday()) >= input.perDay) {
      return fail({ code: 'too-many' });
    }
    const created = await tx.leagues.createLeague({
      slug: input.slug,
      name: input.name,
      timeZone: input.timeZone,
      audience: startingAudience,
      listed: listedByDefault[startingAudience],
      ownerAccountId: owner,
      contactEmail: null,
      city: null,
      setUp: false,
      defaultProgram: {
        slug: defaultProgramSlug,
        name: input.name,
        sportKey: input.sportKey,
        sportName: input.sportName ?? null,
      },
    });
    if (typeof created === 'string') return fail({ code: created });
    // Its first site release, as for a league our tool makes (create-league): the first
    // starting design, so the league has a site whose draft the set-up's kind can fill
    // with its starting pages and design (step 2.320). The league is a draft: no visitor
    // sees it until its owner publishes the league.
    const design = startingDesignKeys[0];
    const released = await tx.leagues.publishSiteRelease({
      number: 1,
      startingDesign: design,
      design: startingDesignWith(design, undefined),
      publishedByAccountId: owner,
    });
    if (released === 'number-taken') {
      throw new Error('leagues.start: a new league already had a site release.');
    }
    await recordActivity(tx, context, {
      action: 'leagues.create',
      target: { type: 'league', id: context.leagueId },
      details: { forOwnerAccountId: owner, startedBy: 'owner' },
    });
    emit({ type: leagueCreated, leagueId: context.leagueId });
    return ok(created);
  },
});
