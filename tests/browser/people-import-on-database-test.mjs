// Step 2.75 fix 2 (review M5): people-import-test's steps on the made-up DATABASE, in a real
// browser: the template, 200 people on 20 new teams previewed and added, the duplicates
// chosen per row, the refusals that keep the choices, undo, and scripts off, with the
// app's database ports (database-fixture-import.ts) and its own read of each upload
// (made-up-import-read.ts). Nothing leaves this computer; every league and person is made
// up. Builds the app first unless given --no-build.
process.argv.push('--on-database');
await import('./people-import-test.mjs');
// The imported test exits by itself on a failure; reaching here, it passed.
process.exitCode = process.exitCode ?? 0;
