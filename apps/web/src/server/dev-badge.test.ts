import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { devBadge } from './dev-badge.ts';

describe('the dev badge (steps 2.273 and 2.277)', () => {
  it('is hidden', () => {
    expect(devBadge).toEqual({ devIndicators: false });
  });

  it('is hidden on every start: the app settings spread it with no condition', () => {
    const config = readFileSync(new URL('../../next.config.ts', import.meta.url), 'utf8');
    expect(config).toMatch(/^\s*\.\.\.devBadge,\s*$/m);
    expect(config).not.toMatch(/devIndicatorsFor|isPracticeStart\(\)\s*\?/);
  });
});
