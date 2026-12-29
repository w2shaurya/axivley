/** Renders Axivley's movement report for the browser print dialog. */

import { formatTime } from "@/lib/format/numbers";
import { brand } from "@/lib/brand";
import { movementReport } from "./movement-report-model";
import { printDate, type PrintRequest } from "./print-controls";
import { ReportRows } from "./report-rows";

/**
 * Render the requested snapshot with labeled measurements, rep timing and investigation details.
 * Show front squat evidence only when supplied by the report model.
 */
export function MovementReport({ input, request }: { input: Parameters<typeof movementReport>[0]; request: PrintRequest }) {
  const report = movementReport(input, request);
  const { investigation } = report;
  return (
    <>
      <header>
        <h1>{brand.reportTitleMovement}</h1>
        <p><strong>{report.sourceLabel}</strong></p>
        <p>Generated {printDate(report.generatedAt)}</p>
      </header>
      <section className="report-section">
        <h2>Recording and tracking</h2>
        <ReportRows rows={report.session} />
      </section>
      <section className="report-section">
        <h2>Movement measurements</h2>
        {report.comparisonNotice && <p>{report.comparisonNotice}</p>}
        {report.front && <p>{report.front.guide}</p>}
        {report.metrics.length ? <ReportRows rows={report.metrics.map(({ label, value, status, convention }) => ({
          label, value: `${value}${status === "partial" ? " · Partial" : ""} · ${convention}`,
        }))} /> : <p>No movement measurements are available for this view and tracking.</p>}
        {report.reps.length > 0 && <table>
          <caption className="text-left font-semibold">Repetition timing</caption>
          <thead><tr>
            <th scope="col">Rep</th><th scope="col">Status</th><th scope="col">Start</th>
            <th scope="col">{report.turningPoint}</th><th scope="col">End</th><th scope="col">Duration</th>
          </tr></thead>
          <tbody>{report.reps.map(rep => <tr key={rep.repIndex}>
            <th scope="row">{rep.repIndex}</th>
            <td>{rep.status === "complete" ? "Complete" : "Partial"}</td>
            <td>{rep.start}</td><td>{rep.turn}</td><td>{rep.end}</td><td>{formatTime(rep.durationMs, 2)}</td>
          </tr>)}</tbody>
        </table>}
      </section>
      {report.front && <section className="report-section">
        <h2>Front squat positions and changes</h2>
        <ReportRows rows={report.front.rows} />
        <p>Each comparison describes one frame. Position may change direction elsewhere in the rep.</p>
        {report.front.reps.map(rep => <section key={rep.repIndex}>
          <h3>Rep {rep.repIndex}</h3>
          <ReportRows rows={rep.rows} />
        </section>)}
      </section>}
      <section className="report-section">
        <h2>Movement observations</h2>
        {!report.findings.length && <p>There are no observations for the available measurements.</p>}
        {report.findings.map(finding => <section key={finding.id}>
          <h3>{finding.title}</h3>
          <p>{finding.detail}</p>
          {finding.cue && <p>{finding.cue}</p>}
          <ReportRows rows={finding.readings} />
          {finding.recurrence.length > 0 && <ul>{finding.recurrence.map(text => <li key={text}>{text}</li>)}</ul>}
          {finding.jump && <p>Evidence frame · {finding.jump}</p>}
        </section>)}
      </section>
      <section className="report-section">
        <h2>Guided investigation</h2>
        {investigation.path && <p>{investigation.path}</p>}
        {investigation.answers.length > 0 && <ReportRows rows={investigation.answers} />}
        <h3>{investigation.title}</h3>
        <p>{investigation.reason}</p>
        {investigation.note && <ReportRows rows={[{ label: "Your note", value: investigation.note }]} />}
      </section>
      <section className="report-section">
        <h2>Measurement limits</h2>
        <ul>{report.limitations.map(text => <li key={text}>{text}</li>)}</ul>
      </section>
      {report.captureGuidance.length > 0 && <section className="report-section">
        <h2>For your next recording</h2>
        <ul>{report.captureGuidance.map(text => <li key={text}>{text}</li>)}</ul>
      </section>}
    </>
  );
}
