import { describe, expect, it } from 'vitest';
import type { SavedNotice } from '../../server/saved-notice.ts';
import { importAbout, importNotice, importSaid, noImport } from './import-notice.ts';
import { peopleChoicesOf } from './run-import-action.ts';

const id = '0b0c4f7e-1d2a-4c3b-9e8f-7a6b5c4d3e2f';
const left = (said: string, thing: string = id): SavedNotice => ({ screen: 'import', thing, said });

describe('the fixture import answer (T-434)', () => {
  it('reads back what a step left, for the import it names', () => {
    expect(importNotice(left(importSaid({ ok: true }, 'undo')), id)).toEqual({
      key: 'admin.import.done.undo',
      problem: false,
    });
    expect(importNotice(left(importSaid({ ok: true, clashCount: 3 }, 'apply')), id)).toEqual({
      key: 'admin.import.done.apply',
      problem: false,
      clashes: 3,
    });
    expect(importNotice(left(importSaid({ ok: true, clashCount: 0 }, 'apply')), id)).toEqual({
      key: 'admin.import.done.apply',
      problem: false,
    });
    expect(
      importNotice(left(importSaid({ ok: false, code: 'no-file' }, 'upload'), noImport), undefined),
    ).toEqual({ key: 'admin.import.error.no-file', problem: true });
    expect(
      importNotice(left(importSaid({ ok: false, code: 'draft-changed' }, 'apply')), id),
    ).toEqual({
      key: 'admin.import.error.draft-changed',
      problem: true,
    });
    // Step 2.326: a refused leave-out says its own words, not "That did not work".
    for (const code of ['all-left-out', 'left-out-not-named'] as const) {
      expect(importNotice(left(importSaid({ ok: false, code }, 'apply')), id), code).toEqual({
        key: `admin.import.error.${code}`,
        problem: true,
      });
    }
    expect(importNotice(left('problem.<script>'), id)).toEqual({
      key: 'admin.import.error.unknown',
      problem: true,
    });
    expect(importNotice(left('problem.something-new'), id)).toEqual({
      key: 'admin.import.error.unknown',
      problem: true,
    });
  });

  it('says nothing with no notice, another screen, or another import', () => {
    expect(importNotice(undefined, id)).toBeUndefined();
    expect(importNotice({ screen: 'schedule', thing: id, said: 'done.apply' }, id)).toBeUndefined();
    expect(importNotice(left('done.apply'), undefined)).toBeUndefined();
    expect(importNotice(left('done.apply', noImport), id)).toBeUndefined();
  });

  it('reads nothing it did not leave', () => {
    for (const said of [
      'done.publish',
      'done.everything',
      'done.undo.4',
      'done.apply.0',
      'done.apply.x',
      'done.apply.3.4',
      'problem',
      'problem.no-file.2',
      'apply',
      '',
    ]) {
      expect(importNotice(left(said), id), said).toBeUndefined();
    }
  });
});

describe('rows of one name in a people file (step 2.296, S-295)', () => {
  it('reads each group answer from the form, and nothing it did not send', () => {
    expect(
      peopleChoicesOf({ 'same-2': 'one', 'same-7': 'apart', 'same-9': 'maybe', 'same-x': 'one' })
        .sameInFile,
    ).toEqual([
      { rowNumber: 2, onePerson: true },
      { rowNumber: 7, onePerson: false },
    ]);
  });

  it('a refused apply keeps every answer, and says its own words', () => {
    const refused = {
      ok: false as const,
      code: 'same-name-unconfirmed',
      importId: id,
      rowNumber: 9,
      kept: {
        duplicates: [{ rowNumber: 4, personId: 'new' }],
        agesConfirmed: true,
        sameInFile: [
          { rowNumber: 2, onePerson: true },
          { rowNumber: 7, onePerson: false },
        ],
      },
    };
    const notice: SavedNotice = {
      ...left(importSaid(refused, 'apply-people')),
      about: importAbout(refused),
    };
    expect(importNotice(notice, id)).toEqual({
      key: 'admin.import.error.same-name-unconfirmed',
      problem: true,
      rowNumber: 9,
      kept: refused.kept,
    });
    expect(
      importNotice(left(importSaid({ ok: false, code: 'same-name-choices-differ' }, 'x')), id)?.key,
    ).toBe('admin.import.error.same-name-choices-differ');
  });
});
