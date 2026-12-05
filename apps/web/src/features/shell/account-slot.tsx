'use client';
// The account button of a league page, filled in after the page (step 2.176; T5 §4, T-95,
// T-989). The page is drawn the same for everyone, with the visitor's "Sign in or create an
// account" link; this asks the league's account-menu read once the page has arrived, and
// for a person signed in on this device draws their account button in the link's place. With
// scripts off the link stays: it leads to sign-in, and `/account` shows who is signed in.
//
// The header draws two slots (the phone menu's panel and the first row) and both share one
// read. It is asked again, as whoever is signed in by then, each time the page is shown
// again: when its tab comes back into view and when the browser brings the page back from
// its memory after Back or Forward. Before the browser keeps a page it is leaving, the menu
// is taken off, so no page kept in that memory holds the person's address or initial.
import { useEffect, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { SignOutForm, SignOutLink } from '../tracker/sign-out-form.tsx';
import type { WaitingQuestion } from '../tracker/tracker-sign-out.ts';
import {
  browserReadAccountMenu,
  type ReadAccountMenu,
  type ShownAccountMenu,
} from './account-menu-address.ts';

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

/** The newest answer for each address, shared by every slot of the page. */
type Shared = {
  asked: number;
  pending: boolean;
  menu: ShownAccountMenu | null;
  listeners: Set<() => void>;
};
const shared = new Map<string, Shared>();

function sharedOf(address: string): Shared {
  const found = shared.get(address);
  if (found !== undefined) return found;
  const made: Shared = { asked: 0, pending: false, menu: null, listeners: new Set() };
  shared.set(address, made);
  return made;
}

/**
 * The menu of the person signed in on this device now, or null (a visitor, a read not
 * answered yet, a read that failed). Every slot with the same address shares one read.
 */
export function useAccountMenu(
  address: string,
  read: ReadAccountMenu = browserReadAccountMenu,
): ShownAccountMenu | null {
  const [menu, setMenu] = useState<ShownAccountMenu | null>(null);
  useEffect(() => {
    const state = sharedOf(address);
    const update = () => setMenu(state.menu);
    // Every slot listens for the page being shown again; the first to hear asks, and the
    // others are given its answer.
    const ask = () => {
      if (state.pending) return;
      state.pending = true;
      const mine = ++state.asked;
      void read(address)
        .catch(() => null)
        .then((reply) => {
          // Only the newest answer counts.
          if (mine !== state.asked) return;
          state.pending = false;
          state.menu = reply;
          for (const listener of state.listeners) listener();
        });
    };
    const leaving = () => {
      // Taken off before the browser keeps the page, so it is not kept with it.
      state.asked += 1;
      state.pending = false;
      state.menu = null;
      flushSync(() => setMenu(null));
    };
    const shown = (event: PageTransitionEvent) => {
      if (event.persisted) ask();
    };
    const seen = () => {
      if (document.visibilityState === 'visible') ask();
    };
    state.listeners.add(update);
    // The first slot asks; another is given the same answer (or waits for it).
    if (state.listeners.size === 1) ask();
    update();
    window.addEventListener('pagehide', leaving);
    window.addEventListener('pageshow', shown);
    document.addEventListener('visibilitychange', seen);
    return () => {
      state.listeners.delete(update);
      if (state.listeners.size === 0) shared.delete(address);
      window.removeEventListener('pagehide', leaving);
      window.removeEventListener('pageshow', shown);
      document.removeEventListener('visibilitychange', seen);
    };
  }, [address, read]);
  return menu;
}

/**
 * One place of the account button in a league's header: `row` the first row's button,
 * `panel` the phone menu's entries. The visitor's sign-in link until the read says
 * someone is signed in here.
 */
export function AccountSlot({
  address,
  place,
  signIn,
  words,
  waitingQuestion,
  read,
}: {
  readonly address: string;
  readonly place: 'row' | 'panel';
  /** The visitor's link, drawn by the server: the same for everyone. */
  readonly signIn: ReactNode;
  readonly words: AccountWords;
  readonly waitingQuestion: WaitingQuestion;
  readonly read?: ReadAccountMenu;
}) {
  const menu = useAccountMenu(address, read);
  return (
    <AccountPlace
      menu={menu}
      place={place}
      signIn={signIn}
      words={words}
      waitingQuestion={waitingQuestion}
    />
  );
}

/** One place of the account button for `menu`: the sign-in link while it is null. */
export function AccountPlace({
  menu,
  place,
  signIn,
  words,
  waitingQuestion,
}: {
  readonly menu: ShownAccountMenu | null;
  readonly place: 'row' | 'panel';
  readonly signIn: ReactNode;
  readonly words: AccountWords;
  readonly waitingQuestion: WaitingQuestion;
}) {
  if (menu === null) return signIn;
  return place === 'row' ? (
    <AccountButtonView menu={menu} words={words} waitingQuestion={waitingQuestion} />
  ) : (
    <div className="site-menu-account">
      <AccountEntriesView menu={menu} words={words} waitingQuestion={waitingQuestion} />
    </div>
  );
}

/**
 * The refusal screen's "You are signed in as …" (step 2.176): read after the page from the
 * league's account-menu read, so the screen Next.js draws into every page names no one.
 * Nothing until it answers, and nothing for a visitor.
 */
export function SignedInLine({ address }: { readonly address: string }) {
  const menu = useAccountMenu(address);
  return menu === null ? null : <p data-signed-in-line="">{menu.who}</p>;
}
