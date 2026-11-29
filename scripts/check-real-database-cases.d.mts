// The shape of check-real-database-cases.mjs, for the TypeScript test that runs it on the
// throw-away PostgreSQL (tests/real-postgres/check-real-database.test.ts, step 2.208).

/** One login: its address and the authority's certificate. */
export type CheckLogin = { readonly url: string; readonly ca?: string; readonly ssl?: string };

export type CheckTarget = {
  readonly kind: 'local' | 'hosted';
  readonly place: string;
  /** The tables' owner: on this computer only; never on a hosted database (T-643). */
  readonly owner?: CheckLogin;
  readonly app: CheckLogin;
};

/**
 * A case's result; `seen` is what it saw, as JSON, or the error's code. `gap`: the step
 * that closes a known gap of this case (T-642); `knownGap`: it saw exactly today's answer;
 * `gapClosed`: it passed while on the list; `notRun`: not run on a hosted database.
 */
export type CaseResult = {
  readonly name: string;
  readonly pass: boolean;
  readonly seen: string;
  readonly gap?: string;
  readonly knownGap?: true;
  readonly gapClosed?: true;
  readonly notRun?: true;
};

/** A case's marks (T-643). `commits`: it commits rows or reads the committed world. */
export type CaseMarks = {
  readonly name: string;
  readonly hostedSafe: boolean;
  readonly usesOwner: boolean;
  readonly commits: boolean;
};
export function caseMarks(tables: readonly string[]): CaseMarks[];

/** Every public table app_user may read that is fenced by league. */
export function leagueTables(app: CheckLogin): Promise<string[]>;

/** Runs every case; one result per case, in order. `onNote`: what an earlier run left, removed first. */
export function runCases(run: {
  readonly target: CheckTarget;
  readonly plant?: { readonly leakingPool?: boolean };
  readonly word?: string;
  readonly onResult?: (result: CaseResult) => void;
  readonly onNote?: (line: string) => void;
}): Promise<CaseResult[]>;

/** On SIGINT or SIGTERM: stop, remove what carries the run's marker, say so, exit 130 or 143. */
export function removeOnStop(stop: {
  readonly target: CheckTarget;
  readonly word: string;
  readonly say?: (line: string) => void;
}): void;

/** The fixed prefix every committed made-up row carries (T-644). */
export declare const leftoverPrefix: string;
