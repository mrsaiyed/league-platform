import type { ActivityRecord } from '@srleagues/core';
import { describe, expect, it } from 'vitest';
import { t, type TextKey } from '../../server/messages.ts';
import { dayAfter, logAskedOf, logLineOf, logQueryOf } from './activity-log-view.ts';

const id = '01900000-0000-7000-8000-000000000001';
const team = '01900000-0000-7000-8000-0000000000a1';
const record = (more: Partial<ActivityRecord>): ActivityRecord => ({
  id,
  at: '2026-11-20T18:00:00.000Z',
  actorAccountId: id,
  action: 'teams.remove_team',
  targetType: 'team',
  targetId: team,
  summary: 'activity.teams.remove_team',
  details: {},
  ...more,
});

describe('the activity log screen (step 2.77)', () => {
  it('keeps only well-formed choices from the address, and gives them back', () => {
    const asked = logAskedOf({
      who: id.toUpperCase(),
      kind: 'teams',
      from: '2026-11-01',
      to: 'yesterday',
      before: `2026-11-20T18:00:00.000Z|${id}`,
      after: `2026-11-20T18:00:00.000Z|${id}`,
    });
    expect(asked).toEqual({
      who: id,
      kind: 'teams',
      from: '2026-11-01',
      before: { at: '2026-11-20T18:00:00.000Z', id },
      unclear: ['to'],
    });
    expect(logAskedOf({ kind: 'everything', who: 'x' })).toEqual({});
    expect(logQueryOf(asked, { after: { at: 'A', id: 'B' } })).toEqual({
      who: id,
      kind: 'teams',
      from: '2026-11-01',
      after: 'A|B',
    });
    expect(dayAfter('2026-12-31')).toBe('2027-01-01');
  });

  it('takes only a real day from 2000 to 2100, and says which box was not understood', () => {
    expect(logAskedOf({ to: '9999-12-31' })).toEqual({ unclear: ['to'] });
    expect(logAskedOf({ from: '2026-02-30', to: '1999-12-31' })).toEqual({
      unclear: ['from', 'to'],
    });
    expect(logAskedOf({ from: '', to: '2100-12-31' })).toEqual({ to: '2100-12-31' });
    expect(dayAfter('9999-12-31')).toBeUndefined();
    expect(dayAfter('2100-12-31')).toBe('2101-01-01');
  });

  it('points at the thing an entry names, and a standings adjustment at its team', () => {
    expect(logLineOf(record({}), new Set()).thing).toEqual({ kind: 'team', id: team });
    const added = record({
      action: 'standings.add_adjustment',
      targetType: 'season',
      details: { team: id, adjustment: team },
    });
    expect(logLineOf(added, new Set()).thing).toEqual({ kind: 'team', id });
    const removed = record({
      action: 'standings.remove_adjustment',
      targetType: 'season',
      details: { adjustment: team },
    });
    expect(logLineOf(removed, new Set()).thing).toEqual({ kind: 'adjustment', id: team });
  });

  it('leads a publish that removed games to the bin while one of them is there', () => {
    const published = (gamesRemoved: number) =>
      record({
        action: 'scheduling.publish_schedule',
        targetType: 'season',
        targetId: id,
        details: { revision: 2, gamesRemoved },
      });
    expect(logLineOf(published(1), new Set(), new Set([id])).gamesInBin).toBe(true);
    expect(logLineOf(published(0), new Set(), new Set([id])).gamesInBin).toBeUndefined();
    expect(logLineOf(published(1), new Set(), new Set()).gamesInBin).toBeUndefined();
    const grant = record({ action: 'access.revoke_grant', targetType: 'role_grant' });
    expect(logLineOf(grant, new Set()).thing).toBeUndefined();
  });

  it('leads a removal to the bin only while the thing is still there', () => {
    expect(logLineOf(record({}), new Set([team])).inBin).toBe(team);
    expect(logLineOf(record({}), new Set()).inBin).toBeUndefined();
    const restored = record({ action: 'leagues.restore_team' });
    expect(logLineOf(restored, new Set([team])).inBin).toBeUndefined();
  });

  it("says a season's status, and the reason given", () => {
    const season = record({
      action: 'leagues.update_season',
      details: { changed: 'status', status: 'draft' },
    });
    expect(logLineOf(season, new Set())).toMatchObject({ seasonStatus: 'draft' });
    const back = record({
      action: 'games.put_game_back',
      details: { reason: 'Gym reopened', was: 'cancelled', now: 'scheduled', note: null },
    });
    expect(logLineOf(back, new Set())).toMatchObject({
      reason: 'Gym reopened',
      values: { reason: 'Gym reopened', was: 'cancelled', now: 'scheduled' },
    });
  });

  it("gives an erasure's reason as words from the message file, never its key (S-140, T-187)", () => {
    const line = logLineOf(
      record({
        action: 'people.erase_person',
        summary: 'activity.people.erase_person',
        details: { reason: 'personAsked' },
      }),
      new Set(),
    );
    expect(line.reason).toBeUndefined();
    expect(line.erasureReason).toBe('personAsked');
    const said = t('adminAccess.log.reason', {
      reason: t(`adminAccess.log.erasureReason.${line.erasureReason ?? 'personAsked'}`),
    });
    expect(said).toBe('Why: the person asked');
    expect(said).not.toContain('personAsked');
  });

  it("says step 2.56's adjustments and scorekeepers in a sentence, with the reason", () => {
    const sentences: Record<string, string> = {
      'standings.add_adjustment': 'Added a standings adjustment',
      'standings.remove_adjustment': 'Removed a standings adjustment',
      'games.assign_scorekeeper': 'Assigned a scorekeeper to a game',
      'games.unassign_scorekeeper': 'Took a scorekeeper off a game',
    };
    for (const [action, sentence] of Object.entries(sentences)) {
      const line = logLineOf(
        record({ action, summary: `activity.${action}`, details: { reason: 'Forfeit' } }),
        new Set(),
      );
      expect(t(line.summary as TextKey, line.values)).toBe(sentence);
      expect(line.reason).toBe('Forfeit');
    }
  });
});
