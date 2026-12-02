// Whether a league has written any of its own words (step 2.285): the League settings row
// says "Written" or "Nothing written". The four texts only: the contact-email tick is a
// choice, not a text, and `false` is not "nothing" (review 2 Low 4).

type Texts = {
  readonly description: string | null;
  readonly about: string | null;
  readonly rules: string | null;
  readonly contactLink: string | null;
};

/** True when at least one of the four texts is written. */
export function anyTextWritten(texts: Texts): boolean {
  return [texts.description, texts.about, texts.rules, texts.contactLink].some(
    (text) => text !== null,
  );
}
