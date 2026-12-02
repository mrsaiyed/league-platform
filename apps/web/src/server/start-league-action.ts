'use server';
// "Start a league" on the account page (step 2.289, T-923, S-284): a plain form post, so it
// works with no script in the page. With START_A_LEAGUE off it answers as an unknown address
// (nothing about it can be reached); signed out, it sends the person to sign in. Started, the
// owner lands on the new league's set-up (step 2.269); refused, back on the account page with
// what was typed and why, and nothing made.
import { leagueUrl, platformUrl } from '@srleagues/core';
import { notFound, redirect } from 'next/navigation';
import { getConfig } from './config.ts';
import { webPorts } from './container.ts';
import { screenUrl } from './sign-in/problems.ts';
import { signedInPerson } from './signed-in-leagues.ts';
import { startLeagueFor } from './start-league.ts';

export async function startLeagueAction(form: FormData): Promise<void> {
  const config = getConfig();
  if (config.START_A_LEAGUE !== 'on') notFound();
  const person = await signedInPerson();
  if (person.kind !== 'signed-in') {
    return redirect(screenUrl('signin', { next: platformUrl('account') }));
  }
  const field = (name: string) => {
    const value = form.get(name);
    return typeof value === 'string' ? value.slice(0, 200) : '';
  };
  const fields = {
    name: field('name'),
    shortName: field('shortName'),
    timeZone: field('timeZone'),
  };
  const ports = await webPorts();
  const answer = await startLeagueFor(person.accountId, fields, {
    commands: ports.adminSettings.seasons,
    perDay: config.START_A_LEAGUE_PER_DAY,
    now: () => Date.now(),
    newRequestId: ports.newRequestId,
  });
  if (answer.kind === 'started') {
    // The explicit empty fragment: a redirect with none keeps the account page's own
    // (#start-league, after a refusal), which the set-up has no use for.
    const setup = leagueUrl({ slug: answer.slug }, 'admin-area', {
      area: 'settings',
      subpath: ['setup'],
    });
    return redirect(`${setup}#`);
  }
  const query = new URLSearchParams({
    startProblem: answer.codes.join(','),
    startName: fields.name,
    startShortName: fields.shortName,
    startTimeZone: fields.timeZone,
  });
  return redirect(`${platformUrl('account')}?${query.toString()}#start-league`);
}
