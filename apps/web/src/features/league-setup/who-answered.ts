// Who plays, preselected by the kind of league (step 2.277, S-255, T-873): on the set-up's
// who-plays screen the kind chosen first preselects its answer (a school league: under-18s),
// unless the admin answered that screen themselves earlier in this set-up; then their own
// saved answer is chosen. Nothing is saved by the preselection: the screen's "Next" saves
// what is chosen, and "Skip this question" keeps what the league holds.
//
// "Answered in this set-up" is a mark this browser holds (T-873): a cookie of its own, sent
// only to this league's set-up address (its Path), out of the page's scripts' reach
// (HttpOnly), Secure on HTTPS, SameSite=Lax, gone after a day. It holds no answer and no
// name, only that the screen was answered. Without it (another device, cleared cookies) the
// kind's answer is preselected again, which the admin sees and changes on the same screen.
import type { PresetAudience } from '@srleagues/contracts';
import type { SetupGo } from './run-setup-step.ts';
import { setupIntents } from './setup-steps.ts';

type Audience = 'adult' | 'youth' | 'mixed';

/** The cookie that marks the who-plays screen answered in this browser's set-up. */
export const whoAnsweredCookie = 'srl_setup_who';

/** How long the mark is held: a set-up is done in one sitting. */
export const whoAnsweredSeconds = 24 * 60 * 60;

/** The mark's settings for one league's set-up address (built by the address helper). */
export function whoAnsweredOptions(path: string, secure: boolean) {
  return {
    httpOnly: true,
    secure,
    sameSite: 'lax' as const,
    path,
    maxAge: whoAnsweredSeconds,
  };
}

/** Whether a set-up post saved the who-plays screen (its "Next", and the save went on). */
export function answersWho(
  fields: Readonly<Record<string, string | undefined>>,
  go: SetupGo,
): boolean {
  if (fields['step'] !== 'who' || fields['intent'] !== setupIntents.save) return false;
  return go.home || (go.step !== 'who' && go.query['problem'] === undefined);
}

/**
 * The answer the who-plays screen starts with: the admin's own saved one when they answered
 * the screen in this set-up; else the chosen kind's (none for "I'll set it all myself"),
 * else what the league holds, else under-18s.
 */
export function whoPreselected({
  answered,
  saved,
  kind,
}: {
  readonly answered: boolean;
  readonly saved: Audience | undefined;
  readonly kind: PresetAudience | null;
}): Audience {
  if (answered && saved !== undefined) return saved;
  return kind ?? saved ?? 'youth';
}
