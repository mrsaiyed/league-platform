// The logo a form sent (step 2.274, S-241), as the logo commands take it: the file's bytes.
// What is not a file (a form sent without one, or text in its place) is no bytes, which
// the command refuses as not a PNG, so every refusal is the command's own plain sentence.
// The file is read whole only below a cap well above the largest logo kept (64 KB): a
// larger file is answered as too big without being read.

/** Read no more than this of a file sent as a logo; the commands keep at most 64 KB. */
const readAtMost = 256 * 1024;

/** A file too large to be read, sent on so the command refuses it as too big. */
const tooBig = new Uint8Array(readAtMost + 1);

export async function logoPngOf(sent: FormDataEntryValue | null): Promise<Uint8Array> {
  if (sent === null || typeof sent === 'string') return new Uint8Array(0);
  if (sent.size > readAtMost) return tooBig;
  return new Uint8Array(await sent.arrayBuffer());
}
