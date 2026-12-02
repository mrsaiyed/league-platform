// content.clear_award_note (step 2.299, 2.282 second look finding 3, T-921): a kept name is
// taken away in an archived or suspended league too (it changes no result; it is how a
// removal request is honoured), by whoever holds `content.edit`, and by nobody else.
import { describe, expect, it } from 'vitest';
import { clearAwardNote } from './clear-award-note.ts';
import { adminId, grantOf, scorerId, sponsorsWorld } from './sponsors.test-helper.ts';

const awardId = '01900000-0000-7000-8000-000000000201';

describe('content.clear_award_note (2.299)', () => {
  for (const status of ['archived', 'suspended', 'live']) {
    it(`is allowed for an admin in a ${status} league`, async () => {
      const { deps, as } = sponsorsWorld({ status });
      expect(await clearAwardNote(as(adminId), { awardId }, deps)).toEqual({
        ok: true,
        value: { cleared: false },
      });
    });
  }

  it('is refused to a scorekeeper, whatever the league', async () => {
    const { deps, as } = sponsorsWorld({
      status: 'archived',
      grants: [grantOf(adminId, 'admin'), grantOf(scorerId, 'scorekeeper')],
    });
    expect((await clearAwardNote(as(scorerId), { awardId }, deps)).ok).toBe(false);
  });
});
