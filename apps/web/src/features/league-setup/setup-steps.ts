// The set-up's screens, in order (step 2.269, S-227): the type question first, whose preset
// fills every later screen; then the league's name and place, who plays, the divisions and
// about how many teams, and the game rules and statistics kept. Every screen can be skipped;
// the last one finishes the set-up (or skips it), which marks the league set up.
export const setupSteps = ['type', 'place', 'who', 'divisions', 'rules'] as const;
export type SetupStep = (typeof setupSteps)[number];

/** The step an address names; anything else is the first screen. */
export function setupStepOf(value: string | undefined): SetupStep {
  return setupSteps.find((step) => step === value) ?? 'type';
}

/** The screen after this one; null after the last (the set-up is then finished). */
export function nextSetupStep(step: SetupStep): SetupStep | null {
  return setupSteps[setupSteps.indexOf(step) + 1] ?? null;
}

/** "Set-up 2 of 5": this screen's place, counted from one. */
export function setupStepNumber(step: SetupStep): { readonly at: number; readonly of: number } {
  return { at: setupSteps.indexOf(step) + 1, of: setupSteps.length };
}

/** How many divisions the screen takes, and about how many teams (the commands' own limits). */
export const setupLimits = { divisionsMax: 20, teamsMin: 2, teamsMax: 400 } as const;

/** A whole number typed in a box, kept inside its limits; undefined when none was typed. */
export function countOf(value: string | undefined, min: number, max: number): number | undefined {
  const text = (value ?? '').trim();
  if (!/^\d{1,4}$/.test(text)) return undefined;
  return Math.min(max, Math.max(min, Number(text)));
}

/** What a screen's buttons ask for: save and go on, go on, or leave the set-up (marked set up). */
export const setupIntents = { save: 'save', skip: 'skip', skipAll: 'skip-all' } as const;
