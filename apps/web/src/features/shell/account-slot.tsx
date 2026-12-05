'use client';
// The account button of a league page, filled in after the page (step 2.176; T5 §4, T-95,
// T-989). The page is drawn the same for everyone, with the visitor's "Sign in or create an
// account" link; this asks the league's account-menu read once the page has arrived, and
// for a person signed in on this device draws their account button in the link's place. With
// scripts off the link stays: it leads to sign-in, and `/account` shows who is signed in.
//
// The header draws two slots (the phone menu's panel and the first row) and both share one
// read (use-account-menu.ts).
import type { ReactNode } from 'react';
import type { WaitingQuestion } from '../tracker/tracker-sign-out.ts';
import type { ReadAccountMenu, ShownAccountMenu } from './account-menu-reply.ts';
import {
  AccountButtonView,
  AccountEntriesView,
  type AccountWords,
} from './account-button-view.tsx';
import { useAccountMenu } from './use-account-menu.ts';

/**
 * One place of the account button in a league's header: `row` the first row's button,
 * `panel` the phone menu's entries. The visitor's sign-in link until the read says
 * someone is signed in here.
 */
export function AccountSlot({
  address,
  place,
  signInLink,
  words,
  waitingQuestion,
  read,
}: {
  readonly address: string;
  readonly place: 'row' | 'panel';
  /** The visitor's link, drawn by the server: the same for everyone. */
  readonly signInLink: ReactNode;
  readonly words: AccountWords;
  readonly waitingQuestion: WaitingQuestion;
  readonly read?: ReadAccountMenu;
}) {
  const menu = useAccountMenu(address, read);
  return (
    <AccountPlace
      menu={menu}
      place={place}
      signInLink={signInLink}
      words={words}
      waitingQuestion={waitingQuestion}
    />
  );
}

/** One place of the account button for `menu`: the sign-in link while it is null. */
export function AccountPlace({
  menu,
  place,
  signInLink,
  words,
  waitingQuestion,
}: {
  readonly menu: ShownAccountMenu | null;
  readonly place: 'row' | 'panel';
  readonly signInLink: ReactNode;
  readonly words: AccountWords;
  readonly waitingQuestion: WaitingQuestion;
}) {
  if (menu === null) return signInLink;
  return place === 'row' ? (
    <AccountButtonView menu={menu} words={words} waitingQuestion={waitingQuestion} />
  ) : (
    <div className="site-menu-account">
      <AccountEntriesView menu={menu} words={words} waitingQuestion={waitingQuestion} />
    </div>
  );
}
