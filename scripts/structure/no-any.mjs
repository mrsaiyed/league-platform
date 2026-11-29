// T-32: strict TypeScript. No explicit `any` in a type, and no `@ts-ignore` or
// `@ts-expect-error` without a reason written after it on the same line
// (`// @ts-expect-error: the library's type misses the second argument`). Reads
// TypeScript files only, with comments and strings blanked for the `any` rule, so a
// word in a message or a comment is not taken for a type (step 2.99, T-543).
import { violation } from './source.mjs';

export const rule = 'T-32';
export const title = 'no explicit any and no unexplained ts-ignore';

const typeScript = /\.[cm]?tsx?$/;
// `any` where a type stands: after `:`, `<`, `,`, `|`, `&`, `(`, `=>`, `as`, `keyof`,
// `extends` or `type X =`, and not itself a name being declared or called
// (`(any: string)`, `any(`, `any.x`).
const explicitAny =
  /(?:[:<,|&(]|=>|\bas\b|\bkeyof\b|\bextends\b|\btype\s+[A-Za-z_$][\w$]*(?:<[^>]*>)?\s*=)\s*any\b(?!\s*[:(.?])/g;
// The reason must hold at least one word of three letters after the directive.
// Also `[any, …]` (a tuple) and `? any :` (a conditional type), the step 2.99 review's cases.
const tupleOrConditional = /(?:\[\s*any\b(?=\s*[,\]])|\?\s*any\b(?=\s*:))/g;
const directive = /@ts-(ignore|expect-error|nocheck)\b(.*)$/gm;

/** Whether a directive's reason says why: four words or more, other than TODO or FIXME. */
const explains = (reason) =>
  (reason.match(/[A-Za-z][\w'’-]*/g) ?? []).filter((w) => !/^(?:todo|fixme)$/i.test(w)).length >= 4;

export function check(repo) {
  const out = [];
  for (const file of repo.files) {
    if (!typeScript.test(file.rel) || repo.isLegacy(file.rel)) continue;
    const { bare, code } = file.lexed;
    const anys = [...bare.matchAll(explicitAny), ...bare.matchAll(tupleOrConditional)];
    for (const match of anys) {
      out.push(
        violation(
          rule,
          file,
          match.index + match[0].lastIndexOf('any'),
          'uses an explicit `any`. Name the type, or use `unknown` and narrow it (T-32).',
        ),
      );
    }
    for (const match of file.text.matchAll(directive)) {
      // Only a directive in a comment counts: where the comment-blanked code is blank.
      if (code[match.index] === file.text[match.index]) continue;
      if (match[1] === 'nocheck') {
        out.push(
          violation(
            rule,
            file,
            match.index,
            'has @ts-nocheck, which turns type checking off for the whole file. Remove it and fix the types (T-32).',
          ),
        );
        continue;
      }
      if (explains(match[2])) continue;
      out.push(
        violation(
          rule,
          file,
          match.index,
          `has @ts-${match[1]} with no reason after it (four words or more, not only TODO). Fix the type, or write why on the same ` +
            'line: `// @ts-expect-error: <why>` (T-32).',
        ),
      );
    }
  }
  return out;
}
