// What a hand-over form says when its command refused (T-714): a page left open is told
// plainly why nothing changed, never "you do not have access" (a 403).
import { describe, expect, it } from 'vitest';
import { saidOfRefusal } from './problems.ts';

describe('saidOfRefusal', () => {
  it('says a stale Offer form plainly: the owner no longer owns the league', () => {
    expect(saidOfRefusal('not-allowed', 'offer')).toBe('notTheOwner');
  });

  it('keeps not-allowed elsewhere for the 403: not this person’s to answer', () => {
    expect(saidOfRefusal('not-allowed')).toBeUndefined();
  });

  it('says each code a hand-over command answers with', () => {
    expect(saidOfRefusal('not-the-owner')).toBe('notTheOwner');
    expect(saidOfRefusal('no-open-offer', 'offer')).toBe('noOpenOffer');
    expect(saidOfRefusal('offer-open', 'offer')).toBe('offerOpen');
    expect(saidOfRefusal('not-an-admin', 'offer')).toBe('notAnAdmin');
  });
});
