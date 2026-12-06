// A team page's tab and preview name the team and the league (step 2.345, T-1079, S-396).
import { describe, expect, it } from 'vitest';
import { teamPageMetadata } from './team-preview.ts';

describe('teamPageMetadata', () => {
  it("names the team's own name and the league's, in the tab and the preview", () => {
    const metadata = teamPageMetadata('Harbor Hawks', 'Harbor City League');
    expect(metadata.title).toEqual({ absolute: 'Harbor Hawks · Harbor City League' });
    expect(metadata.openGraph).toMatchObject({
      title: 'Harbor Hawks · Harbor City League',
      siteName: 'Harbor City League',
    });
    expect(metadata.twitter).toMatchObject({ title: 'Harbor Hawks · Harbor City League' });
    expect(JSON.stringify(metadata)).not.toContain('Team ·');
  });

  it('writes a name with "%s" or "$&" as it is: no template garbles it', () => {
    const metadata = teamPageMetadata('100% $& Co', 'Harbor City League');
    expect(metadata.title).toEqual({ absolute: '100% $& Co · Harbor City League' });
  });
});
