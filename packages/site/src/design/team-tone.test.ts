import { describe, expect, it } from 'vitest';
import { contrastRatio } from './contrast.ts';
import { textSurfaces } from './derived-colors.ts';
import { startingDesign, startingDesignKeys } from './starting-designs.ts';
import { teamTone } from './team-tone.ts';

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
  });
});
