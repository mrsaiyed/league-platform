// The framework's dev-mode badge (Next.js `devIndicators`, the round "N" in a corner) on
// the practice start (step 2.273): a site started with LOCAL_SOURCE_EXPORT is the founder's
// look at a transferred league, and the badge sat on every picture they took of it, so
// there it is hidden. Every other start keeps the framework's own setting. Only a
// development start ever draws the badge: a build (`next build`, `npm start`) never does,
// whatever this says.

/** The `devIndicators` setting for a start (isPracticeStart, config.ts): false hides the badge. */
export function devIndicatorsFor(practiceStart: boolean): { readonly devIndicators?: false } {
  return practiceStart ? { devIndicators: false } : {};
}
