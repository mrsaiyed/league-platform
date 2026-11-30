// What a setting's activity entry may say of its value (step 2.231, T-226, T-801): the old
// and the new value, each only when it is a yes or no, a whole number, or one of the
// declaration's own fixed words. A value typed in by a person (a free-text setting) is
// never written into the log: the entry then says nothing of it. `null` means "not set
// at this place" (record 019: not set is no row).
import { z } from 'zod';
import type { Setting } from './define-setting.ts';

export type LoggedValue = string | number | boolean | null;

/** The stored document's value as the log may hold it, or undefined when it may not. */
export function loggedValue(setting: Setting, document: unknown): LoggedValue | undefined {
  if (document === undefined || document === null) return null;
  if (typeof document !== 'object' || !('value' in document)) return undefined;
  const { value } = document as { value: unknown };
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isSafeInteger(value) ? value : undefined;
  if (typeof value === 'string' && setting.type instanceof z.ZodEnum) {
    const words: readonly unknown[] = setting.type.options;
    return words.includes(value) ? value : undefined;
  }
  return undefined;
}

/** The `from` and `to` details of an entry: each only when the log may hold it. */
export function changeDetails(
  setting: Setting,
  before: unknown,
  after: unknown,
): { from?: LoggedValue; to?: LoggedValue } {
  const from = loggedValue(setting, before);
  const to = loggedValue(setting, after);
  return {
    ...(from === undefined ? {} : { from }),
    ...(to === undefined ? {} : { to }),
  };
}
