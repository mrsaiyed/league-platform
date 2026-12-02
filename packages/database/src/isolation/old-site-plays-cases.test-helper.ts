// The two-league harness's cases for the old site's play-by-play (step 2.284, T-936): its
// four queries, its store and its command, run in one league against the other's game and
// person. Imported by isolation-cases.test-helper.ts.
import { bringOldSitePlays } from '@srleagues/core';
import {
  findOldSitePlays,
  gameNotBinned,
  insertOldSitePlays,
  peopleAllThere,
} from '../queries/index.ts';
import { oldSitePlaysStore } from '../stores/index.ts';
import { harnessTx, registerCommandCase } from './command-cases.test-helper.ts';
import { registerIsolationCase } from './isolation-registry.test-helper.ts';

const play = (personId: string) => ({
  type: 'score',
  side: 'home',
  playerId: personId,
  points: 2,
  id: 'old-1',
  period: 1,
  clockMs: 60000,
});

registerIsolationCase({
  subject: findOldSitePlays,
  name: "read the target game's plays from the old site",
  run: (scope, target) => findOldSitePlays(scope, target.gameId),
});

registerIsolationCase({
  subject: gameNotBinned,
  name: "ask whether the target's game is there",
  run: (scope, target) => gameNotBinned(scope, target.gameId),
});

registerIsolationCase({
  subject: peopleAllThere,
  name: "ask whether the target's person is there",
  run: (scope, target) => peopleAllThere(scope, [target.personId]),
});

registerIsolationCase({
  subject: insertOldSitePlays,
  name: "keep plays from the old site on the target's game",
  // The target's game has its plays already: a second insert keeps them, so the case reads
  // them back too, which its own league reaches and another league must not.
  run: async (scope, target) => [
    await insertOldSitePlays(scope, { gameId: target.gameId, plays: [play(target.personId)] }),
    await findOldSitePlays(scope, target.gameId),
  ],
});

registerIsolationCase({
  subject: oldSitePlaysStore,
  name: "ask about and keep the target game's plays through the store",
  run: async (scope, target) => {
    const store = oldSitePlaysStore(scope);
    return [
      await store.gameThere(target.gameId),
      await store.peopleThere([target.personId]),
      await store.insert({ gameId: target.gameId, plays: [play(target.personId)] }),
    ];
  },
});

registerCommandCase(bringOldSitePlays, harnessTx, {
  name: "bring the old site's plays onto the target's game, naming the target's person",
  input: (target) => ({ gameId: target.gameId, plays: [play(target.personId)] }),
});
