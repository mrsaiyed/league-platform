// Where a form's one-time answers are kept when every copy of the web app must read them
// (step 2.251, T-444, T-986): the one-time notice (saved-notice.ts) and the kept answer to
// a form sent twice (same-request.ts). On the database it is `public.form_answers`
// (database-form-answers.ts); the made-up stand-in sets none and keeps both in its own
// memory, behind the same SavedNotices and SameRequests. Set once as the app starts.

/** A claim on the answer to one form post (claim-form-answer.ts). */
export type AnswerClaim =
  | { readonly kind: 'mine'; readonly claim: string }
  | { readonly kind: 'running' }
  | { readonly kind: 'kept'; readonly claim: string; readonly answer: unknown };

export type FormAnswerStore = {
  readonly leaveNotice: (
    leagueId: string,
    holder: string,
    notice: unknown,
    keepSeconds: number,
  ) => Promise<void>;
  /** The notice, removed as it is read; undefined when there is none for that screen and place. */
  readonly takeNotice: (
    leagueId: string,
    holder: string,
    screen: string,
    place: string | undefined,
  ) => Promise<unknown>;
  readonly claim: (leagueId: string, digest: string, claimSeconds: number) => Promise<AnswerClaim>;
  readonly finish: (
    leagueId: string,
    digest: string,
    claim: string,
    answer: unknown,
    keepSeconds: number,
  ) => Promise<void>;
  readonly drop: (leagueId: string, digest: string, claim: string) => Promise<void>;
};

const slot = '__srleaguesFormAnswerStore';
type Holder = { [slot]?: FormAnswerStore };

/** Sets the store every copy shares; on globalThis, as the stores it replaces (container.ts). */
export function shareFormAnswers(store: FormAnswerStore): void {
  (globalThis as Holder)[slot] = store;
}

/** The shared store, or undefined on the stand-in, which keeps its answers in memory. */
export function sharedFormAnswers(): FormAnswerStore | undefined {
  return (globalThis as Holder)[slot];
}
