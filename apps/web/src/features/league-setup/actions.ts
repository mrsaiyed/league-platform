'use server';
// The set-up's one server action (step 2.269, S-227). Plain form posts, so every screen
// works with no script in the page. The saves are run-setup-step.ts's; this only finds the
// league and the person from the session, never from the form, and goes where they say.
import { leagueUrl } from '@srleagues/core';
import { redirect } from 'next/navigation';
import { commandContextOf } from '../../server/context.ts';
import { webPorts } from '../../server/container.ts';
import { loadLeaguePage } from '../../server/load-league-page.ts';
import { typedOf } from '../list-forms/index.ts';
import { runSetupStep } from './run-setup-step.ts';

/** Saves one screen's answers, or skips it, and goes on to the next screen or the end. */
export async function setupAction(form: FormData): Promise<void> {
  const fields = typedOf(form);
  const view = await loadLeaguePage(fields['league'] ?? '', 'admin', 'settings');
  const context = commandContextOf(view.context);
  const deps = (await webPorts()).adminSettings.seasons;
  const league = view.context.league;
  const go = await runSetupStep(fields, context, deps);
  if (go.home) return redirect(leagueUrl(league, 'admin'));
  return redirect(
    leagueUrl(league, 'admin-area', {
      area: 'settings',
      subpath: ['setup'],
      query: { step: go.step, ...go.query },
    }),
  );
}
