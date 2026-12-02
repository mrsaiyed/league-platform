// The words of scripts/read-source-export.mjs that are not the reader's report (T-187):
// how to use it, and why it could not start.

export const usage = [
  "Reads the source league's export and says what is in it. Changes nothing, anywhere (step 2.78).",
  '',
  'node scripts/read-source-export.mjs --from <folder, or a file such as faraj_data.json> [--report <file name>]',
  '  --from <path>     a folder with one <table>.json per table, or the single hand-over file,',
  '                    faraj_data.json, wherever it is (a Windows path, even in Temp, works)',
  '  --report <name>   also write the report as a text file of this name, inside the same folder',
  '',
  'Made-up data only until the founder runs the real transfer (T-201).',
].join('\n');

export const missingFrom =
  'Say where the export is: --from <folder, or a file such as faraj_data.json>.';
export const notFound = (path) => `There is nothing at ${path}.`;
export const reportName =
  'The report file name must be a plain file name, with no folder in it (not empty, not . or ..).';
export const reportExists = (path) =>
  `${path} is already there, and the report never replaces anything. Choose a name that is not used yet.`;
export const reportNotWritten = (path) =>
  `The report could not be written to ${path}. Nothing was changed.`;
export const reportWritten = (path) => `The report was also written to ${path}.`;
