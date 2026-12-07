// Step 2.310 fix 1: the 3D trophy, started and stopped three times on the same block, leaves
// nothing behind: no listener on the page, the window or the block's own parts, no drawing
// context, no geometry, material or texture. Run without a browser: a page made of plain
// event targets stands in for the block's markup, and a stand-in replaces three.js's
// renderer (the only part that needs a real GPU); the rest of three.js is the real one.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { TrophySceneInput } from './trophy-scene-types.ts';

/**
 * Listeners attached to the stand-in page and not yet let go, counted by the page itself: one
 * that comes with no signal to let it go is never taken off this count.
 */
let attached = 0;
const contexts = { made: 0, lost: 0, testLost: 0 };
/** The pictures drawn onto any canvas (the plaque's logo is the only one the scene draws). */
let pictures = 0;

vi.mock('three', async (load) => {
  const real = await load<typeof import('three')>();
  class Renderer {
    capabilities = { getMaxAnisotropy: () => 4 };
    constructor() {
      contexts.made += 1;
    }
    setPixelRatio() {}
    setSize() {}
    render() {}
    dispose() {}
    forceContextLoss() {
      contexts.lost += 1;
    }
  }
  class Pmrem {
    fromScene() {
      return { texture: new real.Texture() };
    }
    dispose() {}
  }
  return { ...real, WebGLRenderer: Renderer, PMREMGenerator: Pmrem };
});

type Options = boolean | { readonly signal?: AbortSignal; readonly passive?: boolean };

class FakeEl extends EventTarget {
  readonly dataset: Record<string, string> = {};
  readonly children: FakeEl[] = [];
  readonly classes = new Set<string>();
  readonly classList = {
    add: (...n: string[]) => n.forEach((c) => this.classes.add(c)),
    remove: (...n: string[]) => n.forEach((c) => this.classes.delete(c)),
    toggle: (n: string, on?: boolean) => {
      if (on ?? !this.classes.has(n)) this.classes.add(n);
      else this.classes.delete(n);
    },
    contains: (n: string) => this.classes.has(n),
  };
  readonly props = new Map<string, string>();
  readonly style = {
    setProperty: (k: string, v: string) => this.props.set(k, v),
    removeProperty: (k: string) => this.props.delete(k),
  };
  width = 300;
  height = 100;
  clientWidth = 390;
  clientHeight = 600;
  offsetHeight = 600;
  textContent = '';
  constructor(readonly parts: Readonly<Record<string, FakeEl | FakeEl[]>> = {}) {
    super();
  }
  override addEventListener(type: string, listener: EventListener | null, options?: Options) {
    super.addEventListener(type, listener, options);
    attached += 1;
    const signal = typeof options === 'object' ? options.signal : undefined;
    signal?.addEventListener('abort', () => (attached -= 1));
  }
  querySelector(sel: string) {
    const found = this.parts[sel];
    return Array.isArray(found) ? (found[0] ?? null) : (found ?? null);
  }
  querySelectorAll(sel: string) {
    if (sel === '.trophy-dot') return this.children;
    const found = this.parts[sel];
    return Array.isArray(found) ? found : found === undefined ? [] : [found];
  }
  closest() {
    return null;
  }
  replaceChildren(...els: FakeEl[]) {
    this.children.splice(0, this.children.length, ...els);
  }
  setAttribute() {}
  setPointerCapture() {}
  getBoundingClientRect() {
    return { top: 0, bottom: 600, left: 0, height: 600, width: 390 };
  }
  getContext(kind: string): unknown {
    if (kind === 'webgl2') {
      return { getExtension: () => ({ loseContext: () => (contexts.testLost += 1) }) };
    }
    return new Proxy(
      {},
      {
        get: (_, key) =>
          key === 'drawImage'
            ? () => (pictures += 1)
            : key === 'measureText'
              ? (text: string) => ({ width: text.length * 50 })
              : key === 'createLinearGradient' || key === 'createRadialGradient'
                ? () => ({ addColorStop() {} })
                : () => undefined,
        set: () => true,
      },
    );
  }
}

const win = new FakeEl();
beforeAll(() => {
  vi.stubGlobal(
    'window',
    Object.assign(win, {
      matchMedia: () => ({ matches: false }),
      devicePixelRatio: 1,
    }),
  );
  vi.stubGlobal('document', {
    createElement: () => new FakeEl(),
    fonts: { load: () => Promise.resolve([]) },
    querySelector: () => null,
  });
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
});
afterAll(() => vi.unstubAllGlobals());

const input: TrophySceneInput = {
  cards: [
    { seasonSlug: 'fall-2025', lines: ['Hilltop Foxes Fall 2025', 'Captain: Bo Sample'] },
    { seasonSlug: 'fall-2026', lines: ['Lakeside Owls Fall 2026'] },
  ],
  plaque: ['Made-up League', 'Champions'],
  logo: null,
  metal: 'brass',
  words: {
    faces: ['Front', 'Right side', 'Back', 'Left side'],
    showFace: ['Show: Front', 'Show: Right side', 'Show: Back', 'Show: Left side'],
    close: 'Close',
  },
};

function block() {
  const stage = new FakeEl();
  return new FakeEl({
    '.trophy-stage': stage,
    '.trophy-view': new FakeEl(),
    '.trophy-canvas': new FakeEl(),
    '.trophy-dots': new FakeEl(),
    '.trophy-face-label': new FakeEl(),
    '.trophy-arrow': [new FakeEl(), new FakeEl()],
  });
}

describe('the 3D trophy started and stopped three times (step 2.310 fix 1)', () => {
  it('leaves no listener, no drawing context and no part behind', async () => {
    const scene = await import('./trophy-scene.ts');
    const root = block();
    const seen: number[] = [];
    for (let round = 0; round < 3; round += 1) {
      const stop = await scene.mountTrophy(root as unknown as HTMLElement, input);
      const running = scene.trophyAlive();
      expect(running.scenes).toBe(1);
      expect(running.listeners).toBe(10);
      expect(running.parts).toBeGreaterThan(20);
      expect(attached).toBe(running.listeners);
      expect(root.classes.has('is-scroll')).toBe(true);
      seen.push(attached);
      stop();
      expect(scene.trophyAlive()).toEqual({ scenes: 0, listeners: 0, parts: 0 });
      expect(attached).toBe(0);
      expect(contexts.lost).toBe(contexts.made);
      expect([...root.classes]).toEqual([]);
    }
    expect(new Set(seen).size).toBe(1);
    expect(contexts.made).toBe(3);
    // Each start asked whether WebGL2 is there, and gave that test context back.
    expect(contexts.testLost).toBe(3);
  });

  it('every part the scene made is disposed when it stops', async () => {
    const three = await import('three');
    const scene = await import('./trophy-scene.ts');
    const disposed = new Set<unknown>();
    const spies = [three.BufferGeometry, three.Material, three.Texture].map((kind) =>
      vi.spyOn(kind.prototype, 'dispose').mockImplementation(function (this: unknown) {
        disposed.add(this);
      }),
    );
    const stop = await scene.mountTrophy(block() as unknown as HTMLElement, input);
    const made = scene.trophyAlive().parts;
    stop();
    spies.forEach((s) => s.mockRestore());
    // The studio's own parts are disposed at start, the trophy's at the stop.
    expect(disposed.size).toBeGreaterThanOrEqual(made);
  });
});

describe("the plaque's logo (step 2.349)", () => {
  /** A stand-in for the browser's picture loader: loads at once, or fails when asked to. */
  const pictureLoader = (loads: boolean) =>
    class {
      naturalWidth = 200;
      naturalHeight = 100;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_: string) {
        queueMicrotask(() => (loads ? this.onload?.() : this.onerror?.()));
      }
    };
  const drawn = async (logo: string | null, loads: boolean) => {
    vi.stubGlobal('Image', pictureLoader(loads));
    const scene = await import('./trophy-scene.ts');
    pictures = 0;
    const stop = await scene.mountTrophy(block() as unknown as HTMLElement, { ...input, logo });
    stop();
    return pictures;
  };

  it('is drawn on the plaque when the league has one, and not when it has none', async () => {
    expect(
      await drawn('/harbor-city/logos/00000000000000000000000000000001', true),
    ).toBeGreaterThan(0);
    expect(await drawn(null, true)).toBe(0);
  });

  it('a logo that cannot be loaded leaves the plaque as the name alone, the trophy still drawn', async () => {
    expect(await drawn('/harbor-city/logos/00000000000000000000000000000001', false)).toBe(0);
  });
});
