import type { PreviewEvent, PreviewTarget } from "./overviewFixtures";
import { fixturePath, fixtureProjection } from "./fixturePropagation";

type Props = { event: PreviewEvent | undefined; targetId: string | null; onSelect: (id: string) => void };
function PathArrow() {
  return <svg viewBox="0 0 24 16" width="24" height="16" aria-hidden="true" focusable="false">
    <path d="M2 8h18m-6-6 6 6-6 6" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>;
}
export function PropagationPreview({ event, targetId, onSelect }: Props) {
  const projection = fixtureProjection(event);
  const selected = targetId === null
    ? [...(event?.targets ?? [])].sort((a, b) => b.hop - a.hop || b.score - a.score || a.id.localeCompare(b.id))[0]
    : event?.targets.find(node => node.id === targetId);
  const path = event && selected ? fixturePath(event, selected) : undefined;
  const selectedIds = new Set(path?.complete ? selected?.path : []);
  const renderNode = (target: PreviewTarget) => <button type="button" key={target.id}
    className={"redesign-hop-node" + (selectedIds.has(target.id) ? " redesign-path-member" : "")}
    aria-pressed={selected?.id === target.id}
    onClick={() => onSelect(target.id)}>
    <span>{target.name}</span><small>{target.score.toFixed(3)} · H{target.hop}</small>
  </button>;
  return <section className="redesign-preview-panel redesign-data-panel" aria-label="Propagation preview">
    <h2>Propagation preview</h2>
    <p className="redesign-panel-note">Synthetic supply paths · Showing {projection.nodes.length} of {projection.total} fixture companies · H0–H3</p>
    <div className="redesign-hop-grid" aria-label="Companies by hop">
      {([0, 1, 2, 3] as const).map(hop => {
        const nodes = projection.nodes.filter(node => node.hop === hop);
        return <div key={hop}><h3>H{hop} <small>{hop === 0 ? "Direct" : "Potential"}</small></h3>
          {nodes.length ? nodes.map(renderNode) : <p>{event?.targets.some(node => node.hop === hop) ? "No validated path shown" : "No returned targets"}</p>}
        </div>;
      })}
    </div>
    <div className="redesign-path-evidence" aria-label="Selected fixture path" role="region">
      <h3>Selected path {selected ? "· " + selected.name : ""}</h3>
      {!selected ? <p>{targetId ? "Selected target unavailable for this event." : "No fixture targets returned."}</p> :
        !path?.complete ? <><p>Partial fixture evidence · no directed edges rendered.</p><p>{selected.path.join(" → ")}</p></> :
        <>
          <ol className="redesign-path-sequence" aria-label="Directed supply path">
            {path.nodes.map((node, index) => node && <li key={node.id}>
              {index > 0 && <span className="redesign-path-arrow" data-edge-id={path.edges[index - 1]?.id}><PathArrow/><small>SUPPLIES</small></span>}
              <button type="button" onClick={() => onSelect(node.id)} aria-pressed={selected.id === node.id} className="redesign-path-step">
                <small>H{node.hop}</small><span>{node.name}</span>
              </button>
            </li>)}
          </ol>
          <p className="redesign-panel-note">Fixture evidence only · {path.edges.length} directed supply edge(s) · Event score {selected.score.toFixed(3)}. {selected.hop === 0 ? "Direct association; no supply hop." : "Potential downstream exposure."}</p>
        </>}
    </div>
    <p className="redesign-panel-note">Real Network and Inspector drill-down are deferred until live integration; fixture IDs never query live entities.</p>
  </section>;
}
