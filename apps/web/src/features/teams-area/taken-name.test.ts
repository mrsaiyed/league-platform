import { describe, expect, it } from 'vitest';
import { takenRefusal } from './taken-name.ts';

const lions = { id: 'l', slug: 'lions', name: 'Lions' };
const lionsFc = { id: 'f', slug: 'lions-fc', name: 'Lions FC' };

describe('a taken team name names the team it clashes with (step 2.170)', () => {
  it('says a second Lions by its name, though the short name made from it clashed first', () => {
    expect(takenRefusal('team-short-name-taken', { name: 'lions ' }, [lions, lionsFc])).toEqual({
      box: 'name',
      why: 'Another team this season is already called Lions.',
    });
    expect(takenRefusal('team-name-taken', { name: 'Lions', shortName: 'big' }, [lions])).toEqual({
      box: 'name',
      why: 'Another team this season is already called Lions.',
    });
  });

  it('says a short name made from a new name as made, and a typed one as typed', () => {
    const made = takenRefusal('team-short-name-taken', { name: 'Lions!' }, [lions]);
    expect(made).toEqual({
      box: 'shortName',
      why: 'Another team this season has the web address name lions, which was made from this name. Type a web address name of its own.',
    });
    const typed = takenRefusal('team-short-name-taken', { name: 'Cubs', shortName: 'Lions' }, [
      lions,
    ]);
    expect(typed).toEqual({
      box: 'shortName',
      why: 'Another team this season already has the web address name lions. Choose another.',
    });
  });

  it('leaves out the team being changed, and names what was typed when no team was read', () => {
    expect(takenRefusal('team-short-name-taken', { name: 'Lions' }, [lions], 'l')?.box).toBe(
      'shortName',
    );
    expect(takenRefusal('team-name-taken', { name: 'Owls' }, undefined)?.why).toBe(
      'Another team this season is already called Owls.',
    );
    expect(takenRefusal('team-not-found', { name: 'Owls' }, [lions])).toBeUndefined();
  });
});
