// setLeagueTexts on a stand-in store; against the real database it is run by the role
// matrix, the isolation cases and the leagues store's own test.
import { describe, expect, it } from 'vitest';
import { testDeps } from '../../../command/testing/memory-transaction.ts';
import { leagueId, memoryLeagues, ownerId } from '../memory-leagues.test-helper.ts';
import { setLeagueTexts } from './set-league-texts.ts';

const owner = { leagueId, accountId: ownerId, requestId: 'request-1' };
const texts = {
  description: '  Friday nights since 2015  ',
  about: 'We play on Fridays.\r\n\r\nEveryone is welcome.',
  rules: 'Two halves of 20 minutes.',
  contactLink: 'https://social.example.org/our-league',
};

function setUp(status: 'draft' | 'archived' = 'draft') {
  const { db, transaction, as } = memoryLeagues();
  as(ownerId);
  if (db.state.league !== undefined) db.state.league = { ...db.state.league, status };
  return { db, deps: testDeps(transaction) };
}

describe('setLeagueTexts', () => {
  it('keeps the four texts trimmed, with plain line breaks, and logs which changed but not what they say', async () => {
    const { db, deps } = setUp();
    expect(await setLeagueTexts(owner, { ...texts, version: 3 }, deps)).toEqual({
      ok: true,
      value: { version: 4 },
    });
    expect(db.state.texts).toEqual({
      description: 'Friday nights since 2015',
      about: 'We play on Fridays.\n\nEveryone is welcome.',
      rules: 'Two halves of 20 minutes.',
      contactLink: 'https://social.example.org/our-league',
    });
    expect(db.state.activity).toMatchObject([
      {
        action: 'leagues.set_texts',
        targetId: leagueId,
        details: { changed: 'description,about,rules,contactLink' },
      },
    ]);
    expect(JSON.stringify(db.state.activity)).not.toContain('Fridays');
  });

  it('keeps markup as the text it is: the pages show it escaped', async () => {
    const { db, deps } = setUp();
    const about = '<script>alert(1)</script> & <b>bold</b>';
    expect(await setLeagueTexts(owner, { ...texts, about, version: 3 }, deps)).toMatchObject({
      ok: true,
    });
    expect(db.state.texts?.about).toBe(about);
  });

  it('an empty box is none', async () => {
    const { db, deps } = setUp();
    db.state.texts = { description: 'Old', about: 'Old', rules: 'Old', contactLink: null };
    const none = { description: ' ', about: '', rules: '\n', contactLink: '' };
    expect(await setLeagueTexts(owner, { ...none, version: 3 }, deps)).toMatchObject({
      ok: true,
    });
    expect(db.state.texts).toEqual({
      description: null,
      about: null,
      rules: null,
      contactLink: null,
    });
  });

  it('changes nothing and logs nothing when the texts are the same', async () => {
    const { db, deps } = setUp();
    db.state.texts = {
      description: 'Friday nights since 2015',
      about: 'We play on Fridays.\n\nEveryone is welcome.',
      rules: 'Two halves of 20 minutes.',
      contactLink: 'https://social.example.org/our-league',
    };
    expect(await setLeagueTexts(owner, { ...texts, version: 3 }, deps)).toEqual({
      ok: true,
      value: { version: 3 },
    });
    expect(db.state.activity).toEqual([]);
  });

  it.each([
    ['a description of two lines', { description: 'One\nTwo' }],
    ['a description too long', { description: 'D'.repeat(201) }],
    ['an About too long', { about: 'A'.repeat(8001) }],
    ['Rules too long', { rules: 'R'.repeat(8001) }],
    ['a control character in About', { about: 'Bell \u0007' }],
    ['a contact link that is not a web address', { contactLink: 'javascript:alert(1)' }],
    ['a contact link with a space', { contactLink: 'https://example.org/a b' }],
    ['a contact link too long', { contactLink: `https://example.org/${'a'.repeat(490)}` }],
  ])('refuses %s, saving nothing', async (_name, typed) => {
    const { db, deps } = setUp();
    const result = await setLeagueTexts(owner, { ...texts, ...typed, version: 3 }, deps);
    expect(result).toMatchObject({ ok: false, error: { code: 'invalid-input' } });
    expect(db.state.texts).toBeUndefined();
  });

  it('takes the longest texts allowed, in any language', async () => {
    const { db, deps } = setUp();
    const typed = { ...texts, description: 'é'.repeat(200), about: 'ع'.repeat(8000) };
    expect(await setLeagueTexts(owner, { ...typed, version: 3 }, deps)).toMatchObject({
      ok: true,
    });
    expect(db.state.texts?.about).toHaveLength(8000);
  });

  it('refuses a save started from an older version (T-46)', async () => {
    const { db, deps } = setUp();
    expect(await setLeagueTexts(owner, { ...texts, version: 2 }, deps)).toEqual({
      ok: false,
      error: { code: 'changed-since-read' },
    });
    expect(db.state.texts).toBeUndefined();
  });

  it('is refused in an archived league, which is read-only (U-9)', async () => {
    const { db, deps } = setUp('archived');
    expect(await setLeagueTexts(owner, { ...texts, version: 3 }, deps)).toMatchObject({
      ok: false,
    });
    expect(db.state.texts).toBeUndefined();
  });
});
