'use server';
// Edit site's forms (step 2.308): one press, one change to the draft, saved by the
// leagues.save_site_pages command, and Publish, leagues.publish_site_pages. Who acts and
// in which league come from the session (T-23); the commands check who may. Plain forms
// sent back to the page, so it all works with no script in the page; the answer is a
// code in the address, never anything typed. Each form names the draft's version it was
// drawn from (T-949): if someone changed the draft since, the command refuses, nothing is
// written, and the page is drawn afresh from the draft as it is now.
import { publishSitePages, readSiteDraft, saveSitePages } from '@srleagues/core';
import { notFound, redirect } from 'next/navigation';
import { commandContextOf } from '../../server/context.ts';
import { webPorts } from '../../server/container.ts';
import { loadLeaguePage } from '../../server/load-league-page.ts';
import { shownHere } from '../../server/releases.ts';
import { t } from '../../server/messages.ts';
import { applyDraftEdit, type DraftEdit } from './draft-edits.ts';
import { editSiteAddress, pageKeyOf } from './site-address.ts';

function fieldsOf(form: FormData): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const [name, value] of form.entries()) {
    if (typeof value === 'string' && !Object.hasOwn(fields, name)) fields[name] = value;
  }
  return fields;
}

function editOf(fields: Readonly<Record<string, string>>): DraftEdit | undefined {
  const id = fields['block'] ?? '';
  switch (fields['op']) {
    case 'up':
    case 'down':
    case 'hide':
    case 'show':
    case 'remove':
      return { kind: fields['op'], id };
    case 'add':
      return {
        kind: 'add',
        at: Number(fields['at'] ?? ''),
        type: fields['type'] ?? '',
        text: t('siteEditor.write'),
      };
    case 'options':
      return { kind: 'options', id, fields };
    default:
      return undefined;
  }
}

async function editorOf(form: FormData) {
  if (!shownHere().adminArea('site')) notFound();
  const fields = fieldsOf(form);
  const view = await loadLeaguePage(fields['league'] ?? '', 'admin', 'site');
  const { adminSettings } = await webPorts();
  return { fields, view, context: commandContextOf(view.context), deps: adminSettings.deps };
}

/** Move up, Move down, Hide, Show, Remove, add a block, or save a block's options. */
export async function editSiteAction(form: FormData): Promise<never> {
  const { fields, view, context, deps } = await editorOf(form);
  const page = pageKeyOf(fields['page']);
  const read = await readSiteDraft(context, {}, deps);
  let said: string;
  if (!read.ok) said = read.error.code;
  else if (read.value.kind === 'no-site') said = 'no-site';
  else {
    const edit = editOf(fields);
    const next = edit === undefined ? undefined : applyDraftEdit(read.value.pages, page, edit);
    if (next === undefined) said = 'nothing';
    else {
      const saved = await saveSitePages(
        context,
        { pages: next, draftVersion: Number(fields['draft'] ?? '') },
        deps,
      );
      said = saved.ok ? 'saved' : saved.error.code;
    }
  }
  // No `#` part in the address sent back to: with scripts on, Next.js would take it for a
  // mere scroll and not draw the page afresh. The redirect alone redraws it.
  return redirect(editSiteAddress(view.context.league, { page, said }));
}

/** Publish: the draft becomes the site's next release, its design unchanged. */
export async function publishSiteAction(form: FormData): Promise<never> {
  const { fields, view, context, deps } = await editorOf(form);
  const published = await publishSitePages(
    context,
    { sinceRelease: Number(fields['since'] ?? ''), draftVersion: Number(fields['draft'] ?? '') },
    deps,
  );
  const said = published.ok ? 'published' : published.error.code;
  return redirect(editSiteAddress(view.context.league, { page: pageKeyOf(fields['page']), said }));
}
