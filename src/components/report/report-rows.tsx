export function ReportRows({ rows }: { rows: readonly { label: string; value: string }[] }) {
  return (
    <dl className="report-rows">
      {rows.map(({ label, value }) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
