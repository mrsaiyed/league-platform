// Step 2.153: a page's lists of games ask for their "Score this game" buttons through one
// reader, so the page reads once for all of them, never asks twice about a game, and is left
// as it came when the read fails or its answer is not one it understands.
import { describe, expect, it } from 'vitest';
import {
  offersAskedAtOnce,
  offerWhich,
  onReturn,
  sharedScoringOffers,
  type PageOffers,
  type ReadOffers,
  type ScoringOfferReply,
} from './scoring-offers.ts';
import { scoringOfferReply } from './scoring-offer-reply.ts';

const words = {
  score: 'Live',
  enter: 'Fill in stats',
  which: '{action}: {away} against {home}',
};
const address = '/api/v1/leagues/made-up/scoring';

/** A reader that answers "score" for every game whose id starts with "s", and keeps the asks. */
function reader(answer: (ids: readonly string[]) => ScoringOfferReply | null = scoreS) {
  const asks: (readonly string[])[] = [];
  const read: ReadOffers = async (_address, ids) => {
    asks.push(ids);
    return answer(ids);
  };
  return { read, asks };
}
function scoreS(ids: readonly string[]): ScoringOfferReply {
  const games = ids
    .filter((id) => id.startsWith('s'))
    .map((gameId) => ({ gameId, kind: 'score' as const, href: `/made-up/score/${gameId}` }));
  return games.length === 0 ? { games } : { games, words };
}

/** Runs the reads handed to later, and lets their answers arrive. */
function laterQueue() {
  const runs: (() => void)[] = [];
  return {
    later: (run: () => void) => void runs.push(run),
    async settle() {
      for (const run of runs.splice(0)) run();
      await new Promise((done) => setTimeout(done, 0));
    },
  };
}

const ids = (known: PageOffers | undefined) => [...(known?.offers.keys() ?? [])];

describe('the page’s one reader of its scoring buttons', () => {
  it('reads once for every list drawn together, and tells each list', async () => {
    const { read, asks } = reader();
    const queue = laterQueue();
    const shared = sharedScoringOffers(read, queue.later);
    let first: PageOffers | undefined;
    let second: PageOffers | undefined;
    shared.ask(address, ['s1', 'x2'], (known) => (first = known));
    shared.ask(address, ['x2', 's3'], (known) => (second = known));
    await queue.settle();
    expect(asks).toEqual([['s1', 'x2', 's3']]);
    expect(ids(first)).toEqual(['s1', 's3']);
    expect(ids(second)).toEqual(['s1', 's3']);
    expect(first?.words).toEqual(words);
  });

  it('asks a list that comes later only about games it has not asked already', async () => {
    const { read, asks } = reader();
    const queue = laterQueue();
    const shared = sharedScoringOffers(read, queue.later);
    shared.ask(address, ['s1'], () => {});
    await queue.settle();
    let late: PageOffers | undefined;
    shared.ask(address, ['s1', 's4'], (known) => (late = known));
    // What is known already is given at once.
    expect(ids(late)).toEqual(['s1']);
    await queue.settle();
    expect(asks).toEqual([['s1'], ['s4']]);
    expect(ids(late)).toEqual(['s1', 's4']);
  });

  it('asks in pieces no bigger than the read takes', async () => {
    const { read, asks } = reader();
    const queue = laterQueue();
    const shared = sharedScoringOffers(read, queue.later);
    const many = Array.from({ length: offersAskedAtOnce + 3 }, (_, n) => `s${n}`);
    let known: PageOffers | undefined;
    shared.ask(address, many, (k) => (known = k));
    await queue.settle();
    expect(asks.map((a) => a.length)).toEqual([offersAskedAtOnce, 3]);
    expect(ids(known)).toHaveLength(offersAskedAtOnce + 3);
  });

  it('leaves the page as it came when the read fails, and tells nobody of no games', async () => {
    for (const answer of [() => null, () => Promise.reject(new Error('offline')), scoreS]) {
      const read: ReadOffers = async (_a, asked) => answer(asked);
      const queue = laterQueue();
      const shared = sharedScoringOffers(read, queue.later);
      let told = 0;
      shared.ask(address, ['x1', 'x2'], () => (told += 1));
      await queue.settle();
      expect(told).toBe(0);
    }
  });

  it('stops telling a list that has gone', async () => {
    const { read } = reader();
    const queue = laterQueue();
    const shared = sharedScoringOffers(read, queue.later);
    let told = 0;
    const stop = shared.ask(address, ['s1'], () => (told += 1));
    stop();
    await queue.settle();
    expect(told).toBe(0);
  });

  it('keeps what it read for one view only: once every list has gone, it asks again', async () => {
    // Signed in, then signed out: the second view's read answers no games.
    let signedIn = true;
    const { read, asks } = reader((asked) => (signedIn ? scoreS(asked) : { games: [] }));
    const queue = laterQueue();
    const shared = sharedScoringOffers(read, queue.later);
    let first: PageOffers | undefined;
    const stops = [
      shared.ask(address, ['s1'], (known) => (first = known)),
      shared.ask(address, ['s2'], () => {}),
    ];
    await queue.settle();
    expect(ids(first)).toEqual(['s1', 's2']);
    // One list goes: the view is still there, and a list that comes is given what it knows.
    stops[0]?.();
    let still: PageOffers | undefined;
    const stopStill = shared.ask(address, ['s1'], (known) => (still = known));
    expect(ids(still)).toEqual(['s1', 's2']);
    expect(asks).toHaveLength(1);
    // Every list goes (another page, or Back after signing out), and the page comes again.
    stops[1]?.();
    stopStill();
    signedIn = false;
    let again: PageOffers | undefined;
    shared.ask(address, ['s1', 's2'], (known) => (again = known));
    expect(again).toBeUndefined();
    await queue.settle();
    expect(asks).toEqual([
      ['s1', 's2'],
      ['s1', 's2'],
    ]);
    expect(again).toBeUndefined();
  });

  it('hands nothing to a view from a read made for the view before it', async () => {
    const { read } = reader();
    const queue = laterQueue();
    const shared = sharedScoringOffers(read, queue.later);
    let before = 0;
    const stop = shared.ask(address, ['s1'], () => (before += 1));
    stop();
    let after: PageOffers | undefined;
    shared.ask(address, ['x9'], (known) => (after = known));
    await queue.settle();
    expect(before).toBe(0);
    expect(after).toBeUndefined();
  });

  it('takes away the buttons a second read no longer gives, and tells the list (step 2.190)', async () => {
    // Signed out in another tab, then the page is restored by Back: the read again answers
    // no games, and the buttons the same list already drew go.
    let signedIn = true;
    const { read, asks } = reader((asked) => (signedIn ? scoreS(asked) : { games: [] }));
    const queue = laterQueue();
    const shared = sharedScoringOffers(read, queue.later);
    const told: string[][] = [];
    shared.ask(address, ['s1', 's2', 'x3'], (known) => told.push(ids(known)));
    await queue.settle();
    expect(told).toEqual([['s1', 's2']]);
    signedIn = false;
    shared.readAgain();
    await queue.settle();
    expect(asks).toEqual([
      ['s1', 's2', 'x3'],
      ['s1', 's2', 'x3'],
    ]);
    expect(told).toEqual([['s1', 's2'], []]);
    // Asked again with nothing changed: nobody is told twice.
    shared.readAgain();
    await queue.settle();
    expect(asks).toHaveLength(3);
    expect(told).toHaveLength(2);
  });

  it('keeps the buttons when the read again fails, and asks nothing for a view that has gone', async () => {
    let fails = false;
    const { read, asks } = reader((asked) => (fails ? null : scoreS(asked)));
    const queue = laterQueue();
    const shared = sharedScoringOffers(read, queue.later);
    const told: string[][] = [];
    const stop = shared.ask(address, ['s1'], (known) => told.push(ids(known)));
    await queue.settle();
    fails = true;
    shared.readAgain();
    await queue.settle();
    expect(told).toEqual([['s1']]);
    stop();
    shared.readAgain();
    await queue.settle();
    expect(asks).toHaveLength(2);
  });

  it('takes only an answer it understands, leading only to this site', () => {
    const offer = { gameId: 'g', kind: 'score' };
    expect(scoringOfferReply.safeParse({ games: [{ ...offer, href: '/a/score/g' }] }).success).toBe(
      true,
    );
    const fill = { kind: 'enter', href: '/a/admin/games/g' };
    expect(
      scoringOfferReply.safeParse({ games: [{ ...offer, href: '/a/score/g', also: fill }] })
        .success,
    ).toBe(true);
    for (const href of ['https://elsewhere.example/x', '//elsewhere.example/x', 'javascript:x']) {
      expect(scoringOfferReply.safeParse({ games: [{ ...offer, href }] }).success, href).toBe(
        false,
      );
      // The second way leads only to this site too (S-222).
      const also = { kind: 'enter', href };
      expect(
        scoringOfferReply.safeParse({ games: [{ ...offer, href: '/a/score/g', also }] }).success,
        href,
      ).toBe(false);
    }
    expect(
      scoringOfferReply.safeParse({ games: [{ ...offer, kind: 'other', href: '/a' }] }).success,
    ).toBe(false);
  });

  it("names the game for a screen reader, after the button's words", () => {
    expect(offerWhich(words, 'score', 'Bears', 'Hawks')).toBe('Live: Bears against Hawks');
    expect(offerWhich(words, 'enter', 'Bears', 'Hawks')).toBe('Fill in stats: Bears against Hawks');
  });

  it('says a team as it is named, braces and dollar signs too', () => {
    expect(offerWhich(words, 'score', '$& Stars', '{home} Club')).toBe(
      'Live: $& Stars against {home} Club',
    );
    expect(offerWhich(words, 'enter', "$' and $$", '{away}{action}')).toBe(
      "Fill in stats: $' and $$ against {away}{action}",
    );
  });
});

describe('a page restored or shown again (step 2.190)', () => {
  function fakes(visible: 'visible' | 'hidden' = 'visible') {
    const listeners = new Map<string, (event: never) => void>();
    const target = {
      addEventListener: (name: string, fn: (event: never) => void) => void listeners.set(name, fn),
      removeEventListener: (name: string) => void listeners.delete(name),
    };
    const doc = { ...target, visibilityState: visible };
    return { listeners, targets: { window: target, document: doc } as never };
  }
  it('asks again when restored from the back-forward memory, not on a first show', () => {
    const { listeners, targets } = fakes();
    let asked = 0;
    const stop = onReturn(() => (asked += 1), targets);
    listeners.get('pageshow')?.({ persisted: false } as never);
    expect(asked).toBe(0);
    listeners.get('pageshow')?.({ persisted: true } as never);
    expect(asked).toBe(1);
    listeners.get('visibilitychange')?.({} as never);
    expect(asked).toBe(2);
    stop();
    expect(listeners.size).toBe(0);
  });
  it('does not ask while hidden', () => {
    const { listeners, targets } = fakes('hidden');
    let asked = 0;
    onReturn(() => (asked += 1), targets);
    listeners.get('visibilitychange')?.({} as never);
    expect(asked).toBe(0);
  });
});
