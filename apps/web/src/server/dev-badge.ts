// The framework's dev-mode badge (Next.js `devIndicators`, the round "N" in a corner).
// Step 2.273 hid it on the practice start that brings a source export; the founder then met
// it on the practice site's set-up, covering "Skip the set-up" at phone width (step 2.277,
// T-874). So it is hidden on every start: the practice site in every form (`npm run
// dev:web`, with or without a source export), and a build never draws one anyway. The
// framework's error overlay is a separate thing and still shows a failing page's error.

/** The `devIndicators` setting for every start: false hides the badge. */
export const devBadge = { devIndicators: false } as const;
