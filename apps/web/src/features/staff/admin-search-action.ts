'use server';
// The admin home's search box, sent (step 2.129, T-870). Posted, so what was typed (an
// email included) never rides in an address or a server's log of addresses: the words
// are left as this person's one-time notice and the browser is sent back to the home,
// its season kept, where the box takes them, shows them and searches. Works with scripts
// off (post, redirect, get); a reload shows the empty box again.
import { leagueUrl } from '@srleagues/core';
import { commandContextOf } from '../../server/context.ts';
import { loadLeaguePage } from '../../server/load-league-page.ts';
import { answerSavedAt } from '../list-forms/answer.ts';
import { typedOf } from '../list-forms/form-state.ts';
import { searchMaxLength } from './admin-search-words.ts';

export async function adminSearchAction(form: FormData): Promise<void> {
  const fields = typedOf(form);
  const view = await loadLeaguePage(fields['league'] ?? '', 'admin');
  const season = (fields['season'] ?? '').trim();
  const admin = leagueUrl(view.context.league, 'admin');
  // An admin page's season rides as `?season=`, as the season picker sends it.
  const home = season === '' ? admin : `${admin}?${new URLSearchParams({ season }).toString()}`;
  const words = (fields['q'] ?? '').trim().slice(0, searchMaxLength);
  await answerSavedAt(
    commandContextOf(view.context),
    { screen: 'search', thing: '', said: 'searched', name: words },
    home,
  );
}
