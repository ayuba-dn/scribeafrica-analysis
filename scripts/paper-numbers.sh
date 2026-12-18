#!/bin/bash
# Recompute the paper's numbers, tables and Figure 2 from the released data.
# Usage: bash scripts/paper-numbers.sh [data-dir=data] [outdir=generated]
set -eu
cd "$(dirname "$0")/.."
IN=${1:-data}; OUT=${2:-generated}
LINEUP="$IN/screening/lineup.json"
mkdir -p "$OUT"
EXTRA=""; [ -f "$IN/ratings/segments.csv" ] && EXTRA="$EXTRA --segments $IN/ratings/segments.csv"
[ -f "$IN/ratings/metrics.csv" ] && EXTRA="$EXTRA --metrics $IN/ratings/metrics.csv"
node scripts/paper-tables.mjs "$IN/ratings/analysis.csv" "$LINEUP" "$OUT" $EXTRA
python3 scripts/paper-numbers-usable.py "$IN/ratings" "$LINEUP" "$OUT"
if python3 -c "import matplotlib" 2>/dev/null; then python3 scripts/plot-fig-cost.py "$OUT/.."; else echo "matplotlib not found: Figure 2 skipped"; fi
