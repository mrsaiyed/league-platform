// A clock switch made inside the last minutes ends with them (step 2.252; P7 section 5.2,
// S-21, S-29, S-124): a scorer who turns the running clock On and then Off inside the
// last-minutes stop clock, in a game on a running clock before those taps, leaves the
// stop clock there for the rest of that window only; the next period plays on the clock
// the game had. Where the game was already on a stop clock, Off puts back the clock it had
// for the rest of the game, as before. A game recorded before the step has no Off that
// carries the window's flag, so it reads as it always did (tests/live-stats-old-games).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  apply,
  clockModeAt,
  derive,
  newGame,
  QUARTERS,
} from '../packages/sports/src/basketball/live.ts';
import * as server from '../packages/sports/src/basketball/live.ts';
import { deviceEngine, replay } from './support/device-engine.mjs';

let n = 0;
const at = (state, command, now = 2_000) => apply(state, command, { id: `w${++n}`, now });
const lineups = [
  { type: 'lineup', side: 'home', playerIds: ['h1', 'h2', 'h3', 'h4', 'h5'] },
  { type: 'lineup', side: 'away', playerIds: ['a1', 'a2', 'a3', 'a4', 'a5'] },
];
const foul = { type: 'foul', side: 'home', playerId: 'h1' };
const on = { type: 'clock-mode', mode: 'running' };
const off = { type: 'clock-mode', mode: 'stop' };
/** Quarters on a running clock, a stop clock in the last two minutes of each half. */
const RUN = { ...QUARTERS, clockMode: 'running', stopClockLastSeconds: 120 };
const STOP = { ...QUARTERS, clockMode: 'stop', stopClockLastSeconds: 120 };

/** A game in `period` with `ms` left on a stopped clock. */
function inPeriod(rules, period, ms) {
  let s = newGame(rules, 0);
  for (const c of lineups) s = at(s, c, 500);
  if (period !== 1) s = at(s, { type: 'period', period }, 600);
  return at(s, { type: 'set-clock', ms }, 700);
}
const mode = (s) => clockModeAt(s);
/** Does a foul with the clock running stop it? */
const foulStops = (s) => !at(at(s, { type: 'start' }), foul).clock.running;
const nextPeriod = (s, ms = 400_000) =>
  at(at(s, { type: 'period', period: derive(s).period + 1 }), { type: 'set-clock', ms });

test('On then Off inside the last minutes: a stop clock there, the running clock after', () => {
  const late = inPeriod(RUN, 4, 90_000);
  assert.equal(mode(late), 'stop', 'the last minutes stop the clock');
  const switchedOn = at(late, on);
  assert.equal(mode(switchedOn), 'running');
  assert.equal(foulStops(switchedOn), false, 'switched On, a foul leaves the clock running');
  const switchedOff = at(switchedOn, off);
  assert.equal(switchedOff.plays.at(-1).lastMinutes, true, 'the Off carries the window flag');
  assert.equal(mode(switchedOff), 'stop');
  assert.equal(foulStops(switchedOff), true, 'switched Off, a foul stops it there');
  assert.equal(derive(switchedOff).clockMode, 'running', 'the game keeps the clock it had');
  // Overtime: before its own last minutes the game's running clock again.
  const overtime = nextPeriod(switchedOff, 240_000);
  assert.equal(mode(overtime), 'running');
  assert.equal(foulStops(overtime), false, 'in overtime a foul leaves the clock running');
  // And its own last minutes stop the clock again, with the switch working as before.
  const otLate = at(overtime, { type: 'set-clock', ms: 60_000 });
  assert.equal(mode(otLate), 'stop');
  const otOff = at(at(otLate, on), off);
  assert.equal(mode(otOff), 'stop');
  assert.equal(mode(nextPeriod(otOff)), 'running', 'the second overtime runs again');
  // Taps repeated inside the window: each Off ends with it.
  const again = at(at(switchedOff, on), off);
  assert.equal(again.plays.at(-1).lastMinutes, true);
  assert.equal(mode(again), 'stop');
  assert.equal(mode(nextPeriod(again)), 'running');
  // The first half's window ends at the half too.
  const half = at(at(inPeriod(RUN, 2, 60_000), on), off);
  assert.equal(mode(half), 'stop');
  assert.equal(mode(nextPeriod(half)), 'running', 'the third quarter runs');
});

test('undo and redo of the switch Off keep its window', () => {
  const switchedOn = at(inPeriod(RUN, 4, 90_000), on);
  const switchedOff = at(switchedOn, off);
  const undone = at(switchedOff, { type: 'undo' });
  assert.equal(mode(undone), 'running', 'undoing Off leaves the clock running there');
  assert.deepEqual(undone.plays, switchedOn.plays);
  const redone = at(undone, { type: 'redo' });
  assert.deepEqual(redone.plays, switchedOff.plays, 'redo puts back the same Off, flag and all');
  assert.equal(mode(redone), 'stop');
  assert.equal(mode(nextPeriod(redone)), 'running');
  // Undo both taps: the window's stop clock, and the running clock after.
  const both = at(at(switchedOff, { type: 'undo' }), { type: 'undo' });
  assert.equal(mode(both), 'stop');
  assert.equal(
    both.plays.some((p) => p.type === 'clock-mode'),
    false,
  );
  assert.equal(mode(nextPeriod(both)), 'running');
});

test('a switch made and undone inside the last minutes leaves nothing behind', () => {
  const late = inPeriod(RUN, 4, 90_000);
  const madeAndUndone = at(at(late, on), { type: 'undo' });
  assert.equal(mode(madeAndUndone), 'stop');
  assert.deepEqual(madeAndUndone.plays, late.plays);
  // Off made then undone, On made then undone: the game reads as if no tap were made.
  const onOff = at(at(at(at(late, on), off), { type: 'undo' }), { type: 'undo' });
  assert.deepEqual(onOff.plays, late.plays);
  assert.deepEqual(derive(onOff), derive(late));
  assert.equal(mode(nextPeriod(onOff)), 'running');
});

test('the clock set back out of the window and into it again keeps the switch Off to it', () => {
  const switchedOff = at(at(inPeriod(RUN, 4, 90_000), on), off);
  const earlier = at(switchedOff, { type: 'set-clock', ms: 300_000 });
  assert.equal(mode(earlier), 'running', 'before the last minutes the running clock');
  const inside = at(earlier, { type: 'set-clock', ms: 30_000 });
  assert.equal(mode(inside), 'stop');
});

test('where the game was on a stop clock before the taps, Off is for the rest of the game', () => {
  // A stop-clock season: Off only puts back the clock it had.
  const stopSeason = at(at(inPeriod(STOP, 4, 90_000), on), off);
  assert.equal(stopSeason.plays.at(-1).lastMinutes, undefined);
  assert.equal(derive(stopSeason).clockMode, 'stop');
  assert.equal(mode(nextPeriod(stopSeason)), 'stop');
  // Off chosen before the last minutes, then On and Off inside them.
  let chosen = at(inPeriod(RUN, 4, 300_000), off);
  chosen = at(chosen, { type: 'set-clock', ms: 90_000 });
  const tapped = at(at(chosen, on), off);
  assert.equal(tapped.plays.at(-1).lastMinutes, undefined);
  assert.equal(mode(nextPeriod(tapped)), 'stop');
  // On in one window, Off after a new period: an ordinary switch Off.
  const onInQ2 = at(inPeriod(RUN, 2, 60_000), on);
  const offInQ3 = at(at(onInQ2, { type: 'period', period: 3 }), off);
  assert.equal(offInQ3.plays.at(-1).lastMinutes, undefined);
  assert.equal(mode(nextPeriod(offInQ3)), 'stop');
});

test('after the mercy rule switched a stop clock to running, Off in the window ends with it', () => {
  const rules = { ...STOP, mercyLead: 10 };
  let s = inPeriod(rules, 4, 90_000);
  for (const id of ['h1', 'h2', 'h3', 'h4'])
    s = at(s, { type: 'score', side: 'home', playerId: id, points: 3 });
  assert.equal(derive(s).clockMode, 'running', 'the mercy rule switched it');
  assert.equal(mode(s), 'stop', 'the last minutes still stop it');
  const tapped = at(at(s, on), off);
  assert.equal(tapped.plays.at(-1).lastMinutes, true);
  assert.equal(mode(tapped), 'stop');
  assert.equal(mode(nextPeriod(tapped)), 'running', 'overtime keeps the mercy rule’s clock');
});

test('a game that ends inside the last minutes keeps the switch Off, and reopened goes on', () => {
  const scored = at(inPeriod(RUN, 4, 30_000), {
    type: 'score',
    side: 'home',
    playerId: 'h1',
    points: 2,
  });
  const switchedOff = at(at(scored, on), off);
  const ended = at(switchedOff, { type: 'end' });
  assert.equal(ended.status, 'final');
  assert.equal(mode(ended), 'stop');
  assert.deepEqual(derive(ended).teams, derive(switchedOff).teams);
  const reopened = at(ended, { type: 'reopen' });
  assert.equal(mode(reopened), 'stop');
  assert.equal(mode(nextPeriod(reopened)), 'running', 'reopened, overtime runs');
});

test('the same commands give the same game on the device and on the server', async () => {
  const device = await deviceEngine();
  const commands = [
    ...lineups,
    { type: 'period', period: 4 },
    { type: 'set-clock', ms: 90_000 },
    on,
    off,
    { type: 'undo' },
    { type: 'redo' },
    { type: 'period', period: 5 },
    { type: 'start' },
    foul,
  ];
  const onServer = replay(server, RUN, commands);
  assert.deepEqual(replay(device, RUN, commands), onServer);
  assert.equal(onServer.clock.running, true, 'overtime: the foul leaves the clock running');
  assert.deepEqual(device.derive(onServer), server.derive(onServer));
});
