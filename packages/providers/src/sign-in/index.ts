// Sign-in (T-6, T-14, T4 §3, records 013 and 018): the interface, the numbers and the
// return-address check every adapter shares, the Supabase adapter with the store it
// needs, and the local stand-in for development and tests only.
export type * from './sign-in-service.ts';
export { isAllowedReturnAddress, type ReturnAddressRules } from './return-address.ts';
export { signInDefaults, type SignInSettings } from './sign-in-settings.ts';
export { createSupabaseSignIn, type SupabaseSignInOptions } from './supabase/supabase-sign-in.ts';
export { SupabaseAuthUnexpected, type FetchLike } from './supabase/gotrue-client.ts';
// The adapter's address check and its time-out error, for the sign-in service check
// (scripts/check-sign-in-service.mjs, step 2.206). The client itself, which can remove a
// user, is not here: that script takes it from for-operations.ts, which no app can reach.
export { checkProjectUrl, SupabaseAuthTimedOut } from './supabase/gotrue-client.ts';
export { googleSignInOrigin, signInFormOrigins } from './supabase/sign-in-form-origins.ts';
export {
  createSupabaseEmailConfirmation,
  emailConfirmationOf,
  type SupabaseEmailConfirmationOptions,
} from './supabase/email-confirmation.ts';
export type * from './supabase/sign-in-store.ts';
// Tests only: a fake of Supabase Auth served on this computer (step 2.93's last part).
export {
  serveFakeSupabaseAuth,
  type FakeSupabaseAuthServer,
  type FakeSupabaseAuthServerOptions,
} from './supabase/serve-fake-supabase-auth.ts';
export {
  createMemorySignInStore,
  type MemorySignInStoreOptions,
} from './supabase/memory-sign-in-store.ts';
export {
  createLocalSignInStandIn,
  localSignInDefaults,
  type LocalSignInOptions,
  type LocalSignInSettings,
  type LocalSignInStandIn,
} from './local/local-sign-in.ts';
export { createSignInCodeCapture, type SignInCodeCapture } from './local/code-capture.ts';
export type { AttemptLimits } from './sign-in-settings.ts';
export type { PasswordHash, PasswordHasher } from './local/password-hash.ts';
export {
  createSupabaseUserRemover,
  type SignInUserRemover,
  type UserRemovalAnswer,
} from './supabase/supabase-user-remover.ts';
