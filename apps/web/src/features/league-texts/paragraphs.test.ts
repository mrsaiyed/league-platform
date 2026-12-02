import { describe, expect, it } from 'vitest';
import { paragraphsOf } from './paragraphs.ts';

describe('paragraphsOf', () => {
  it('splits on blank lines and keeps single line breaks as lines', () => {
    expect(paragraphsOf('One\ntwo\n\n\nThree\r\n\r\nFour  ')).toEqual([
      ['One', 'two'],
      ['Three'],
      ['Four'],
    ]);
  });

  it('gives nothing for no text', () => {
    expect(paragraphsOf(null)).toEqual([]);
    expect(paragraphsOf(' \n \n')).toEqual([]);
  });

  it('keeps markup as the words typed', () => {
    expect(paragraphsOf('<script>alert(1)</script>')).toEqual([['<script>alert(1)</script>']]);
  });
});
