import { describe, expect, it } from 'vitest';
import { contrastRatio } from './contrast.ts';
import { mixColors, textSurfaces } from './derived-colors.ts';
import { startingDesign, startingDesignKeys } from './starting-designs.ts';
import { teamFill, teamTone } from './team-tone.ts';

// Colors a team may well choose: pale ones vanish on a light page, deep ones on a dark one.
const teamColors = ['#ffff00', '#ffffff', '#000000', '#0b1f4d', '#7a1020', '#2e8b57', '#ff8800'];

describe('a team color fitted to the league design (step 2.272)', () => {
  it('there are light and dark designs to fit', () => {
    const bases = new Set(startingDesignKeys.map((key) => startingDesign(key).base));
    expect([...bases].sort()).toEqual(['dark', 'light']);
  });

  for (const key of startingDesignKeys) {
    const { colors, base } = startingDesign(key);
    const surfaces = textSurfaces({ ...colors, highlight: colors.highlight ?? colors.accent });
    for (const color of teamColors) {
      it(`${color} on the ${key} design (${base}): the name reads, the bar shows`, () => {
        const tone = teamTone(color, colors);
        expect(tone).toBeDefined();
        for (const surface of surfaces) {
          expect(contrastRatio(tone?.ink ?? '', surface)).toBeGreaterThanOrEqual(4.5);
        }
        expect(contrastRatio(tone?.fill ?? '', colors.background)).toBeGreaterThanOrEqual(3);
      });
    }
  }

  // Where a team is shown large (its emblem on its page, a game's side, a home page card's
  // top line), the shape is drawn in the fitted fill with 26% of the page's text color in
  // it (cards-css.ts), on the page or on a panel. It shows there at 3 to 1 (fix 1, T-828).
  const textShare = 0.26;
  for (const key of startingDesignKeys) {
    const { colors, base } = startingDesign(key);
    for (const [label, color] of [
      ['white', '#ffffff'],
      ['yellow', '#ffff00'],
      ['black', '#000000'],
    ] as const) {
      it(`a ${label} team's emblem line and game side on the ${key} design (${base}) show`, () => {
        const fill = teamFill(color, colors);
        expect(fill).not.toBeNull();
        const line = mixColors(fill ?? '', colors.text, textShare);
        for (const surface of [colors.background, colors.panel]) {
          expect(contrastRatio(fill ?? '', surface)).toBeGreaterThanOrEqual(3);
          expect(contrastRatio(line, surface)).toBeGreaterThanOrEqual(3);
        }
      });
    }
  }

  it('a color that already reads is kept as chosen', () => {
    const { colors } = startingDesign(
      startingDesignKeys.find((key) => startingDesign(key).base === 'light') ??
        startingDesignKeys[0],
    );
    expect(teamTone('#0B1F4D', colors)).toEqual({ fill: '#0b1f4d', ink: '#0b1f4d' });
  });

  it('a team with no color, or one that is not #rrggbb, wears the league colors', () => {
    const { colors } = startingDesign(startingDesignKeys[0]);
    expect(teamTone(null, colors)).toBeUndefined();
    expect(teamTone('red; background: url(x)', colors)).toBeUndefined();
    expect(teamFill(null, colors)).toBeNull();
  });
});
