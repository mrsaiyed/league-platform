// What a season command returns (step 2.291 and before), with its test beside it
// (step 2.334, T-1032): the saved rules or the starting ones, the program named only in a
// league with several, and a sport with no tracker marked.
import { defaultSeasonRules } from '@srleagues/contracts';
import { describe, expect, it } from 'vitest';
import { readSeasonRules } from './season-view.ts';

describe('readSeasonRules', () => {
  it('gives the starting rules, unsaved, for nothing saved and for rules that are not valid', () => {
    for (const stored of [undefined, null, 'rubbish', { version: 9999 }]) {
      expect(readSeasonRules(stored)).toEqual({
        rules: defaultSeasonRules(),
        saved: false,
        warnings: [],
      });
    }
  });

  it('gives the saved rules as saved', () => {
    expect(readSeasonRules(defaultSeasonRules())).toMatchObject({
      rules: defaultSeasonRules(),
      saved: true,
    });
  });
});
