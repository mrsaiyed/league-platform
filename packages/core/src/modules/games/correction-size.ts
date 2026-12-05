// The most a game correction may hold (step 2.327): the database keeps "before" to 4 MB and
// "after" to 16 KB (migrations 0009 and 0029) and refuses more with a bare error. The
// commands that write a correction ask here first, so the admin is told in words. A
// document is measured as the database writes it as text: ", " and ": " between its parts.

/** Bytes, as `octet_length(document::text)` counts them. */
export const correctionLimits = { before: 4_194_304, after: 16_384 } as const;

const encoder = new TextEncoder();

/** The document's text as the database renders it. */
function asStoredText(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(asStoredText).join(', ')}]`;
  if (value !== null && typeof value === 'object') {
    const parts = Object.entries(value)
      .filter(([, part]) => part !== undefined)
      .map(([key, part]) => `${JSON.stringify(key)}: ${asStoredText(part)}`);
    return `{${parts.join(', ')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

/** The stored size of a correction's document, in bytes. */
export function storedBytes(document: unknown): number {
  return encoder.encode(asStoredText(document)).length;
}

/** True when both documents fit the database's limits. */
export function correctionFits(correction: {
  readonly before: unknown;
  readonly after: unknown;
}): boolean {
  return (
    storedBytes(correction.before) <= correctionLimits.before &&
    storedBytes(correction.after) <= correctionLimits.after
  );
}
