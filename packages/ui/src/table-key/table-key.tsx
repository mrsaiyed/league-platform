// One line under a table that spells out each of its short words (step 2.164, T-792): a
// parent who does not know "GP" or "REB" reads it without tapping anything. Each column
// that has a full name is listed, in the table's own order; the words are the page's.

export type TableKeyColumn = {
  readonly key: string;
  readonly label: string;
  readonly fullName?: string | undefined;
};

/** Nothing is drawn when no column has a full name. */
export function TableKey({ columns }: { readonly columns: readonly TableKeyColumn[] }) {
  const spelled = columns.filter(
    (c): c is TableKeyColumn & { readonly fullName: string } =>
      c.fullName !== undefined && c.fullName !== '' && c.fullName !== c.label,
  );
  if (spelled.length === 0) return null;
  return (
    <p className="ui-table-key" data-table-key="">
      {spelled.map((c) => (
        <span key={c.key} dir="auto">
          <b>{c.label}</b> {c.fullName}
        </span>
      ))}
    </p>
  );
}
