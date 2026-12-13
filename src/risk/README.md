# Risk Propagation Engine

Frozen implementation reference: [final audit](../../docs/frontend/PHASE_4_FINAL_AUDIT.md).

## Path-level propagation

The engine uses directed SUPPLIES relationships and supports direct H0 event exposure and downstream H1–H3. For downstream paths:

`R(P) = R0 * product(w_i) * lambda ** (h - 1)`

- `R0`: event-derived initial risk (unknown 0, low 0.25, medium 0.50, high 0.75, critical 1.00).
- `w_i`: dependency weight of each supply relationship.
- `h`: downstream company hop distance, 1..3; AFFECTS is not a supply hop.
- `lambda`: configurable distance-decay factor in (0, 1], default 0.70.

The attenuation factors are 1.00, 0.70 and 0.49 for H1, H2 and H3. H0 uses direct exposure without a downstream distance penalty. Structural relationships and risk transmission must not be conflated.

## Strongest path and multi-event aggregation

For a company and Event, keep the strongest valid propagated path; do not add multiple paths from the same event as independent events. Aggregate distinct event contributions as:

`R_company = 1 - product(1 - r_i)`

The bounded union-style formula avoids naive additive saturation. Its independence-style mathematical assumption is not empirical evidence of independent real disruptions. Company transmission factor (dependency product times decay) is distinct from Event propagated risk and current aggregate company risk. Event-derived historical exposure can be reconstructed from graph timestamps. Contributions are not additive financial attributions.

## Calibration and missing weights

The default 0.70 is a provisional baseline, not a learned or historically validated parameter. Day 42 evaluated candidate decay factors; Day 44 and final 4K controlled scenarios tested the expected numerical behavior. No claim of historical predictive accuracy.

When dependency_weight is missing, the repository uses 1.0 and records weight_source = "default". Both SUPPLIES edges in the final research graph lacked stored weights. This auditable fallback is not proof of maximum dependency strength.

## Final evaluation

Four independent controlled scenarios (outage, supplier failure, trade restriction, embargo) tested H1–H3: all 12 mathematical values matched within 1e-12 tolerance. Controlled persistence, strongest paths, multi-event aggregation, exclusions and native WebSocket publication were also verified using a disposable graph.

The actual research graph contained 51 companies and two SUPPLIES edges; 49 company origins had no downstream reach, one reached H1, one reached H2, none reached H3. This limits natural-data coverage; controlled H3 evidence does not establish real-world predictions. See [performance and final evaluation evidence](../../docs/frontend/PHASE_4_FINAL_AUDIT.md).
