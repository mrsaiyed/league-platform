import { describe, expect, it } from 'vitest';
import {
  noticeHolderOf,
  savedNotices,
  savedNoticesHere,
  type SavedNotice,
} from './saved-notice.ts';

const h = (key: string) => ({ leagueId: 'league', key });

const leagueId = '01900000-0000-7000-8000-000000000001';
const owner = '01900000-0000-7000-8000-0000000000a1';
const game = '01900000-0000-7000-8000-006a00000001';
const final: SavedNotice = { screen: 'games', thing: game, said: 'final' };

describe('the one-time "Saved" notice (T-271)', async () => {
  it('is said once: taking it clears it, so a reload shows nothing old', async () => {
    const notices = savedNotices({ keepMs: 60_000, most: 10 });
    await notices.leave(h('p'), final);
    expect(await notices.take(h('p'), 'games')).toEqual(final);
    expect(await notices.take(h('p'), 'games')).toBeUndefined();
  });

  it('keeps the name of someone just removed, so "Removed …" can name them (step 2.50)', async () => {
    const notices = savedNotices({ keepMs: 60_000, most: 10 });
    const removed: SavedNotice = { screen: 'people', thing: game, said: 'removed', name: 'Ada L' };
    await notices.leave(h('p'), removed);
    expect(await notices.take(h('p'), 'people')).toEqual(removed);
  });

  it("keeps the schedule's second id, the round a game was removed from (step 2.185)", async () => {
    const notices = savedNotices({ keepMs: 60_000, most: 10 });
    const removed: SavedNotice = {
      screen: 'schedule',
      thing: game,
      said: 'game-removed',
      about: [leagueId],
    };
    await notices.leave(h('p'), removed);
    expect(await notices.take(h('p'), 'games')).toBeUndefined();
    expect(await notices.take(h('p'), 'schedule')).toEqual(removed);
    expect(await notices.take(h('p'), 'schedule')).toBeUndefined();
  });

  it('is for one person in one league, and one screen', async () => {
    const notices = savedNotices({ keepMs: 60_000, most: 10 });
    const holder = noticeHolderOf({ leagueId, accountId: owner }) ?? h('');
    await notices.leave(holder, final);
    expect(
      await notices.take(noticeHolderOf({ leagueId, accountId: 'someone' }) ?? h(''), 'games'),
    ).toBe(undefined);
    expect(
      await notices.take(noticeHolderOf({ leagueId: 'other', accountId: owner }) ?? h(''), 'games'),
    ).toBeUndefined();
    // Another screen drawn first does not take it.
    expect(await notices.take(holder, 'box-score')).toBeUndefined();
    expect(await notices.take(holder, 'games')).toEqual(final);
    expect(noticeHolderOf({ leagueId, accountId: null })).toBeUndefined();
  });

  it('holds the last save only, and nothing after its minute', async () => {
    let clock = 0;
    const notices = savedNotices({ keepMs: 60_000, most: 2, now: () => clock });
    await notices.leave(h('p'), final);
    await notices.leave(h('p'), { ...final, said: 'reopen' });
    expect((await notices.take(h('p'), 'games'))?.said).toBe('reopen');
    await notices.leave(h('p'), final);
    clock = 61_000;
    expect(await notices.take(h('p'), 'games')).toBeUndefined();
    // The oldest go first when it holds the most.
    await notices.leave(h('a'), final);
    await notices.leave(h('b'), final);
    await notices.leave(h('c'), final);
    expect(await notices.take(h('a'), 'games')).toBeUndefined();
    expect(await notices.take(h('c'), 'games')).toEqual(final);
  });

  it("is said only in its own place: another team's or season's page neither shows nor eats it", async () => {
    const notices = savedNotices({ keepMs: 60_000, most: 10 });
    // A Teams notice is said on its team's page (its thing).
    const teamA = { screen: 'teams', thing: 'team-a', said: '?done=moved' } as const;
    await notices.leave(h('p'), teamA);
    expect(await notices.take(h('p'), 'teams', 'team-b')).toBeUndefined();
    expect(await notices.take(h('p'), 'teams', 'team-a')).toEqual(teamA);
    expect(await notices.take(h('p'), 'teams', 'team-a')).toBeUndefined();
    // A schedule notice carries its season: season Y's grid leaves season X's.
    const seasonX = {
      screen: 'schedule',
      thing: '/x/admin/schedule',
      said: '?problem=p',
      place: 'X',
    } as const;
    await notices.leave(h('p'), seasonX);
    expect(await notices.take(h('p'), 'schedule', 'Y')).toBeUndefined();
    expect(await notices.take(h('p'), 'schedule', 'X')).toEqual(seasonX);
  });

  it('is one store for the whole server', async () => {
    expect(savedNoticesHere()).toBe(savedNoticesHere());
  });
});
