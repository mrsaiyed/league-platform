// A new league's starting design from its kind (step 2.311, S-228, T-959), by the same rule
// as its starting pages (T-955): a draft design still exactly one a kind starts in (the owner
// has not changed it) is replaced by this kind's; any other is the owner's and kept.
import {
  designDocumentSchema,
  presetDesign,
  presetDesignKeys,
  type DesignDocument,
  type PresetDesignKey,
} from '@srleagues/contracts';
import { keyedJson } from './starting-pages.ts';

/** A draft design as the database holds it (unchecked). */
export type StoredDesignDraft = { readonly design: unknown; readonly startingDesign: string };

/**
 * The draft design a kind starting in `key` leaves, or undefined when nothing changes: the
 * kind's design when the draft is still one a kind starts in (compared with every object's
 * keys in order, as jsonb keeps its own), else nothing, so an owner's own design (another
 * starting design, their own colors) is never written over. A draft that does not pass its
 * schema is never written over either.
 */
export function placePresetDesign(
  draft: StoredDesignDraft,
  key: PresetDesignKey,
): { readonly startingDesign: PresetDesignKey; readonly design: DesignDocument } | undefined {
  const parsed = designDocumentSchema.safeParse(draft.design);
  if (!parsed.success) return undefined;
  const there = keyedJson(parsed.data);
  const untouched = presetDesignKeys.some((k) => keyedJson(presetDesign(k)) === there);
  if (!untouched) return undefined;
  const wanted = presetDesign(key);
  if (keyedJson(wanted) === there && draft.startingDesign === key) return undefined;
  return { startingDesign: key, design: wanted };
}
