// Metric agreement with native ratings (tie-calibrated pairwise accuracy), as described in the paper's appendix.
// - Candidate systems only: a version is dropped if every model that produced it sits in the control slot.
// - Within each item, every pair of candidate versions is a comparison; accuracy is computed per item, then averaged
//   over items, so each item counts once.
// - A metric tie is |difference| <= eps. eps is chosen on one random half of the items (seeded) and applied to the
//   other half, and vice versa (two-fold cross-fitting), so no item is scored with an eps tuned on it.
// - Human order: mean score of the item's raters (units()). Human-human reference: on double-rated items, the second
//   rater's order against the first rater's (a tie only when the scores are equal); a metric's accuracy on those items
//   is the mean of its accuracy against each rater.
// - Intervals: percentile bootstrap over items (eps fixed per half, as in the point estimate).
// Pure functions; used by scripts/paper-tables.mjs and tested in scripts/test-paper-rq1.mjs.

export function seededRng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const hash = (s) => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const pct = (a, p) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.max(0, Math.floor(p * (s.length - 1) + 0.5)))]; };
const sign = (x, eps = 0) => (Math.abs(x) <= eps ? 0 : Math.sign(x));

// controlOf(task, model) -> true if that model is the control for the task.
export function isCandidate(unit, controlOf) { return !unit.is_reference && unit.models.some((m) => !controlOf(unit.task, m)); }

// pairs for one item: [{h, m}] differences for every pair of versions that have both a human score and a metric value
function itemPairs(list) { const p = []; for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) p.push({ h: list[i].h - list[j].h, m: list[i].m - list[j].m }); return p; }
const accItem = (pairs, eps) => mean(pairs.map(({ h, m }) => +(sign(h) === sign(m, eps))));
function bestEps(items) {
  const diffs = [...new Set(items.flatMap((p) => p.map((x) => Math.abs(x.m))))].sort((a, b) => a - b);
  const cands = [0, ...diffs.filter((_, i) => i % Math.max(1, Math.floor(diffs.length / 200)) === 0)];
  let best = { eps: 0, acc: -1 };
  for (const e of cands) { const a = mean(items.map((p) => accItem(p, e))); if (a > best.acc) best = { eps: e, acc: a }; }
  return best.eps;
}

// units: output of analysis.units(); metric: Map key `${item}|${version}` -> value; higherBetter flips WER-like metrics
export function rq1Accuracy(units, metric, { controlOf = () => false, higherBetter = true, reps = 2000, seed = 20261201 } = {}) {
  const byItem = new Map();
  for (const u of units) {
    if (!isCandidate(u, controlOf)) continue;
    const v = metric.get(`${u.item}|${u.version}`); if (v == null || u.score == null) continue;
    (byItem.get(u.item) || byItem.set(u.item, []).get(u.item)).push({ h: u.score, m: higherBetter ? v : -v });
  }
  const items = [...byItem.entries()].map(([id, L]) => ({ id, half: hash(`${seed}|${id}`) % 2, pairs: itemPairs(L) })).filter((x) => x.pairs.length);
  if (items.length < 4) return null;
  const eps = [0, 1].map((h) => bestEps(items.filter((x) => x.half !== h).map((x) => x.pairs))); // eps for half h is tuned on the other half
  const scored = items.map((x) => accItem(x.pairs, eps[x.half]));
  const R = seededRng(seed + 1), bs = [];
  for (let r = 0; r < reps; r++) { let s = 0; for (let i = 0; i < scored.length; i++) s += scored[Math.floor(R() * scored.length)]; bs.push(s / scored.length); }
  return { acc: mean(scored), ci: [pct(bs, 0.025), pct(bs, 0.975)], eps, n_items: items.length, n_pairs: items.reduce((a, x) => a + x.pairs.length, 0), per_item: new Map(items.map((x, i) => [x.id, scored[i]])) };
}

// rows: rating rows (analysis export, countable, not planted); returns per-item human-human accuracy and the two raters
export function humanHuman(rows, { controlOf = () => false } = {}) {
  const byItem = new Map();
  for (const r of rows) { if (r.is_reference || r.is_planted || r.score == null) continue; if (!r.models.some((m) => !controlOf(r.task, m))) continue; (byItem.get(r.item) || byItem.set(r.item, []).get(r.item)).push(r); }
  const out = new Map();
  for (const [id, L] of byItem) {
    const raters = [...new Set(L.map((r) => r.rater))]; if (raters.length < 2) continue;
    const first = (rt) => L.filter((r) => r.rater === rt).reduce((a, r) => (a == null || (r.submitted_at || '') < a ? r.submitted_at || '' : a), null);
    raters.sort((a, b) => (first(a) < first(b) ? -1 : 1));
    const [r1, r2] = raters; const s1 = new Map(), s2 = new Map();
    for (const r of L) { if (r.rater === r1) s1.set(r.version, r.score); if (r.rater === r2) s2.set(r.version, r.score); }
    const vs = [...s1.keys()].filter((v) => s2.has(v)); if (vs.length < 2) continue;
    const pairs = []; for (let i = 0; i < vs.length; i++) for (let j = i + 1; j < vs.length; j++) pairs.push({ h: s1.get(vs[i]) - s1.get(vs[j]), m: s2.get(vs[i]) - s2.get(vs[j]) });
    out.set(id, { acc: accItem(pairs, 0), s1, s2, versions: vs });
  }
  return out;
}

// metric against each of the two raters on double-rated items, with eps from the full-data cross-fit
export function metricVsRaters(hh, metric, eps, { higherBetter = true, seed = 20261201 } = {}) {
  const out = new Map();
  for (const [id, x] of hh) {
    const e = eps[hash(`${seed}|${id}`) % 2];
    const L = x.versions.map((v) => ({ v, m: metric.get(`${id}|${v}`) })).filter((o) => o.m != null).map((o) => ({ ...o, m: higherBetter ? o.m : -o.m }));
    if (L.length < 2) continue;
    const a = (S) => { const p = []; for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) p.push({ h: S.get(L[i].v) - S.get(L[j].v), m: L[i].m - L[j].m }); return accItem(p, e); };
    out.set(id, (a(x.s1) + a(x.s2)) / 2);
  }
  return out;
}

// paired difference of two per-item maps over their common items, bootstrap over items
export function pairedDiff(a, b, { reps = 2000, seed = 20261201 } = {}) {
  const ids = [...a.keys()].filter((k) => b.has(k)); if (ids.length < 4) return null;
  const d = ids.map((k) => a.get(k) - b.get(k)); const R = seededRng(seed + 7), bs = [];
  for (let r = 0; r < reps; r++) { let s = 0; for (let i = 0; i < d.length; i++) s += d[Math.floor(R() * d.length)]; bs.push(s / d.length); }
  return { diff: mean(d), ci: [pct(bs, 0.025), pct(bs, 0.975)], n_items: ids.length, mean_a: mean(ids.map((k) => a.get(k))), mean_b: mean(ids.map((k) => b.get(k))) };
}
