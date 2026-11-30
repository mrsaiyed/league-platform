// A basket moved to a teammate (step 2.250, T-736, S-122): `move-score` names the basket
// by its play ID and gives it to another player of the same team. Its period, its clock
// time and the team's numbers stay as they were; only whose points they are changes.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  apply,
  basketOwners,
  derive,
  describePlay,
  newGame,
  QUARTERS,
  runningScores,
  scoreByPeriod,
  TrackerError,
} from '../packages/sports/src/basketball/live.ts';

let n = 0;
const play = (state, command, id = `c${++n}`) => apply(state, command, { id, now: 1000 + n });
const lineups = [
  { type: 'lineup', side: 'home', playerIds: ['h1', 'h2', 'h3', 'h4', 'h5'] },
  { type: 'lineup', side: 'away', playerIds: ['a1', 'a2', 'a3', 'a4', 'a5'] },
];
const started = () => lineups.reduce((s, c) => play(s, c), newGame(QUARTERS));
const basket = (playerId, points, side = 'home') => ({ type: 'score', side, playerId, points });
const move = (playId, fromId, playerId, points, side = 'home') => ({
  type: 'move-score',
  side,
  playerId,
  fromId,
  points,
  playId,
});
const refused = (state, command, words) =>
  assert.throws(
    () => play(state, command),
    (e) => e instanceof TrackerError && e.message === words,
  );

/** A game with h1's 2 in the first period and a2's 3 in the second, then the fourth. */
function game() {
  let s = play(started(), basket('h1', 2), 'b1');
  s = play(s, { type: 'period', period: 2 });
  s = play(s, basket('a2', 3, 'away'), 'b2');
  s = play(s, { type: 'period', period: 4 });
  return s;
}

describe('moving a basket to a teammate', () => {
  it('gives the points to the teammate and leaves the period, the clock and the team as they were', () => {
    const before = game();
    const after = play(before, move('b1', 'h1', 'h2', 2), 'm1');
    const d0 = derive(before);
    const d1 = derive(after);
    assert.equal(d1.players.h1.points, 0);
    assert.equal(d1.players.h1.fg2, 0);
    assert.equal(d1.players.h2.points, 2);
    assert.equal(d1.players.h2.fg2, 1);
    assert.deepEqual(d1.teams.home.score, d0.teams.home.score);
    assert.deepEqual(d1.teams.away, d0.teams.away);
    assert.deepEqual(scoreByPeriod(after.plays), scoreByPeriod(before.plays));
    assert.deepEqual(scoreByPeriod(after.plays).home, [2, 0]);
    assert.deepEqual(runningScores(after.plays).at(-1), runningScores(before.plays).at(-1));
    // The basket itself is untouched; the move is a play of its own, stamped now.
    assert.deepEqual(
      after.plays.find((p) => p.id === 'b1'),
      before.plays.find((p) => p.id === 'b1'),
    );
    assert.equal(after.plays.at(-1).period, 4);
    assert.equal(basketOwners(after.plays).get('b1'), 'h2');
    assert.equal(
      describePlay(after.plays.at(-1), (id) => id.toUpperCase()),
      'Basket moved — H1 +2 to H2',
    );
  });

  it('moves again from whoever has it now, is taken back from them, and undoes like any play', () => {
    let s = play(game(), move('b1', 'h1', 'h2', 2));
    refused(
      s,
      move('b1', 'h1', 'h3', 2),
      'That basket was not made by that player for those points.',
    );
    s = play(s, move('b1', 'h2', 'h3', 2));
    assert.equal(derive(s).players.h3.points, 2);
    assert.equal(derive(s).players.h2.points, 0);
    const back = play(s, {
      type: 'unscore',
      side: 'home',
      playerId: 'h3',
      points: 2,
      playId: 'b1',
    });
    assert.equal(derive(back).players.h3.points, 0);
    assert.equal(derive(back).teams.home.score, 0);
    refused(
      s,
      { type: 'unscore', side: 'home', playerId: 'h1', points: 2, playId: 'b1' },
      'That basket was not made by that player for those points.',
    );
    const undone = play(s, { type: 'undo' });
    assert.equal(derive(undone).players.h2.points, 2);
    assert.equal(derive(undone).players.h3.points, 0);
  });

  it('refuses a play that is not in the game, not a basket, taken back, of the other team or not matching', () => {
    let s = play(game(), { type: 'foul', side: 'home', playerId: 'h1' }, 'f1');
    const wrong = 'That basket was not made by that player for those points.';
    refused(s, move('', 'h1', 'h2', 2), 'Pick the basket to move.');
    refused(s, move('b1', 'h1', 'h1', 2), 'Pick the player the basket is moved to.');
    refused(s, move('nope', 'h1', 'h2', 2), 'That basket is not in this game.');
    refused(s, move('f1', 'h1', 'h2', 2), 'That play is not a basket.');
    refused(s, move('b1', 'h1', 'h2', 3), wrong);
    refused(s, move('b1', 'h1', 'a1', 2, 'away'), wrong);
    refused(s, move('b2', 'a2', 'h1', 3, 'home'), wrong);
    s = play(s, { type: 'unscore', side: 'home', playerId: 'h1', points: 2, playId: 'b1' });
    refused(s, move('b1', 'h1', 'h2', 2), 'That basket is taken back.');
    refused(
      play(s, { type: 'end' }),
      move('b2', 'a2', 'a1', 3, 'away'),
      'This game is final. Reopen it to make changes.',
    );
  });
});
