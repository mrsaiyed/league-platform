'use client';
// Dragging a game in the grid with a mouse, on a laptop (step 2.173, P7 §4.3). The forms do
// the whole job and stay as they are; this only fills one of them and sends it, so a drag is
// the same save, with the same checks, the same draft and the same words:
// - a game dropped on another round fills the game's own "Edit this game" form with that
//   round (its date, time and court kept) and sends it, so the grid asks, as after the form,
//   whether it takes the round's date (S-54);
// - a game dropped on another game fills its own "Swap places with" form with that game and
//   sends it.
// A game is taken by its name line only, so its fields and buttons work as before. Nothing
// happens on a phone or a tablet held in the hand (no fine pointer, or narrower than a
// laptop), by keyboard, or with scripts off; a game with no form (played, called off, or a
// schedule the person may only read) cannot be taken. Nor can a game whose forms hold what
// was typed and not saved (it is never thrown away nor sent), nor any game while a drop is on
// its way (until its answer is drawn); a round is offered only when the game's form can be
// sent (a game with no date yet cannot), and otherwise the line under "Move several games"
// says why (S-280).
import { useEffect, useRef, useState } from 'react';

/** A laptop: a mouse or a trackpad, and room for the grid. */
const laptop = '(pointer: fine) and (min-width: 48rem)';
const gameRow = '.admin-slots > li[data-game]';

function gameIdOf(row: Element): string {
  return row.getAttribute('data-game') ?? '';
}
/** The game's own "Edit this game" form, by its round box. */
function saveFormOf(row: Element): HTMLFormElement | null {
  return row.querySelector<HTMLSelectElement>('select[name=roundId]')?.form ?? null;
}
/** The game's own "Swap places with" form, by its choice of game. */
function swapSelectOf(row: Element): HTMLSelectElement | null {
  return row.querySelector<HTMLSelectElement>('select[name=otherGameId]');
}
function roundOf(row: Element): string | null {
  return row.closest('[data-drop-round]')?.getAttribute('data-drop-round') ?? null;
}

/** What the page was drawn with for this game: its saved round, date, time, place, recording. */
function savedOf(form: HTMLFormElement): Readonly<Record<string, string>> | null {
  const slot = form.elements.namedItem('wasSlot');
  const recording = form.elements.namedItem('wasRecording');
  if (!(slot instanceof HTMLInputElement) || !(recording instanceof HTMLInputElement)) return null;
  const [roundId = '', date = '', time = '', place = ''] = slot.value.split('~');
  return { roundId, date, time, place, recording: recording.value };
}

/**
 * The game's forms hold something not saved: typing in "Edit this game" (or a refused
 * save's typing), or a game chosen in "Swap places with". Such a game is not taken, so a
 * drag never throws away what was typed nor sends it (S-280).
 */
function heldOf(row: Element): boolean {
  if (row.hasAttribute('data-drag-held')) return true;
  if ((swapSelectOf(row)?.value ?? '') !== '') return true;
  const form = saveFormOf(row);
  if (form === null) return false;
  const saved = savedOf(form);
  if (saved === null) return true;
  return Object.entries(saved).some(([name, value]) => {
    const box = form.elements.namedItem(name);
    return (
      !(box instanceof HTMLInputElement || box instanceof HTMLSelectElement) || box.value !== value
    );
  });
}

/** The first box of the game's form the browser would refuse, by its name; '' when none. */
function wantingOf(form: HTMLFormElement): string {
  if (form.checkValidity()) return '';
  for (const el of form.elements) {
    if ((el instanceof HTMLInputElement || el instanceof HTMLSelectElement) && !el.validity.valid) {
      return el.name === '' ? 'form' : el.name;
    }
  }
  return 'form';
}

type Target =
  | { readonly kind: 'game'; readonly mark: Element; readonly gameId: string }
  | { readonly kind: 'round'; readonly mark: Element; readonly roundId: string }
  /** A round the game could go to, but its form cannot be sent: `wanting` names the box. */
  | { readonly kind: 'wanting'; readonly wanting: string };

/** Where a game would land if dropped here: on a game it can swap with, else on a round. */
function targetAt(dragged: Element, at: EventTarget | null): Target | undefined {
  if (!(at instanceof Element)) return undefined;
  const row = at.closest(gameRow);
  if (row !== null && row !== dragged) {
    const options = [...(swapSelectOf(dragged)?.options ?? [])].map((o) => o.value);
    const gameId = gameIdOf(row);
    if (gameId !== '' && options.includes(gameId)) return { kind: 'game', mark: row, gameId };
  }
  const round = at.closest('[data-drop-round]');
  const roundId = round?.getAttribute('data-drop-round');
  if (round === null || round === undefined || roundId === null || roundId === undefined) {
    return undefined;
  }
  if (roundId === roundOf(dragged)) return undefined;
  const form = saveFormOf(dragged);
  const box = form?.elements.namedItem('roundId');
  if (form === null || form === undefined || !(box instanceof HTMLSelectElement)) return undefined;
  if (![...box.options].some((o) => o.value === roundId)) return undefined;
  // Offered only when the form can be sent as it is (a game with no date yet cannot).
  const wanting = wantingOf(form);
  if (wanting !== '') return { kind: 'wanting', wanting };
  return { kind: 'round', mark: round, roundId };
}

/**
 * Fills the form the drop stands for and sends it, as the person would with its button.
 * The game is not held (heldOf), so its forms hold only what the page was drawn with; the
 * saved values are set again all the same, so a drag never sends anything else.
 */
function send(dragged: Element, target: Target): boolean {
  if (target.kind === 'wanting') return false;
  if (target.kind === 'game') {
    const select = swapSelectOf(dragged);
    if (select?.form === null || select?.form === undefined) return false;
    select.value = target.gameId;
    if (select.value !== target.gameId) return false;
    select.form.requestSubmit();
    return true;
  }
  const form = saveFormOf(dragged);
  const saved = form === null ? null : savedOf(form);
  if (form === null || saved === null) return false;
  for (const [name, value] of Object.entries({ ...saved, roundId: target.roundId })) {
    const box = form.elements.namedItem(name);
    if (box instanceof HTMLInputElement || box instanceof HTMLSelectElement) box.value = value;
  }
  const box = form.elements.namedItem('roundId');
  if (!(box instanceof HTMLSelectElement) || box.value !== target.roundId) return false;
  // A form the browser would refuse is not sent, and the drag is not left "Saving…".
  if (!form.checkValidity()) return false;
  form.requestSubmit();
  return true;
}

/** What the drag says, beside the grid and on the game being saved. */
export type DragWords = {
  readonly hint: string;
  /** The game's form holds what was typed and not saved. */
  readonly held: string;
  /** The game cannot go to another round until a box of its form is filled, by box name. */
  readonly wanting: Readonly<Record<string, string>>;
  readonly saving: string;
};

export function DragGames({
  words,
  drawn,
}: {
  readonly words: DragWords;
  /** New each time the server draws the page: a drop's answer is on the page. */
  readonly drawn: string;
}) {
  const [on, setOn] = useState(false);
  const [say, setSay] = useState<string | null>(null);
  const said = useRef<HTMLParagraphElement>(null);
  // A drop is on its way: no other game is taken until its answer is drawn (S-280).
  const busy = useRef(false);
  const words$ = useRef(words);
  useEffect(() => {
    words$.current = words;
  });

  useEffect(() => {
    const media = window.matchMedia(laptop);
    const follow = () => setOn(media.matches);
    follow();
    media.addEventListener('change', follow);
    return () => media.removeEventListener('change', follow);
  }, []);

  // The page is drawn again with the drop's answer: dragging is on again.
  useEffect(() => {
    busy.current = false;
    for (const row of document.querySelectorAll('[data-drag-saving]')) {
      row.removeAttribute('data-drag-saving');
    }
    setSay(null);
  }, [drawn]);

  useEffect(() => {
    if (!on) return;
    const grid = said.current?.closest('main') ?? document.body;
    grid.setAttribute('data-drag-games', 'on');
    let dragged: HTMLElement | null = null;
    let over: Element | null = null;
    const mark = (next: Element | null) => {
      if (over === next) return;
      over?.removeAttribute('data-drop-over');
      over = next;
      over?.setAttribute('data-drop-over', '');
    };
    const end = () => {
      mark(null);
      dragged?.removeAttribute('data-dragging');
      dragged?.removeAttribute('draggable');
      dragged = null;
    };
    const down = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse' || !(event.target instanceof Element)) return;
      const line = event.target.closest('.admin-slot-line');
      const row = line?.parentElement;
      if (row === null || row === undefined || !row.matches(gameRow)) return;
      // Only a game with its own form can be moved this way (the server marks it).
      if (!row.hasAttribute('data-can-drag')) return;
      if (saveFormOf(row) === null && swapSelectOf(row) === null) return;
      if (busy.current) return setSay(words$.current.saving);
      if (heldOf(row)) return setSay(words$.current.held);
      setSay(null);
      row.setAttribute('draggable', 'true');
    };
    const start = (event: DragEvent) => {
      if (!(event.target instanceof HTMLElement) || !event.target.matches(gameRow)) return;
      if (event.target.getAttribute('draggable') !== 'true') return;
      if (busy.current) {
        event.preventDefault();
        return;
      }
      dragged = event.target;
      dragged.setAttribute('data-dragging', '');
      // A type of its own, so no text box takes the game's id as typing.
      event.dataTransfer?.setData('application/x-srl-game', gameIdOf(dragged));
      if (event.dataTransfer !== null) event.dataTransfer.effectAllowed = 'move';
    };
    const overHere = (event: DragEvent) => {
      if (dragged === null) return;
      const target = targetAt(dragged, event.target);
      if (target?.kind === 'wanting') {
        const box = target.wanting;
        setSay(words$.current.wanting[box] ?? words$.current.wanting['form'] ?? null);
      }
      mark(target === undefined || target.kind === 'wanting' ? null : target.mark);
      if (target === undefined || target.kind === 'wanting') return;
      event.preventDefault();
      if (event.dataTransfer !== null) event.dataTransfer.dropEffect = 'move';
    };
    const drop = (event: DragEvent) => {
      if (dragged === null) return;
      // Nothing else on the page takes a dropped game.
      event.preventDefault();
      const target = targetAt(dragged, event.target);
      const from = dragged;
      end();
      if (target === undefined || busy.current) return;
      if (!send(from, target)) return;
      busy.current = true;
      from.setAttribute('data-drag-saving', words$.current.saving);
      setSay(words$.current.saving);
    };
    const up = () => {
      // A press that never became a drag leaves the row as it was.
      if (dragged === null)
        document.querySelector(`${gameRow}[draggable]`)?.removeAttribute('draggable');
    };
    document.addEventListener('pointerdown', down);
    document.addEventListener('pointerup', up);
    document.addEventListener('dragstart', start);
    document.addEventListener('dragover', overHere);
    document.addEventListener('drop', drop);
    document.addEventListener('dragend', end);
    return () => {
      end();
      grid.removeAttribute('data-drag-games');
      document.removeEventListener('pointerdown', down);
      document.removeEventListener('pointerup', up);
      document.removeEventListener('dragstart', start);
      document.removeEventListener('dragover', overHere);
      document.removeEventListener('drop', drop);
      document.removeEventListener('dragend', end);
    };
  }, [on]);

  return on ? (
    <p ref={said} className="ui-field-help" data-drag-hint="" role="status">
      {say ?? words.hint}
    </p>
  ) : (
    <span ref={said} hidden />
  );
}
