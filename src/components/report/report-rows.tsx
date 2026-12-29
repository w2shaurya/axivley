/**
 * Render label and value pairs with optional context. Supply an ID when labels repeat so each row
 * has a stable key.
 */
/** Shares Axivley's definition-list layout for printable movement and symptom summaries. */

export function ReportRows({ rows }: { rows: readonly { id?: string; label: string; value: string; context?: string }[] }) {
  return (
    <dl className="report-rows">
      {rows.map(({ id, label, value, context }) => (
        <div key={id ?? label}>
          <dt>{label}</dt>
          <dd>{value}{context && <small> · {context}</small>}</dd>
        </div>
      ))}
    </dl>
  );
}
