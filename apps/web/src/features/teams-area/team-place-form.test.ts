import { describe, expect, it } from 'vitest';
import { teamPlaceInput, teamPlaceRefusal } from './team-place-form.ts';

const team = '11111111-1111-4111-8111-111111111111';
const gym = '22222222-2222-4222-8222-222222222222';

describe('the form "Where the team is" (step 2.354)', () => {
  it('a home gym keeps the typed place the team had, to fall back to', () => {
    expect(
      teamPlaceInput({ team, version: '3', where: 'gym', homeVenueId: gym, keptPlace: '76501' }),
    ).toEqual({
      ok: true,
      value: { teamId: team, version: 3, homeVenueId: gym, placeText: '76501', noPlace: false },
    });
    expect(teamPlaceInput({ team, version: '3', where: 'gym', homeVenueId: '' })).toEqual({
      ok: false,
      code: 'gym-needed',
    });
  });

  it('a ZIP code or town is sent as typed, with no gym; an empty box is refused', () => {
    expect(
      teamPlaceInput({ team, version: '2', where: 'place', homeVenueId: gym, place: ' Salado ' }),
    ).toEqual({
      ok: true,
      value: { teamId: team, version: 2, homeVenueId: null, placeText: 'Salado', noPlace: false },
    });
    expect(teamPlaceInput({ team, version: '2', where: 'place', place: '' })).toEqual({
      ok: false,
      code: 'place-needed',
    });
  });

  it("its school's place and no place yet clear both; No place yet is kept as a mark (S-450)", () => {
    for (const where of ['school', 'none']) {
      expect(
        teamPlaceInput({ team, version: '1', where, homeVenueId: gym, place: '76501' }),
      ).toEqual({
        ok: true,
        value: {
          teamId: team,
          version: 1,
          homeVenueId: null,
          placeText: null,
          noPlace: where === 'none',
        },
      });
    }
    expect(teamPlaceInput({ team, version: '1', where: 'elsewhere' }).ok).toBe(false);
    expect(teamPlaceInput({ team: 'not-a-team', version: '1', where: 'none' }).ok).toBe(false);
  });

  it('a town of several names its choices and marks the box', () => {
    expect(
      teamPlaceRefusal(
        { code: 'place-has-choices', text: 'Salado', choices: ['Salado, TX', 'Salado, AR'] },
        {},
      ),
    ).toEqual({
      key: 'adminTeams.where.typeOne',
      values: { text: 'Salado', choices: 'Salado, TX; Salado, AR' },
      wrong: ['place'],
    });
    expect(teamPlaceRefusal({ code: 'venue-not-found' }, {}).wrong).toEqual(['homeVenueId']);
    expect(teamPlaceRefusal({ code: 'season-archived' }, {}).key).toBe('error.season-archived');
  });
});
