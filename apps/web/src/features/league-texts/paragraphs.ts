// A league's own text as it is drawn (step 2.285): plain text, never HTML. A blank line
// starts a new paragraph; a single line break stays a line break inside one. Pure: the
// page draws each line as text, so React escapes it.

/** The paragraphs of a text, each a list of its lines; none for an empty text. */
export function paragraphsOf(text: string | null | undefined): readonly (readonly string[])[] {
  if (text === null || text === undefined) return [];
  return text
    .replace(/\r\n?/g, '\n')
    .split(/\n[ \t]*\n+/)
    .map((block) =>
      block
        .split('\n')
        .map((line) => line.trimEnd())
        .filter((line, n, lines) => line !== '' || (n > 0 && n < lines.length - 1)),
    )
    .filter((lines) => lines.some((line) => line.trim() !== ''));
}
