// A team's color offered from its logo (step 2.272): worked out from the picture's own
// pixels, in the admin's browser, with no outside service. The admin then keeps it or
// picks another; nothing is saved until they do. The picture is never sent.

/** A pixel counts only where it is mostly opaque: a logo's see-through ground is not its color. */
const OPAQUE = 128;
/** Below this share of colorfulness a pixel is a white, a black or a gray. */
const COLORFUL = 0.25;

function saturation(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return max === 0 ? 0 : (max - min) / max;
}

const hex = (v: number): string => Math.round(v).toString(16).padStart(2, '0');

/**
 * The color a logo is known by, from its pixels as a canvas gives them (red, green, blue,
 * alpha, four bytes a pixel): the most common colorful shade, averaged over its own pixels.
 * A logo with no colorful pixel (black on white) gives its most common opaque shade that is
 * not the near-white of its ground; a picture with no opaque pixel gives null.
 */
export function colorFromPixels(data: ArrayLike<number>): string | null {
  const colorful = new Map<number, [number, number, number, number]>();
  const plain = new Map<number, [number, number, number, number]>();
  for (let i = 0; i + 3 < data.length; i += 4) {
    const r = data[i] ?? 0;
    const g = data[i + 1] ?? 0;
    const b = data[i + 2] ?? 0;
    if ((data[i + 3] ?? 0) < OPAQUE) continue;
    // Shades a sixteenth apart count as one.
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const into = saturation(r, g, b) >= COLORFUL && Math.max(r, g, b) >= 48 ? colorful : plain;
    if (into === plain && Math.min(r, g, b) >= 232) continue;
    const sum = into.get(key) ?? [0, 0, 0, 0];
    into.set(key, [sum[0] + r, sum[1] + g, sum[2] + b, sum[3] + 1]);
  }
  const from = colorful.size > 0 ? colorful : plain;
  let best: [number, number, number, number] | undefined;
  for (const sum of from.values()) if (best === undefined || sum[3] > best[3]) best = sum;
  if (best === undefined) return null;
  const [r, g, b, n] = best;
  return `#${hex(r / n)}${hex(g / n)}${hex(b / n)}`;
}

/** The largest side a logo is drawn at to be read: enough for its colors, quick on a phone. */
const SIDE = 96;

/** The color of the picture in `file`, read in the browser; null where none is found. */
export async function colorFromPicture(file: Blob): Promise<string | null> {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, SIDE / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (context === null) return null;
    context.drawImage(bitmap, 0, 0, width, height);
    return colorFromPixels(context.getImageData(0, 0, width, height).data);
  } finally {
    bitmap.close();
  }
}
