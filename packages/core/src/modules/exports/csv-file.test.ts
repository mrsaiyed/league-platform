import { describe, expect, it } from 'vitest';
import { csvCell, csvText } from './csv-file.ts';

describe('a spreadsheet cell (step 2.132)', () => {
  it('writes a cell a spreadsheet could run as a formula as text', () => {
    expect(csvCell('=1+1')).toBe("'=1+1");
    // S-144: spaces before a sign, and the full-width signs.
    expect(csvCell(' =1+1')).toBe("' =1+1");
    expect(csvCell('   +1')).toBe("'   +1");
    for (const sign of ['＝', '＋', '－', '＠']) expect(csvCell(`${sign}1+1`)).toBe(`'${sign}1+1`);
    // T-566 (the look's L2): any spacing or invisible character before a sign, in any mix,
    // and the small-form signs. | and % are not formula starters there and stay as typed.
    for (const lead of ['\u00A0', '\u3000', '\u200B', '\u200C', '\u200D', '\uFEFF', '\u2060']) {
      expect(csvCell(`${lead}=1+1`)).toBe(`'${lead}=1+1`);
      expect(csvCell(` ${lead} -1`)).toBe(`' ${lead} -1`);
    }
    expect(csvCell(' \t=1+1')).toBe("' \t=1+1");
    expect(csvCell('  \t \t@x')).toBe("'  \t \t@x");
    expect(csvCell('\u00A0\u3000\u200B\uFEFF +1')).toBe("'\u00A0\u3000\u200B\uFEFF +1");
    for (const sign of ['﹦', '﹢', '﹣', '﹫']) {
      expect(csvCell(`${sign}1+1`)).toBe(`'${sign}1+1`);
      expect(csvCell(`\u00A0${sign}1`)).toBe(`'\u00A0${sign}1`);
    }
    expect(csvCell('|x')).toBe('|x');
    expect(csvCell('%x')).toBe('%x');
    expect(csvCell('\u00A0x')).toBe('\u00A0x');
    expect(csvCell('a =1')).toBe('a =1');
    expect(csvCell('+44 20')).toBe("'+44 20");
    expect(csvCell('-2')).toBe("'-2");
    expect(csvCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(csvCell('\tx')).toBe("'\tx");
    expect(csvCell('\rx')).toBe(`"'\rx"`);
    expect(csvCell('=HYPERLINK("http://example.invalid","x")')).toBe(
      `"'=HYPERLINK(""http://example.invalid"",""x"")"`,
    );
  });

  it('quotes commas, quotes and line breaks, and leaves plain text and numbers alone', () => {
    expect(csvCell('Smith, Jo')).toBe('"Smith, Jo"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('two\nlines')).toBe('"two\nlines"');
    expect(csvCell('Made-up Team')).toBe('Made-up Team');
    expect(csvCell(-3)).toBe('-3');
    expect(csvCell(12.5)).toBe('12.5');
    expect(csvCell(true)).toBe('yes');
    expect(csvCell(false)).toBe('no');
    expect(csvCell(null)).toBe('');
  });

  it('writes a header row, a line per row, CRLF endings and a byte order mark', () => {
    expect(csvText(['a', 'b'], [['=1+1', 2]])).toBe("﻿a,b\r\n'=1+1,2\r\n");
  });
});
