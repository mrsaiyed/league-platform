// The 3D trophy's drawing (step 2.310 part b, T5 §9): the founder's own `js/trophy.js` and
// what it needs of `js/champion-card.js` from the old Faraj site, brought over as the trophy
// block's view. Only `trophy-mount.tsx` imports this file, with a dynamic import() when a
// trophy is about to be seen, so three.js travels in this chunk alone and no page without
// the 3D trophy carries it (T-102, T-1088).
//
// Scrolling drives a camera move from a bird's-eye view of the ball down to the trophy
// standing upright. Once upright it turns by dragging, with the arrow buttons or the arrow
// keys; a filled plate opens full screen on a tap or click. With reduced motion the trophy
// starts upright and the page does not pin. What the platform changed: three.js comes from
// the site itself (`script-src 'self'`), the plaque's words, the metal and the controls'
// words are the block's options and the message files', the plaque carries the league's own logo only (step 2.349), and
// the hover loupe is not brought over (the full-screen plate is).
import * as THREE from 'three';
import {
  CARD_ASPECT,
  CARD_TRACKING,
  SLOT_COLUMNS,
  SLOT_ROWS,
  layoutCard,
  slotForIndex,
  type TrophyCard,
} from './trophy-layout.ts';
import { metalOf, type MetalLook } from './trophy-metals.ts';
import type { TrophySceneInput } from './trophy-scene-types.ts';

const INK = '#1a1309';
const INK_ORM = 'rgb(0,150,255)'; // occluded, fairly rough, metal
// The engraving on the real trophy is Futura; Jost (the site's own copy) is its closest free twin.
export const CARD_FONT =
  '"Jost Variable", "Jost", "Futura", "Century Gothic", "Avenir Next", sans-serif';

// Proportions measured off the photo of the real trophy (1 unit = 1/6.6 of the ball's width).
const DIM = { lowerW: 6.85, lowerH: 4.2, upperW: 5.65, upperH: 3.7, stemH: 2.2, ballR: 3.3 };
const BASE_TOP = DIM.lowerH + DIM.upperH;
const BALL_Y = BASE_TOP + DIM.stemH + DIM.ballR;
const TOP_Y = BALL_Y + DIM.ballR;
type Seam = {
  readonly n: readonly [number, number, number];
  readonly lat?: number;
  readonly bend?: { readonly m: readonly [number, number, number]; readonly k: number };
};
// The ball's seams, fitted to the photo of the real trophy as it is seen from the front: two
// great circles crossing at nearly right angles, and a ring either side of the middle one.
// A seam is where asin(n.p) = lat + bend.k (bend.m.p)^2 for p on the ball.
const BALL_SEAMS: Readonly<Record<'cross' | 'middle' | 'upper' | 'lower', Seam>> = {
  cross: { n: [0.6895, 0.1715, 0.7037] },
  middle: { n: [-0.0144, -0.9822, 0.1872] },
  upper: {
    n: [-0.239, 0.9659, 0.1001],
    lat: 0.7439,
    bend: { m: [0.8959, 0.259, -0.3609], k: -0.141 },
  },
  lower: {
    n: [-0.3156, -0.8607, 0.3994],
    lat: 0.6487,
    bend: { m: [-0.9489, 0.2871, -0.1312], k: 0.13 },
  },
};
const SLOT = {
  w: 3.15,
  h: 1.07,
  gapX: 0.2,
  gapY: 0.2,
  plateW: 3.02,
  plateH: 3.02 / CARD_ASPECT,
  gridOffsetY: -0.1,
};
const PLAQUE = { frameW: 5.2, frameH: 3.08, w: 4.95, h: 2.8 };

// Share of the section's scroll that raises the trophy; the rest holds it upright and pinned,
// so there is a moment to turn it before it scrolls away.
const RAISE_SHARE = 0.78;
const QUARTER = Math.PI / 2;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** Seeded PRNG, so the brushed-metal texture is the same on every load. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function context2d(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const g = canvas.getContext('2d');
  if (g === null) throw new Error('trophy: no 2D canvas');
  return g;
}

function newCanvas(w: number, h: number): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  return cv;
}

// ---- the card font (from champion-card.js) -------------------------------------------

/** Wait for the card font, never longer than three seconds; the fallbacks are close enough. */
async function loadCardFont(): Promise<void> {
  const timeout = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
  try {
    await Promise.race([document.fonts.load(`500 64px ${CARD_FONT}`), timeout(3000)]);
  } catch {
    // A font that does not load leaves the fallbacks, which are close enough.
  }
}

let measureCtx: CanvasRenderingContext2D | null = null;
/** Width of `text` at a font size of 1, in the card font. */
export function measureCard(text: string): number {
  measureCtx ??= context2d(document.createElement('canvas'));
  measureCtx.font = `500 100px ${CARD_FONT}`;
  return measureCtx.measureText(text).width / 100;
}

/** Lay the page's HTML plates out again in the real font, as the 3D plates are. */
function measureHtmlCards(root: HTMLElement): void {
  for (const card of root.querySelectorAll<HTMLElement>('.trophy-card')) {
    const lines = [...card.querySelectorAll('span')].map((s) => s.textContent);
    const l = layoutCard(lines, measureCard);
    card.style.setProperty('--fs', l.fontSize.toFixed(4));
    card.style.setProperty('--lh', l.lineHeight.toFixed(4));
  }
}

// ---- textures ------------------------------------------------------------------------

function brushedMetal(
  g: CanvasRenderingContext2D,
  w: number,
  h: number,
  seed: number,
  look: MetalLook,
) {
  const grad = g.createLinearGradient(0, 0, w * 0.3, h);
  [0, 0.42, 0.72, 1].forEach((at, i) => grad.addColorStop(at, look.plate[i] ?? look.plate[0]));
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);
  const rnd = mulberry32(seed);
  for (let i = 0; i < h * 1.8; i++) {
    const y = rnd() * h;
    g.fillStyle =
      rnd() < 0.5
        ? `rgba(255,246,214,${0.05 + rnd() * 0.09})`
        : `rgba(${look.shade},${0.04 + rnd() * 0.08})`;
    g.fillRect(rnd() * w * 0.7 - w * 0.2, y, w * (0.35 + rnd() * 0.9), 1);
  }
  g.strokeStyle = `rgba(${look.shade},0.6)`;
  g.lineWidth = Math.max(2, h * 0.012);
  g.strokeRect(g.lineWidth / 2, g.lineWidth / 2, w - g.lineWidth, h - g.lineWidth);
}

type Plate = { readonly color: HTMLCanvasElement; readonly orm: HTMLCanvasElement };

/**
 * A metal plate: a colour canvas plus a packed occlusion (R) / roughness (G) / metalness (B)
 * canvas, so the engraving reads as black ink set into polished metal.
 */
function plateCanvases(
  w: number,
  h: number,
  seed: number,
  look: MetalLook,
  draw: (c: CanvasRenderingContext2D, o: CanvasRenderingContext2D) => void,
): Plate {
  const color = newCanvas(w, h);
  const orm = newCanvas(w, h);
  const c = context2d(color);
  const o = context2d(orm);
  brushedMetal(c, w, h, seed, look);
  o.fillStyle = 'rgb(255,70,255)';
  o.fillRect(0, 0, w, h);
  draw(c, o);
  return { color, orm };
}

/** Draw `text`, letter-spaced glyph by glyph (canvas letterSpacing is not everywhere). */
function drawText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  tracking: number,
) {
  if (!tracking) {
    ctx.fillText(text, x, y);
    return;
  }
  const total = ctx.measureText(text).width + tracking * (text.length - 1);
  const start = ctx.textAlign === 'center' ? x - total / 2 : x;
  const align = ctx.textAlign;
  ctx.textAlign = 'left';
  for (let i = 0; i < text.length; i++) {
    ctx.fillText(text[i] ?? '', start + ctx.measureText(text.slice(0, i)).width + tracking * i, y);
  }
  ctx.textAlign = align;
}

function engrave(
  c: CanvasRenderingContext2D,
  o: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  font: string,
  {
    align = 'center',
    baseline = 'middle',
    tracking = 0,
  }: { align?: CanvasTextAlign; baseline?: CanvasTextBaseline; tracking?: number } = {},
) {
  for (const [ctx, fill] of [
    [c, INK],
    [o, INK_ORM],
  ] as const) {
    ctx.font = font;
    ctx.textAlign = align;
    ctx.textBaseline = baseline;
    ctx.fillStyle = fill;
    drawText(ctx, text, x, y, tracking);
  }
  // A hairline of light below the cut, as on the real engraving.
  c.globalCompositeOperation = 'destination-over';
  c.fillStyle = 'rgba(255,240,200,0.35)';
  drawText(c, text, x, y + 1.2, tracking);
  c.globalCompositeOperation = 'source-over';
}

function cardCanvases(card: TrophyCard, seed: number, look: MetalLook): Plate {
  const W = 1024;
  const H = Math.round(W / CARD_ASPECT);
  const l = layoutCard(card.lines, measureCard);
  const px = l.fontSize * H;
  return plateCanvases(W, H, seed, look, (c, o) => {
    card.lines.forEach((line, i) => {
      engrave(
        c,
        o,
        line,
        W / 2,
        (l.top + (i + 0.5) * l.lineHeight) * H,
        `500 ${px}px ${CARD_FONT}`,
        {
          tracking: CARD_TRACKING * px,
        },
      );
    });
  });
}

/**
 * The main plaque: its lines set to the same width, as on the real plaque. With the league's
 * logo, the logo stands at the left and the lines to its right, as on the old plaque (step
 * 2.349); without one the lines are centred.
 */
function plaqueCanvases(
  lines: readonly string[],
  look: MetalLook,
  logo: HTMLImageElement | null,
): Plate {
  const W = 1024;
  const H = Math.round((W * PLAQUE.h) / PLAQUE.w);
  return plateCanvases(W, H, 11, look, (c, o) => {
    if (logo !== null && logo.naturalWidth > 0 && logo.naturalHeight > 0) {
      const lh = H * 0.49;
      const lw = (lh * logo.naturalWidth) / logo.naturalHeight;
      const lx = W * 0.063;
      const ly = (H - lh) / 2;
      c.drawImage(logo, lx, ly, lw, lh);
      const tint = newCanvas(logo.naturalWidth, logo.naturalHeight);
      const t = context2d(tint);
      t.drawImage(logo, 0, 0);
      t.globalCompositeOperation = 'source-in';
      t.fillStyle = INK_ORM;
      t.fillRect(0, 0, tint.width, tint.height);
      o.drawImage(tint, lx, ly, lw, lh);
    }
    const span = W * (logo === null ? 0.78 : 0.47);
    const x = logo === null ? W / 2 : W * 0.44;
    const bases = lines.length === 1 ? [0.58] : [0.47, 0.665];
    // Two lines keep the old plaque's air between them: each is held to the size its lines
    // had there (about 0.155 of the plaque's height), so a wide span without a logo does not
    // grow the name's descenders into the next line's capitals (step 2.350).
    const tallest = H * (lines.length === 1 ? 0.24 : 0.155);
    lines.slice(0, 2).forEach((text, i) => {
      const size = Math.min(span / Math.max(0.01, measureCard(text)), tallest);
      engrave(c, o, text, x, H * (bases[i] ?? 0.5), `500 ${size}px ${CARD_FONT}`, {
        align: logo === null ? 'center' : 'left',
        baseline: 'alphabetic',
      });
    });
  });
}

/** The league's logo as a loaded picture, or null when it cannot be had (the plaque goes without). */
function loadLogo(address: string | null): Promise<HTMLImageElement | null> {
  if (address === null) return Promise.resolve(null);
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = address;
  });
}

function pebbleCanvas(): HTMLCanvasElement {
  const N = 256;
  const cells = 20;
  const step = N / cells;
  const cv = newCanvas(N, N);
  const g = context2d(cv);
  g.fillStyle = '#000';
  g.fillRect(0, 0, N, N);
  g.globalCompositeOperation = 'lighten';
  const rnd = mulberry32(7);
  for (let j = 0; j < cells; j++) {
    for (let i = 0; i < cells; i++) {
      const x = (i + 0.5 + (j % 2) * 0.5 + (rnd() - 0.5) * 0.35) * step;
      const y = (j + 0.5 + (rnd() - 0.5) * 0.35) * step;
      const r = step * (0.52 + rnd() * 0.12);
      for (const dx of [-N, 0, N]) {
        for (const dy of [-N, 0, N]) {
          const gr = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
          gr.addColorStop(0, '#fff');
          gr.addColorStop(0.55, 'rgba(255,255,255,0.72)');
          gr.addColorStop(1, 'rgba(255,255,255,0)');
          g.fillStyle = gr;
          g.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
        }
      }
    }
  }
  return cv;
}

function shadowCanvas(): HTMLCanvasElement {
  const N = 256;
  const cv = newCanvas(N, N);
  const g = context2d(cv);
  const gr = g.createRadialGradient(N / 2, N / 2, 0, N / 2, N / 2, N / 2);
  gr.addColorStop(0, 'rgba(0,0,0,0.75)');
  gr.addColorStop(0.45, 'rgba(0,0,0,0.35)');
  gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, N, N);
  return cv;
}

// ---- the ball's surface ----------------------------------------------------------------

/**
 * Pebbling and seams are computed in the shader from the ball's own surface direction,
 * rather than painted on a stretched texture: the opening shot looks straight down at the
 * ball, which is exactly where a wrapped texture pinches.
 */
function ballMaterial(pebbleTex: THREE.Texture, look: MetalLook): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ color: look.ball, metalness: 1, roughness: 0.42 });
  const vec4 = (xyz: readonly [number, number, number], w: number) => {
    const v = new THREE.Vector3(...xyz).normalize();
    return new THREE.Vector4(v.x, v.y, v.z, w);
  };
  const seam = (s: Seam) => vec4(s.n, s.lat ?? 0);
  const bend = (s: Seam) =>
    s.bend === undefined ? new THREE.Vector4(1, 0, 0, 0) : vec4(s.bend.m, s.bend.k);
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uPebble: { value: pebbleTex },
      uPebbleScale: { value: 0.8 },
      uSeamCross: { value: seam(BALL_SEAMS.cross) },
      uSeamMiddle: { value: seam(BALL_SEAMS.middle) },
      uSeamUpper: { value: seam(BALL_SEAMS.upper) },
      uSeamLower: { value: seam(BALL_SEAMS.lower) },
      uBendUpper: { value: bend(BALL_SEAMS.upper) },
      uBendLower: { value: bend(BALL_SEAMS.lower) },
      uSeamW: { value: 0.024 },
      uBump: { value: 0.9 },
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBallPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBallPos = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vBallPos;
        uniform sampler2D uPebble;
        uniform float uPebbleScale, uSeamW, uBump;
        uniform vec4 uSeamCross, uSeamMiddle, uSeamUpper, uSeamLower, uBendUpper, uBendLower;
        float seamDist(vec4 s, vec4 b, vec3 n) {
          float m = dot(b.xyz, n);
          return abs(asin(clamp(dot(s.xyz, n), -1.0, 1.0)) - s.w - b.w * m * m);
        }
        vec3 ballPerturb(vec3 surfPos, vec3 surfNorm, vec2 dHdxy, float faceDir) {
          vec3 sx = normalize(dFdx(surfPos)), sy = normalize(dFdy(surfPos));
          vec3 r1 = cross(sy, surfNorm), r2 = cross(surfNorm, sx);
          float det = dot(sx, r1) * faceDir;
          vec3 grad = sign(det) * (dHdxy.x * r1 + dHdxy.y * r2);
          return normalize(abs(det) * surfNorm - grad);
        }`,
      )
      .replace(
        '#include <map_fragment>',
        `
        vec3 bn = normalize(vBallPos);
        float seamD = min(min(seamDist(uSeamCross, vec4(0.0), bn), seamDist(uSeamMiddle, vec4(0.0), bn)),
                          min(seamDist(uSeamUpper, uBendUpper, bn), seamDist(uSeamLower, uBendLower, bn)));
        float seamT = clamp(seamD / uSeamW, 0.0, 1.0);
        float seamMask = 1.0 - smoothstep(0.55, 1.0, seamT);
        float pebbleW = smoothstep(1.0, 1.9, seamD / uSeamW);
        vec3 tp = vBallPos * uPebbleScale;
        vec3 tw = pow(abs(bn), vec3(4.0));
        tw /= (tw.x + tw.y + tw.z);
        float pebble = texture2D(uPebble, tp.yz).r * tw.x + texture2D(uPebble, tp.xz).r * tw.y + texture2D(uPebble, tp.xy).r * tw.z;
        float ballH = pebble * 0.3 * pebbleW - (1.0 - seamT * seamT) * 0.55;
        #include <map_fragment>`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        diffuseColor.rgb *= mix(1.0, mix(0.72, 1.0, pebble), pebbleW) * mix(1.0, 1.08, seamMask);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor + (1.0 - pebble) * 0.12 * pebbleW, 0.14, seamMask);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        normal = ballPerturb(-vViewPosition, normal, vec2(dFdx(ballH), dFdy(ballH)) * uBump, faceDirection);`,
      );
  };
  return mat;
}

// ---- the scene -------------------------------------------------------------------------

/** What the metal reflects: a dim, warm room with a few glowing panels, like softboxes. */
function studioScene(): THREE.Scene {
  const scene = new THREE.Scene();
  const room = new THREE.Mesh(
    new THREE.BoxGeometry(44, 32, 44),
    new THREE.MeshBasicMaterial({ color: 0x4a443d, side: THREE.BackSide }),
  );
  room.position.y = 10;
  scene.add(room);
  const panel = (
    w: number,
    h: number,
    pos: readonly [number, number, number],
    intensity: number,
    color: number,
  ) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(color).multiplyScalar(intensity),
        side: THREE.DoubleSide,
      }),
    );
    m.position.set(...pos);
    m.lookAt(0, 8, 0);
    scene.add(m);
  };
  panel(18, 10, [0, 25, 5], 10, 0xfff1dc);
  panel(10, 16, [-20, 11, 9], 7, 0xffe3bd);
  panel(8, 12, [20, 13, -5], 3.5, 0xfff4e6);
  panel(30, 10, [0, 9, 21], 6, 0xfff8ee);
  // Light bounced up off a warm surface, so the underside of the ball does not go muddy.
  panel(30, 12, [0, -8, 12], 1.4, 0xffe8cc);
  return scene;
}

function buildTrophy(
  cards: readonly TrophyCard[],
  plaque: readonly string[],
  logo: HTMLImageElement | null,
  look: MetalLook,
  anisotropy: number,
) {
  const group = new THREE.Group();
  const cardMeshes: THREE.Mesh[] = [];
  const tex = (canvas: HTMLCanvasElement, srgb: boolean) => {
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = anisotropy;
    return t;
  };
  const plateMaterial = ({ color, orm }: Plate) => {
    const ormTex = tex(orm, false);
    return new THREE.MeshStandardMaterial({
      map: tex(color, true),
      aoMap: ormTex,
      roughnessMap: ormTex,
      metalnessMap: ormTex,
      roughness: 1,
      metalness: 1,
    });
  };

  // Matte black like the real base; the slot frames catch a little more of the room.
  const black = new THREE.MeshStandardMaterial({
    color: 0x050505,
    roughness: 0.9,
    metalness: 0,
    envMapIntensity: 0.05,
  });
  const frameBlack = new THREE.MeshStandardMaterial({
    color: 0x101010,
    roughness: 0.3,
    metalness: 0,
    envMapIntensity: 0.45,
  });
  const emptyPanel = new THREE.MeshStandardMaterial({
    color: 0x040404,
    roughness: 0.85,
    metalness: 0,
    envMapIntensity: 0.05,
  });

  const lower = new THREE.Mesh(new THREE.BoxGeometry(DIM.lowerW, DIM.lowerH, DIM.lowerW), black);
  lower.position.y = DIM.lowerH / 2;
  const upper = new THREE.Mesh(new THREE.BoxGeometry(DIM.upperW, DIM.upperH, DIM.upperW), black);
  upper.position.y = DIM.lowerH + DIM.upperH / 2;
  group.add(lower, upper);

  const plaqueMat = plateMaterial(plaqueCanvases(plaque, look, logo));
  const plaqueFrameGeo = new THREE.BoxGeometry(PLAQUE.frameW, PLAQUE.frameH, 0.04);
  const plaqueGeo = new THREE.PlaneGeometry(PLAQUE.w, PLAQUE.h);
  const slotFrameGeo = new THREE.BoxGeometry(SLOT.w, SLOT.h, 0.035);
  const slotPlateGeo = new THREE.PlaneGeometry(SLOT.plateW, SLOT.plateH);

  const byFace = new Map<string, { card: TrophyCard; index: number }>();
  cards.forEach((card, i) => {
    const slot = slotForIndex(i);
    if (slot) byFace.set(`${slot.faceIndex}:${slot.row}:${slot.col}`, { card, index: i });
  });

  for (let face = 0; face < 4; face++) {
    const side = new THREE.Group();
    side.rotation.y = face * QUARTER; // front +z, right +x, back −z, left −x
    group.add(side);

    const uz = DIM.upperW / 2;
    const frame = new THREE.Mesh(plaqueFrameGeo, frameBlack);
    frame.position.set(0, upper.position.y, uz + 0.02);
    const plaqueMesh = new THREE.Mesh(plaqueGeo, plaqueMat);
    plaqueMesh.position.set(0, upper.position.y, uz + 0.042);
    side.add(frame, plaqueMesh);

    const lz = DIM.lowerW / 2;
    for (let row = 0; row < SLOT_ROWS; row++) {
      for (let col = 0; col < SLOT_COLUMNS; col++) {
        const x = (col - (SLOT_COLUMNS - 1) / 2) * (SLOT.w + SLOT.gapX);
        const y =
          DIM.lowerH / 2 + SLOT.gridOffsetY + ((SLOT_ROWS - 1) / 2 - row) * (SLOT.h + SLOT.gapY);
        const f = new THREE.Mesh(slotFrameGeo, frameBlack);
        f.position.set(x, y, lz + 0.0175);
        const filled = byFace.get(`${face}:${row}:${col}`);
        const plate = new THREE.Mesh(
          slotPlateGeo,
          filled ? plateMaterial(cardCanvases(filled.card, 101 + filled.index, look)) : emptyPanel,
        );
        plate.position.set(x, y, lz + 0.037);
        if (filled) {
          plate.userData['card'] = filled.card;
          cardMeshes.push(plate);
        }
        side.add(f, plate);
      }
    }
  }

  // Stem: a twisted, faceted cup, like the polished one on the real trophy.
  const profile = (
    [
      [1.32, 0],
      [1.36, 0.05],
      [1.3, 0.1],
      [1.05, 0.2],
      [0.8, 0.36],
      [0.62, 0.62],
      [0.5, 0.95],
      [0.43, 1.3],
      [0.45, 1.6],
      [0.53, 1.88],
      [0.64, 2.1],
      [0.6, 2.2],
      [0.45, 2.26],
    ] as const
  ).map(([r, y]) => new THREE.Vector2(r, y));
  const stemGeo = new THREE.LatheGeometry(profile, 10);
  const pos = stemGeo.attributes['position'];
  if (pos !== undefined) {
    for (let i = 0; i < pos.count; i++) {
      const a = pos.getY(i) * 0.45;
      const x = pos.getX(i);
      const z = pos.getZ(i);
      pos.setXYZ(
        i,
        x * Math.cos(a) - z * Math.sin(a),
        pos.getY(i),
        x * Math.sin(a) + z * Math.cos(a),
      );
    }
  }
  stemGeo.computeVertexNormals();
  const stem = new THREE.Mesh(
    stemGeo,
    new THREE.MeshStandardMaterial({
      color: look.stem,
      metalness: 1,
      roughness: 0.14,
      flatShading: true,
    }),
  );
  stem.position.y = BASE_TOP;
  group.add(stem);

  const pebble = tex(pebbleCanvas(), false);
  pebble.wrapS = pebble.wrapT = THREE.RepeatWrapping;
  const ball = new THREE.Mesh(
    new THREE.SphereGeometry(DIM.ballR, 160, 120),
    ballMaterial(pebble, look),
  );
  ball.position.y = BALL_Y;
  group.add(ball);

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(13, 13),
    new THREE.MeshBasicMaterial({
      map: tex(shadowCanvas(), false),
      transparent: true,
      depthWrite: false,
      color: 0x000000,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.01;

  return { group, shadow, cardMeshes, pebble };
}

// ---- the full-screen plate (from champion-card.js) -----------------------------------------

function openPlate(root: HTMLElement, card: TrophyCard, close: string) {
  const source = root.querySelector<HTMLElement>(
    `.trophy-card[data-season="${CSS.escape(card.seasonSlug)}"]`,
  );
  if (source === null) return;
  const dialog = document.createElement('dialog');
  dialog.className = 'trophy-modal';
  const body = document.createElement('div');
  body.className = 'trophy-modal-card';
  const plate = source.cloneNode(true);
  body.append(plate);
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'trophy-modal-close';
  button.textContent = close;
  button.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => dialog.remove());
  dialog.append(button, body);
  root.append(dialog);
  dialog.showModal();
}

// ---- mount -------------------------------------------------------------------------------

type Disposable = { dispose(): void };
const textureKeys = ['map', 'aoMap', 'roughnessMap', 'metalnessMap', 'envMap'] as const;

/** Every geometry, material and texture an object holds, to be disposed with it. */
function partsOf(root: THREE.Object3D, into: Set<Disposable>): Set<Disposable> {
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    if (o.geometry instanceof THREE.BufferGeometry) into.add(o.geometry);
    const materials: unknown[] = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of materials) {
      if (!(m instanceof THREE.Material)) continue;
      into.add(m);
      if (m instanceof THREE.MeshStandardMaterial || m instanceof THREE.MeshBasicMaterial) {
        for (const key of textureKeys) {
          const t: unknown = key in m ? m[key as keyof typeof m] : null;
          if (t instanceof THREE.Texture) into.add(t);
        }
      }
    }
  });
  return into;
}

// What the drawings on this page still hold (step 2.310 fix 1): scenes, listeners and parts
// (geometries, materials, textures) not yet released. Tests read it; every stop brings it back.
const alive = { scenes: 0, listeners: 0, parts: 0 };
/** What the trophy drawings on the page still hold. */
export function trophyAlive(): { scenes: number; listeners: number; parts: number } {
  return { ...alive };
}

/** Whether this browser draws WebGL2; without it the page keeps its plain plates. */
export function webgl2Available(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (gl === null) return false;
    // Give the test context back at once: a browser keeps only a few.
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

/**
 * Draw the trophy into the block's `.trophy-scroll`. Returns a function that stops it. The
 * page's plain plates stay until the first frame is drawn, and stay for good when it cannot be.
 */
export async function mountTrophy(root: HTMLElement, input: TrophySceneInput): Promise<() => void> {
  const stage = root.querySelector<HTMLElement>('.trophy-stage');
  const view = root.querySelector<HTMLElement>('.trophy-view');
  const canvas = root.querySelector<HTMLCanvasElement>('.trophy-canvas');
  const dots = root.querySelector<HTMLElement>('.trophy-dots');
  const faceLabel = root.querySelector<HTMLElement>('.trophy-face-label');
  if (stage === null || view === null || canvas === null || dots === null) return () => {};
  const look = metalOf(input.metal);
  const cards = input.cards;

  await loadCardFont();
  const logo = await loadLogo(input.logo);
  measureHtmlCards(root);
  if (!webgl2Available()) return () => {};

  // In Edit site's mirror (a frame scrolled in its own box) the trophy stands upright too.
  const reduceMotion =
    window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
    root.closest('.edit-site-frame, .ui-frame') !== null;
  // Every listener below takes this signal, so stopping removes them all.
  const listening = new AbortController();
  const { signal } = listening;
  signal.addEventListener('abort', () => (alive.listeners -= ownListeners));
  let ownListeners = 0;
  const listen = <K extends keyof HTMLElementEventMap>(
    target: HTMLElement | Window,
    type: K,
    handler: (e: HTMLElementEventMap[K]) => void,
    passive = false,
  ) => {
    target.addEventListener(type, handler as EventListener, { signal, passive });
    ownListeners += 1;
    alive.listeners += 1;
  };
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.3;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const studio = studioScene();
  const envMap = pmrem.fromScene(studio, 0.04).texture;
  for (const part of partsOf(studio, new Set())) part.dispose();
  const key = new THREE.DirectionalLight(0xfff0d6, 2.2);
  key.position.set(-6, 20, 12);
  const rim = new THREE.DirectionalLight(0xffdca8, 0.9);
  rim.position.set(9, 12, -10);
  // A soft light from just above the viewer, so the plates catch it.
  const fill = new THREE.DirectionalLight(0xfff4e0, 1.2);
  fill.position.set(0, 9, 24);
  scene.add(key, rim, fill);

  const { group, shadow, cardMeshes, pebble } = buildTrophy(
    cards,
    input.plaque,
    logo,
    look,
    renderer.capabilities.getMaxAnisotropy(),
  );
  // Each material gets the environment itself rather than through scene.environment, which
  // would replace every material's envMapIntensity and grey the black base.
  group.traverse((o) => {
    if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshStandardMaterial) {
      o.material.envMap = envMap;
    }
  });
  scene.add(group, shadow);
  const parts = partsOf(scene, new Set<Disposable>([pebble, envMap]));
  alive.scenes += 1;
  alive.parts += parts.size;
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 400);

  // ---- state
  let progressTarget = reduceMotion ? 1 : 0;
  let progress = progressTarget;
  let yaw = 0;
  let yawTarget = 0;
  let startDist = 16;
  let endDist = 40;
  let startFov = 30;
  const END_FOV = 30;
  let active = false;
  let raf = 0;
  let lastT = 0;
  let rendered = false;
  let pre = 0; // px of the stage still below the top of the window, before it pins
  let pinState = '';
  let dragging = false;

  root.classList.add(reduceMotion ? 'is-static' : 'is-scroll');

  function frameDistances() {
    const tanV = Math.tan(THREE.MathUtils.degToRad(END_FOV / 2));
    // Opening shot: the ball alone, filling most of the frame; on a narrow screen the lens
    // widens instead of the camera backing off, and narrows again as it pulls back.
    startDist = 16;
    const ballTan = DIM.ballR / Math.sqrt(startDist ** 2 - DIM.ballR ** 2);
    startFov = Math.max(
      END_FOV,
      THREE.MathUtils.radToDeg(2 * Math.atan(ballTan / (0.8 * Math.min(1, camera.aspect)))),
    );
    // Upright: the whole trophy, with room for it to turn without clipping.
    const halfH = (TOP_Y / 2) * 1.06;
    const halfW = 4.3;
    endDist = Math.max(halfH / tanV, halfW / (tanV * camera.aspect)) + DIM.lowerW / 2;
  }

  function resize(): boolean {
    const w = canvas?.clientWidth ?? 0;
    const h = canvas?.clientHeight ?? 0;
    if (!w || !h) return false;
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    frameDistances();
    return true;
  }

  /** Pin the stage while the section's extra height scrolls past, and read the raise. */
  function readScroll() {
    if (reduceMotion || stage === null || !root.offsetHeight) return;
    // The site's header stays at the top as the page scrolls: the stage pins below it.
    const header = document.querySelector('.site-header')?.getBoundingClientRect().bottom ?? 0;
    const top = Math.max(0, header);
    root.style.setProperty('--trophy-top', `${top.toFixed(1)}px`);
    const raw = root.getBoundingClientRect();
    const rect = { top: raw.top - top, bottom: raw.bottom - top, height: raw.height };
    const stageH = stage.offsetHeight;
    const state = rect.top > 0 ? '' : rect.bottom > stageH ? 'is-pinned' : 'is-past';
    if (state !== pinState) {
      root.classList.remove('is-pinned', 'is-past');
      if (state) root.classList.add(state);
      pinState = state;
    }
    pre = Math.max(0, rect.top);
    root.style.setProperty('--trophy-pre', `${pre.toFixed(1)}px`);
    const travel = rect.height - stageH;
    progressTarget = travel > 0 ? clamp01(-rect.top / (travel * RAISE_SHARE)) : 1;
  }

  const target = new THREE.Vector3();
  function placeCamera() {
    const e = easeInOut(progress);
    const polar = 0.02 + (THREE.MathUtils.degToRad(81) - 0.02) * e;
    const azimuth = 0.62 * (1 - e);
    const pull = easeInOut(clamp01(progress * 1.1));
    const dist = startDist + (endDist - startDist) * pull;
    camera.fov = startFov + (END_FOV - startFov) * pull;
    camera.updateProjectionMatrix();
    target.set(0, BALL_Y + (TOP_Y * 0.5 - 0.3 - BALL_Y) * e, 0);
    camera.position.set(
      target.x + dist * Math.sin(polar) * Math.sin(azimuth),
      target.y + dist * Math.cos(polar),
      target.z + dist * Math.sin(polar) * Math.cos(azimuth),
    );
    camera.lookAt(target);
    // Until the stage pins, centre the shot on the part that can be seen, but only so far
    // that the ball stays inside the stage.
    const w = canvas?.clientWidth ?? 0;
    const h = canvas?.clientHeight ?? 0;
    const shift = Math.min(pre / 2, Math.max(0, h / 2 - 0.44 * Math.min(w, h)));
    if (shift > 0.5 && w && h) camera.setViewOffset(w, h, 0, shift, w, h);
    else if (camera.view?.enabled) camera.clearViewOffset();
  }

  const upright = () => progress > 0.985;
  const faceIndex = () => ((Math.round(-yaw / QUARTER) % 4) + 4) % 4;

  dots.replaceChildren(
    ...input.words.showFace.map((label, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'trophy-dot';
      b.dataset['face'] = String(i);
      b.setAttribute('aria-label', label);
      return b;
    }),
  );

  let shownFace = -1;
  function updateUi() {
    if (stage === null || dots === null) return;
    stage.style.setProperty('--raise', progress.toFixed(3));
    stage.classList.toggle('is-upright', upright());
    const f = faceIndex();
    if (f !== shownFace) {
      shownFace = f;
      dots
        .querySelectorAll('.trophy-dot')
        .forEach((d, i) => d.classList.toggle('is-active', i === f));
      if (faceLabel !== null) faceLabel.textContent = input.words.faces[f] ?? '';
    }
  }

  function frame(t: number) {
    raf = 0;
    // Capped, but generously: a slow device should finish a turn late, not in slow motion.
    const dt = lastT ? Math.min(0.12, (t - lastT) / 1000) : 1 / 60;
    lastT = t;
    progress += (progressTarget - progress) * (1 - Math.exp(-dt * 7));
    if (Math.abs(progressTarget - progress) < 0.0004) progress = progressTarget;
    yaw += (yawTarget - yaw) * (1 - Math.exp(-dt * (dragging ? 22 : 7)));
    if (Math.abs(yawTarget - yaw) < 0.0004) yaw = yawTarget;
    group.rotation.y = yaw;
    placeCamera();
    updateUi();
    renderer.render(scene, camera);
    if (!rendered) {
      rendered = true;
      root.classList.add('is-ready');
    }
    if (active && (progress !== progressTarget || yaw !== yawTarget))
      raf = requestAnimationFrame(frame);
    else lastT = 0;
  }
  const kick = () => {
    if (active && !raf) raf = requestAnimationFrame(frame);
  };

  const io = new IntersectionObserver(([entry]) => {
    active = entry?.isIntersecting ?? false;
    if (active && resize()) {
      readScroll();
      progress = progressTarget;
      kick();
    }
  });
  io.observe(root);
  const ro = new ResizeObserver(() => {
    if (resize()) {
      readScroll();
      kick();
    }
  });
  ro.observe(view);
  // Pinning has to follow every scroll, drawn or not.
  const onScroll = () => {
    readScroll();
    kick();
  };
  listen(window, 'scroll', onScroll, true);

  // ---- turning
  const snap = (v: number) => Math.round(v / QUARTER) * QUARTER;
  const turn = (dir: number) => {
    if (!upright()) return;
    yawTarget = snap(yawTarget) - dir * QUARTER;
    kick();
  };
  root
    .querySelectorAll<HTMLButtonElement>('.trophy-arrow')
    .forEach((b) => listen(b, 'click', () => turn(Number(b.dataset['turn']))));
  listen(dots, 'click', (e) => {
    const d = e.target instanceof Element ? e.target.closest<HTMLElement>('.trophy-dot') : null;
    if (d === null || !upright()) return;
    const want = Number(d.dataset['face']);
    let delta = (((want - faceIndex()) % 4) + 4) % 4;
    if (delta === 3) delta = -1;
    yawTarget = snap(yawTarget) - delta * QUARTER;
    kick();
  });
  listen(stage, 'keydown', (e) => {
    if (e.key === 'ArrowLeft') {
      turn(-1);
      e.preventDefault();
    }
    if (e.key === 'ArrowRight') {
      turn(1);
      e.preventDefault();
    }
  });

  // ---- pointer: drag to turn, tap to open
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function cardAt(clientX: number, clientY: number): TrophyCard | null {
    if (canvas === null || !upright() || !cardMeshes.length) return null;
    const r = canvas.getBoundingClientRect();
    ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hit = raycaster.intersectObjects(cardMeshes, false)[0];
    const card: unknown = hit?.object.userData['card'];
    return cards.find((c) => c === card) ?? null;
  }

  let down: { x: number; y: number; yaw: number; id: number } | null = null;
  listen(canvas, 'pointerdown', (e) => {
    if (e.button !== 0) return;
    down = { x: e.clientX, y: e.clientY, yaw: yawTarget, id: e.pointerId };
  });
  listen(canvas, 'pointermove', (e) => {
    if (down && e.pointerId === down.id && upright()) {
      const dx = e.clientX - down.x;
      if (!dragging && Math.abs(dx) > 6 && Math.abs(dx) > Math.abs(e.clientY - down.y)) {
        dragging = true;
        canvas.setPointerCapture(e.pointerId);
        canvas.classList.add('is-dragging');
      }
      if (dragging) {
        yawTarget = down.yaw + (dx / canvas.clientWidth) * Math.PI * 1.6;
        kick();
        return;
      }
    }
    if (e.pointerType === 'mouse' && !down) {
      canvas.classList.toggle('is-over-card', cardAt(e.clientX, e.clientY) !== null);
    }
  });
  let justDragged = false;
  const release = (e: PointerEvent) => {
    if (!down || e.pointerId !== down.id) return;
    down = null;
    if (!dragging) return;
    dragging = false;
    justDragged = true;
    canvas.classList.remove('is-dragging');
    yawTarget = snap(yawTarget);
    kick();
  };
  listen(canvas, 'pointerup', release);
  listen(canvas, 'pointercancel', release);
  // Plates open on click, not pointerup, so a touch's own click does not land on the dialog.
  listen(canvas, 'click', (e) => {
    if (justDragged) {
      justDragged = false;
      return;
    }
    const card = cardAt(e.clientX, e.clientY);
    if (card) openPlate(root, card, input.words.close);
  });

  // First frame now; the observer takes over deciding when to draw.
  resize();
  readScroll();
  progress = progressTarget;
  active = true;
  kick();

  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    active = false;
    if (raf) cancelAnimationFrame(raf);
    io.disconnect();
    ro.disconnect();
    listening.abort();
    root.querySelector('dialog.trophy-modal')?.remove();
    for (const part of parts) part.dispose();
    alive.parts -= parts.size;
    alive.scenes -= 1;
    pmrem.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    root.classList.remove('is-pinned', 'is-past', 'is-scroll', 'is-static', 'is-ready');
    stage.classList.remove('is-upright');
    root.style.removeProperty('--trophy-pre');
    root.style.removeProperty('--trophy-top');
  };
}
