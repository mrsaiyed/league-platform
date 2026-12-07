// Admin → Edit site (P5 §2, S-297, step 2.308, the first cut): the league's page drawn from
// its draft, with a page picker; on each block Edit, Move up, Move down, Hide (or Show) and
// Remove; "Add a block here" between blocks opens the block list, and Edit the block's
// options, both in the side panel. Every press is a plain form (works with no script);
// Publish makes the draft the site's next release. "Design" beside the page picker opens the
// Design panel (step 2.314): starting design, light or dark, every color, fonts, corners
// and cards, saved to the draft design, which the mirror is drawn in at once and Publish
// publishes with the pages. "History" (step 2.324) lists the published versions, each with
// "Restore to draft", which puts that version in the draft and publishes nothing (C-3); a
// badge says when the draft holds unpublished changes. "Phone · Tablet · Laptop" draw the
// mirror 390, 768 or 1280 wide, the choice kept in the address. Drag stays out (Move up and
// Move down place a block).
import {
  designFontKeys,
  pageKeys,
  startingDesignKeys,
  type Block,
  type PageDocument,
  type PageKey,
} from '@srleagues/contracts';
import { designToCssText } from '@srleagues/site';
import { frameClass } from '@srleagues/ui';
import { notFound } from 'next/navigation';
import { Fragment, type ReactNode } from 'react';
import { listSiteReleases, readSiteDraft } from '@srleagues/core';
import { commandContextOf } from '../../server/context.ts';
import { webPorts } from '../../server/container.ts';
import { momentText } from '../../server/game-when.ts';
import { loadLeaguePage } from '../../server/load-league-page.ts';
import { locale, t, type TextKey } from '../../server/messages.ts';
import { shownHere } from '../../server/releases.ts';
import { DesignSwatch } from '../league-setup/index.ts';
import {
  designSiteAction,
  editSiteAction,
  publishSiteAction,
  restoreSiteAction,
} from './actions.ts';
import {
  designCards,
  designColorKeys,
  designCorners,
  designFieldsOf,
  designOfFields,
  firstUnreadable,
} from './design-fields.ts';
import { draftPage, optionFields, typesOf, type ChoiceOption } from './draft-edits.ts';
import { PressesInOrder, type PressActions } from './presses-in-order.tsx';
import { editSiteAddress, pageKeyOf, previewSizeOf, previewSizes } from './site-address.ts';

// Each form's `data-press` names its action here (step 2.339): with scripts on, presses go
// one after another, each carrying the version the owner's own previous save made.
const pressActions: PressActions = {
  edit: editSiteAction,
  design: designSiteAction,
  publish: publishSiteAction,
  restore: restoreSiteAction,
};

/** One block of the mirror: the block, its place in the stack, and it drawn. */
export type MirrorFrame = (block: Block, at: number, drawn: ReactNode) => ReactNode;
/** The route's drawing of a page from real data, or null when it draws none here. */
export type Mirror = (
  page: PageKey,
  document: PageDocument,
  frame: MirrorFrame,
) => Promise<ReactNode>;

/** The words of a list option's choices. */
const choiceWords: Readonly<Record<ChoiceOption, Readonly<Record<string, TextKey>>>> = {
  cadence: {
    all: 'siteEditor.option.cadence.all',
    round: 'siteEditor.option.cadence.round',
    season: 'siteEditor.option.cadence.season',
  },
  layout: { compact: 'siteEditor.option.layout.compact', full: 'siteEditor.option.layout.full' },
  metal: {
    brass: 'siteEditor.option.metal.brass',
    bronze: 'siteEditor.option.metal.bronze',
    gold: 'siteEditor.option.metal.gold',
    silver: 'siteEditor.option.metal.silver',
  },
  style: {
    '3d': 'siteEditor.option.style.3d',
    'banner-wall': 'siteEditor.option.style.banner-wall',
    cards: 'siteEditor.option.style.cards',
    list: 'siteEditor.option.style.list',
    rows: 'siteEditor.option.style.rows',
  },
};

type Search = Readonly<Record<string, string | string[] | undefined>>;
const one = (value: string | string[] | undefined) =>
  typeof value === 'string' ? value : undefined;

/** The values the bar's buttons send (draft-edits.ts), never shown. */
const op = { up: 'up', down: 'down', hide: 'hide', show: 'show', remove: 'remove' } as const;

const saids = [
  'changed-since-read',
  'draft-refused',
  'invalid-input',
  'no-release',
  'no-site',
  'not-allowed',
  'nothing',
  'published',
  'release-refused',
  'restored',
  'saved',
  'too-large',
  'unreadable',
] as const;

export async function EditSitePage({
  league,
  search,
  mirror,
}: {
  readonly league: string;
  readonly search: Search;
  readonly mirror: Mirror;
}) {
  if (!shownHere().adminArea('site')) notFound();
  const view = await loadLeaguePage(league, 'admin', 'site');
  const { adminSettings } = await webPorts();
  const context = commandContextOf(view.context);
  const read = await readSiteDraft(context, {}, adminSettings.deps);
  // The area opens for `site.publish` or `content.edit` too; the draft is `site.edit`'s.
  if (!read.ok) notFound();
  // History is `site.publish`'s (S-329): whoever cannot restore is not shown the list.
  const history = await listSiteReleases(context, {}, adminSettings.deps);
  const addressee = view.context.league;
  // The preview size, kept in every address and form of the page (step 2.324).
  const size = previewSizeOf(one(search['size']));
  const sized = size === undefined ? {} : { size };
  const addressOf = (query: Readonly<Record<string, string>>) =>
    editSiteAddress(addressee, { ...query, ...sized });
  const page = pageKeyOf(one(search['page']));
  const said = saids.find((code) => code === one(search['said']));
  const heading = (saying?: string) => (
    <header className="edit-site-head">
      <h1>{t('siteEditor.title')}</h1>
      <p>{t('siteEditor.intro')}</p>
      {said === undefined ? null : (
        <p className="edit-site-said" role="status" data-said={said}>
          {saying ?? t(`siteEditor.said.${said}`)}
        </p>
      )}
    </header>
  );
  if (read.value.kind === 'no-site') {
    return (
      <main className="edit-site">
        {heading()}
        <p>{t('siteEditor.noSite')}</p>
      </main>
    );
  }
  const { pages, sinceRelease, refused, draftVersion, design, startingDesign, unpublished } =
    read.value;
  // A refused design save comes back with what was typed (designSiteAction): its boxes show
  // it, checked again here, while the mirror stays in the saved draft design.
  const searched = Object.fromEntries(
    Object.entries(search).map(([name, value]) => [name, one(value)]),
  );
  const tried = said === 'unreadable' ? designOfFields(design, searched) : undefined;
  const unreadable = tried === undefined ? undefined : firstUnreadable(tried);
  const saying =
    unreadable === undefined
      ? undefined
      : t('siteEditor.said.unreadable', {
          pair: t(`siteEditor.design.pair.${unreadable.pair}`),
          ratio: unreadable.ratio.toFixed(1),
          suggestion: unreadable.suggestion,
        });
  const designOpen = one(search['design']) === 'open';
  const document = draftPage(pages, page);
  const editing = one(search['edit']);
  const addAt = one(search['add']);
  // Every form names the draft's version it was drawn from (T-949): a press on a page
  // someone changed since is refused and the page drawn afresh.
  const hidden = (fields: Readonly<Record<string, string>>) =>
    Object.entries({ league, page, draft: String(draftVersion), ...sized, ...fields }).map(
      ([name, value]) => <input key={name} type="hidden" name={name} value={value} />,
    );
  const addLink = (at: number) => (
    <a
      className="edit-site-add"
      href={`${editSiteAddress(addressee, { page, add: String(at), ...sized })}#side-panel`}
    >
      + {t('siteEditor.add')}
    </a>
  );
  const last = document.sections.length - 1;
  const frame: MirrorFrame = (block, at, drawn) => (
    <>
      {addLink(at)}
      <section
        className="edit-block"
        id={`block-${block.id}`}
        data-block={block.id}
        data-hidden={block.hidden === true ? 'true' : undefined}
        aria-label={t(`siteEditor.block.${block.type}`)}
      >
        <form className="edit-block-bar" action={editSiteAction} data-press="edit">
          {hidden({ block: block.id })}
          <strong>{t(`siteEditor.block.${block.type}`)}</strong>
          {block.hidden === true ? <em>{t('siteEditor.hidden')}</em> : null}
          <a href={`${editSiteAddress(addressee, { page, edit: block.id, ...sized })}#side-panel`}>
            {t('siteEditor.edit')}
          </a>
          <button name="op" value={op.up} disabled={at === 0}>
            {t('siteEditor.up')}
          </button>
          <button name="op" value={op.down} disabled={at === last}>
            {t('siteEditor.down')}
          </button>
          <button name="op" value={block.hidden === true ? op.show : op.hide}>
            {t(block.hidden === true ? 'siteEditor.show' : 'siteEditor.hide')}
          </button>
          <button name="op" value={op.remove}>
            {t('siteEditor.remove')}
          </button>
        </form>
        <div className="edit-block-drawn" inert>
          {drawn ?? <p>{t('siteEditor.notDrawn')}</p>}
        </div>
      </section>
      {at === last ? addLink(at + 1) : null}
    </>
  );
  const editedBlock = document.sections.find((block) => block.id === editing);
  const close = <a href={addressOf({ page })}>{t('siteEditor.close')}</a>;
  let panel: ReactNode = null;
  if (editedBlock !== undefined) {
    const options = editedBlock.options as Readonly<Record<string, unknown>>;
    const fields = optionFields[editedBlock.type];
    panel = (
      <aside className="edit-site-panel" id="side-panel">
        <h2>
          {t('siteEditor.optionsTitle', { block: t(`siteEditor.block.${editedBlock.type}`) })}
        </h2>
        {fields.length === 0 ? (
          <p>{t('siteEditor.noOptions')}</p>
        ) : (
          <form action={editSiteAction} className="edit-site-options" data-press="edit">
            {hidden({ block: editedBlock.id, op: 'options' })}
            {fields.map((field) => {
              const name = `option-${field.option}`;
              const label = t(`siteEditor.option.${field.option}`);
              const value = options[field.option];
              switch (field.kind) {
                case 'on':
                  return (
                    <label key={name} className="edit-site-check">
                      <input
                        type="checkbox"
                        name={name}
                        defaultChecked={field.unset ? value !== false : value === true}
                      />
                      {label}
                    </label>
                  );
                case 'choice':
                  return (
                    <label key={name}>
                      {label}
                      <select name={name} defaultValue={typeof value === 'string' ? value : ''}>
                        <option value="">{t('siteEditor.option.none')}</option>
                        {field.choices.map((choice) => (
                          <option key={choice} value={choice}>
                            {t(choiceWords[field.option][choice] ?? 'siteEditor.option.none')}
                          </option>
                        ))}
                      </select>
                    </label>
                  );
                case 'number':
                  return (
                    <label key={name}>
                      {label}
                      <input
                        type="number"
                        name={name}
                        min={1}
                        max={12}
                        defaultValue={typeof value === 'number' ? String(value) : ''}
                      />
                    </label>
                  );
                case 'paragraph':
                  return (
                    <label key={name}>
                      {label}
                      <textarea
                        name={name}
                        rows={6}
                        maxLength={2000}
                        defaultValue={typeof value === 'string' ? value : ''}
                      />
                    </label>
                  );
                case 'text':
                  return (
                    <label key={name}>
                      {label}
                      <input
                        type="text"
                        name={name}
                        maxLength={field.option === 'line' || field.option === 'text' ? 300 : 80}
                        defaultValue={typeof value === 'string' ? value : ''}
                      />
                    </label>
                  );
              }
            })}
            <button>{t('siteEditor.save')}</button>
          </form>
        )}
        {close}
      </aside>
    );
  } else if (designOpen) {
    const boxes = designFieldsOf(tried ?? design);
    panel = (
      <aside className="edit-site-panel edit-site-design" id="side-panel">
        <h2>{t('siteEditor.design')}</h2>
        <form action={designSiteAction} className="edit-site-starts" data-press="design">
          {hidden({ op: 'start' })}
          <fieldset>
            <legend>{t('siteEditor.design.start')}</legend>
            <p>{t('siteEditor.design.startNote')}</p>
            {startingDesignKeys.map((key) => (
              <button
                key={key}
                name="starting"
                value={key}
                data-starting={key}
                aria-pressed={key === startingDesign}
              >
                <DesignSwatch design={key} />
                {t(`siteEditor.design.start.${key}`)}
              </button>
            ))}
          </fieldset>
        </form>
        <form
          action={designSiteAction}
          className="edit-site-options edit-site-design-form"
          data-press="design"
        >
          {hidden({ op: 'design' })}
          <fieldset>
            <legend>{t('siteEditor.design.base')}</legend>
            {(['light', 'dark'] as const).map((base) => (
              <label key={base} className="edit-site-check">
                <input
                  type="radio"
                  name="base"
                  value={base}
                  defaultChecked={boxes['base'] === base}
                />
                {t(`siteEditor.design.base.${base}`)}
              </label>
            ))}
          </fieldset>
          <fieldset>
            <legend>{t('siteEditor.design.colors')}</legend>
            {designColorKeys.map((key) => (
              <label key={key} className="edit-site-color">
                <input type="color" name={`color-${key}`} defaultValue={boxes[`color-${key}`]} />
                {t(`siteEditor.design.color.${key}`)}
              </label>
            ))}
          </fieldset>
          {(['heading', 'body'] as const).map((which) => (
            <label key={which}>
              {t(
                which === 'heading'
                  ? 'siteEditor.design.fontHeading'
                  : 'siteEditor.design.fontBody',
              )}
              <select name={`font-${which}`} defaultValue={boxes[`font-${which}`]}>
                {designFontKeys.map((font) => (
                  <option key={font} value={font}>
                    {t(`siteEditor.design.font.${font}`)}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <label>
            {t('siteEditor.design.corners')}
            <select name="corners" defaultValue={boxes['corners']}>
              {designCorners.map((corners) => (
                <option key={corners} value={corners}>
                  {t(`siteEditor.design.corners.${corners}`)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t('siteEditor.design.cards')}
            <select name="cards" defaultValue={boxes['cards']}>
              {designCards.map((cards) => (
                <option key={cards} value={cards}>
                  {t(`siteEditor.design.cards.${cards}`)}
                </option>
              ))}
            </select>
          </label>
          <button>{t('siteEditor.design.save')}</button>
        </form>
        {close}
      </aside>
    );
  } else if (addAt !== undefined) {
    panel = (
      <aside className="edit-site-panel" id="side-panel">
        <h2>{t('siteEditor.addTitle')}</h2>
        <form action={editSiteAction} className="edit-site-types" data-press="edit">
          {hidden({ op: 'add', at: addAt })}
          {typesOf(page).map((type) => (
            <button key={type} name="type" value={type}>
              {t(`siteEditor.block.${type}`)}
            </button>
          ))}
        </form>
        {close}
      </aside>
    );
  }
  const historyOpen = one(search['history']) === 'open' && history.ok;
  if (panel === null && historyOpen) {
    const { clockOf } = (await webPorts()).publicSchedule;
    const times = { locale, timeZone: (await clockOf(addressee.id)).timeZone };
    const releases = history.value.releases;
    panel = (
      <aside className="edit-site-panel edit-site-history" id="side-panel">
        <h2>{t('siteEditor.history')}</h2>
        <p>{t('siteEditor.history.note')}</p>
        {releases.length === 0 ? (
          <p>{t('siteEditor.history.empty')}</p>
        ) : (
          <ol className="edit-site-releases">
            {releases.map((release) => (
              <li key={release.number} data-release={release.number}>
                <strong>{t('siteEditor.history.version', { number: release.number })}</strong>
                {release.number === history.value.live ? (
                  <em>{t('siteEditor.history.live')}</em>
                ) : null}
                <span>{momentText(release.publishedAt.getTime(), times, { withYear: true })}</span>
                <span>
                  {release.byYou
                    ? t('siteEditor.history.byYou')
                    : release.byStaff
                      ? t('siteEditor.history.byStaff')
                      : release.publishedBy === null
                        ? t('siteEditor.history.byNobody')
                        : t('siteEditor.history.by', { name: release.publishedBy })}
                </span>
                <form action={restoreSiteAction} data-press="restore">
                  {hidden({ number: String(release.number) })}
                  <button>{t('siteEditor.history.restore')}</button>
                </form>
              </li>
            ))}
          </ol>
        )}
        {close}
      </aside>
    );
  }
  const drawn = await mirror(page, document, frame);
  return (
    <main className="edit-site">
      {heading(saying)}
      <PressesInOrder
        actions={pressActions}
        drawn={crypto.randomUUID()}
        version={draftVersion}
        said={said}
      />
      {refused ? <p className="edit-site-said">{t('siteEditor.refused')}</p> : null}
      <nav className="edit-site-pages" aria-label={t('siteEditor.pages')}>
        {pageKeys.map((key) => (
          <a
            key={key}
            href={addressOf({ page: key })}
            aria-current={key === page ? 'page' : undefined}
          >
            {t(`siteEditor.page.${key}`)}
          </a>
        ))}
        <a
          className="edit-site-design-link"
          href={`${addressOf({ page, design: 'open' })}#side-panel`}
          aria-current={designOpen ? 'true' : undefined}
        >
          {t('siteEditor.design')}
        </a>
        {history.ok ? (
          <a
            className="edit-site-history-link"
            href={`${addressOf({ page, history: 'open' })}#side-panel`}
            aria-current={historyOpen ? 'true' : undefined}
          >
            {t('siteEditor.history')}
          </a>
        ) : null}
      </nav>
      <nav className="edit-site-sizes" aria-label={t('siteEditor.size')}>
        {previewSizes.map((key) => (
          <a
            key={key}
            data-size={key}
            href={editSiteAddress(addressee, { page, size: key })}
            aria-current={key === size ? 'true' : undefined}
          >
            {t(`siteEditor.size.${key}`)}
          </a>
        ))}
      </nav>
      <form action={publishSiteAction} className="edit-site-publish" data-press="publish">
        {hidden({ since: String(sinceRelease) })}
        {unpublished ? (
          <p className="edit-site-unpublished" data-unpublished="">
            {t('siteEditor.unpublished')}
          </p>
        ) : null}
        <p>{t('siteEditor.publishNote')}</p>
        <button>{t('siteEditor.publish')}</button>
      </form>
      <div className="edit-site-body">
        {/* The mirror in the draft design (designToCssText checks every value again). */}
        <style
          dangerouslySetInnerHTML={{ __html: designToCssText(design, '.edit-site-drawn-design') }}
        />
        <div className="edit-site-frame" data-size={size}>
          {/* With a size chosen the mirror is a frame its blocks answer, as a screen that wide
              (step 2.330, T-1029): the shared rules' twins ask the frame, not the window. */}
          <div
            className={`edit-site-page edit-site-drawn-design${size === undefined ? '' : ` ${frameClass}`}`}
            data-page={page}
            data-design-background={design.colors.background}
          >
            {document.sections.length === 0 ? addLink(0) : null}
            {drawn ??
              document.sections.map((block, at) => (
                <Fragment key={block.id}>{frame(block, at, null)}</Fragment>
              ))}
          </div>
        </div>
        {panel}
      </div>
    </main>
  );
}
