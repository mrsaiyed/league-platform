// The two-league harness's cases for a season's playoff bracket (step 2.304, T-943): its
// four queries and its two commands, run in one league against the other's season, team
// and game. The target's season has a slot of its own (the two-league seed), so its own
// league finds rows there and another league must find and change none. Imported by
// isolation-cases.test-helper.ts.
import { getBracket, setBracket, type PlacedSlot } from '@srleagues/core';
import {
  listBracketGames,
  listBracketSeeds,
  listBracketSlots,
  replaceBracketSlots,
} from '../queries/index.ts';
import { harnessTx, registerCommandCase } from './command-cases.test-helper.ts';
import { registerIsolationCase } from './isolation-registry.test-helper.ts';

type Target = { readonly teamId: string; readonly gameId: string };

const layout = (target: Target): PlacedSlot[] => [
  {
    round: 1,
    position: 1,
    home: { kind: 'team', teamId: target.teamId },
    away: { kind: 'seed', seed: 1 },
    gameId: target.gameId,
  },
  {
    round: 2,
    position: 1,
    home: { kind: 'winner', round: 1, position: 1 },
    away: { kind: 'open' },
    gameId: null,
  },
];

registerIsolationCase({
  subject: replaceBracketSlots,
  name: "lay out the target season's bracket with its team and game, and read it back",
  run: async (scope, target) => {
    await replaceBracketSlots(scope, target.seasonId, layout(target));
    return listBracketSlots(scope, target.seasonId);
  },
});

registerIsolationCase({
  subject: replaceBracketSlots,
  name: "take the target season's bracket away (its seeded slot must stay for another league)",
  run: (scope, target) => replaceBracketSlots(scope, target.seasonId, []),
});

registerIsolationCase({
  subject: listBracketSlots,
  name: "read the target season's bracket (its seeded slot)",
  run: (scope, target) => listBracketSlots(scope, target.seasonId),
});

registerIsolationCase({
  subject: listBracketGames,
  name: "read the target's game as a bracket reads it",
  run: (scope, target) => listBracketGames(scope, target.seasonId, [target.gameId]),
});

registerIsolationCase({
  subject: listBracketSeeds,
  name: "read the target season's teams in seed order",
  run: (scope, target) => listBracketSeeds(scope, target.seasonId),
});

registerCommandCase(setBracket, harnessTx, {
  name: "lay out the target season's bracket with its team and game",
  input: (target) => ({ seasonId: target.seasonId, slots: layout(target) }),
});

registerCommandCase(getBracket, harnessTx, {
  name: "read the target season's bracket",
  input: (target) => ({ seasonId: target.seasonId }),
});
