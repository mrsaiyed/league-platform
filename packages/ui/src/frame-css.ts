// A stylesheet made to answer a frame as well as the window (step 2.330, T-1029).
//
// The shared pieces change layout with the window's width (`@media (min-width: …)`). Edit
// site draws the league's pages in a frame 390, 768 or 1280 wide whatever the window, so
// inside that frame the same rules must answer the frame's width instead. For every rule
// set under a width-only `@media`, this keeps the rule for the page with a guard that never
// matches inside a frame (`:where(:not(.ui-frame *))`, which adds nothing to a selector's
// weight, so a page outside a frame cascades exactly as before), and adds its twin under
// `@container ui-frame` with the same condition and the same selectors and declarations,
// which only an element inside a frame can match. The twin stands right after its rule, so
// the order of the cascade is kept too.

/** The class and container name of a frame whose contents answer its width. */
export const frameClass = 'ui-frame';

const guard = `:where(:not(.${frameClass} *))`;
const widthFeature = String.raw`\((?:min|max)-width:\s*[\d.]+(?:rem|px|em)\)`;
const widthOnly = new RegExp(String.raw`^${widthFeature}(?:\s+and\s+${widthFeature})*$`);

/** One part of a block: a rule or at-rule with its body, or anything else as it stands. */
type Part =
  | { readonly kind: 'block'; readonly prelude: string; readonly body: string }
  | { readonly kind: 'text'; readonly text: string };

/** Splits a block's text into its parts, skipping over comments and strings. */
function partsOf(css: string): Part[] {
  const parts: Part[] = [];
  let start = 0;
  let open = -1;
  let depth = 0;
  for (let at = 0; at < css.length; at += 1) {
    const char = css[at];
    if (char === '/' && css[at + 1] === '*') {
      const end = css.indexOf('*/', at + 2);
      at = end < 0 ? css.length : end + 1;
    } else if (char === '"' || char === "'") {
      let end = at + 1;
      while (end < css.length && css[end] !== char) end += css[end] === '\\' ? 2 : 1;
      at = end;
    } else if (char === '{') {
      if (depth === 0) open = at;
      depth += 1;
    } else if (char === '}') {
      depth -= 1;
      if (depth < 0) throw new Error(`frame-css: a "}" with no "{" at ${at}`);
      if (depth === 0) {
        const lead = css.slice(start, open);
        // Comments before a rule stay outside it, so its prelude starts with what it is.
        let prelude = lead.trimStart();
        while (prelude.startsWith('/*')) {
          const end = prelude.indexOf('*/');
          prelude = end < 0 ? '' : prelude.slice(end + 2).trimStart();
        }
        if (lead.length > prelude.length) {
          parts.push({ kind: 'text', text: lead.slice(0, lead.length - prelude.length) });
        }
        parts.push({ kind: 'block', prelude, body: css.slice(open + 1, at) });
        start = at + 1;
      }
    } else if (char === ';' && depth === 0) {
      parts.push({ kind: 'text', text: css.slice(start, at + 1) });
      start = at + 1;
    }
  }
  if (depth !== 0) throw new Error('frame-css: a "{" is never closed');
  if (start < css.length) parts.push({ kind: 'text', text: css.slice(start) });
  return parts;
}

/** Splits a selector list at its top-level commas. */
function selectorsOf(prelude: string): string[] {
  const list: string[] = [];
  let depth = 0;
  let start = 0;
  for (let at = 0; at < prelude.length; at += 1) {
    const char = prelude[at];
    if (char === '(' || char === '[') depth += 1;
    else if (char === ')' || char === ']') depth -= 1;
    else if (char === ',' && depth === 0) {
      list.push(prelude.slice(start, at));
      start = at + 1;
    }
  }
  list.push(prelude.slice(start));
  return list;
}

/** One selector with the guard, put before a pseudo-element, which must stand last. */
function guarded(selector: string): string {
  const trimmed = selector.trim();
  const pseudo = trimmed.search(/::/);
  const at = pseudo < 0 ? trimmed.length : pseudo;
  const lead = selector.slice(0, selector.indexOf(trimmed));
  return `${lead}${trimmed.slice(0, at)}${guard}${trimmed.slice(at)}`;
}

/** The rules of a width rule's body with every selector guarded (nested at-rules too). */
function guardBody(body: string): string {
  return partsOf(body)
    .map((part) => {
      if (part.kind === 'text') return part.text;
      if (part.prelude.startsWith('@')) return `${part.prelude}{${guardBody(part.body)}}`;
      const prelude = part.prelude.trimEnd();
      const space = part.prelude.slice(prelude.length);
      return `${selectorsOf(prelude).map(guarded).join(',')}${space}{${part.body}}`;
    })
    .join('');
}

/** The width condition of a `@media` prelude, or null when it asks anything else. */
function widthCondition(prelude: string): string[] | null {
  const match = /^@media\s+(.+?)\s*$/s.exec(prelude);
  if (match === null) return null;
  const list = selectorsOf(match[1] ?? '').map((one) => one.trim());
  return list.every((one) => widthOnly.test(one)) ? list : null;
}

/** The stylesheet with every width rule answering a frame's width inside a frame. */
export function frameAwareCss(css: string): string {
  return partsOf(css)
    .map((part) => {
      if (part.kind === 'text') return part.text;
      if (!part.prelude.startsWith('@')) return `${part.prelude}{${part.body}}`;
      const condition = widthCondition(part.prelude);
      if (condition === null) {
        // Another at-rule (@supports, a motion or scripting @media): its inside is looked at.
        return /^@(?:media|supports|layer)\b/.test(part.prelude)
          ? `${part.prelude}{${frameAwareCss(part.body)}}`
          : `${part.prelude}{${part.body}}`;
      }
      const query =
        condition.length === 1 ? condition[0] : condition.map((one) => `(${one})`).join(' or ');
      return (
        `${part.prelude}{${guardBody(part.body)}}\n` +
        `@container ${frameClass} ${query ?? ''} {${part.body}}`
      );
    })
    .join('');
}
