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
  showContactEmail: false,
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
      showContactEmail: false,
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
    db.state.texts = {
      description: 'Old',
      about: 'Old',
      rules: 'Old',
      contactLink: null,
      showContactEmail: false,
    };
    const none = {
      description: ' ',
      about: '',
      rules: '\n',
      contactLink: '',
      showContactEmail: false,
    };
    expect(await setLeagueTexts(owner, { ...none, version: 3 }, deps)).toMatchObject({
      ok: true,
    });
    expect(db.state.texts).toEqual({
      description: null,
      about: null,
      rules: null,
      contactLink: null,
      showContactEmail: false,
    });
  });

  it('keeps whether the contact email is shown, off until ticked (S-283)', async () => {
    const { db, deps } = setUp();
    db.state.texts = { ...texts, description: 'Friday nights since 2015', about: 'A', rules: 'R' };
    const typed = { ...texts, about: 'A', rules: 'R', showContactEmail: true, version: 3 };
    expect(await setLeagueTexts(owner, typed, deps)).toMatchObject({ ok: true });
    expect(db.state.texts?.showContactEmail).toBe(true);
    expect(db.state.activity).toMatchObject([{ details: { changed: 'showContactEmail' } }]);
  });

  it('changes nothing and logs nothing when the texts are the same', async () => {
    const { db, deps } = setUp();
    db.state.texts = {
      description: 'Friday nights since 2015',
      about: 'We play on Fridays.\n\nEveryone is welcome.',
      rules: 'Two halves of 20 minutes.',
      contactLink: 'https://social.example.org/our-league',
      showContactEmail: false,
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
    // Each class the table's checks refuse (0053), refused here in words first (review M1).
    ['a vertical tab in About', { about: 'One\u000bTwo' }],
    ['a C1 control character in About', { about: 'Next\u0085line' }],
    ['a C1 control character in Rules', { rules: 'Escape \u009b' }],
    ['DEL in Rules', { rules: 'Delete \u007f' }],
    ['a tab in the description', { description: 'One\tTwo' }],
    ['a C1 control character in the description', { description: 'Next\u0085line' }],
    ['a line separator in the description', { description: 'One\u2028Two' }],
    ['a paragraph separator in the description', { description: 'One\u2029Two' }],
    ['a control character in the contact link', { contactLink: 'https://example.org/\u0001' }],
    ['a C1 control character in the contact link', { contactLink: 'https://example.org/\u0085' }],
    ['a right-to-left override in the link', { contactLink: 'https://example.org/\u202egpj' }],
    ['a zero-width space in the link', { contactLink: 'https://example.org/a\u200bb' }],
    ['a no-break space in the link', { contactLink: 'https://example.org/a\u00a0b' }],
    ['a contact link of the scheme alone', { contactLink: 'https://' }],
    ['a contact link that is not a web address', { contactLink: 'javascript:alert(1)' }],
    ['a contact link with a space', { contactLink: 'https://example.org/a b' }],
    ['a contact link too long', { contactLink: `https://example.org/${'a'.repeat(490)}` }],
    // Parsed as an address (review 2 Low 6): no name before the host, a host with a dot.
    ['a link with a name before the host', { contactLink: 'https://bank.example@else.example/' }],
    ['a link with a password before the host', { contactLink: 'https://:pw@else.example/' }],
    ['a link whose host is a dot', { contactLink: 'https://.' }],
    ['a link whose host has no dot', { contactLink: 'https://localhost/' }],
    ['a link whose host has an empty part', { contactLink: 'https://example..org/' }],
    ['a description of 201 emoji', { description: '\u{1f3c0}'.repeat(201) }],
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

  it('counts characters as the table does: an emoji is one (review 2 Low 5)', async () => {
    const { db, deps } = setUp();
    const ball = '\u{1f3c0}';
    const typed = {
      ...texts,
      description: ball.repeat(200),
      rules: ball.repeat(8000),
      contactLink: `https://example.org/${ball.repeat(480)}`,
    };
    expect(await setLeagueTexts(owner, { ...typed, version: 3 }, deps)).toMatchObject({
      ok: true,
    });
    expect([...(db.state.texts?.description ?? '')]).toHaveLength(200);
  });

  it('a text of only invisible characters is none (review 2 Low 7)', async () => {
    const { db, deps } = setUp();
    db.state.texts = { ...texts, about: 'Old', rules: 'Old' };
    const blank = {
      description: '\u200b',
      about: '\u2060 \u00ad\n\u200b',
      rules: '\ufeff\u3164',
      contactLink: '',
      showContactEmail: false,
    };
    expect(await setLeagueTexts(owner, { ...blank, version: 3 }, deps)).toMatchObject({
      ok: true,
    });
    expect(db.state.texts).toEqual({
      ...blank,
      description: null,
      about: null,
      rules: null,
      contactLink: null,
    });
  });

  it('refuses a save started from an older version (T-46)', async () => {
    const { db, deps } = setUp();
    expect(await setLeagueTexts(owner, { ...texts, version: 2 }, deps)).toEqual({
      ok: false,
      error: { code: 'changed-since-read' },
    });
    expect(db.state.texts).toBeUndefined();
  });

  it('takes tabs and line breaks in About and Rules, and any letters in the link', async () => {
    const { db, deps } = setUp();
    const typed = { ...texts, about: 'A\tB\nC', contactLink: 'https://example.org/مرحبا' };
    expect(await setLeagueTexts(owner, { ...typed, version: 3 }, deps)).toMatchObject({
      ok: true,
    });
    expect(db.state.texts?.about).toBe('A\tB\nC');
  });

  it('is refused in an archived league, which is read-only (U-9)', async () => {
    const { db, deps } = setUp('archived');
    expect(await setLeagueTexts(owner, { ...texts, version: 3 }, deps)).toEqual({
      ok: false,
      error: { code: 'not-allowed' },
    });
    expect(db.state.texts).toBeUndefined();
  });
});
