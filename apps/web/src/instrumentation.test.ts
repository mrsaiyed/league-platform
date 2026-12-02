// Step 2.301: Next.js builds instrumentation.ts for the Edge Runtime too, and every Node.js
// module it reaches there printed an "Edge Runtime" warning and "Ecmascript file had an
// error" (72 lines at one start of the practice site, burying the transfer's report). The
// file may import only types itself; everything else is a dynamic import behind a check of
// NEXT_RUNTIME, which Next.js writes into each build as a fixed value, so the Edge build
// drops it. The start itself was counted by hand (docs/build/handover/lanes/2.301.md).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const source = readFileSync(new URL('./instrumentation.ts', import.meta.url), 'utf8');
const code = source
  .split('\n')
  .filter((line) => !line.trimStart().startsWith('//'))
  .join('\n');

describe('instrumentation.ts reaches no Node.js module in the Edge build (step 2.301)', () => {
  it('imports only types at its top', () => {
    const imports = code.match(/^import .*$/gm) ?? [];
    expect(imports.length).toBeGreaterThan(0);
    for (const line of imports) expect(line).toMatch(/^import type /);
  });

  it('reaches every other module only behind a NEXT_RUNTIME check', () => {
    const blocks = code.split(/\bexport\b/).slice(1);
    const dynamic = blocks.filter((block) => block.includes('import('));
    expect(dynamic).toHaveLength(2);
    for (const block of dynamic) {
      const guard = block.search(/if \(process\.env\.NEXT_RUNTIME (===|!==) '(nodejs|edge)'\)/);
      expect(guard, block).toBeGreaterThan(-1);
      expect(block.indexOf('import(')).toBeGreaterThan(guard);
    }
    expect(code).toContain("process.env.NEXT_RUNTIME === 'nodejs'");
  });
});
