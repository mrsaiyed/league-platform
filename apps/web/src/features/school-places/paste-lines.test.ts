import { describe, expect, it } from 'vitest';
import { mostPastedLines, readPastedLines } from './paste-lines.ts';

const targets = [
  { key: 'club:1', name: 'Amberwick Collegiate' },
  { key: 'club:2', name: 'Amberwick' },
  { key: 'team:3', name: 'Rushfennel STEM' },
];

describe('a pasted list of where schools are (S-416)', () => {
  it('reads the name, then the ZIP code or town, whatever the separator', () => {
    expect(
      readPastedLines(
        'Amberwick Collegiate, 76502\namberwick\t76501\r\n\n  Rushfennel STEM: Rushfennel, TX ',
        targets,
      ),
    ).toEqual([
      {
        line: 'Amberwick Collegiate, 76502',
        key: 'club:1',
        name: 'Amberwick Collegiate',
        place: '76502',
      },
      { line: 'amberwick 76501', key: 'club:2', name: 'Amberwick', place: '76501' },
      {
        line: 'Rushfennel STEM: Rushfennel, TX',
        key: 'team:3',
        name: 'Rushfennel STEM',
        place: 'Rushfennel, TX',
      },
    ]);
  });

  it('gives back a line naming no school, and a name with no place, unsaved', () => {
    expect(
      readPastedLines('Nowhere Prep, 76501\nAmberwickton 76501\nRushfennel STEM', targets),
    ).toEqual([
      { line: 'Nowhere Prep, 76501', problem: 'no-name' },
      { line: 'Amberwickton 76501', problem: 'no-name' },
      { line: 'Rushfennel STEM', problem: 'no-place' },
    ]);
  });

  it('reads no more than its most lines', () => {
    const text = Array.from({ length: mostPastedLines + 5 }, () => 'Amberwick, 76501').join('\n');
    expect(readPastedLines(text, targets)).toHaveLength(mostPastedLines);
  });
});
