# Phase 3 classifier audit and historical event screening

## Runtime artifact and preprocessing

The audit instantiated the production EventClassifier with the configured model directory, 256-token cap, and 0.70 review threshold. The running service's optional poller was disabled, so this reproduced the production classifier construction without starting ingestion.

- Weights: models/event_classifier/distilbert_supply_chain/model.safetensors. SHA-256 c3510fc72a38f91289226ba87926f2b1bd36fbd75ebd87b476ae947cad696486.
- Tokenizer: tokenizer.json from the same directory. SHA-256 d241a60d5e8f04cc1b2b3e9ef7a4921b27bf526d9f6050ab90f9267a1f9e5c66.
- The export metadata names checkpoint-66 and reports validation macro F1 0.78506. The remote checkpoint was unavailable for a byte-level comparison.
- The six integer labels agree with the dataset mapping. The model is in evaluation mode and uses inference mode for forward passes. Softmax runs across the six class logits. On the three independently sourced historical examples, probabilities summed to one within floating-point precision and the maximum agreed with classify().
- Training tokenization uses DistilBERT uncased with truncation at 256. Retokenizing the 44 held-out records reproduced every stored token sequence. Training feeds one short labeled text. The production news builder joins title, description, and content, which may repeat the headline or introduce additional entities and topics.

## Held-out results

37/44 predictions matched the stored label. Top-class confidence ranged from 0.20959 to 0.44704, with a median of 0.27505. Zero examples passed 0.70. Correct examples included a facility outage at 0.33684, a regulation change at 0.25070, and a quota change at 0.39610. The held-out split contains 35 synthetic, eight manual, and one Reuters-labeled example. The full dataset has 437 records, including 312 synthetic, 120 manual, and five Reuters-derived records. The typical training text is much shorter than a multi-field news article, with a corpus-wide mean of 15.99 words.

The confidence gate already rejects correctly classified in-distribution examples. Broad financial headlines and the shift from short labeled examples to longer news inputs can depress confidence further, but that shift cannot explain the held-out result. The audited tokenizer, mapping, inference mode and softmax showed no implementation mismatch. Validation F1 measures decisions by predicted label and cannot establish confidence-gate coverage.

## Controlled historical replay — BLOCKED

The historical News API query returned 41 normalized articles over a 28-day lookback. All required review at 0.70. I also scored the published title and lead from three independently verified Reuters reports:

| Report | Top label | Confidence |
| --- | --- | ---: |
| [March 2021 Renesas fire and production disruption](https://www.investing.com/news/technology-news/japan-asks-taiwan-manufacturers-to-cooperate-in-chip-production-2460712) | SUPPLY_DISRUPTION | 0.19962 |
| [April 2021 Renesas restart after the factory fire](https://www.investing.com/news/stock-market-news/renesas-says-plans-to-restore-full-production-of-firedamaged-chip-plant-by-endmay-2477789) | FACILITY_OUTAGE | 0.26963 |
| [November 2026 TSMC restrictions on advanced manufacturing orders](https://ca.investing.com/news/stock-market-news/tsmc-tightens-china-ai-chip-curbs-as-new-us-rules-close-manufacturing-loophole-sources-say-4969601) | TECHNOLOGY_EMBARGO | 0.20962 |

None qualified. These read-only classifier probes did not cross into entity resolution, Event injection, risk propagation, WebSocket publication or browser verification. The corresponding downstream checks remain open.

## Data integrity and regression checks

The existing graph fingerprint remained 87e9c9acbeab6f05c92c49dbfb1474ce1558700d6dee917a92b216785712a981 with 97 nodes and 119 relationships. The live poller remained disabled. No Event was written and no runtime setting was changed. The three classifier tests passed. The earlier full regression results remain 418 backend tests, 52 frontend tests, and 33 Phase 2 integrity checks.

## Fresh News API — BLOCKED

The production and company-focused searches returned 187 unique normalized articles. Their top scores were 0.17831 minimum, 0.20193 median, and 0.28697 maximum. Zero passed. The joined news input had a median of 76 words. None exceeded 256 tokens, ruling out truncation as the cause in this sample. Among the highest-scoring matches were an industry outlook, stock-market coverage, earnings coverage, and an aviation safety investigation. These illustrate why keyword matches alone are weak evidence of a realized supply disruption.

Three existing SQLite news archives were screened read-only with the production title/description/content formatting. The 292, 100, and 20 rows respectively had median top scores of 0.20654, 0.20522, and 0.19606, and maxima of 0.28234, 0.28219, and 0.24416. Zero rows cleared the gate. Those counts are per archive and may overlap.

The original Acceptance G remains blocked. No application code, weights, threshold, risk mathematics, graph relationships or acceptance tests changed.
