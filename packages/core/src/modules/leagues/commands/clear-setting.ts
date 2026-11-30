// Clears a setting's value at one place, so the lookup falls back to the next level
// (record 019: "not set" is no row). Written to the activity log like setting one.
import { z } from 'zod';
import { settingAtArchivedSeason } from '../archived-season.ts';
import { recordActivity, type ActivityTx } from '../../access/index.ts';
import {
  defineCommand,
  fail,
  ok,
  type CommandContext,
  type Result,
} from '../../../command/index.ts';
import { leagueSettingChanged } from '../events.ts';
import type { LeaguesStore, LeaguesTx } from '../ports.ts';
import { declaredSettings } from '../settings/declarations.ts';
import type { SettingRegistry } from '../settings/define-setting.ts';
import {
  findPlace,
  mayChangeSetting,
  placeFields,
  placeScopeDetails,
  settingKey,
} from '../settings/place.ts';
import type { FirstChildGuard } from './put-back-on-first-child.ts';
import { changeDetails } from '../settings/logged-value.ts';
import { placeId, storedAt } from './set-setting.ts';

export type ClearSettingError = {
  readonly code: 'unknown-setting' | 'place-not-found' | 'changed-since-read';
};

export function clearSettingFor(registry: SettingRegistry) {
  return defineCommand({
    name: 'leagues.clear_setting',
    permission: 'league.settings',
    refusedInArchivedSeason: settingAtArchivedSeason,
    input: z.intersection(
      placeFields,
      z.object({ key: settingKey, version: z.number().int().positive() }),
    ),
    // Going back to the default is a change to the default: in a read-only league it
    // works only where that shows less of people (R-26).
    allowed: (context, input, tx: LeaguesTx) =>
      mayChangeSetting(context, tx, registry, input, 'default'),
    run: async ({
      context,
      input,
      tx,
      emit,
    }): Promise<Result<{ key: string }, ClearSettingError>> => {
      const setting = registry.get(input.key);
      if (setting === undefined) return fail({ code: 'unknown-setting' });
      const place = await findPlace(tx, input);
      if (place === undefined) return fail({ code: 'place-not-found' });
      const cleared = await storedAt(tx, setting.key, place);
      if (!(await tx.leagues.clearSetting(place, setting.key, input.version))) {
        return fail({ code: 'changed-since-read' });
      }
      await recordActivity(tx, context, {
        action: 'leagues.clear_setting',
        target: { type: place.level, id: placeId(place, context.leagueId) },
        details: {
          key: setting.key,
          level: place.level,
          label: setting.label,
          ...changeDetails(setting, cleared?.document, null),
          ...(await placeScopeDetails(tx, place)),
        },
      });
      emit({ type: leagueSettingChanged, leagueId: context.leagueId, key: setting.key });
      return ok({ key: setting.key });
    },
  });
}

export const clearSetting = clearSettingFor(declaredSettings);

/**
 * Clears a league-level value inside another command's transaction, logged as this
 * command's own clearing, so the settings keep one writer (record 065). Used by
 * setLeagueAudience (step 2.125), which clears "children in full" when an adult league
 * brings children in, and by putBackOnFirstChild (step 2.243, S-109) when a save records
 * an adult league's first child: a clearing only ever shows less (R-26). False if the
 * value moved. The entry's `from` is the stored value read in the same transaction by
 * the league-filtered read, never text a caller passes (T-226, T-801); the clearing is
 * version-checked, so a value that moved after the read refuses before anything is logged.
 */
export async function clearLeagueValueInside(
  tx: ActivityTx & { readonly leagues: Pick<LeaguesStore, 'clearSetting' | 'settingRows'> },
  context: CommandContext,
  key: string,
  version: number,
): Promise<boolean> {
  const setting = declaredSettings.get(key);
  if (setting === undefined) return false;
  const cleared = await storedAt(tx, setting.key, { level: 'league' });
  if (!(await tx.leagues.clearSetting({ level: 'league' }, setting.key, version))) return false;
  await recordActivity(tx, context, {
    action: 'leagues.clear_setting',
    target: { type: 'league', id: context.leagueId },
    details: {
      key: setting.key,
      level: 'league',
      label: setting.label,
      ...changeDetails(setting, cleared?.document, null),
    },
  });
  return true;
}

/** The guard over the leagues store, for a leagues command (a time zone change). */
export function leaguesFirstChildGuard(
  leagues: Pick<
    LeaguesStore,
    'lockLeague' | 'leagueAudience' | 'hasRecordedChild' | 'settingRows' | 'clearSetting'
  >,
): FirstChildGuard {
  return {
    lockLeague: () => leagues.lockLeague(),
    leagueAudience: () => leagues.leagueAudience(),
    hasRecordedChild: () => leagues.hasRecordedChild(),
    leagueSettingRows: async (key) =>
      (await leagues.settingRows(key, {})).filter((row) => row.level === 'league'),
    clearLeagueSetting: (key, version) => leagues.clearSetting({ level: 'league' }, key, version),
  };
}

/**
 * clearLeagueValueInside through a first-child guard (S-109, putBackOnFirstChild): the
 * one clearing of a league value outside leagues.clear_setting, logged the same way.
 */
export function clearGuardedValueInside(
  guard: FirstChildGuard,
  tx: ActivityTx,
  context: CommandContext,
  key: string,
  version: number,
): Promise<boolean> {
  const leagues = {
    clearSetting: (_place: unknown, k: string, v: number) => guard.clearLeagueSetting(k, v),
    // The guard's read is the league's own rows (league-filtered by its store).
    settingRows: (k: string) => guard.leagueSettingRows(k),
  };
  return clearLeagueValueInside({ ...tx, leagues }, context, key, version);
}
