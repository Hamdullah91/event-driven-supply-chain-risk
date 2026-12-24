import { Link } from "react-router-dom";

/**
 * Opt-in experimental workspace. No Overview data is requested or fabricated
 * here until the prototype and live integration stages are approved.
 */
export function OverviewRedesignPage() {
  return (
    <section className="overview-redesign-preview" aria-labelledby="overview-redesign-heading" data-testid="overview-redesign-preview">
      <header className="redesign-preview-heading">
        <span className="redesign-preview-label">Experimental preview · No live Overview data</span>
        <h1 id="overview-redesign-heading">Overview redesign</h1>
        <p>Precision Light · Research graph workspace</p>
      </header>
      <section className="redesign-preview-panel" aria-label="Preview status">
        <h2>Visual foundation</h2>
        <p>Horizontal navigation and the scoped Precision Light visual system. Overview analytical components will be added in the next implementation stage.</p>
        <Link to="/overview">Return to current Overview</Link>
      </section>
    </section>
  );
}
