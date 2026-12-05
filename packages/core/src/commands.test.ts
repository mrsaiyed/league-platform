// Every command in the registry names the permission it needs (T4 §4), and the
// access module knows that name. A command that names nothing, or something that
// is not a permission, fails here, as well as in the role-by-command test of
// packages/database (T4 §12), which runs each role against it as the name says.
import { describe, expect, it } from 'vitest';
import { addHistoryToRoster } from './modules/teams/index.ts';
import {
  keepForfeitOldScore,
  keepRuledForfeit,
  markDayNotRecorded,
} from './modules/games/index.ts';
import { bringTransferredAwards, bringTransferredSponsors } from './modules/content/index.ts';
import { bringOldSitePlays, keepSourceTransferRecord } from './modules/imports/index.ts';
import { keepRuledForfeitAdjustments } from './modules/standings/index.ts';
import { callerOnlyCommands, commands } from './commands.ts';
import { commandsWithoutRequirement } from './modules/access/index.ts';

describe('the command registry', () => {
  it('has every command name a known permission', () => {
    expect(commandsWithoutRequirement(commands.values())).toEqual([]);
    expect(commandsWithoutRequirement(callerOnlyCommands.values())).toEqual([]);
  });

  it("refuses the transfers' roster command by name: it is not in the list names are looked up in (T-746)", () => {
    expect(commands.get('teams.add_history_to_roster')).toBeUndefined();
    expect(commands.get(addHistoryToRoster.commandName)).toBeUndefined();
    expect([...commands.values()]).not.toContain(addHistoryToRoster);
    expect(callerOnlyCommands.get('teams.add_history_to_roster')).toBe(addHistoryToRoster);
  });

  it('refuses the transfers\' "day not recorded" mark by name (S-216): only a transfer calls it', () => {
    expect(commands.get('games.mark_day_not_recorded')).toBeUndefined();
    expect(callerOnlyCommands.get('games.mark_day_not_recorded')).toBe(markDayNotRecorded);
  });

  it("refuses the transfers' kept forfeit score by name (S-218): only a transfer calls it", () => {
    expect(commands.get('games.keep_forfeit_old_score')).toBeUndefined();
    expect(callerOnlyCommands.get('games.keep_forfeit_old_score')).toBe(keepForfeitOldScore);
  });

  it("refuses the transfers' kept ruling by name (S-300): only a transfer calls it", () => {
    expect(commands.get('games.keep_ruled_forfeit')).toBeUndefined();
    expect(callerOnlyCommands.get('games.keep_ruled_forfeit')).toBe(keepRuledForfeit);
  });

  it("refuses the transfers' ruled forfeit adjustments by name (S-300): only a transfer calls it", () => {
    expect(commands.get('standings.keep_ruled_forfeit_adjustments')).toBeUndefined();
    expect(callerOnlyCommands.get('standings.keep_ruled_forfeit_adjustments')).toBe(
      keepRuledForfeitAdjustments,
    );
  });

  it("refuses the transfers' sponsors by name (step 2.283): only a transfer calls it", () => {
    expect(commands.get('content.bring_transferred_sponsors')).toBeUndefined();
    expect(callerOnlyCommands.get('content.bring_transferred_sponsors')).toBe(
      bringTransferredSponsors,
    );
  });

  it("refuses the transfers' play-by-play by name (step 2.284): only a transfer calls it", () => {
    expect(commands.get('imports.bring_old_site_plays')).toBeUndefined();
    expect(callerOnlyCommands.get('imports.bring_old_site_plays')).toBe(bringOldSitePlays);
  });

  it("refuses the source transfer's record by name (step 2.288): only a transfer calls it", () => {
    expect(commands.get('imports.keep_source_transfer_record')).toBeUndefined();
    expect(callerOnlyCommands.get('imports.keep_source_transfer_record')).toBe(
      keepSourceTransferRecord,
    );
  });

  it("refuses the transfers' awards by name (step 2.282): only a transfer calls it", () => {
    expect(commands.get('content.bring_transferred_awards')).toBeUndefined();
    expect(callerOnlyCommands.get('content.bring_transferred_awards')).toBe(bringTransferredAwards);
  });

  it('keeps the two lists apart: no name is in both', () => {
    expect([...callerOnlyCommands.keys()].filter((name) => commands.has(name))).toEqual([]);
  });

  it('would fail on a planted command that names none', () => {
    const planted = Object.assign(() => undefined, { commandName: 'games.planted' });
    expect(commandsWithoutRequirement([...commands.values(), planted])).toEqual(['games.planted']);
  });
});
