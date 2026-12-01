// A logo kept as the league keeps it (step 2.274, S-241): the picture the admin chose,
// redrawn in their own browser on a canvas at most 256 pixels a side and sent as a PNG,
// drawn smaller until it fits 64 KB (review M1),
// whatever kind it was (an SVG or a JPEG is drawn, then kept as a PNG). The server checks
// the PNG again (logo-png.ts) and refuses anything else, so this is the easy way in, not
// the guard.
import { pictureOf } from './color-from-picture.ts';

/** The largest side a kept logo has: the server refuses a larger one. */
export const LOGO_SIDE = 256;

/** The largest file a kept logo is: the server refuses a larger one (64 KB). */
export const LOGO_BYTES = 64 * 1024;

/**
 * The largest sides tried, in turn, until the PNG fits LOGO_BYTES (review M1): a photo-like
 * picture drawn at 256 pixels is often over 64 KB, at 64 pixels never.
 */
export const LOGO_SIDES: readonly number[] = [LOGO_SIDE, 192, 128, 96, 64];

/** A picture's size once redrawn: its own shape, no side above `most`, never enlarged. */
export function logoSize(
  naturalWidth: number,
  naturalHeight: number,
  most: number = LOGO_SIDE,
): { readonly width: number; readonly height: number } {
  // An SVG with no size of its own is drawn at the largest size.
  const w = naturalWidth > 0 ? naturalWidth : most;
  const h = naturalHeight > 0 ? naturalHeight : most;
  const scale = Math.min(1, most / Math.max(w, h));
  return {
    width: Math.min(most, Math.max(1, Math.round(w * scale))),
    height: Math.min(most, Math.max(1, Math.round(h * scale))),
  };
}

/** What choosing a picture gives: the PNG to send, or why there is none. */
export type LogoDrawn =
  | { readonly kind: 'ready'; readonly png: File }
  | { readonly kind: 'unreadable' }
  | { readonly kind: 'too-big' };

/**
 * The first drawing, largest side first (LOGO_SIDES), whose PNG fits LOGO_BYTES; unreadable
 * where the browser cannot draw it, too big where even the smallest does not fit.
 */
export async function fittingLogo(
  drawAt: (most: number) => Promise<Blob | null>,
): Promise<LogoDrawn> {
  for (const most of LOGO_SIDES) {
    const png = await drawAt(most);
    if (png === null) return { kind: 'unreadable' };
    if (png.size <= LOGO_BYTES) {
      return { kind: 'ready', png: new File([png], 'logo.png', { type: 'image/png' }) };
    }
  }
  return { kind: 'too-big' };
}

/** The picture in `file` redrawn as a PNG that the server keeps, or why it cannot be. */
export async function logoFromPicture(file: Blob): Promise<LogoDrawn> {
  let drawn: { image: HTMLImageElement; address: string };
  try {
    drawn = await pictureOf(file);
  } catch {
    return { kind: 'unreadable' };
  }
  const { image, address } = drawn;
  try {
    return await fittingLogo(async (most) => {
      const { width, height } = logoSize(image.naturalWidth, image.naturalHeight, most);
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d');
      if (context === null) return null;
      context.drawImage(image, 0, 0, width, height);
      return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    });
  } finally {
    URL.revokeObjectURL(address);
  }
}
