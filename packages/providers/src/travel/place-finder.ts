// The place finder (T-1092): a ZIP code, "Town, ST", or a town alone.
import type { FoundPlace, PlaceFinder } from '@srleagues/core';
import { foldName, placeTables, type PlaceTables, type TownRow } from './place-tables.ts';

const zipPattern = /^(\d{5})(?:-\d{4})?$/u;

function townPlace(row: TownRow): FoundPlace {
  return { name: row.name, state: row.state, point: { lat: row.lat, lon: row.lon } };
}

function fromRows(rows: readonly TownRow[]) {
  const [only, ...more] = rows;
  if (only === undefined) return { kind: 'not-found' as const };
  if (more.length === 0) return { kind: 'found' as const, place: townPlace(only) };
  return { kind: 'choices' as const, choices: rows.map(townPlace) };
}

/**
 * The finder over the bundled tables (or over tables given, for a test). The tables are
 * read on the first look-up, not when the finder is made.
 */
export function createPlaceFinder(tables?: () => PlaceTables): PlaceFinder {
  const get = tables ?? placeTables;
  return {
    find(text) {
      const typed = text.trim().replace(/\s+/gu, ' ');
      const zip = zipPattern.exec(typed)?.[1];
      if (zip !== undefined) {
        const point = get().zips.get(zip);
        return point === undefined
          ? { kind: 'not-found' }
          : { kind: 'found', place: { name: zip, state: null, point } };
      }
      const comma = typed.lastIndexOf(',');
      if (comma < 0) {
        if (typed === '') return { kind: 'not-found' };
        return fromRows(get().towns.get(foldName(typed)) ?? []);
      }
      const name = typed.slice(0, comma).trim();
      const state = typed
        .slice(comma + 1)
        .trim()
        .toUpperCase();
      if (name === '' || !/^[A-Z]{2}$/u.test(state)) return { kind: 'not-found' };
      const rows = (get().towns.get(foldName(name)) ?? []).filter((row) => row.state === state);
      return fromRows(rows);
    },
  };
}
