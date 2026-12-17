// The dot picture (step 2.357; design divisions-by-place §7, T-1099, T-1134): where a
// season's placed teams are, drawn as plain SVG on the server from their points. No map
// tiles, no background, no outside request. East-west is scaled by the cosine of the middle
// latitude so distances look right; dots that would overlap are pushed apart a little (a
// sketch, not a map); each dot carries the team's two initials on its division's color (the
// division's own color, else one of a fixed set of readable colors); a 10-mile bar sits in
// a corner. Staff only, as every place is (S-405).
import type { PlacePoint } from '@srleagues/core';

/** A fixed set of readable colors, each with white initials on it (T-1134). */
export const dotColors = [
  '#1f5fbf',
  '#b34700',
  '#1a7a35',
  '#7a3fc4',
  '#b8202e',
  '#0d6e83',
  '#6b5a00',
  '#a8326e',
] as const;

export type DotInput = {
  readonly teamId: string;
  readonly name: string;
  readonly point: PlacePoint;
  readonly color: string;
};

export type PlacedDot = {
  readonly teamId: string;
  readonly name: string;
  readonly initials: string;
  readonly color: string;
  readonly x: number;
  readonly y: number;
};

export type DotPicture = {
  readonly width: number;
  readonly height: number;
  readonly radius: number;
  readonly dots: readonly PlacedDot[];
  /** The 10-mile bar: where it starts and how long it is drawn. */
  readonly bar: { readonly x: number; readonly y: number; readonly length: number };
};

/** Miles in one degree of latitude. */
const milesPerDegree = 69.0;
const width = 320;
const radius = 11;
const margin = radius + 4;
const barRoom = 28;

/** The first letters of the name's first two words ("Vantmesa Collegiate" is "VC"). */
export function initialsOf(name: string): string {
  const words = name
    .trim()
    .split(/\s+/u)
    .filter((w) => w.length > 0);
  return words
    .slice(0, 2)
    .map((w) => [...w][0] ?? '')
    .join('')
    .toLocaleUpperCase('en');
}

/** The division's own color when it has one, else the fixed set's, by the division's place. */
export function divisionColor(own: string | null, place: number): string {
  return own ?? dotColors[place % dotColors.length] ?? dotColors[0];
}

/** Lays the dots out; null when fewer than two teams have a place. */
export function layOutDots(input: readonly DotInput[]): DotPicture | null {
  if (input.length < 2) return null;
  const lats = input.map((d) => d.point.lat);
  const lons = input.map((d) => d.point.lon);
  const middle = (Math.min(...lats) + Math.max(...lats)) / 2;
  const cos = Math.cos((middle * Math.PI) / 180);
  // Miles east and north of the south-west corner.
  const east = input.map((d) => (d.point.lon - Math.min(...lons)) * milesPerDegree * cos);
  const north = input.map((d) => (d.point.lat - Math.min(...lats)) * milesPerDegree);
  const spanEast = Math.max(...east, 1);
  const spanNorth = Math.max(...north, 1);
  const scale = (width - 2 * margin) / Math.max(spanEast, spanNorth);
  const height = Math.round(spanNorth * scale + 2 * margin + barRoom);
  const points = input.map((_, i) => ({
    x: margin + (east[i] ?? 0) * scale,
    y: margin + (spanNorth - (north[i] ?? 0)) * scale,
  }));
  pushApart(points, height - barRoom);
  return {
    width,
    height,
    radius,
    dots: input.map((d, i) => ({
      teamId: d.teamId,
      name: d.name,
      initials: initialsOf(d.name),
      color: d.color,
      x: round(points[i]?.x ?? margin),
      y: round(points[i]?.y ?? margin),
    })),
    bar: { x: margin, y: height - 10, length: round(10 * scale) },
  };
}

const round = (n: number) => Math.round(n * 10) / 10;

/** Pushes dots that would overlap apart a little, the same way every time. */
function pushApart(points: { x: number; y: number }[], bottom: number): void {
  const gap = 2 * radius + 1;
  for (let pass = 0; pass < 40; pass += 1) {
    let moved = false;
    points.forEach((a, i) => {
      points.slice(i + 1).forEach((b, j) => {
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let apart = Math.hypot(dx, dy);
        if (apart >= gap) return;
        if (apart === 0) {
          const angle = ((i + j + 1) * Math.PI) / 3;
          dx = Math.cos(angle);
          dy = Math.sin(angle);
          apart = 1;
        }
        const push = (gap - apart) / 2;
        a.x -= (dx / apart) * push;
        a.y -= (dy / apart) * push;
        b.x += (dx / apart) * push;
        b.y += (dy / apart) * push;
        moved = true;
      });
    });
    for (const p of points) {
      p.x = Math.min(width - margin, Math.max(margin, p.x));
      p.y = Math.min(bottom - radius, Math.max(margin, p.y));
    }
    if (!moved) return;
  }
}
