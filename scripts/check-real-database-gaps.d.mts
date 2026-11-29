// The shape of check-real-database-gaps.mjs (T-642), for the TypeScript test.

/** A known gap: the case, the step that closes it, and the exact answer it gives today. */
export type KnownGap = { readonly name: string; readonly step: string; readonly seen: string };
export declare const knownGaps: readonly KnownGap[];
export function gapOf(name: string): KnownGap | undefined;
