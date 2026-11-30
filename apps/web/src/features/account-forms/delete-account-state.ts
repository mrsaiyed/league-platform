// What the "Delete my account" form shows after an answer (delete-account-form.tsx, step
// 2.133 part 2). It never holds a password: a refusal draws the box empty again. `stage`
// is 'start' until the person asked, then 'confirm' when nothing refuses it; `owned` the
// leagues that refuse it (O-11), `endsRestore` the deleted ones whose 30 days it ends
// (S-150), by the names their pages show. `round` changes with every answer.
export type DeleteAccountLeague = { readonly leagueId: string; readonly name: string };

export type DeleteAccountFormState = {
  readonly stage: 'start' | 'confirm';
  readonly owned: readonly DeleteAccountLeague[];
  readonly endsRestore: readonly DeleteAccountLeague[];
  readonly problem: 'wrongPassword' | 'tooManyAttempts' | 'changedAtOnce' | null;
  /** Minutes to wait, for `tooManyAttempts`. */
  readonly waitMinutes: number;
  readonly round: number;
};

export const deleteAccountStart: DeleteAccountFormState = {
  stage: 'start',
  owned: [],
  endsRestore: [],
  problem: null,
  waitMinutes: 0,
  round: 0,
};
