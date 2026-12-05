// Step 2.251 (T-986): a form's one-time answers on the database, read by a second copy of
// the web app. Two copies are two stores over the made-up database, each with its own
// memory: what one leaves only the database can give the other.
import * as database from '@srleagues/database';
import type { DatabaseHandle, MadeUpDatabase } from '@srleagues/database';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseFormAnswers, documentOf, valueOf } from './database-form-answers.ts';
import type { FormAnswerStore } from './form-answer-store.ts';
import { sharedSameRequests, type RequestKey } from './same-request.ts';
import { noticeHolderOf, sharedSavedNotices, type SavedNotice } from './saved-notice.ts';

let made: MadeUpDatabase;
let db: DatabaseHandle;
let one: FormAnswerStore;
let two: FormAnswerStore;
let leagueId: string;
let otherLeagueId: string;
const owner = '01900000-0000-7000-8000-0000000000a1';
const someoneElse = '01900000-0000-7000-8000-0000000000a2';

beforeAll(async () => {
  made = await database.madeUpDatabase();
  db = database.createDatabase(made.source);
  one = databaseFormAnswers(database, db);
  two = databaseFormAnswers(database, db);
  const [first, second] = made.leagues;
  if (first === undefined || second === undefined) throw new Error('two seed leagues are needed');
  leagueId = first.leagueId;
  otherLeagueId = second.leagueId;
}, 120_000);
afterAll(async () => {
  await db.close();
  await made.close();
});

const refused: SavedNotice = {
  screen: 'schedule',
  thing: '/lakeside/admin/schedule',
  said: 'refused.add-game.same-team.typed.date=2026-12-24',
  place: 'season-1',
};

describe('a one-time notice on the database (step 2.251)', () => {
  it('left by one copy is given by the other, once, and to no one else', async () => {
    const holder = noticeHolderOf({ leagueId, accountId: owner });
    if (holder === undefined) throw new Error('a signed-in person has a holder');
    await sharedSavedNotices(one, 60_000).leave(holder, refused);
    // Another person, the same person in another league, another place: nothing, kept.
    const other = noticeHolderOf({ leagueId, accountId: someoneElse });
    const elsewhere = noticeHolderOf({ leagueId: otherLeagueId, accountId: owner });
    if (other === undefined || elsewhere === undefined) throw new Error('holders');
    expect(await sharedSavedNotices(two, 60_000).take(other, 'schedule')).toBeUndefined();
    expect(await sharedSavedNotices(two, 60_000).take(elsewhere, 'schedule')).toBeUndefined();
    expect(await sharedSavedNotices(two, 60_000).take(holder, 'schedule', 'season-2')).toBe(
      undefined,
    );
    expect(await sharedSavedNotices(two, 60_000).take(holder, 'games')).toBeUndefined();
    expect(await sharedSavedNotices(two, 60_000).take(holder, 'schedule', 'season-1')).toEqual(
      refused,
    );
    // Used up by the first read, by either copy.
    expect(await sharedSavedNotices(one, 60_000).take(holder, 'schedule')).toBeUndefined();
    expect(await sharedSavedNotices(two, 60_000).take(holder, 'schedule')).toBeUndefined();
  });

  it('is never given past its time, and a later save in the league removes it', async () => {
    const holder = noticeHolderOf({ leagueId, accountId: owner });
    if (holder === undefined) throw new Error('holder');
    await sharedSavedNotices(one, 0).leave(holder, refused);
    expect(await sharedSavedNotices(two, 60_000).take(holder, 'schedule')).toBeUndefined();
    await sharedSavedNotices(one, 0).leave(holder, refused);
    await sharedSavedNotices(one, 60_000).leave({ ...holder, key: `${someoneElse}:x` }, refused);
    const rows = await database.withTransaction(db, { leagueId }, (scope) =>
      database.takeFormNotice(scope, holder.key, 'schedule', undefined),
    );
    expect(rows).toBeUndefined();
  });
});

describe('a doubled post on the database (step 2.251)', () => {
  const copy = (store: FormAnswerStore, sleeps: { count: number }) =>
    sharedSameRequests<{ readonly said: string; readonly at: Date }>(store, {
      keepMs: 600_000,
      claimMs: 60_000,
      waitMs: 20_000,
      pollMs: 20,
      sleep: (ms) => {
        sleeps.count += 1;
        return new Promise((done) => setTimeout(done, ms));
      },
    });
  const keyOf = (digest: string): RequestKey => ({ leagueId, digest });

  it('answered by one copy is answered the same by the other, which waits for it', async () => {
    const sleeps = { count: 0 };
    let runs = 0;
    let finish: () => void = () => {};
    const at = new Date(Date.UTC(2026, 11, 5, 18, 30));
    const first = copy(one, { count: 0 }).once(keyOf('a'.repeat(64)), async () => {
      runs += 1;
      await new Promise<void>((done) => {
        finish = done;
      });
      return { said: 'saved', at };
    });
    // The first has claimed it before the second asks.
    await new Promise((done) => setTimeout(done, 200));
    const second = copy(two, sleeps).once(keyOf('a'.repeat(64)), async () => {
      runs += 1;
      return { said: 'saved twice', at: new Date() };
    });
    await new Promise((done) => setTimeout(done, 200));
    if (sleeps.count === 0) throw new Error('did not race: the second copy never waited');
    finish();
    expect(await first).toEqual({ said: 'saved', at });
    expect(await second).toEqual({ said: 'saved', at });
    expect((await second).at).toBeInstanceOf(Date);
    // Later, to either copy: the kept answer, nothing run again.
    expect(
      await copy(two, { count: 0 }).once(keyOf('a'.repeat(64)), async () => {
        runs += 1;
        return { said: 'again', at };
      }),
    ).toEqual({ said: 'saved', at });
    expect(runs).toBe(1);
  });

  it('never waits on an ordinary single post: one claim, no sleep, and answered at once', async () => {
    const sleeps = { count: 0 };
    let claims = 0;
    const counted: FormAnswerStore = {
      ...one,
      claim: (...args) => {
        claims += 1;
        return one.claim(...args);
      },
    };
    const started = performance.now();
    const answer = await copy(counted, sleeps).once(keyOf('c'.repeat(64)), async () => ({
      said: 'saved once',
      at: new Date(Date.UTC(2026, 11, 5)),
    }));
    const took = performance.now() - started;
    expect(answer.said).toBe('saved once');
    expect({ claims, sleeps: sleeps.count }).toEqual({ claims: 1, sleeps: 0 });
    // A look waits 20 ms here (100 ms in the app); a second is room for a slow machine,
    // while a post that waited would take the whole wait (20 s here).
    expect(took).toBeLessThan(1000);
  });

  it('runs again after one that threw, or one whose answer no longer holds', async () => {
    const key = keyOf('b'.repeat(64));
    await expect(
      copy(one, { count: 0 }).once(key, async () => {
        throw new Error('the database went away');
      }),
    ).rejects.toThrow('the database went away');
    const at = new Date(0);
    expect(await copy(two, { count: 0 }).once(key, async () => ({ said: 'ran', at }))).toEqual({
      said: 'ran',
      at,
    });
    expect(
      await copy(one, { count: 0 }).once(
        key,
        async () => ({ said: 'ran again', at }),
        async () => false,
      ),
    ).toEqual({ said: 'ran again', at });
  });

  it('gives a done save its answer when it cannot be kept, and lets a repeat run at once (review)', async () => {
    const key = keyOf('d'.repeat(64));
    const at = new Date(0);
    const failing: FormAnswerStore = {
      ...one,
      finish: async () => {
        throw new Error('the database went away');
      },
    };
    expect(
      await copy(failing, { count: 0 }).once(key, async () => ({ said: 'saved', at })),
    ).toEqual({ said: 'saved', at });
    const sleeps = { count: 0 };
    expect(await copy(two, sleeps).once(key, async () => ({ said: 'ran again', at }))).toEqual({
      said: 'ran again',
      at,
    });
    expect(sleeps.count).toBe(0);
  });

  it('a claim taken over after its time keeps the newer answer, not the late one (review)', async () => {
    const key = keyOf('e'.repeat(64));
    const at = new Date(0);
    const short = (store: FormAnswerStore, sleeps: { count: number }) =>
      sharedSameRequests<{ readonly said: string; readonly at: Date }>(store, {
        keepMs: 600_000,
        claimMs: 1000,
        waitMs: 20_000,
        pollMs: 50,
        sleep: (ms) => {
          sleeps.count += 1;
          return new Promise((done) => setTimeout(done, ms));
        },
      });
    let finishFirst: () => void = () => {};
    const first = short(one, { count: 0 }).once(key, async () => {
      await new Promise<void>((done) => {
        finishFirst = done;
      });
      return { said: 'late', at };
    });
    await new Promise((done) => setTimeout(done, 200));
    const sleeps = { count: 0 };
    // Waits on the first's claim, takes it over once it is past its time, and runs.
    const second = await short(two, sleeps).once(key, async () => ({ said: 'newer', at }));
    if (sleeps.count === 0) throw new Error('did not race: the second copy never waited');
    expect(second).toEqual({ said: 'newer', at });
    finishFirst();
    expect(await first).toEqual({ said: 'late', at });
    expect(await short(one, { count: 0 }).once(key, async () => ({ said: 'third', at }))).toEqual({
      said: 'newer',
      at,
    });
  });

  it('keeps each league to itself: the same digest in another league is its own', async () => {
    const digest = 'c'.repeat(64);
    const at = new Date(0);
    await copy(one, { count: 0 }).once(keyOf(digest), async () => ({ said: 'here', at }));
    expect(
      await copy(two, { count: 0 }).once({ leagueId: otherLeagueId, digest }, async () => ({
        said: 'there',
        at,
      })),
    ).toEqual({ said: 'there', at });
  });
});

describe('the kept document', () => {
  it('names its version and gives dates back as dates', () => {
    const at = new Date(Date.UTC(2026, 0, 1));
    expect(documentOf({ at, n: 1 })).toEqual({
      version: 1,
      value: { at: { $date: at.toISOString() }, n: 1 },
    });
    expect(valueOf(documentOf({ at, list: [at] }))).toEqual({ at, list: [at] });
    expect(valueOf({ version: 2, value: 1 })).toBeUndefined();
  });
});
