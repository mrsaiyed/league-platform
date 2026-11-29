// The two-league seed with a row in every league table (T-65), as an entry of its own (T-644):
// the isolation harness opens it on PGlite, and npm run check:real-database (step 2.208) on the
// throw-away PostgreSQL, importing this file by path. It is deliberately NOT in the package's
// index.ts, so neither app can import it.
export {
  person as seedAccountWithProfile,
  profile as seedProfile,
  seededLeague as seedEveryTableLeague,
} from '../seed/two-leagues-seed.ts';
