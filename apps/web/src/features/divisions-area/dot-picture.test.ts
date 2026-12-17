import { describe, expect, it } from 'vitest';
import { divisionColor, dotColors, initialsOf, layOutDots } from './dot-picture.ts';

const dot = (teamId: string, lat: number, lon: number, color = '#1f5fbf') => ({
  teamId,
  name: `${teamId} School`,
  point: { lat, lon },
  color,
});

describe('the dot picture (step 2.357, T-1099)', () => {
  it("takes each team's two initials", () => {
    expect(initialsOf('Vantmesa Collegiate')).toBe('VC');
    expect(initialsOf('rushfennel stem academy')).toBe('RS');
    expect(initialsOf('Solo')).toBe('S');
  });

  it("uses a division's own color, else the fixed set's by its place", () => {
    expect(divisionColor('#123456', 0)).toBe('#123456');
    expect(divisionColor(null, 1)).toBe(dotColors[1]);
    expect(divisionColor(null, dotColors.length)).toBe(dotColors[0]);
  });

  it('draws nothing with fewer than two placed teams', () => {
    expect(layOutDots([dot('a', 31, -96)])).toBeNull();
  });

  it('scales east-west by the cosine of the middle latitude', () => {
    // 0.1 degree north and 0.1 degree east at 60 degrees: east is half as long.
    const picture = layOutDots([dot('a', 60, 10), dot('b', 60.1, 10), dot('c', 60, 10.1)]);
    const [a, b, c] = picture?.dots ?? [];
    const north = Math.abs((a?.y ?? 0) - (b?.y ?? 0));
    const east = Math.abs((c?.x ?? 0) - (a?.x ?? 0));
    expect(east / north).toBeCloseTo(0.5, 1);
  });

  it('pushes dots that would overlap apart, inside the picture, the same way every time', () => {
    const input = [dot('a', 31, -96), dot('b', 31, -96), dot('c', 31.0001, -96), dot('d', 32, -97)];
    const picture = layOutDots(input);
    const dots = picture?.dots ?? [];
    for (const [i, p] of dots.entries()) {
      for (const q of dots.slice(i + 1)) {
        expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeGreaterThan(2 * (picture?.radius ?? 0));
      }
      expect(p.x).toBeGreaterThan(0);
      expect(p.x).toBeLessThan(picture?.width ?? 0);
      expect(p.y).toBeLessThan(picture?.height ?? 0);
    }
    expect(layOutDots(input)).toEqual(picture);
  });

  it('draws a 10-mile bar to the same scale as the dots', () => {
    // Two teams 0.5 degree of latitude apart: 34.5 miles.
    const picture = layOutDots([dot('a', 31, -96), dot('b', 31.5, -96)]);
    const [a, b] = picture?.dots ?? [];
    const milesDrawn = Math.abs((a?.y ?? 0) - (b?.y ?? 0));
    expect(((picture?.bar.length ?? 0) / milesDrawn) * 34.5).toBeCloseTo(10, 0);
  });
});
