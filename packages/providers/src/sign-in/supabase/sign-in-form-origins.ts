// Where a browser's form post is sent on to when someone presses "Continue with Google"
// (step 2.235, T-983). Our own address answers the post with a redirect to Supabase's
// authorize address, which redirects on to Google's sign-in. A browser checks a page's
// `form-action` on every one of those redirects, so the page's policy must name both
// origins, and nothing else. The vendor's addresses live here, beside the adapter that
// sends the browser there (gotrue-client.ts, authorizeAddress).

/** Google's sign-in, where Supabase sends the browser for "Continue with Google". */
export const googleSignInOrigin = 'https://accounts.google.com';

/** The origins a sign-in form's post passes through on the way to Google. */
export function signInFormOrigins(projectUrl: string): readonly string[] {
  return [new URL(projectUrl).origin, googleSignInOrigin];
}
