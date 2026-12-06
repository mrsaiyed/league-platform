import { describe, expect, it } from 'vitest';
import { displayCss } from './display-css.ts';
import { frameAwareCss, frameClass } from './frame-css.ts';

const guard = ':where(:not(.ui-frame *))';

describe('frameAwareCss (step 2.330, T-1029)', () => {
  it('guards a width rule for the page and adds its twin for the frame, right after it', () => {
    const css =
      '.a { color: red; }\n@media (min-width: 48rem) {\n  .a, .b > .c { color: blue; }\n}\n';
    expect(frameAwareCss(css)).toBe(
      '.a { color: red; }\n' +
        `@media (min-width: 48rem) {\n  .a${guard}, .b > .c${guard} { color: blue; }\n}\n` +
        '@container ui-frame (min-width: 48rem) {\n  .a, .b > .c { color: blue; }\n}\n',
    );
    expect(frameClass).toBe('ui-frame');
  });

  it('puts the guard before a pseudo-element, and keeps a comment before a rule outside it', () => {
    const css =
      '/* why */\n@media (max-width: 47.99rem) { /* in */ .a::after, .b:hover { x: 1; } }';
    const out = frameAwareCss(css);
    expect(out).toContain(`.a${guard}::after, .b:hover${guard} {`);
    expect(out.startsWith('/* why */\n@media (max-width: 47.99rem) {')).toBe(true);
    expect(out).toContain('@container ui-frame (max-width: 47.99rem) { /* in */ .a::after');
  });

  it('turns "and" and a list into a container condition, and looks inside @supports', () => {
    const both = frameAwareCss('@media (min-width: 30rem) and (max-width: 40rem) { .a { x: 1; } }');
    expect(both).toContain('@container ui-frame (min-width: 30rem) and (max-width: 40rem) {');
    const list = frameAwareCss('@media (max-width: 20rem), (min-width: 60rem) { .a { x: 1; } }');
    expect(list).toContain('@container ui-frame ((max-width: 20rem)) or ((min-width: 60rem)) {');
    const nested = frameAwareCss(
      '@supports (display: grid) { @media (min-width: 48rem) { .a { x: 1; } } }',
    );
    expect(nested).toContain(
      `@supports (display: grid) { @media (min-width: 48rem) { .a${guard} {`,
    );
    expect(nested).toContain('@container ui-frame (min-width: 48rem) { .a { x: 1; } }');
  });

  it('leaves alone what does not ask the width, and strings with braces', () => {
    const css =
      '@media (prefers-reduced-motion: reduce) { .a { x: 1; } }\n' +
      '@media (min-width: 40rem) and (min-height: 30rem) { .b { y: 2; } }\n' +
      "@keyframes k { from { opacity: 0; } }\n.c::before { content: '{'; }";
    expect(frameAwareCss(css)).toBe(css);
  });

  it('the display stylesheet: every width rule of the pieces is guarded and twinned', () => {
    const media = displayCss.match(/@media \([^)]*-width[^{]*\{/g) ?? [];
    const twins = displayCss.match(/@container ui-frame [^{]*\{/g) ?? [];
    expect(media.length).toBeGreaterThan(30);
    expect(twins.length).toBe(media.length);
    // Each width rule holds at least one guarded selector.
    expect(displayCss.split(guard).length - 1).toBeGreaterThan(media.length);
  });
});
