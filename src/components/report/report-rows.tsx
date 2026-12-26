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
