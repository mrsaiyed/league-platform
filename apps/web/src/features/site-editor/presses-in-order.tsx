'use client';
// Quick presses in Edit site are kept, in order (step 2.339, T-1060). Every press names the
// draft's version its page was drawn from (T-949), and the server refuses a press whose version
// is not the site's now. A press made before the previous one has saved was drawn on the page
// from before that save, so it was refused as if someone else had changed the page. With
// scripts on, each press (its boxes as they were at the press) waits here until the one before
// it has saved and the page is drawn again, then goes, carrying the version that save made
// when the save was the owner's own: the page came back "saved" (or published, or restored)
// one version on from the one sent. Anything else, such as another person's or another
// window's change in between, leaves the press its own version, and the server's check
// refuses it as before. With scripts off nothing here runs: each form posts as it always did.
import { startTransition, useEffect, useRef } from 'react';

/** The forms' server actions, by each form's `data-press`. */
export type PressActions = Readonly<Record<PressKind, (form: FormData) => Promise<unknown>>>;
type PressKind = 'edit' | 'design' | 'publish' | 'restore';
const kinds: readonly string[] = ['edit', 'design', 'publish', 'restore'] satisfies PressKind[];
const isKind = (value: string | undefined): value is PressKind =>
  value !== undefined && kinds.includes(value);
/** The page's answers to a press that changed the site by exactly one version. */
const ownChanges: readonly string[] = ['saved', 'published', 'restored'];

interface Presses {
  /** A press was sent and the page has not been drawn again since. */
  busy: boolean;
  /** A drawing came with no press's answer (a link) while the press was in flight. */
  drawnSince: boolean;
  /** How many presses were sent, so a late answer is told from the press now in flight. */
  sent: number;
  /** The version the press in flight carried. */
  sentWith: number;
  /** The version the next held press carries; unset when nothing is in flight. */
  carried: number | undefined;
  readonly held: { readonly kind: PressKind; readonly data: FormData }[];
}

function send(presses: Presses, actions: PressActions, kind: PressKind, data: FormData): void {
  presses.carried ??= Number(data.get('draft'));
  data.set('draft', String(presses.carried));
  presses.busy = true;
  presses.drawnSince = false;
  presses.sentWith = presses.carried;
  const sent = ++presses.sent;
  startTransition(async () => {
    try {
      await actions[kind](data);
    } finally {
      // A link followed while the press was saving can take the place of its answer's
      // drawing: then the next press goes once the save has answered, with no version carried.
      if (presses.sent === sent && presses.busy && presses.drawnSince) next(presses, actions);
    }
  });
}

/** The press in flight is over: the next held press goes, or the chain ends. */
function next(presses: Presses, actions: PressActions): void {
  presses.busy = false;
  const held = presses.held.shift();
  if (held === undefined) presses.carried = undefined;
  else send(presses, actions, held.kind, held.data);
}

export function PressesInOrder({
  actions,
  drawn,
  version,
  said,
}: {
  readonly actions: PressActions;
  /** Unique to each drawing of the page, so a new drawing is seen even at the same version. */
  readonly drawn: string;
  readonly version: number;
  readonly said: string | undefined;
}) {
  const presses = useRef<Presses>({
    busy: false,
    drawnSince: false,
    sent: 0,
    sentWith: 0,
    carried: undefined,
    held: [],
  });
  useEffect(() => {
    const onSubmit = (event: SubmitEvent) => {
      const form = event.target;
      if (!(form instanceof HTMLFormElement)) return;
      const kind = form.dataset['press'];
      if (!isKind(kind)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const data = new FormData(form, event.submitter);
      for (const name of [...data.keys()]) if (name.startsWith('$ACTION')) data.delete(name);
      if (presses.current.busy) presses.current.held.push({ kind, data });
      else send(presses.current, actions, kind, data);
    };
    window.addEventListener('submit', onSubmit, true);
    return () => window.removeEventListener('submit', onSubmit, true);
  }, [actions]);
  useEffect(() => {
    const now = presses.current;
    if (!now.busy) return;
    // Every press's answer names what it did (`said`); a drawing without one is a link's.
    if (said === undefined) {
      now.drawnSince = true;
      return;
    }
    if (ownChanges.includes(said) && version === now.sentWith + 1) now.carried = version;
    next(now, actions);
  }, [drawn, said, version, actions]);
  return null;
}
