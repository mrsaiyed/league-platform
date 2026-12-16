'use server';
// The forms of "Where schools are" (step 2.354, S-416): one school's (or one team's in no
// school) place, and a pasted list. Each is a plain form post, so the page works with no
// script; each runs the product's own commands (`teams.set_club_place`,
// `teams.set_team_place`), with who is acting and the league taken from the session.
import {
  listSchoolPlaces,
  setClubPlace,
  setTeamPlace,
  type CommandContext,
  type CommandDeps,
  type SetClubPlaceError,
  type SetTeamPlaceError,
} from '@srleagues/core';
import { refresh } from 'next/cache';
import type { AdminTeamsTx } from '../../server/admin-teams.ts';
import { webPorts } from '../../server/container.ts';
import { commandContextOf } from '../../server/context.ts';
import { loadLeaguePage } from '../../server/load-league-page.ts';
import { t } from '../../server/messages.ts';
import { typedOf } from '../list-forms/index.ts';
import { readPastedLines } from './paste-lines.ts';
import type { PasteState, PlaceRowState, UnsavedLine } from './place-state.ts';

type Target = {
  readonly kind: 'club' | 'team';
  readonly id: string;
  readonly version: number;
  readonly homeVenueId: string | null;
};
type Refusal =
  | SetClubPlaceError
  | SetTeamPlaceError
  | { readonly code: 'invalid-input' | 'not-allowed' | (string & {}) };
type Saved = { ok: true; version: number } | { ok: false; error: Refusal };

async function opened(fields: Record<string, string>) {
  const view = await loadLeaguePage(fields['league'] ?? '', 'admin', 'teams');
  const { adminTeams } = await webPorts();
  return { context: commandContextOf(view.context), deps: adminTeams.deps };
}

async function savePlace(
  context: CommandContext,
  deps: CommandDeps<AdminTeamsTx>,
  target: Target,
  placeText: string | null,
): Promise<Saved> {
  const result =
    target.kind === 'club'
      ? await setClubPlace(context, { clubId: target.id, version: target.version, placeText }, deps)
      : await setTeamPlace(
          context,
          {
            teamId: target.id,
            version: target.version,
            homeVenueId: target.homeVenueId,
            placeText,
          },
          deps,
        );
  return result.ok
    ? { ok: true, version: result.value.version }
    : { ok: false, error: result.error };
}

/** Why a place was not saved, as one sentence. */
function refusalSaid(error: Refusal): string {
  if (error.code === 'place-not-found' && 'text' in error) {
    return t('adminTeams.places.notFound', { text: error.text });
  }
  if (error.code === 'place-has-choices' && 'text' in error) {
    return t('adminTeams.places.choices', { text: error.text });
  }
  if (error.code === 'changed-since-read') return t('adminTeams.places.changed');
  if (error.code === 'invalid-input') return t('adminTeams.places.tooLong');
  return t('adminTeams.places.refused');
}

const choicesOf = (error: Refusal): readonly string[] =>
  error.code === 'place-has-choices' && 'choices' in error ? error.choices : [];

/** "Temple, TX", "temple tx" and " Temple,TX " read as the same place. */
const sameText = (a: string | null, b: string | null): boolean =>
  (a ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '') ===
  (b ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '');

/**
 * A second tap of the same save (fix of 2.354, part 2): the first one moved the version on,
 * so the second is refused as changed. When what is kept now is what was typed (and, for a
 * team, the same home gym), the second tap changed nothing and is answered as saved.
 */
async function alreadyKept(
  context: CommandContext,
  deps: CommandDeps<AdminTeamsTx>,
  seasonId: string,
  target: Target,
  placeText: string | null,
): Promise<boolean> {
  if (seasonId === '') return false;
  const listed = await listSchoolPlaces(context, { seasonId }, deps);
  if (!listed.ok) return false;
  if (target.kind === 'club') {
    const school = listed.value.schools.find((one) => one.clubId === target.id);
    return school !== undefined && sameText(school.place?.text ?? null, placeText);
  }
  const team = listed.value.loneTeams.find((one) => one.teamId === target.id);
  return (
    team !== undefined &&
    team.homeVenueId === target.homeVenueId &&
    sameText(team.own?.text ?? null, placeText)
  );
}

function targetOf(fields: Record<string, string>): Target | undefined {
  const kind = fields['kind'];
  const id = fields['id'] ?? '';
  const version = Number(fields['version']);
  if ((kind !== 'club' && kind !== 'team') || id === '' || !Number.isInteger(version)) {
    return undefined;
  }
  const venue = fields['homeVenueId'] ?? '';
  return { kind, id, version, homeVenueId: venue === '' ? null : venue };
}

/** One school's or team's place: a ZIP code or town typed, or a town of several picked. */
export async function saveSchoolPlaceAction(
  _previous: PlaceRowState,
  form: FormData,
): Promise<PlaceRowState> {
  const fields = typedOf(form);
  const { context, deps } = await opened(fields);
  const typed = (fields['picked'] ?? fields['place'] ?? '').trim();
  const target = targetOf(fields);
  if (target === undefined) {
    return { kind: 'refused', said: t('adminTeams.places.refused'), typed, choices: [] };
  }
  const placeText = typed === '' ? null : typed;
  const first = await savePlace(context, deps, target, placeText);
  const saved: Saved =
    !first.ok &&
    first.error.code === 'changed-since-read' &&
    (await alreadyKept(context, deps, fields['seasonId'] ?? '', target, placeText))
      ? { ok: true, version: target.version + 1 }
      : first;
  if (!saved.ok) {
    if (saved.error.code !== 'invalid-input') refresh();
    return {
      kind: 'refused',
      said: refusalSaid(saved.error),
      typed,
      choices: choicesOf(saved.error),
    };
  }
  refresh();
  return {
    kind: 'saved',
    said:
      typed === '' ? t('adminTeams.places.cleared') : t('adminTeams.places.saved', { text: typed }),
  };
}

/** A pasted list: a line each, a name then its ZIP code or town (S-416). */
export async function pasteSchoolPlacesAction(
  _previous: PasteState,
  form: FormData,
): Promise<PasteState> {
  const fields = typedOf(form);
  const typed = fields['list'] ?? '';
  const { context, deps } = await opened(fields);
  const listed = await listSchoolPlaces(context, { seasonId: fields['seasonId'] ?? '' }, deps);
  if (!listed.ok) {
    return {
      kind: 'read',
      said: t('adminTeams.places.refused'),
      unsaved: [],
      typed,
    };
  }
  const targets = new Map<string, Target & { readonly name: string }>();
  for (const school of listed.value.schools) {
    targets.set(`club:${school.clubId}`, {
      kind: 'club',
      id: school.clubId,
      version: school.version,
      homeVenueId: null,
      name: school.name,
    });
  }
  for (const team of listed.value.loneTeams) {
    targets.set(`team:${team.teamId}`, {
      kind: 'team',
      id: team.teamId,
      version: team.version,
      homeVenueId: team.homeVenueId,
      name: team.name,
    });
  }
  const lines = readPastedLines(
    typed,
    [...targets].map(([key, target]) => ({ key, name: target.name })),
  );
  let savedCount = 0;
  const unsaved: UnsavedLine[] = [];
  for (const line of lines) {
    if ('problem' in line) {
      unsaved.push({
        line: line.line,
        said:
          line.problem === 'no-name'
            ? t('adminTeams.places.paste.noName')
            : t('adminTeams.places.paste.noPlace'),
      });
      continue;
    }
    const target = targets.get(line.key);
    if (target === undefined) continue;
    const saved = await savePlace(context, deps, target, line.place);
    if (saved.ok) {
      savedCount += 1;
      // A second line for the same school saves on top of the first, at its new version.
      targets.set(line.key, { ...target, version: saved.version });
      continue;
    }
    const choices = choicesOf(saved.error);
    unsaved.push({
      line: line.line,
      said: refusalSaid(saved.error),
      ...(choices.length === 0
        ? {}
        : {
            ask: {
              kind: target.kind,
              id: target.id,
              version: String(target.version),
              homeVenueId: target.homeVenueId ?? '',
              choices,
            },
          }),
    });
  }
  refresh();
  return {
    kind: 'read',
    said: t.plural('adminTeams.places.paste.saved', savedCount),
    unsaved,
    typed: unsaved.length === 0 ? '' : typed,
  };
}
