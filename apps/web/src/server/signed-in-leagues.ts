// Who is signed in on one of our own pages (`/`, `/account`), and the leagues they
// belong to (record 066), for those pages only. The account is the session's, read once
// per request from its cookie by the sign-in service (this-request.ts), never one from
// the request; the list is core's myLeagues, which drops every league the person may not
// see (U-9) before its name comes back. A league's name is the one its own pages show
// (league-site.ts).
//
// This is the one caller of the leaguesOfAccount port, and it passes only the session's
// account: no function here takes an account id (signed-in-leagues.test.ts checks that
// nothing else calls the port).
import { myLeagues, type MyLeague } from '@srleagues/core';
import { consoleSink, createLogger } from '@srleagues/observability';
import { cache } from 'react';
import { getConfig } from './config.ts';
import type { AccountProblem, RequestFacts } from './context.ts';
import { leagueSites, type LeagueSiteLookup } from './league-site.ts';
import type { WebPorts } from './ports.ts';
import { thisRequestFacts } from './this-request.ts';
import { webPorts } from './container.ts';

export type SignedInPerson =
  | { readonly kind: 'visitor' }
  /** A live session that is none of our accounts' (record 055): the account page explains. */
  | { readonly kind: 'account-problem'; readonly problem: AccountProblem }
  | {
      readonly kind: 'signed-in';
      readonly accountId: string;
      /** The address the sign-in service holds for the session. */
      readonly email: string;
    };

/** Who the session in `facts` is: a visitor too when it has ended or ran out. */
export function personOf(facts: RequestFacts): SignedInPerson {
  const session = facts.session;
  if (session === null) return { kind: 'visitor' };
  if (session.ok) {
    return {
      kind: 'signed-in',
      accountId: session.value.accountId.toLowerCase(),
      email: session.value.email,
    };
  }
  return session.error.code === 'account-problem'
    ? { kind: 'account-problem', problem: session.error.problem }
    : { kind: 'visitor' };
}

/**
 * Who `person` is on a public page (step 2.212, T-576 amended): while signing in is shut,
 * a session cookie is a visitor's there, with nothing about signing in in the page.
 */
export function onPublicPage(person: SignedInPerson): SignedInPerson {
  return person.kind === 'account-problem' && person.problem === 'sign-in-unavailable'
    ? { kind: 'visitor' }
    : person;
}

/** The person this request's session cookie is, read once per request. */
export async function signedInPerson(): Promise<SignedInPerson> {
  return personOf(await thisRequestFacts());
}

/**
 * The leagues `person` belongs to and may see, by the names their pages show; none for
 * anyone not signed in. `person` is what signedInPerson read from this request's session.
 */
export async function leaguesOfPerson(
  person: SignedInPerson,
  ports: Pick<WebPorts, 'leaguesOfAccount'>,
  sites: LeagueSiteLookup,
): Promise<readonly MyLeague[]> {
  if (person.kind !== 'signed-in') return [];
  const { accountId } = person;
  const found = await myLeagues(accountId, () => ports.leaguesOfAccount(accountId));
  const named = await Promise.all(
    found.map(async (league) => ({
      ...league,
      name: (await sites(league.leagueId))?.name ?? league.name,
    })),
  );
  return named.sort(
    (a, b) => a.name.localeCompare(b.name, 'en') || a.leagueId.localeCompare(b.leagueId),
  );
}

/**
 * The leagues of the person signed in on this request (the front and account pages, and the
 * admin's "Your leagues", step 2.292), read once however many parts of the page ask.
 */
export const leaguesOfThisRequest = cache(async (): Promise<readonly MyLeague[]> => {
  return leaguesOfPerson(await signedInPerson(), await webPorts(), await leagueSites());
});

/**
 * One of the person's leagues with the sports of its programs (the account page, the
 * admin's "Your leagues"); null when they could not be read, shown as "Sport unknown".
 */
export type MyLeagueWithSports = MyLeague & { readonly sports: readonly string[] | null };

/** Where a line goes when one league's sports or the list could not be read. */
export type Warn = (message: string, fields: { readonly reason: string }) => void;

/** How many leagues' sports are read at once, each in its own transaction (review, M2). */
export const sportsReadsAtOnce = 4;

/**
 * `leagues`, each with its sports (step 2.292), read in that league's own transaction as
 * `person`'s account, at most sportsReadsAtOnce at a time, so an office with forty leagues
 * holds four connections, not forty. `leagues` is what leaguesOfPerson gave for the same
 * person: no league from anywhere else is ever asked about, and nothing is asked for anyone
 * not signed in. One league that cannot be read is "sport unknown" and a warning, never a
 * broken page.
 */
export async function withSports(
  person: SignedInPerson,
  leagues: readonly MyLeague[],
  ports: Pick<WebPorts, 'sportsOfLeague'>,
  warn: Warn,
): Promise<readonly MyLeagueWithSports[]> {
  if (person.kind !== 'signed-in') return [];
  const { accountId } = person;
  const found: (readonly string[] | null)[] = leagues.map(() => null);
  let next = 0;
  const reader = async (): Promise<void> => {
    while (next < leagues.length) {
      const at = next;
      next += 1;
      const league = leagues[at] as MyLeague;
      try {
        found[at] = await ports.sportsOfLeague(league.leagueId, accountId);
      } catch (error) {
        warn('the sports of one of a person’s leagues could not be read', {
          reason: error instanceof Error ? error.message : 'unknown',
        });
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(sportsReadsAtOnce, leagues.length) }, reader));
  return leagues.map((league, at) => ({ ...league, sports: found[at] ?? null }));
}

/**
 * The leagues the admin's "Your leagues" lists (review of step 2.292, M3): none for someone
 * with one league or none, who has nowhere to move to (and so no sports are read), and none
 * when the list cannot be read, with a warning: the admin page is drawn without it, never
 * broken by it.
 */
export async function leaguesOfMenu(
  person: SignedInPerson,
  read: () => Promise<readonly MyLeague[]>,
  ports: Pick<WebPorts, 'sportsOfLeague'>,
  warn: Warn,
): Promise<readonly MyLeagueWithSports[]> {
  let leagues: readonly MyLeague[];
  try {
    leagues = await read();
  } catch (error) {
    warn('the admin menu’s list of a person’s leagues could not be read', {
      reason: error instanceof Error ? error.message : 'unknown',
    });
    return [];
  }
  return leagues.length < 2 ? [] : withSports(person, leagues, ports, warn);
}

/** Warnings of these reads, to the app's own log. */
const warnToLog: Warn = (message, fields) =>
  createLogger({ sink: consoleSink, level: getConfig().LOG_LEVEL, base: { app: 'web' } }).warn(
    message,
    fields,
  );

/** The leagues of the person signed in on this request, with their sports (the account page). */
export async function leaguesWithSportsOfThisRequest(): Promise<readonly MyLeagueWithSports[]> {
  return withSports(
    await signedInPerson(),
    await leaguesOfThisRequest(),
    await webPorts(),
    warnToLog,
  );
}

/** The admin's "Your leagues" of the person signed in on this request (leaguesOfMenu). */
export async function menuLeaguesOfThisRequest(): Promise<readonly MyLeagueWithSports[]> {
  return leaguesOfMenu(await signedInPerson(), leaguesOfThisRequest, await webPorts(), warnToLog);
}
