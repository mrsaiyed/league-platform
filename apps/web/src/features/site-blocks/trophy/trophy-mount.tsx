'use client';
// The 3D trophy's starter (step 2.310 part b, T-102, T-1088): a mark inside the trophy block
// that, with scripts on, waits until the trophy is about to be seen and only then fetches
// the drawing (trophy-scene.ts, three.js with it) by a dynamic import(), so a page without a
// 3D trophy, or a visit that never scrolls to one, never downloads it. Without scripts, or
// when the drawing cannot run (no WebGL2), the page's plain plates stay.
import { useEffect, useRef } from 'react';
import type { TrophySceneInput } from './trophy-scene-types.ts';

export function TrophyMount({ input }: { readonly input: TrophySceneInput }) {
  const mark = useRef<HTMLSpanElement>(null);
  // The drawing starts again only when what it draws changes, not when the page draws an
  // equal input again (fix 1): its key is the input's own words.
  const key = JSON.stringify(input);
  const latest = useRef(input);
  latest.current = input;
  useEffect(() => {
    const input = latest.current;
    const root = mark.current?.closest<HTMLElement>('.trophy-scroll');
    if (root === null || root === undefined) return;
    let stop: (() => void) | undefined;
    let gone = false;
    const start = () => {
      import('./trophy-scene.ts')
        .then((scene) => scene.mountTrophy(root, input))
        .then((stopIt) => {
          if (gone) stopIt();
          else stop = stopIt;
        })
        .catch((error: unknown) => {
          // The plain plates stay; say why for whoever looks.
          console.warn('trophy: the 3D drawing could not start', error);
          root.dataset['trophyFailed'] = '';
        });
    };
    const near = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        near.disconnect();
        start();
      },
      { rootMargin: '400px 0px' },
    );
    near.observe(root);
    return () => {
      gone = true;
      near.disconnect();
      stop?.();
    };
  }, [key]);
  return <span ref={mark} hidden data-trophy-mount="" />;
}
