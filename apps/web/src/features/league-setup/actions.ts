'use server';
// The set-up's one server action (step 2.269, S-227). Plain form posts, so every screen
// works with no script in the page. The saves are run-setup-step.ts's; this only finds the
// league and the person from the session, never from the form, and goes where they say.
import { leagueUrl } from '@srleagues/core';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { commandContextOf } from '../../server/context.ts';
import { webPorts } from '../../server/container.ts';
import { loadLeaguePage } from '../../server/load-league-page.ts';
import { secureCookies } from '../../server/sign-in/next-visit.ts';
import { typedOf } from '../list-forms/index.ts';
import { runSetupStep } from './run-setup-step.ts';
import { answersWho, whoAnsweredCookie, whoAnsweredOptions } from './who-answered.ts';

/** Saves one screen's answers, or skips it, and goes on to the next screen or the end. */
export async function setupAction(form: FormData): Promise<void> {
  const fields = typedOf(form);
  const view = await loadLeaguePage(fields['league'] ?? '', 'admin', 'settings');
  const context = commandContextOf(view.context);
  const deps = (await webPorts()).adminSettings.seasons;
  const league = view.context.league;
  const go = await runSetupStep(fields, context, deps);
  const path = leagueUrl(league, 'admin-area', { area: 'settings', subpath: ['setup'] });
  // Who plays answered here: the kind no longer preselects it in this set-up (S-255, T-873).
  if (answersWho(fields, go)) {
    (await cookies()).set(whoAnsweredCookie, 'yes', whoAnsweredOptions(path, secureCookies()));
  }
  if (go.home) {
    // The set-up ended, finished or skipped whole: its mark goes with it (fix 1, L1).
    (await cookies()).delete({ name: whoAnsweredCookie, path });
    return redirect(leagueUrl(league, 'admin'));
  }
  return redirect(
    leagueUrl(league, 'admin-area', {
      area: 'settings',
      subpath: ['setup'],
      query: { step: go.step, ...go.query },
    }),
  );
}
