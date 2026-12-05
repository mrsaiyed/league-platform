// The account button's markup (U-8), drawn two ways: by the server into the pages that are
// the person's own (the scoring screen's frame, the admin's: site-header.tsx's
// AccountButton), and in the browser after a league page by account-slot.tsx (step 2.176).
// No 'use client' here: a server page that draws it sends no code of its own for it, so the
// screens every page carries (the admin's refusal frame among them) do not bring the
// account slot's code to every browser (the public-page size budget, T-161).
import type { ReactNode } from 'react';
import { SignOutForm, SignOutLink } from '../tracker/sign-out-form.tsx';
import type { WaitingQuestion } from '../tracker/tracker-sign-out.ts';
import type { ShownAccountMenu } from './account-menu-reply.ts';

/** The account button's words, the same for everyone (site-header.tsx words them). */
export type AccountWords = {
  readonly menu: string;
  readonly myTeam: string;
  readonly myTeams: string;
  readonly admin: string;
  readonly myGames: string;
  readonly account: string;
  readonly signOut: string;
  /** The server's sign-out action (server/sign-in/actions.ts), handed down by the server. */
  readonly signOutAction: (form: FormData) => Promise<void>;
};

/** "My team" in the account menu (step 2.168), for someone with a team of the season. */
export function MyTeamItem({
  entry,
  words,
}: {
  readonly entry: ShownAccountMenu['myTeam'];
  readonly words: AccountWords;
}) {
  if (entry === null) return null;
  return (
    <li>
      <a href={entry.href}>{entry.several ? words.myTeams : words.myTeam}</a>
    </li>
  );
}

/**
 * What the account button holds for a signed-in person (U-8): who they are signed in as,
 * then their team (step 2.168), the admin, their games, their account, and signing out.
 * Signing out also clears the games the tracker kept on this device (T-115). On the scoring
 * page it leaves the open game first, and with scripts off is a link to the account page.
 */
export function AccountEntriesView({
  menu,
  words,
  waitingQuestion,
  myTeam,
}: {
  readonly menu: ShownAccountMenu;
  readonly words: AccountWords;
  readonly waitingQuestion: WaitingQuestion;
  readonly myTeam?: ReactNode;
}) {
  return (
    <>
      <p className="site-account-who">{menu.who}</p>
      <ul>
        {myTeam ?? <MyTeamItem entry={menu.myTeam} words={words} />}
        {menu.adminHref === null ? null : (
          <li>
            <a href={menu.adminHref}>{words.admin}</a>
          </li>
        )}
        {menu.gamesHref === null ? null : (
          <li>
            <a href={menu.gamesHref}>{words.myGames}</a>
          </li>
        )}
        <li>
          <a href={menu.accountHref}>{words.account}</a>
        </li>
      </ul>
      {menu.onScoringPage ? (
        <SignOutLink
          action={words.signOutAction}
          waitingQuestion={waitingQuestion}
          fields={menu.signOutFields}
          href={menu.accountHref}
          className="site-account-sign-out"
        >
          {words.signOut}
        </SignOutLink>
      ) : (
        <SignOutForm
          action={words.signOutAction}
          waitingQuestion={waitingQuestion}
          accountId={menu.accountId}
        >
          {Object.entries(menu.signOutFields).map(([name, value]) => (
            <input key={name} type="hidden" name={name} value={value} />
          ))}
          <button className="site-account-sign-out" type="submit">
            {words.signOut}
          </button>
        </SignOutForm>
      )}
    </>
  );
}

/**
 * The account button of a signed-in person: their initial, opening a small panel of their
 * account's entries. A plain disclosure.
 */
export function AccountButtonView({
  menu,
  words,
  waitingQuestion,
  myTeam,
}: {
  readonly menu: ShownAccountMenu;
  readonly words: AccountWords;
  readonly waitingQuestion: WaitingQuestion;
  readonly myTeam?: ReactNode;
}) {
  return (
    <details className="site-account" data-account="">
      <summary>
        <span className="site-account-initial" aria-hidden="true">
          {menu.initial}
        </span>
        <span className="ui-visually-hidden">{words.menu}</span>
      </summary>
      <nav className="site-account-panel" aria-label={words.menu}>
        <AccountEntriesView
          menu={menu}
          words={words}
          waitingQuestion={waitingQuestion}
          myTeam={myTeam}
        />
      </nav>
    </details>
  );
}
