// The shape of check-real-database-cases.mjs, for the TypeScript test that runs it on the
// throw-away PostgreSQL (tests/real-postgres/check-real-database.test.ts, step 2.208).

/** One login: its address and the authority's certificate. */
export type CheckLogin = { readonly url: string; readonly ca?: string; readonly ssl?: string };

export type CheckTarget = {
  readonly kind: 'local' | 'hosted';
  readonly place: string;
  readonly owner: CheckLogin;
  readonly app: CheckLogin;
};

/**
 * A case's result; `seen` is what it saw, as JSON, or the error's code. `gap`: the step
 * that closes a known fault this case fails on; `notRun`: not run on a hosted database.
 */
export type CaseResult = {
  readonly name: string;
  readonly pass: boolean;
  readonly seen: string;
  readonly gap?: string;
  readonly notRun?: true;
};

/** Every public table app_user may read that is fenced by league. */
export function leagueTables(app: CheckLogin): Promise<string[]>;

/** Runs every case; one result per case, in order. */
export function runCases(run: {
  readonly target: CheckTarget;
  readonly plant?: { readonly leakingPool?: boolean };
  readonly word?: string;
}): Promise<CaseResult[]>;
