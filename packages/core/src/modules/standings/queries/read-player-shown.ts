// Whether a player's public page can be there at all, whoever looks (step 2.217 part 3,
// T-992): readPlayerPage refuses a page for everyone when the league shows no player pages
// or the person is not in the league or was taken off public pages (R-17). This asks exactly
// that, by one small read of the person, without the seasons, lines and teams the page reads:
// the proxy asks it before every whole player page, as a visitor. What the page refuses only
// to some (a team's statistics shown to its members alone) is not asked: this then says
// "shown" and the page refuses as before (no status from the proxy), never a 404 for a page
// someone may see.
import type { PlayerPagesState } from '../../leagues/index.ts';
import type { PlayerPageStore } from '../read-ports.ts';
import { playerPageShown } from './read-player-page.ts';

export async function readPlayerShown(
  store: Pick<PlayerPageStore, 'people'>,
  input: { readonly personId: string; readonly pages: PlayerPagesState },
): Promise<boolean> {
  if (!playerPageShown(input.pages, { hiddenBecause: null })) return false;
  const person = (await store.people([input.personId])).find((p) => p.id === input.personId);
  return person !== undefined && person.visibility !== 'removed';
}
