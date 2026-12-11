# Classifier remediation planning audit

## Decision

The observed failure is inadequate confidence-gate coverage. All 44 held-out examples fall below 0.70 despite 37 correct predictions. The small, mostly synthetic dataset, lack of irrelevant examples, and nonrepresentative validation split limit confidence in real-news performance. Low confidence alone does not establish undertraining or miscalibration. Training curves and an independent labeled real-news evaluation are needed to distinguish these explanations.

## Training evidence

The exported training arguments, inspected with pickle opcode analysis without executing the serialized object, specify learning rate 2e-5, linear schedule, 7 warmup steps, 3 epochs, batch size 16, weight decay 0.01, label smoothing 0, seed 42, epoch evaluation, and load-best-model using macro F1. The saved model configuration reports dropout 0.1, attention dropout 0.1 and sequence classification dropout 0.2. Metadata reports checkpoint-66, validation macro F1 0.78506, aggregate training loss 1.5220 and 3 epochs. The original training script, trainer state, per-epoch losses, optimizer states and all checkpoints were not found in this checkout. The absolute remote checkpoint path cannot be independently verified against the exported weights. Aggregate loss alone cannot demonstrate underfitting, overfitting, convergence, or whether a different epoch would improve confidence. Increasing epochs is an experiment to evaluate, not a conclusion.

Tokenization is uncased DistilBERT with truncation at 256 in training and runtime. The earlier audit verified stored token IDs, eval mode and six-way softmax. Production assembles title, description and content, while the dataset contains short single texts. The prior 187-article sample had a median 76 words and no token truncation, compared with 15 words median in training.

## Dataset and leakage

| Split | Total | Synthetic | Manual | Reuters |
| --- | ---: | ---: | ---: | ---: |
| Train | 349 | 249 | 96 | 4 |
| Validation | 44 | 28 | 16 | 0 |
| Test | 44 | 35 | 8 | 1 |

The 437 examples are balanced at 71–77 per class. Train, validation and test each have approximately equal class counts because the script uses a random stratified 80/10/10 split with seed 42. Training word counts range 6–32, median 15. Validation ranges 7–29, median 14.5. Test ranges 7–27, median 14. The prior report found 437 unique IDs and exact texts. This audit compared normalized cross-split texts with SequenceMatcher at 0.85 and found zero exact or near pairs. That screen cannot rule out lower-similarity paraphrases, shared event stories, same-source duplication, company/template leakage, or contamination through external pretraining. Event-level and temporal grouping were not applied. Validation contains no Reuters examples and the test contains only one. The 84.09% test accuracy and 0.8410 macro F1 are based on just 44 cases and are unsuitable estimates of live production precision.

The guide explicitly identifies outage versus disruption and trade-policy versus quota or technology-embargo boundaries. The test confusion matrix includes three of eight trade-policy items classified as quota, and its trade-policy recall is 0.50. The six-way schema has no irrelevant class. The corpus aims at semiconductors, EV batteries and aerospace, but industry coverage was not established by reliable per-record annotations. The prior live retrieval included stock reports and general outlooks. They need explicit independent relevance labels before evaluating false acceptance.

## Calibration assessment

A reliability diagram can compare binned predicted top-class confidence with empirical accuracy, including bin counts and uncertainty. Expected calibration error (ECE) is a useful summary but depends on binning and can hide class-specific errors. Multiclass Brier score and negative log-likelihood evaluate the complete probability vector and should be reported alongside accuracy and class-level scores. Confidence-versus-coverage and selective precision-versus-coverage should use real, representative positive and irrelevant articles. A six-class confidence score alone cannot identify relevance reliably.

Temperature scaling is feasible with preserved logits. Fit one positive temperature by minimizing validation negative log-likelihood and compare against the uncalibrated model on a separate, representative evaluation set. It preserves argmax labels and therefore cannot correct wrong labels or detect irrelevant news by itself. The existing 44-example synthetic-heavy validation set is inadequate for a reliable production calibration decision. Do not fit temperature or choose thresholds on the final held-out test. Compare held-out metrics once after freezing the protocol, recognizing that the existing test has already informed this audit and should not serve as the sole final independent evaluation.

## Proposed implementation roadmap for approval

1. Freeze the current model and record reproducible configuration. Retrieve original trainer history and training script if available. Create source-, event-, and time-grouped partitions before augmentation. Reserve an untouched, independently labeled recent real-news test set with natural relevance prevalence and issuer/source diversity.
2. Create labeling rules for relevant, irrelevant and uncertain items and primary event type, including hypothetical, historical and duplicate reports. Have two reviewers independently label a stratified sample, adjudicate disagreements, document inter-rater agreement and provenance, and ensure syndicated articles and stories stay in one split. Include semiconductor, EV-battery and aerospace coverage with explicit industry tags.
3. Evaluate the existing model on a real-news development set. Record reliability diagrams, ECE with specified bins, multiclass Brier score and NLL, per-class precision/recall/F1, confusion matrix, false acceptance on irrelevant items, and confidence/precision/coverage curves with confidence intervals. Report by industry, source and publication period.
4. Compare baseline, validation-fitted temperature scaling, and reproducible fine-tuning candidates on expanded labeled data. Record learning and validation loss by epoch, learning-rate schedule, seeds, checkpoint choice, calibration and class confusion. Include hard negatives and category-boundary cases. A relevance gate or explicit irrelevant class requires a separate design and behavior review.
5. On validation data only, choose a threshold and any relevance rule to satisfy the agreed precision target, then freeze model, calibration and decision rules. Evaluate once on the untouched real-news test. Use source/event-clustered intervals, report sample sizes, and abstain if evidence is insufficient. Run the pipeline in isolation before requesting any production change.

## Proposed measurable acceptance criteria

These are proposed targets requiring user approval, not measured results:

- On an independently labeled real-news test, macro F1 at least 0.80 across six event categories, and per-class recall at least 0.70, with class support and confidence intervals reported.
- At least 0.95 precision for automatically accepted events with a 95% lower confidence bound of at least 0.90. Count irrelevant articles and wrong event categories as failures. A one-sided 95% bound with zero errors needs roughly 29 independent accepted examples to exceed 0.90; meaningful class and industry subgroups require more.
- Automatic coverage at least 20% of relevant articles, reported with its confidence interval, and the rate of accepted irrelevant articles reported separately. If precision and coverage cannot both be met, retain review routing and report the trade-off.
- On representative real-news evaluation, target ECE at most 0.05 with a prespecified binning scheme and no worse multiclass NLL and Brier score than the uncalibrated candidate. Report per-class reliability and bin counts. Low counts prevent a definitive pass.
- Verify each event class and industry on sufficient independently labeled data. Establish exact minimums and annotate until interval widths support the selected targets. Do not claim performance for an underrepresented slice.
- After those gates, repeat controlled historical replay and fresh-news Acceptance G through the unmodified production validation, and separately assess operational event-link correctness and risk-stream behavior.

## Scope

Audit only. No model training, calibration fit, threshold change, production behavior change, or commit. Existing Structure and Intelligence changes remain in the working tree.
