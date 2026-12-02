// The account page's own forms: change the password, change the email, delete the
// account (T-697). Only the account page imports this module, so the sign-in screens'
// shared chunk does not carry them. The forms post to the server actions in
// server/sign-in/.
export { ChangePasswordForm, type ChangePasswordWords } from './change-password-form.tsx';
export { changePasswordStart, type ChangePasswordFormState } from './change-password-state.ts';
export { ChangeEmailForm, type ChangeEmailWords } from './change-email-form.tsx';
export { changeEmailStart, type ChangeEmailFormState } from './change-email-state.ts';
export { DeleteAccountForm, type DeleteAccountWords } from './delete-account-form.tsx';
export { deleteAccountStart, type DeleteAccountFormState } from './delete-account-state.ts';
// "Start a league" (step 2.289): a server-drawn form, posting to server/start-league-action.ts.
export { StartLeagueForm, type StartLeagueWords } from './start-league-form.tsx';
