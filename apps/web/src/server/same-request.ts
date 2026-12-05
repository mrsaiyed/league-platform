// A save sent twice is the same request (T-271, record 067). Every form that saves carries
// a one-time token, made as the form is drawn (requestTokenField). The server keeps the
// answer to each (who sent it, the token and exactly what the form held) for ten minutes:
// a second post of the same form (a double tap, the browser sending it again) waits for
// the first and is given the same answer, so it does nothing more and is never answered
// as if someone else had changed things. The same form with something changed is a new
// request: a person who corrects a refused field and saves again is not given the old
// refusal.
//
// Since step 2.251 (T-986, ending T-444's exception to T-9) the answers are kept in the
// database, where every copy of the web app reads them: a post answered by one copy is
// answered the same by another, and a repeat sent to another copy while the first is still
// being answered waits for it there. The made-up stand-in keeps them in its own memory,
// behind the same SameRequests.
// The commands' own checks (a stale version is refused) still stop a repeat this server
// does not know, as after a restart; the games area also reads such a refusal against the
// game as it is now (run-game-action.ts, run-box-score-action.ts).
import { createHash } from 'node:crypto';
import { sharedFormAnswers, type FormAnswerStore } from './form-answer-store.ts';

/** The hidden field that carries a form's one-time token. */
export const requestTokenField = 'requestToken';

const tokenShape = /^[0-9a-f-]{16,64}$/i;

/**
 * The key a form's post is known by: who sent it and in which league, as the session says
 * (not the form), its token and what it held (the framework's own `$ACTION…` fields left
 * out). Undefined when it carries no token, so it is not kept.
 */
export function requestKeyOf(
  context: { readonly leagueId: string; readonly accountId: string | null },
  fields: Readonly<Record<string, string | undefined>>,
): RequestKey | undefined {
  const token = (fields[requestTokenField] ?? '').trim();
  if (!tokenShape.test(token)) return undefined;
  const held = Object.entries(fields)
    .filter(([name, value]) => !name.startsWith('$ACTION') && value !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const digest = createHash('sha256')
    .update(JSON.stringify([context.leagueId, context.accountId ?? '', held]))
    .digest('hex');
  return { leagueId: context.leagueId, digest };
}

/** A form post's key: its league, and the digest of who sent it, its token and what it held. */
export type RequestKey = { readonly leagueId: string; readonly digest: string };

/** How much of a file sent with a form is read for its key: a larger file is refused anyway. */
const fileReadAtMost = 256 * 1024;

/**
 * The files a form sent, as fields for its key (step 2.274, review H1): each file's size and
 * a digest of its bytes, so the same form sent again with another file (a refused logo, then
 * a good one, on the same one-time token) is a new request, not the old refusal again.
 */
export async function filesHeldOf(form: FormData): Promise<Record<string, string>> {
  const held: Record<string, string> = {};
  for (const [name, value] of form.entries()) {
    if (typeof value === 'string' || name.startsWith('$ACTION')) continue;
    const bytes = new Uint8Array(await value.slice(0, fileReadAtMost).arrayBuffer());
    const digest = createHash('sha256').update(bytes).digest('hex');
    const key = `file:${name}`;
    held[key] =
      held[key] === undefined ? `${value.size}:${digest}` : `${held[key]},${value.size}:${digest}`;
  }
  return held;
}

export type SameRequests<T> = {
  /**
   * The answer to this request: the first one's, if it was sent before; else run's. With
   * `holds`, a kept answer whose request has finished is given only while `holds` says it is
   * still true (a thing said brought back that is in the bin again): otherwise it runs again.
   */
  readonly once: (
    key: RequestKey | undefined,
    run: () => Promise<T>,
    holds?: (answer: T) => Promise<boolean>,
  ) => Promise<T>;
};

export function sameRequests<T>(options: {
  /** How long an answer is kept (ms). */
  readonly keepMs: number;
  /** The most answers kept; the oldest that have come go first, never one still running. */
  readonly most: number;
  readonly now?: () => number;
}): SameRequests<T> {
  const now = options.now ?? Date.now;
  type Entry = { readonly at: number; readonly answer: Promise<T>; running: boolean };
  const kept = new Map<string, Entry>();
  const prune = () => {
    const oldest = now() - options.keepMs;
    for (const [key, entry] of kept) {
      if (kept.size < options.most && entry.at >= oldest) break;
      // A request still running keeps its place: its repeat must wait for it.
      if (!entry.running) kept.delete(key);
    }
  };
  const start = (key: string, run: () => Promise<T>): Promise<T> => {
    kept.delete(key);
    prune();
    const entry: Entry = { at: now(), answer: run(), running: true };
    kept.set(key, entry);
    entry.answer.then(
      () => {
        entry.running = false;
      },
      () => {
        entry.running = false;
        // A request that failed outright (it threw) is not an answer: the next try runs.
        // Only this entry goes; a newer one under the same key stays.
        if (kept.get(key) === entry) kept.delete(key);
      },
    );
    return entry.answer;
  };
  return {
    once: (requestKey, run, holds) => {
      if (requestKey === undefined) return run();
      const key = requestKey.digest;
      const found = kept.get(key);
      if (found === undefined || (!found.running && found.at < now() - options.keepMs)) {
        return start(key, run);
      }
      if (found.running || holds === undefined) return found.answer;
      return found.answer.then(async (answer) => {
        if (await holds(answer)) return answer;
        // No longer true: run again, unless another post of it already did meanwhile.
        const current = kept.get(key);
        return current !== undefined && current !== found ? current.answer : start(key, run);
      });
    },
  };
}

/**
 * The answers in the store every copy shares (form-answer-store.ts, step 2.251). The first
 * post claims its answer there; a repeat, sent to any copy, finds the claim and waits for
 * the answer it is given (looking every `pollMs`, at most `waitMs`, then it runs: the
 * commands' own checks still stop a repeat, as after a restart). A claim whose copy stopped
 * is gone after `claimMs`. Repeats on this copy share the one being answered here.
 */
export function sharedSameRequests<T>(
  store: FormAnswerStore,
  options: {
    readonly keepMs: number;
    readonly claimMs: number;
    readonly waitMs: number;
    readonly pollMs: number;
    readonly sleep?: (ms: number) => Promise<void>;
    readonly now?: () => number;
  },
): SameRequests<T> {
  const sleep =
    options.sleep ?? ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)));
  const now = options.now ?? Date.now;
  const keepSeconds = Math.ceil(options.keepMs / 1000);
  const claimSeconds = Math.ceil(options.claimMs / 1000);
  const runningHere = new Map<string, Promise<T>>();
  const answer = async (
    { leagueId, digest }: RequestKey,
    run: () => Promise<T>,
    holds: ((answer: T) => Promise<boolean>) | undefined,
  ): Promise<T> => {
    const gaveUpAt = now() + options.waitMs;
    for (;;) {
      const found = await store.claim(leagueId, digest, claimSeconds);
      if (found.kind === 'mine') {
        let answered: T;
        try {
          answered = await run();
        } catch (error) {
          // A request that failed outright (it threw) is not an answer: the next try runs.
          await store.drop(leagueId, digest, found.claim);
          throw error;
        }
        try {
          await store.finish(leagueId, digest, found.claim, answered, keepSeconds);
        } catch {
          // The save is done: its answer is given even when it cannot be kept (the database
          // went away, or the answer is past the table's size check). Its claim goes, so a
          // repeat runs at once, refused by the command's own checks, instead of waiting
          // for a claim that will never be answered; if that fails too, it ends at claimMs.
          await store.drop(leagueId, digest, found.claim).catch(() => undefined);
        }
        return answered;
      }
      if (found.kind === 'kept') {
        const kept = found.answer as T;
        if (holds === undefined || (await holds(kept))) return kept;
        // No longer true: its claim goes and the post is claimed again, unless another
        // post of it already was meanwhile (then that one is found, running or kept).
        await store.drop(leagueId, digest, found.claim);
        continue;
      }
      if (now() >= gaveUpAt) return run();
      await sleep(options.pollMs);
    }
  };
  return {
    once: (key, run, holds) => {
      if (key === undefined) return run();
      const here = runningHere.get(key.digest);
      if (here !== undefined) return here;
      const answered = answer(key, run, holds);
      runningHere.set(key.digest, answered);
      const done = () => {
        if (runningHere.get(key.digest) === answered) runningHere.delete(key.digest);
      };
      answered.then(done, done);
      return answered;
    },
  };
}

const holderKey = '__srleaguesSameRequests';
const sharedKey = '__srleaguesSharedSameRequests';
type Holder = { [holderKey]?: SameRequests<unknown>; [sharedKey]?: SameRequests<unknown> };
const keepMs = 10 * 60_000;

/**
 * This server's answers to saves: in the store every copy shares when the app has one (the
 * database, step 2.251), else in this server's memory (the made-up stand-in). Kept on
 * globalThis, not in this module: Next.js may load a file more than once in one process
 * (container.ts). The answers are of every kind of save, so the caller names the kind it
 * reads back: a key holds what its own form held.
 */
export function sameRequestsHere<T>(): SameRequests<T> {
  const holder = globalThis as Holder;
  const shared = sharedFormAnswers();
  const store =
    shared === undefined
      ? (holder[holderKey] ??= sameRequests<unknown>({ keepMs, most: 5000 }))
      : (holder[sharedKey] ??= sharedSameRequests<unknown>(shared, {
          keepMs,
          // A save is answered in seconds; a claim held longer than this, its copy stopped.
          claimMs: 60_000,
          waitMs: 30_000,
          pollMs: 100,
        }));
  return {
    once: (k, run, holds) =>
      store.once(
        k,
        run,
        holds === undefined ? undefined : (answer) => holds(answer as T),
      ) as Promise<T>,
  };
}
