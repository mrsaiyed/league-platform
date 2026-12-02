// A hand-built page tree for the header's and the schedule's little scripts (step 2.172,
// fix 1): enough of the DOM's `querySelector(All)`, `contains`, attributes and `open` for
// selectors of the form `tag.class[attr]`, joined by commas. No browser, no jsdom.
export class FakeElement {
  readonly children: FakeElement[] = [];
  parent: FakeElement | null = null;
  private readonly attributes = new Map<string, string>();

  constructor(
    readonly tag: string,
    readonly className = '',
    attributes: Readonly<Record<string, string>> = {},
  ) {
    for (const [name, value] of Object.entries(attributes)) this.attributes.set(name, value);
  }

  add(...children: FakeElement[]): this {
    for (const child of children) {
      child.parent = this;
      this.children.push(child);
    }
    return this;
  }

  get open(): boolean {
    return this.attributes.has('open');
  }

  set open(value: boolean) {
    if (value) this.attributes.set('open', '');
    else this.attributes.delete('open');
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  removeAttribute(name: string): void {
    this.attributes.delete(name);
  }

  contains(other: unknown): boolean {
    for (let at = other instanceof FakeElement ? other : null; at !== null; at = at.parent) {
      if (at === this) return true;
    }
    return false;
  }

  matches(selectors: string): boolean {
    return selectors.split(',').some((selector) => {
      const found = /^\s*([a-z]*)((?:\.[a-z-]+)*)((?:\[[a-z-]+\])*)\s*$/.exec(selector);
      if (found === null) throw new Error(`selector not handled: ${selector}`);
      const [, tag = '', classes = '', attrs = ''] = found;
      const own = this.className.split(' ');
      return (
        (tag === '' || tag === this.tag) &&
        classes.split('.').every((c) => c === '' || own.includes(c)) &&
        [...attrs.matchAll(/\[([a-z-]+)\]/g)].every(([, a = '']) => this.attributes.has(a))
      );
    });
  }

  querySelectorAll(selectors: string): FakeElement[] {
    return this.children.flatMap((child) => [
      ...(child.matches(selectors) ? [child] : []),
      ...child.querySelectorAll(selectors),
    ]);
  }

  querySelector(selectors: string): FakeElement | null {
    return this.querySelectorAll(selectors)[0] ?? null;
  }
}

/** The fake tree as the DOM's own types, for the functions under test. */
export const asDom = <T>(element: FakeElement): T => element as unknown as T;
