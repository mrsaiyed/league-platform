// Whether an applied fixtures import can still be undone (O-4, step 2.166): only while the
// season's draft is exactly as the import left it. Shared by the undo itself and by the list
// of past imports, which offers the undo while it can work and says why once it cannot.
import { parseDraftDocument, type DraftRecord } from '../scheduling/index.ts';
import type { CreatedFixtures } from './import-documents.ts';

/**
 * `possible`: the draft is as the import left it. `draft-gone`: the draft it went into was
 * published or thrown away since. `draft-edited`: that draft was changed since.
 */
export type FixtureUndoState = 'possible' | 'draft-gone' | 'draft-edited';

export function fixtureUndoState(
  draft: Pick<DraftRecord, 'id' | 'version' | 'changes'> | undefined,
  created: CreatedFixtures,
): FixtureUndoState {
  if (draft === undefined || draft.id !== created.draftId) return 'draft-gone';
  if (draft.version !== created.draftVersion) return 'draft-edited';
  const document = parseDraftDocument(draft.changes);
  return document !== undefined &&
    document.changes.length === created.changesBefore + created.changesAdded
    ? 'possible'
    : 'draft-edited';
}
