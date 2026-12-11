# Confidence threshold candidate review

The live two-day News API sample contained 187 unique articles. Production title/description/content formatting and the unchanged trained classifier were used. Per-article inputs and predictions are in outputs/threshold_screen.json.

| Threshold | Accepted | Predicted category counts |
| --- | ---: | --- |
| 0.20 | 104 | 39 quota, 28 technology embargo, 17 trade policy, 10 supply disruption, 6 regulation, 4 facility outage |
| 0.22 | 35 | 19 quota, 5 technology embargo, 5 trade policy, 3 facility outage, 2 supply disruption, 1 regulation |
| 0.25 | 7 | 6 quota, 1 facility outage |
| 0.27 | 1 | 1 quota |
| 0.30 | 0 | None |

All seven articles at 0.25 were reviewed against their available News API descriptions and content. The six quota predictions describe a rare-earth industry outlook, Broadcom earnings, India's GCC workforce, two broad market reports and a New Zealand stock-market report. None establishes an introduced or changed quantitative supply quota. The facility-outage prediction describes a potentially faulty Airbus cockpit switch, with no evidence of a factory or facility outage. This review uses the API excerpt and does not establish facts absent from the full article.

The 0.27 result is the rare-earth industry outlook, scored 0.28697. It describes processing capacity and partnerships rather than a quota change. The 0.30 candidate accepts no article. Lower thresholds admit more articles but already include those same errors. A title-level spot review additionally found product adoption classified as technology embargo and a software package announcement classified as regulation change. The lower-threshold populations have not received a complete independent annotation.

No reviewed threshold supports accurate automatic Event injection on this sample. There is no evidence-based highest practical threshold to select. Production remains at its existing value pending a decision about explicitly accepting the demonstrated false-event risk or adding a review step. Confidence is not a calibrated probability of correctness.

Fresh News API Acceptance G remains BLOCKED. No candidate was injected, and no replay, publication or browser notification result is claimed. Prior historical probes showed that 0.25 would admit the Renesas restart article at 0.26963, but replay of an old production-recovery report as a new outage also requires care with event semantics and timestamp interpretation.

This run added the screening JSON and this review only. Existing verified source changes are preserved. git diff --check passed.
