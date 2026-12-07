// What one press of Edit site does to the draft (step 2.308, S-297): move a block up or
// down, hide or show it, remove it, add one at a place in the stack, or set its options
// from the side panel's form. Pure: the answer is a new pages document, which the save
// command checks against the written schema before it is kept (T-91); nothing here is
// trusted to be right.
import {
  pageBlockTypes,
  pageOf,
  type Block,
  type BlockType,
  type PageDocument,
  type PageKey,
  type PagesDocument,
} from '@srleagues/contracts';

export type DraftEdit =
  | { readonly kind: 'up' | 'down' | 'hide' | 'show' | 'remove'; readonly id: string }
  | { readonly kind: 'add'; readonly at: number; readonly type: string; readonly text: string }
  | {
      readonly kind: 'options';
      readonly id: string;
      readonly fields: Readonly<Record<string, string>>;
    };

/** The draft's own page, hidden blocks included (never `pageOf`, which leaves them out). */
export function draftPage(pages: PagesDocument, page: PageKey): PageDocument {
  return pages.pages?.[page] ?? pageOf(undefined, page);
}

/** The block types a page can stand, in the registry's order. */
export function typesOf(page: PageKey): readonly BlockType[] {
  return pageBlockTypes[page];
}

/** The options the side panel offers, across every block type. */
export type OptionName =
  | 'badge'
  | 'body'
  | 'buttons'
  | 'champion'
  | 'cadence'
  | 'count'
  | 'headline'
  | 'latest'
  | 'layout'
  | 'line'
  | 'metal'
  | 'seasonTag'
  | 'seeds'
  | 'style'
  | 'text'
  | 'title';

/** The options chosen from a list. */
export type ChoiceOption = 'cadence' | 'layout' | 'metal' | 'style';

/** A field of a block's side panel: its option, the kind of box and, for a list, its words. */
export type OptionField =
  | { readonly option: OptionName; readonly kind: 'text' | 'paragraph' }
  | { readonly option: OptionName; readonly kind: 'on'; readonly unset: boolean }
  | { readonly option: OptionName; readonly kind: 'number' }
  | {
      readonly option: ChoiceOption;
      readonly kind: 'choice';
      readonly choices: readonly string[];
    };

/** Each block type's side panel (its options' schema in packages/contracts). */
export const optionFields: { readonly [T in BlockType]: readonly OptionField[] } = {
  banner: [
    { option: 'badge', kind: 'text' },
    { option: 'headline', kind: 'text' },
    { option: 'text', kind: 'text' },
    { option: 'line', kind: 'text' },
    { option: 'seasonTag', kind: 'on', unset: true },
    { option: 'buttons', kind: 'on', unset: true },
    { option: 'champion', kind: 'on', unset: false },
  ],
  'headline-numbers': [],
  upcoming: [{ option: 'count', kind: 'number' }],
  'recent-results': [
    { option: 'count', kind: 'number' },
    { option: 'style', kind: 'choice', choices: ['cards', 'rows'] },
  ],
  standings: [
    { option: 'layout', kind: 'choice', choices: ['compact', 'full'] },
    { option: 'seeds', kind: 'on', unset: true },
  ],
  leaders: [],
  schools: [{ option: 'title', kind: 'text' }],
  sponsors: [],
  'call-band': [],
  awards: [
    { option: 'title', kind: 'text' },
    { option: 'cadence', kind: 'choice', choices: ['all', 'round', 'season'] },
    { option: 'latest', kind: 'on', unset: false },
  ],
  // The champion card's season and the standings' division and sponsors' tiers are kept in
  // the document's schema; their side-panel lists come with the season and division pickers.
  'champion-card': [],
  trophy: [
    { option: 'title', kind: 'text' },
    { option: 'style', kind: 'choice', choices: ['banner-wall', 'list', '3d'] },
    // The 3D trophy's metal (step 2.310, S-401); the other styles do not use it.
    { option: 'metal', kind: 'choice', choices: ['brass', 'gold', 'silver', 'bronze'] },
  ],
  bracket: [],
  'team-games': [],
  'team-stats': [],
  text: [
    { option: 'title', kind: 'text' },
    { option: 'body', kind: 'paragraph' },
  ],
};

/** A block's options from its side panel's form: an empty box is an option not set. */
function optionsFrom(type: BlockType, fields: Readonly<Record<string, string>>): object {
  const options: Record<string, unknown> = {};
  for (const field of optionFields[type]) {
    const value = fields[`option-${field.option}`];
    switch (field.kind) {
      case 'on':
        // A box ticked by default is written only when turned off, so the default stays.
        if (field.unset) {
          if (value === undefined) options[field.option] = false;
        } else if (value !== undefined) options[field.option] = true;
        break;
      case 'number':
        if (value !== undefined && value.trim() !== '') options[field.option] = Number(value);
        break;
      default:
        if (value !== undefined && value.trim() !== '') options[field.option] = value;
    }
  }
  return options;
}

/** A new id for a block of `type` on a page: its type, then a number free on that page. */
function freeId(sections: readonly Block[], type: BlockType): string {
  const taken = new Set(sections.map((block) => block.id));
  for (let n = 1; ; n++) {
    const id = `${type}-${n}`;
    if (!taken.has(id)) return id;
  }
}

/** The draft with one page's stack changed; undefined when the edit names nothing there. */
export function applyDraftEdit(
  pages: PagesDocument,
  page: PageKey,
  edit: DraftEdit,
): PagesDocument | undefined {
  const sections = [...draftPage(pages, page).sections];
  if (edit.kind === 'add') {
    const type = typesOf(page).find((known) => known === edit.type);
    if (type === undefined || edit.at < 0 || edit.at > sections.length) return undefined;
    // A text block starts with a line to write over; every other block with its defaults.
    const options = type === 'text' ? { body: edit.text } : {};
    sections.splice(edit.at, 0, { id: freeId(sections, type), type, options } as Block);
  } else {
    const at = sections.findIndex((block) => block.id === edit.id);
    const block = sections[at];
    if (block === undefined) return undefined;
    switch (edit.kind) {
      case 'up':
      case 'down': {
        const to = edit.kind === 'up' ? at - 1 : at + 1;
        const other = sections[to];
        if (other === undefined) return undefined;
        sections[to] = block;
        sections[at] = other;
        break;
      }
      case 'hide':
        sections[at] = { ...block, hidden: true };
        break;
      case 'show': {
        const { hidden: _hidden, ...shown } = block;
        sections[at] = shown as Block;
        break;
      }
      case 'remove':
        sections.splice(at, 1);
        break;
      case 'options':
        sections[at] = { ...block, options: optionsFrom(block.type, edit.fields) } as Block;
        break;
    }
  }
  return { version: 1, pages: { ...pages.pages, [page]: { sections } } };
}
