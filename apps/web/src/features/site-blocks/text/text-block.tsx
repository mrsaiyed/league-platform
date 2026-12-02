// A title and a paragraph the admin writes (step 2.307), in any script: right-to-left text
// stays right-to-left. Drawn as text, never as markup.
import type { BlockOptions } from '@srleagues/contracts';
import { Section } from '@srleagues/ui';

export function TextBlock({ options }: { readonly options: BlockOptions<'text'> }) {
  const body = (
    <p className="site-text-block" dir="auto" data-block="text">
      {options.body}
    </p>
  );
  return options.title === undefined ? (
    <section className="site-text-block-alone">{body}</section>
  ) : (
    <Section title={options.title}>{body}</Section>
  );
}
