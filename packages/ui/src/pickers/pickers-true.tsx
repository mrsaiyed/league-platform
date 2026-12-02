'use client';
// A picker never shows a choice the page does not (step 2.172, audit 2.106 L8). After the
// phone's Back button a browser may give back a picker as it was left, "Owls" chosen but
// never sent, over a page that shows every team. Each picker's list is marked not to be
// filled in again (`autoComplete="off"`, option-picker.tsx); a page the browser kept whole
// and shows again is put right here, each list back on the choice the page was drawn with.
import { useEffect } from 'react';

/** Puts every picker's list back on the choice its page was drawn with. */
export function resetPickers(root: ParentNode): void {
  for (const select of root.querySelectorAll<HTMLSelectElement>('form.ui-picker select')) {
    for (const option of select.options) option.selected = option.defaultSelected;
  }
}

export function PickersTrue() {
  useEffect(() => {
    const onShow = () => resetPickers(document);
    window.addEventListener('pageshow', onShow);
    return () => window.removeEventListener('pageshow', onShow);
  }, []);
  return null;
}
