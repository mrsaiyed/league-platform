// The known gaps of `npm run check:real-database` (T-642): faults a later step closes, one
// list read by the script and by tests/real-postgres/check-real-database.test.ts. A case
// on this list prints `GAP <name>: closed by step N` only when it sees exactly `seen`, the
// answer it gives today; any other answer (another error code, a timeout, another result)
// is FAIL, and a pass is FAIL too ("gap closed: take it off the list"). The step that
// closes a gap changes the case to the command's new statements and takes its row out.
export const knownGaps = [
  // D-L8: both sessions commit and something live names a thing in the bin.
  ...[
    'person-removed-while-added-to-a-roster-never-both',
    'division-removed-while-a-team-is-made-in-it-never-both',
    'court-removed-while-a-game-is-added-on-it-never-both',
    'team-removed-while-a-draft-game-is-added-with-it-never-both',
  ].map((name) => ({
    name,
    step: '2.230',
    seen: '{"bothCommitted":true,"liveNamesBinned":true}',
  })),
  // D-L1: the tables' owner's TRUNCATE empties the activity log.
  {
    name: 'activity-log-cannot-be-emptied-by-the-tables-owner',
    step: '2.231',
    seen: '{"rowsKept":false,"someRowsBefore":true,"truncate":"allowed"}',
  },
];

/** The gap of a case, or undefined. */
export const gapOf = (name) => knownGaps.find((gap) => gap.name === name);
