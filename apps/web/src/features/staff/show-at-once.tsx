'use client';
// The admin's season picker (step 2.129): with scripts on, choosing a season shows it at
// once, and its "Show" button is put away (staff.css, `data-at-once`). With scripts off
// this draws nothing and the form is the plain one, with its button. It holds no words.
import { useEffect, useRef } from 'react';

/** Put inside a picker's `<form>`: sends it as soon as its choice changes. */
export function ShowAtOnce() {
  const mark = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const form = mark.current?.closest('form');
    if (form === null || form === undefined) return;
    const changed = () => form.requestSubmit();
    form.addEventListener('change', changed);
    form.dataset['atOnce'] = '';
    return () => {
      form.removeEventListener('change', changed);
      delete form.dataset['atOnce'];
    };
  }, []);
  return <span ref={mark} hidden />;
}
