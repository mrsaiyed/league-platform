// What a save on "Where schools are" answers (step 2.354, S-416), as the page's forms draw
// it: words already in the reader's language, made on the server.

/** One school's or team's own form. */
export type PlaceRowState =
  | { readonly kind: 'untouched' }
  | { readonly kind: 'saved'; readonly said: string }
  | {
      readonly kind: 'refused';
      readonly said: string;
      /** What was typed, kept in the box. */
      readonly typed: string;
      /** A town of several: "Town, ST" of each, asked on the page. */
      readonly choices: readonly string[];
    };

/** One line of a pasted list that was not saved, and why. */
export type UnsavedLine = {
  readonly line: string;
  readonly said: string;
  /** Asked on the page: the school's form with its town's choices. */
  readonly ask?: {
    readonly kind: 'club' | 'team';
    readonly id: string;
    readonly version: string;
    readonly homeVenueId: string;
    readonly choices: readonly string[];
  };
};

export type PasteState =
  | { readonly kind: 'untouched' }
  | {
      readonly kind: 'read';
      readonly said: string;
      readonly unsaved: readonly UnsavedLine[];
      /** The list as pasted, kept in the box when a line was not saved. */
      readonly typed: string;
    };
