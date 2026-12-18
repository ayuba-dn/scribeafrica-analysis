# Scribe Africa: analysis code

Analysis code for the paper "What Benchmarks Miss: Native-Speaker Evaluation of Usability, Harm and Cost in Translation and Speech Recognition for Hausa, Igbo and Yorùbá". Every number, table and generated figure in the paper comes from these scripts.

The data (ratings, rated texts, learned-metric scores, operational logs) are on Hugging Face: https://huggingface.co/datasets/global-south-nlp/nigerian-mt-asr-native-ratings

## Contents

| Path | Content |
|---|---|
| `src/rater/analysis.js` | Definitions of every flag and statistic: usable-as-is, meaning-error and potential-harm rates, item-bootstrap intervals, rater agreement, quality-control checks, sentence-level chrF++ and strict and lenient WER/CER. |
| `scripts/paper-tables.mjs` | Ratings, agreement, ranking, quality-control and speech tables. |
| `scripts/paper-rq1.mjs` | Tie-calibrated pairwise accuracy of metrics against native ratings. |
| `scripts/paper-numbers-usable.py` | Usable-as-is shares, near-ties, reference comparisons and the per-rater check. |
| `scripts/plot-fig-cost.py` | Figure 2. |
| `scripts/test-*.mjs` | Tests of the statistics on hand-computed and synthetic data. |

## Running

Node 20 or later; Python 3 (matplotlib for Figure 2). Put the dataset's `ratings/` folder under `data/` (the screening scores are already in `data/screening/lineup.json`), then:

```
npm test
bash scripts/paper-numbers.sh data generated
```

The public ratings include only raters who consented to release, so Yorùbá results computed from them differ from the paper's.
