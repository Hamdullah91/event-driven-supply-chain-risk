import { Component, type ReactNode } from "react";
import "./RouteLoadBoundary.css";

export function RouteLoading() {
  return <div className="route-loading" role="status" aria-live="polite">Loading workspace…</div>;
}

// Keep a failed lazy import confined to its workspace. Navigation and the
// application-level connection stay mounted; no synthetic data fallback.
export class RouteLoadBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (this.state.failed) return <div className="route-loading" role="alert">
      <h2>Workspace unavailable</h2>
      <p>The workspace could not load. Navigate to another workspace or reload the application.</p>
      <button type="button" className="button button-secondary" onClick={() => window.location.reload()}>Reload application</button>
    </div>;
    return this.props.children;
  }
}
