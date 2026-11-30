// setLeagueWording on a stand-in store; against the real database it is run by the role
// matrix and the leagues store's own test.
import { describe, expect, it } from 'vitest';
import { testDeps } from '../../../command/testing/memory-transaction.ts';
import { leagueId, memoryLeagues, ownerId } from '../memory-leagues.test-helper.ts';
import { setLeagueWording } from './set-league-wording.ts';

const owner = { leagueId, accountId: ownerId, requestId: 'request-1' };
const empty = { one: '', many: '' };
const words = {
  division: { one: ' Conference ', many: 'Conferences' },
  round: { one: 'Week', many: '' },
  teamLeader: empty,
  club: empty,
};

function setUp(status: 'draft' | 'archived' = 'draft') {
  const { db, transaction, as } = memoryLeagues();
  as(ownerId);
  if (db.state.league !== undefined) db.state.league = { ...db.state.league, status };
  return { db, deps: testDeps(transaction) };
}

describe('setLeagueWording', () => {
  it('keeps only the words typed, trimmed, and logs which changed but not what they are', async () => {
    const { db, deps } = setUp();
    expect(await setLeagueWording(owner, { words, version: 3 }, deps)).toEqual({
      ok: true,
      value: { version: 4 },
    });
    expect(db.state.wording).toEqual({
      division: { one: 'Conference', many: 'Conferences' },
      round: { one: 'Week' },
    });
    expect(db.state.activity).toMatchObject([
      { action: 'leagues.set_wording', targetId: leagueId, details: { changed: 'division,round' } },
    ]);
    expect(JSON.stringify(db.state.activity)).not.toContain('Conference');
  });

  it('every box empty puts every word back to ours', async () => {
    const { db, deps } = setUp();
    db.state.wording = { club: { one: 'Club house' } };
    const none = { division: empty, round: empty, teamLeader: empty, club: empty };
    expect(await setLeagueWording(owner, { words: none, version: 3 }, deps)).toMatchObject({
      ok: true,
    });
    expect(db.state.wording).toEqual({});
  });

  it('changes nothing and logs nothing when the words are the same', async () => {
    const { db, deps } = setUp();
    db.state.wording = {
      division: { one: 'Conference', many: 'Conferences' },
      round: { one: 'Week' },
    };
    expect(await setLeagueWording(owner, { words, version: 3 }, deps)).toEqual({
      ok: true,
      value: { version: 3 },
    });
    expect(db.state.activity).toEqual([]);
  });

  it.each([
    ['markup', '<b>Week</b>'],
    ['an address', 'https://example.org'],
    ['a mark outside the few allowed', 'Week; two'],
    ['too long a word', 'W'.repeat(31)],
    ['a start that is not a letter or digit', '-Week'],
  ])('refuses %s, saving nothing', async (_name, typed) => {
    const { db, deps } = setUp();
    const result = await setLeagueWording(
      owner,
      { words: { ...words, round: { one: typed, many: '' } }, version: 3 },
      deps,
    );
    expect(result).toMatchObject({ ok: false, error: { code: 'invalid-input' } });
    expect(db.state.wording).toBeUndefined();
  });

  it('takes letters of any language and the marks a name uses', async () => {
    const { db, deps } = setUp();
    const typed = { ...words, club: { one: "St. Anne's & Co.", many: 'Ligue Été' } };
    expect(await setLeagueWording(owner, { words: typed, version: 3 }, deps)).toMatchObject({
      ok: true,
    });
    expect(db.state.wording?.club).toEqual({ one: "St. Anne's & Co.", many: 'Ligue Été' });
  });

  it('refuses a save started from an older version (T-46)', async () => {
    const { db, deps } = setUp();
    expect(await setLeagueWording(owner, { words, version: 2 }, deps)).toEqual({
      ok: false,
      error: { code: 'changed-since-read' },
    });
    expect(db.state.wording).toBeUndefined();
  });

  it('is refused in an archived league, which is read-only (U-9)', async () => {
    const { db, deps } = setUp('archived');
    expect(await setLeagueWording(owner, { words, version: 3 }, deps)).toMatchObject({
      ok: false,
    });
    expect(db.state.wording).toBeUndefined();
  });
});
