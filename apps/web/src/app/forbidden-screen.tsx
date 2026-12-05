// "You do not have access", without the admin's stylesheet (step 2.217 part 2, T-988):
// `forbidden.tsx` draws it with that stylesheet, and the tracker's layout draws it here for
// a signed-in person the proxy answered 403 at the tracker, where the admin's frame is never
// drawn (a tracker address is no admin address), so the tracker carries no admin stylesheet.
import { cookies } from 'next/headers';
import {
  RefusalAfter,
  RefusalFresh,
  RefusalPage,
  refusalScreenOf,
  StandalonePage,
} from '../features/shell/index.ts';
import { isStaffAddress, StaffFrame } from '../features/staff/index.ts';
import type { LeagueView } from '../server/league-gate.ts';
import { keptPublicPageOf } from '../server/refusal-status.ts';
import { siteOfThisRequest } from '../server/league-site.ts';
import {
  leagueViewOfAddress,
  proxyAnswered403,
  requestPath,
  rolesHere,
  signedInEmail,
  staffViewOfAddress,
} from '../server/load-league-page.ts';

/** A read for this screen that cannot be made just now draws it as if there were nothing. */
async function orNull<T>(read: () => Promise<T | null>): Promise<T | null> {
  try {
    return await read();
  } catch {
    return null;
  }
}

/** The league's public name, for "Back to {league}", when it may be shown to this person. */
async function nameOf(view: LeagueView | null): Promise<string | null> {
  if (view === null) return null;
  const league = view.context.league;
  return (await siteOfThisRequest(league.id, league.slug)).name;
}

/**
 * "You do not have access" (U-6): the address shows where you asked to go; it never proves
 * you may. Status 403. What it says and where it leads are worked out for the person who
 * is looking, from the session and what the league's gate knows they hold here
 * (features/shell/refusal-screen.ts, step 2.157): a visitor is asked to sign in (most staff
 * pages send them to sign in before this, U-15); staff of this league read that their role
 * does not include the page, and go back to the admin; anyone else signed in reads that
 * this account does not help run the league, and goes back to its home. Everyone signed in
 * is told which account they are signed in as and can use another, which brings them back
 * here (step 2.127). Nobody signed in is offered "Sign in".
 *
 * A league that may not be shown to this person never reaches this screen: the gate
 * answers "not found" for it, exactly as for a league that does not exist (U-9), and
 * then this screen, which Next.js draws into every page, says nothing of any league.
 *
 * Staff at an admin address meet it inside the admin's own frame, in the league's
 * workspace, as "Page not found" inside the admin is (docs/build/DESIGN.md section 4,
 * lines 19 and 20): they are already inside that admin, so the frame tells them nothing
 * they may not know. Everyone else meets it on SR Leagues' own plain screen, with no
 * league frame (U-9); the mark (U-8) belongs to pages a league shows.
 *
 * Since step 2.176 part 2 (T-995) the copy Next.js draws into every page is a visitor's and
 * reads no session (RefusalAfter, features/shell/refusal-after.tsx): it asks for the whole
 * page when it comes into view, and only a whole page the proxy answered 403 (record 108,
 * never kept) is drawn here for the person who asked. The session is read once per request,
 * shared with the page (this-request.ts); if it cannot be read the screen is a visitor's. Next.js keeps this screen from the last whole
 * page it sent; when it comes into view after the browser moved on without one, nothing
 * is drawn until it has been drawn again for whoever is signed in now (RefusalFresh,
 * features/shell/refusal-fresh.tsx). Staff are told their own roles in this league.
 */
export async function ForbiddenScreen() {
  // Step 2.176 part 2 (T-995): the copy Next.js draws into every public league page names no
  // one and reads no session, so that page's HTML is the same for everyone ("my" is not one
  // of them: it reads the session, as the page's own request does, keptPublicPageOf). A whole page the
  // proxy answered 403 (record 108: never kept) is drawn for the person who asked, and so is
  // every other address (the admin's, "my", the tracker, the account's), which is never
  // kept: there a page refuses by its own rule too (only the owner may hand the league over,
  // say), which the proxy does not answer 403, and the person is still told who they are.
  const path = await requestPath();
  if (keptPublicPageOf(path) !== null && !(await proxyAnswered403())) {
    return (
      <RefusalAfter>
        <StandalonePage>
          <RefusalPage
            screen={refusalScreenOf({ email: null, view: null, leagueName: null, path })}
          />
        </StandalonePage>
      </RefusalAfter>
    );
  }
  await cookies();
  const email = await signedInEmail();
  const view = email === null ? null : await orNull(leagueViewOfAddress);
  const screen = refusalScreenOf({
    email,
    view,
    leagueName: await orNull(() => nameOf(view)),
    path,
    roles: email === null ? [] : ((await orNull(rolesHere)) ?? []),
  });
  const staff =
    screen.kind === 'staff' && view !== null && isStaffAddress(view.context.league, path)
      ? await orNull(staffViewOfAddress)
      : null;
  // RefusalFresh is outermost in both, so a copy kept from an earlier load (the admin's
  // frame of the person signed in before, say) is never drawn while the fresh one comes.
  if (staff !== null) {
    return (
      <RefusalFresh>
        <StaffFrame view={staff}>
          <RefusalPage screen={screen} />
        </StaffFrame>
      </RefusalFresh>
    );
  }
  return (
    <RefusalFresh>
      <StandalonePage>
        <RefusalPage screen={screen} />
      </StandalonePage>
    </RefusalFresh>
  );
}
