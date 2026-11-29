// The shape of check-real-database-committed-cases.mjs, for the TypeScript test that runs
// it on the throw-away PostgreSQL (tests/real-postgres/check-real-database.test.ts).

/** A case that commits made-up rows: its name, and the step that closes its known gap. */
export declare const committedCases: readonly { readonly name: string; readonly gap?: string }[];
