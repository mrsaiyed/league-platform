// The public game page says who shoots the bonus as the tracker's badge does (step 2.123),
// from the count and the season's bonus the snapshot carries, and what the count counts.
import { basketball } from '@srleagues/sports';
import { describe, expect, it } from 'vitest';
import { liveGameLabels } from './build-game.ts';
import { fill } from './game-words.ts';
import { bonusWords } from './live-game-view.tsx';

const teams = { home: { name: 'Hawks' }, away: { name: 'Lions' } };
const labels = liveGameLabels('live').bonus;
const byHalf = { counted: 'half', bonusFouls: 7, doubleBonusFouls: 10 } as const;

describe('the bonus on the public game page', () => {
  it('names the team the other team’s fouls put there, and the double bonus', () => {
    expect(bonusWords(byHalf, { home: 7, away: 0 }, teams, labels)).toBe(' Lions shoot the bonus.');
    expect(bonusWords(byHalf, { home: 6, away: 10 }, teams, labels)).toBe(
      ' Hawks shoot the double bonus.',
    );
    expect(bonusWords(byHalf, { home: 10, away: 7 }, teams, labels)).toBe(
      ' Lions shoot the double bonus. Hawks shoot the bonus.',
    );
    expect(
      bonusWords({ ...byHalf, doubleBonusFouls: null }, { home: 12, away: 0 }, teams, labels),
    ).toBe(' Lions shoot the bonus.');
  });

  it('says nothing under the bonus, or when the snapshot does not say how fouls count', () => {
    expect(bonusWords(byHalf, { home: 6, away: 6 }, teams, labels)).toBe('');
    expect(bonusWords(undefined, { home: 9, away: 9 }, teams, labels)).toBe('');
  });

  it('says what the count counts', () => {
    expect(liveGameLabels('live').teamFouls).toMatch(/^Team fouls this period:/);
    expect(liveGameLabels('live', undefined, 'half').teamFouls).toMatch(/^Team fouls this half:/);
    expect(liveGameLabels('live', undefined, 'game').teamFouls).toMatch(/^Team fouls this game:/);
  });

  it('ends the count with a full stop, so the bonus is a sentence of its own', () => {
    const all = liveGameLabels('live');
    const fouls = { home: 10, away: 0 };
    const said =
      fill(all.teamFouls, { away: 'Lions', awayFouls: 0, home: 'Hawks', homeFouls: 10 }) +
      bonusWords(byHalf, fouls, teams, all.bonus);
    expect(said).toBe('Team fouls this period: Lions 0, Hawks 10. Lions shoot the double bonus.');
  });
});

describe('the live lines of a team whose players are not drawn (S-259)', () => {
  it('say the roster is not shared for a team kept to its staff, as the box score does', () => {
    const said = liveGameLabels('live', undefined, 'period', { home: false, away: true });
    expect(said.playersHidden.home).toBe(
      "This team's roster is not shared on the site: only its total is shown.",
    );
    expect(said.playersHidden.away).toBe(
      "This team shows its total only. Its players' statistics are not public.",
    );
    expect(liveGameLabels('live').playersHidden.home).toBe(said.playersHidden.away);
  });
});

describe('the public bonus is the engine’s, so the two cannot drift (S-115)', () => {
  it('names a team exactly when the engine’s derived game puts it in the bonus', () => {
    const home = ['h1', 'h2', 'h3', 'h4', 'h5'];
    const lineups: basketball.Command[] = [
      { type: 'lineup', side: 'home', playerIds: home },
      { type: 'lineup', side: 'away', playerIds: ['a1', 'a2', 'a3', 'a4', 'a5'] },
    ];
    for (const format of [basketball.QUARTERS, basketball.HALVES]) {
      let state = lineups.reduce(
        (s, c, i) => basketball.apply(s, c, { id: `l${i}`, now: 1_000 * (i + 1) }),
        basketball.newGame(format, 0),
      );
      for (let n = 1; n <= 12; n += 1) {
        state = basketball.apply(
          state,
          { type: 'foul', side: 'home', playerId: home[n % 5] ?? 'h1' },
          { id: `f${n}`, now: 10_000 + n * 1_000 },
        );
        const derived = basketball.derive(state);
        const rules = {
          counted: 'period',
          bonusFouls: state.rules.bonusFouls,
          doubleBonusFouls: state.rules.doubleBonusFouls,
        } as const;
        const fouls = {
          home: derived.teams.home.periodFouls,
          away: derived.teams.away.periodFouls,
        };
        const expected = [, labels[1], labels[2]][derived.teams.away.bonus];
        expect(bonusWords(rules, fouls, teams, labels)).toBe(
          expected === undefined ? '' : ` ${expected.replace('{team}', 'Lions')}`,
        );
      }
    }
  });
});
