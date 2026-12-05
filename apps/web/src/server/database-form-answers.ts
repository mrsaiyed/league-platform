// The form answers' store on the database (step 2.251, T-986): `public.form_answers`, each
// call one transaction set to the league it is for (T-28), so no copy reads another
// league's. What is kept is a JSON document `{ version: 1, value }`; a date in an answer
// travels as `{ $date: … }` and comes back a date.
import type * as DatabaseModule from '@srleagues/database';
import type { DatabaseHandle } from '@srleagues/database';
import type { FormAnswerStore } from './form-answer-store.ts';

export type FormAnswerQueries = Pick<
  typeof DatabaseModule,
  | 'withTransaction'
  | 'leaveFormNotice'
  | 'takeFormNotice'
  | 'claimFormAnswer'
  | 'finishFormAnswer'
  | 'dropFormAnswer'
>;

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

/** The kept document of a value: dates marked, everything else as JSON has it. */
export function documentOf(value: unknown): { version: 1; value: Json } {
  const text = JSON.stringify(value, function mark(this: Record<string, unknown>, key, held) {
    const raw = this[key];
    return raw instanceof Date ? { $date: raw.toISOString() } : (held as unknown);
  });
  return { version: 1, value: text === undefined ? null : (JSON.parse(text) as Json) };
}

/** The value a kept document holds, its dates dates again; undefined when it is not one. */
export function valueOf(document: unknown): unknown {
  if (typeof document !== 'object' || document === null) return undefined;
  const found = document as { version?: unknown; value?: unknown };
  if (found.version !== 1) return undefined;
  return JSON.parse(JSON.stringify(found.value ?? null), (_key, held: unknown) => {
    if (typeof held === 'object' && held !== null && !Array.isArray(held)) {
      const keys = Object.keys(held);
      const date = (held as { $date?: unknown }).$date;
      if (keys.length === 1 && typeof date === 'string') return new Date(date);
    }
    return held;
  }) as unknown;
}

export function databaseFormAnswers(
  database: FormAnswerQueries,
  db: DatabaseHandle,
): FormAnswerStore {
  return {
    leaveNotice: (leagueId, holder, notice, keepSeconds) =>
      database.withTransaction(db, { leagueId }, (scope) =>
        database.leaveFormNotice(scope, holder, documentOf(notice), keepSeconds),
      ),
    takeNotice: async (leagueId, holder, screen, place) =>
      valueOf(
        await database.withTransaction(db, { leagueId }, (scope) =>
          database.takeFormNotice(scope, holder, screen, place),
        ),
      ),
    claim: async (leagueId, digest, claimSeconds) => {
      const found = await database.withTransaction(db, { leagueId }, (scope) =>
        database.claimFormAnswer(scope, digest, claimSeconds),
      );
      return found.kind === 'kept'
        ? { kind: 'kept', claim: found.claim, answer: valueOf(found.body) }
        : found;
    },
    finish: (leagueId, digest, claim, answer, keepSeconds) =>
      database.withTransaction(db, { leagueId }, (scope) =>
        database.finishFormAnswer(scope, digest, claim, documentOf(answer), keepSeconds),
      ),
    drop: (leagueId, digest, claim) =>
      database.withTransaction(db, { leagueId }, (scope) =>
        database.dropFormAnswer(scope, digest, claim),
      ),
  };
}
