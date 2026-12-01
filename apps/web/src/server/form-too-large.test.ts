import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  actionBodyLimitBytes,
  formTooLargePage,
  isNoScriptFormTooLarge,
} from './form-too-large.ts';

const form = (fields: Record<string, string>) => new Headers(fields);
const multipart = 'multipart/form-data; boundary=----x';

describe('a form sent without scripts that is larger than a server action reads', () => {
  it("is the size next.config.ts gives Next.js's server actions", () => {
    const config = readFileSync(new URL('../../next.config.ts', import.meta.url), 'utf8');
    expect(config).toContain("serverActions: { bodySizeLimit: '2mb' }");
    expect(actionBodyLimitBytes).toBe(2 * 1024 * 1024);
  });

  it('is answered when a no-script form with a file declares more than that', () => {
    const big = String(actionBodyLimitBytes + 1);
    expect(
      isNoScriptFormTooLarge('POST', form({ 'content-type': multipart, 'content-length': big })),
    ).toBe(true);
    // Exactly the limit is read by the action, which refuses it in its own words.
    const exact = String(actionBodyLimitBytes);
    expect(
      isNoScriptFormTooLarge('POST', form({ 'content-type': multipart, 'content-length': exact })),
    ).toBe(false);
    // A form sent by script is the action's to answer; a page asked for is never a form.
    expect(
      isNoScriptFormTooLarge(
        'POST',
        form({ 'content-type': multipart, 'content-length': big, 'next-action': 'a1' }),
      ),
    ).toBe(false);
    expect(
      isNoScriptFormTooLarge('GET', form({ 'content-type': multipart, 'content-length': big })),
    ).toBe(false);
    // A form with no file in it, or one that declares no size, is passed on as before.
    expect(
      isNoScriptFormTooLarge(
        'POST',
        form({ 'content-type': 'application/x-www-form-urlencoded', 'content-length': big }),
      ),
    ).toBe(false);
    expect(isNoScriptFormTooLarge('POST', form({ 'content-type': multipart }))).toBe(false);
  });

  it('says so in the words given and leads back only to an address of this site', () => {
    const words = { title: 'Too <big>', body: 'At most 2 MB & no more.', back: 'Back' };
    const page = formTooLargePage(words, '/north-valley/admin/teams/herons?saved="x"');
    expect(page).toContain('<h1>Too &lt;big&gt;</h1>');
    expect(page).toContain('<p>At most 2 MB &amp; no more.</p>');
    expect(page).toContain(
      '<a href="/north-valley/admin/teams/herons?saved=&quot;x&quot;">Back</a>',
    );
    expect(page).not.toContain('<script');
    expect(formTooLargePage(words, '//elsewhere.example/x')).toContain('<a href="/">Back</a>');
    expect(formTooLargePage(words, 'https://elsewhere.example/x')).toContain(
      '<a href="/">Back</a>',
    );
  });
});
