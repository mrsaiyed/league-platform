'use client';
import { useAccountMenu } from './use-account-menu.ts';

/**
 * The refusal screen's "You are signed in as …" (step 2.176): read after the page from the
 * league's account-menu read, so the screen Next.js draws into every page names no one.
 * Nothing until it answers, and nothing for a visitor.
 */
export function SignedInLine({ address }: { readonly address: string }) {
  const menu = useAccountMenu(address);
  return menu === null ? null : <p data-signed-in-line="">{menu.who}</p>;
}
