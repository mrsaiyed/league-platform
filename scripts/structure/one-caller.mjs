// T-923 (step 2.289 fix 2, L2 of the step's look): some commands are offered only where a
// setting turns them on, and the setting is checked by their one caller, not by the
// command: "Start a league" (leagues.start) runs whenever it is called, with the day's
// limit given by its caller. So only that caller may name it. Outside the caller, the
// module that defines it, core's list of commands and tests, naming one fails. Comments
// and strings do not count.
import { isCodeFile, isTestFile, violation } from './source.mjs';

export const rule = 'T-923';
export const title = 'commands behind a setting named only by their one caller';

export function check(repo) {
  const out = [];
  for (const { name, allowedIn, why } of repo.config.oneCallerCommands) {
    const pattern = new RegExp(`\\b${name}\\b`, 'g');
    for (const file of repo.files) {
      if (!isCodeFile(file.rel) || isTestFile(file.rel)) continue;
      if (allowedIn.some((place) => file.rel.startsWith(place))) continue;
      for (const match of file.lexed.bare.matchAll(pattern)) {
        out.push(
          violation(
            rule,
            file,
            match.index,
            `uses ${name}, which only ${allowedIn[0]} may call (${why}).`,
          ),
        );
      }
    }
  }
  return out;
}
