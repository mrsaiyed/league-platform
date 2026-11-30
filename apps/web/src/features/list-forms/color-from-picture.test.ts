import { describe, expect, it } from 'vitest';
import { colorFromPixels } from './color-from-picture.ts';

const px = (r: number, g: number, b: number, a = 255, times = 1): number[] =>
  Array.from({ length: times }, () => [r, g, b, a]).flat();

describe("a team's color offered from its logo (step 2.272)", () => {
  it('a maroon shield on white gives the maroon, not the white ground', () => {
    const logo = [...px(255, 255, 255, 255, 60), ...px(122, 16, 32, 255, 30)];
    expect(colorFromPixels(logo)).toBe('#7a1020');
  });

  it('the most common colorful shade wins over black outlines and a little gold', () => {
    const logo = [
      ...px(0, 0, 0, 255, 50),
      ...px(20, 60, 160, 255, 30),
      ...px(24, 62, 164, 255, 10),
      ...px(240, 190, 30, 255, 15),
    ];
    expect(colorFromPixels(logo)).toBe('#153da1');
  });

  it('a see-through ground is not the color', () => {
    const logo = [...px(255, 0, 0, 0, 90), ...px(46, 139, 87, 255, 10)];
    expect(colorFromPixels(logo)).toBe('#2e8b57');
  });

  it('a black-on-white logo gives its black', () => {
    const logo = [...px(255, 255, 255, 255, 80), ...px(17, 17, 17, 255, 20)];
    expect(colorFromPixels(logo)).toBe('#111111');
  });

  it('an empty or wholly see-through picture gives no color', () => {
    expect(colorFromPixels([])).toBeNull();
    expect(colorFromPixels(px(10, 200, 10, 0, 5))).toBeNull();
    expect(colorFromPixels(px(255, 255, 255, 255, 5))).toBeNull();
  });
});
