// A logo kept as the league keeps it (step 2.274, S-241): the picture the admin chose,
// redrawn in their own browser on a canvas at most 256 pixels a side and sent as a PNG,
// whatever kind it was (an SVG or a JPEG is drawn, then kept as a PNG). The server checks
// the PNG again (logo-png.ts) and refuses anything else, so this is the easy way in, not
// the guard.
import { pictureOf } from './color-from-picture.ts';

/** The largest side a kept logo has: the server refuses a larger one. */
export const LOGO_SIDE = 256;

/** A picture's size once redrawn: its own shape, no side above LOGO_SIDE, never enlarged. */
export function logoSize(
  naturalWidth: number,
  naturalHeight: number,
): { readonly width: number; readonly height: number } {
  // An SVG with no size of its own is drawn at the largest size.
  const w = naturalWidth > 0 ? naturalWidth : LOGO_SIDE;
  const h = naturalHeight > 0 ? naturalHeight : LOGO_SIDE;
  const scale = Math.min(1, LOGO_SIDE / Math.max(w, h));
  return {
    width: Math.min(LOGO_SIDE, Math.max(1, Math.round(w * scale))),
    height: Math.min(LOGO_SIDE, Math.max(1, Math.round(h * scale))),
  };
}

/** The picture in `file` redrawn as a PNG file, or null where the browser cannot draw it. */
export async function logoFromPicture(file: Blob): Promise<File | null> {
  let drawn: { image: HTMLImageElement; address: string };
  try {
    drawn = await pictureOf(file);
  } catch {
    return null;
  }
  const { image, address } = drawn;
  try {
    const { width, height } = logoSize(image.naturalWidth, image.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (context === null) return null;
    context.drawImage(image, 0, 0, width, height);
    const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    return png === null ? null : new File([png], 'logo.png', { type: 'image/png' });
  } finally {
    URL.revokeObjectURL(address);
  }
}
