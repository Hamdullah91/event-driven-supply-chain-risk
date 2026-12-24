import { Link } from "react-router-dom";

/**
 * Opt-in experimental workspace. No Overview data is requested or fabricated
 * here until the prototype and live integration stages are approved.
 */
export function OverviewRedesignPage() {
  return (
    <section aria-labelledby="overview-redesign-heading" data-testid="overview-redesign-preview">
      <p>Experimental preview · No live Overview data</p>
      <h1 id="overview-redesign-heading">Overview redesign</h1>
      <p>The isolated workspace is ready for the proposed visual prototype.</p>
      <p>The existing Overview and all other workspaces remain available.</p>
      <Link to="/overview">Return to current Overview</Link>
    </section>
  );
}
