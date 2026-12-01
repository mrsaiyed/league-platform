// A form sent without scripts that is larger than Next.js reads for a server action (its
// `serverActions.bodySizeLimit`, 2 MB in next.config.ts) would meet Next.js's own error
// page before the action could refuse it in plain words (step 2.274: a photo chosen as a
// logo, sent as it is when scripts are off). The proxy answers such a form first, by the
// size the browser declares, with a plain page that says so and leads back. A form sent
// by script (the `next-action` header) is not answered here: its file was made small on
// the device, and its answer is the action's own.

/** The largest form a server action reads: next.config.ts `bodySizeLimit: '2mb'`. */
export const actionBodyLimitBytes = 2 * 1024 * 1024;

/** A form posted without scripts, with files, declaring more than an action reads. */
export function isNoScriptFormTooLarge(method: string, headers: Headers): boolean {
  if (method !== 'POST' || headers.has('next-action')) return false;
  const type = headers.get('content-type') ?? '';
  if (!type.toLowerCase().startsWith('multipart/form-data')) return false;
  const declared = Number(headers.get('content-length') ?? '');
  return Number.isFinite(declared) && declared > actionBodyLimitBytes;
}

const escape = (text: string): string =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

/**
 * The plain page: what happened, in the words given, and the way back to the page the
 * form was on (its own address, as it was asked: the form posts to its page).
 */
export function formTooLargePage(
  words: { readonly title: string; readonly body: string; readonly back: string },
  backTo: string,
): string {
  const title = escape(words.title);
  // Only an address of this site: never one that leaves it.
  const href = backTo.startsWith('/') && !backTo.startsWith('//') ? backTo : '/';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title></head><body><main data-form-too-large=""><h1>${title}</h1><p>${escape(words.body)}</p><p><a href="${escape(href)}">${escape(words.back)}</a></p></main></body></html>`;
}
