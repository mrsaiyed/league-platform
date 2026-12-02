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
// schedule the person may only read) cannot be taken.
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

type Target =
  | { readonly kind: 'game'; readonly mark: Element; readonly gameId: string }
  | { readonly kind: 'round'; readonly mark: Element; readonly roundId: string };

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
  const box = saveFormOf(dragged)?.elements.namedItem('roundId');
  if (!(box instanceof HTMLSelectElement)) return undefined;
  if (![...box.options].some((o) => o.value === roundId)) return undefined;
  return { kind: 'round', mark: round, roundId };
}

/** Fills the form the drop stands for and sends it, as the person would with its button. */
function send(dragged: Element, target: Target): void {
  if (target.kind === 'game') {
    const select = swapSelectOf(dragged);
    if (select?.form === null || select?.form === undefined) return;
    select.form.reset();
    select.value = target.gameId;
    if (select.value === target.gameId) select.form.requestSubmit();
    return;
  }
  const form = saveFormOf(dragged);
  const box = form?.elements.namedItem('roundId');
  if (form === null || form === undefined || !(box instanceof HTMLSelectElement)) return;
  // What was typed in the form and not saved is not sent with the drag.
  form.reset();
  box.value = target.roundId;
  if (box.value === target.roundId) form.requestSubmit();
}

export function DragGames({ hint }: { readonly hint: string }) {
  const [on, setOn] = useState(false);
  const said = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    const media = window.matchMedia(laptop);
    const follow = () => setOn(media.matches);
    follow();
    media.addEventListener('change', follow);
    return () => media.removeEventListener('change', follow);
  }, []);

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
      // Only a game with its own form can be moved this way.
      if (saveFormOf(row) === null && swapSelectOf(row) === null) return;
      row.setAttribute('draggable', 'true');
    };
    const start = (event: DragEvent) => {
      if (!(event.target instanceof HTMLElement) || !event.target.matches(gameRow)) return;
      if (event.target.getAttribute('draggable') !== 'true') return;
      dragged = event.target;
      dragged.setAttribute('data-dragging', '');
      event.dataTransfer?.setData('text/plain', gameIdOf(dragged));
      if (event.dataTransfer !== null) event.dataTransfer.effectAllowed = 'move';
    };
    const overHere = (event: DragEvent) => {
      if (dragged === null) return;
      const target = targetAt(dragged, event.target);
      mark(target?.mark ?? null);
      if (target === undefined) return;
      event.preventDefault();
      if (event.dataTransfer !== null) event.dataTransfer.dropEffect = 'move';
    };
    const drop = (event: DragEvent) => {
      if (dragged === null) return;
      const target = targetAt(dragged, event.target);
      if (target === undefined) return;
      event.preventDefault();
      const from = dragged;
      end();
      send(from, target);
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
    <p ref={said} className="ui-field-help" data-drag-hint="">
      {hint}
    </p>
  ) : (
    <span ref={said} hidden />
  );
}
