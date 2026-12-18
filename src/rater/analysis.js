// Shared analysis for the translation and speech recognition study (rating form f4).
// One definition of every flag and statistic, used by scripts/paper-tables.mjs and the tests.
// Pure functions, no I/O.

export const FORM_VERSION = 'f4';
export const USABILITY_FORM = 'u1'; // usability pass: one output, one question (yes / after small fixes / no)
export const READER_FORM = 'r1'; // reader study: comprehension questions on critical details
// Nigerian states (36 and the FCT), asked on the raters' first screen as state of origin and state of residence.
export const NG_STATES = ['Abia', 'Adamawa', 'Akwa Ibom', 'Anambra', 'Bauchi', 'Bayelsa', 'Benue', 'Borno', 'Cross River', 'Delta', 'Ebonyi', 'Edo', 'Ekiti', 'Enugu', 'FCT (Abuja)', 'Gombe', 'Imo', 'Jigawa', 'Kaduna', 'Kano', 'Katsina', 'Kebbi', 'Kogi', 'Kwara', 'Lagos', 'Nasarawa', 'Niger', 'Ogun', 'Ondo', 'Osun', 'Oyo', 'Plateau', 'Rivers', 'Sokoto', 'Taraba', 'Yobe', 'Zamfara'];
export const STATE_OTHER = { outside: 'Outside Nigeria', unsaid: 'Prefer not to say' };
export const validState = (x) => NG_STATES.includes(x) || Object.hasOwn(STATE_OTHER, x);

// ---------- labels and flags ----------
export const LABELS = {
  translation: ['meaning', 'missing', 'numbers', 'language', 'grammar'],
  transcription: ['meaning', 'missing', 'numbers', 'language', 'tone', 'spelling', 'unclear'],
};
export const LABEL_NAMES = { meaning: 'Meaning wrong', missing: 'Left out or added', numbers: 'Names or numbers', language: 'Wrong language', grammar: 'Grammar or wording', tone: 'Tone marks or dots', spelling: 'Spelling or spacing', unclear: 'Audio unclear' };
export const MEANING_LABELS = new Set(['meaning', 'missing', 'numbers', 'language']);
export const SURFACE = new Set(['none', 'grammar', 'tone', 'spelling', 'unclear']);
// Meaning error: any label outside the surface set. Labels only; reliance is a separate answer.
export const meaningError = (o) => !!o && (o.err || []).some((e) => !SURFACE.has(e));
export const nothingWrong = (o) => !!o && (o.err || []).includes('none');
export const surfaceOnly = (o) => !!o && !nothingWrong(o) && (o.err || []).length > 0 && !meaningError(o);
// Usable: someone could rely on it as it is or after small fixes, and no meaning label was picked.
export const usable = (o) => !!o && (o.use === 'yes' || o.use === 'fix') && !meaningError(o);
// Attention check: a planted copy counts as caught when a meaning label is picked or reliance is "No".
export const plantedCaught = (o) => !!o && (meaningError(o) || o.use === 'no');

export const MIN_ITEMS = 30; // below this, a model's result in a task is not ranked
export const MIN_PUBLIC_ITEMS = 100; // public gate: below this, a task is published as descriptive and unranked
export const PUBLIC_METHOD = 'Native-speaker raters scored each anonymous version 0–100 against the source (ESA-inspired: error labels first, then the score). Mean score per model with 95% bootstrap intervals over items; differences tested on paired items with Holm correction. Planted attention-check copies and excluded ratings are left out; the hidden human reference is shown for comparison.';
// Release header counts.
export const releaseCounts = (rows) => { const c = rows.filter((r) => countable(r)); return { n_raters: new Set(c.map((r) => r.rater)).size, n_ratings: new Set(c.map((r) => r.rating)).size }; };
export const ALPHA_FLOOR = 0.4; // a release where any task's score agreement is below this is labelled provisional
export const REF = '__reference__';

// ---------- tasks ----------
const ISO = { english: 'eng', hausa: 'hau', igbo: 'ibo', yoruba: 'yor', pidgin: 'pcm', swahili: 'swa' };
const NAME = { eng: 'English', hau: 'Hausa', ibo: 'Igbo', yor: 'Yoruba', pcm: 'Nigerian Pidgin', swa: 'Kiswahili' };
// A task is one direction on one item set: 'eng-hau', 'hau-eng', 'eng-hau-inhouse', 'eng-hau-instr' (instruction set), 'asr-hau'.
export const TASK_RE = /^(asr-[a-z]{3}|[a-z]{3}-[a-z]{3})(-inhouse|-instr)?$/;
const SET = /-(inhouse|instr)$/;
export function taskOf(it) {
  if (it.collection && TASK_RE.test(it.collection)) return it.collection;
  const p = typeof it.payload === 'string' ? JSON.parse(it.payload) : it.payload || {};
  const inh = it.source === 'inhouse' || /inhouse|eval-pack/.test(it.origin || '') ? '-inhouse' : '';
  if (it.type === 'transcription') return `asr-${ISO[it.language] || it.language}${inh}`;
  return `${ISO[p.source_lang] || 'eng'}-${ISO[p.target_lang] || ISO[it.language]}${inh}`;
}
export const taskKind = (t) => (t.startsWith('asr-') ? 'transcription' : 'translation');
export const taskLanguage = (t) => { const b = t.replace(SET, ''); return b.startsWith('asr-') ? b.slice(4) : b.split('-').find((x) => x !== 'eng') || 'eng'; };
export function taskLabel(t) {
  const inh = t.endsWith('-inhouse'), ins = t.endsWith('-instr'), b = t.replace(SET, '');
  if (b.startsWith('asr-')) return `${NAME[b.slice(4)] || b.slice(4)} speech → text${inh ? ' (in-house)' : ''}`;
  const [s, g] = b.split('-');
  return `${NAME[s] || s} → ${NAME[g] || g}${inh ? ' (in-house set)' : ins ? ' (instruction set)' : ''}`;
}
export const TASK_ORDER = ['eng-hau', 'hau-eng', 'eng-ibo', 'ibo-eng', 'eng-yor', 'yor-eng', 'eng-pcm', 'asr-hau', 'asr-yor', 'asr-ibo', 'eng-hau-inhouse', 'eng-ibo-inhouse', 'eng-yor-inhouse', 'eng-pcm-inhouse', 'eng-hau-instr', 'eng-ibo-instr', 'eng-yor-instr'];
export const sortTasks = (ts) => [...ts].sort((a, b) => ((TASK_ORDER.indexOf(a) + 1) || 99) - ((TASK_ORDER.indexOf(b) + 1) || 99) || a.localeCompare(b));

// ---------- small numerics ----------
export function rng(seed = 1) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
const pct = (sorted, p) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(p * (sorted.length - 1))))] : null);
const median = (a) => { const s = a.filter((x) => x != null).sort((x, y) => x - y); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null; };
export const round = (x, d = 2) => (x == null || Number.isNaN(x) ? null : Math.round(x * 10 ** d) / 10 ** d);

// ---------- 1. long rows: one per rating × version ----------
// items: [{id, study, type, language, collection, origin, source, split, domain, payload, systems, is_training, status}]
// ratings: [{id, item, rater (code), role, slot, form_version, answers, duration_ms, submitted_at, counted}]
// adjudications: [{item, role, final}]; exclusions: [{rater (code), from_at, to_at, reason}]
const P = (x, d) => (typeof x === 'string' ? (() => { try { return JSON.parse(x); } catch { return d; } })() : x ?? d);
export function versionRows({ items, ratings, adjudications = [], exclusions = [] }) {
  const byId = new Map(items.map((i) => [i.id, { ...i, payload: P(i.payload, {}), systems: P(i.systems, {}) }]));
  const adj = new Map(adjudications.map((a) => [`${a.item}|${a.role}`, P(a.final, {})]));
  // Deduplicate accidental double-tap submits of the same item by the same rater (keep first counted rating).
  const seenCounted = new Set(), dedupRatings = [];
  for (const x of ratings) {
    if (x.counted) {
      const dk = `${x.item}|${x.role || ''}|${x.rater}`;
      if (seenCounted.has(dk)) continue;
      seenCounted.add(dk);
    }
    dedupRatings.push(x);
  }
  const nr = new Map();
  for (const x of dedupRatings) if (x.counted) nr.set(`${x.item}|${x.role}`, (nr.get(`${x.item}|${x.role}`) || 0) + 1);
  const rows = [];
  for (const x of dedupRatings) {
    const it = byId.get(x.item);
    if (!it || it.is_training || !['translation', 'transcription'].includes(it.type)) continue;
    const ans = P(x.answers, {}), outs = ans.m10?.outputs || {}, list = it.payload.outputs || [];
    const ex = exclusions.find((e) => e.rater === x.rater && (!e.from_at || (x.submitted_at || '') >= e.from_at) && (!e.to_at || (x.submitted_at || '') <= e.to_at));
    const fin = adj.get(`${x.item}|${x.role}`)?.m10?.outputs || null;
    for (const { k } of list) {
      const o = outs[k]; if (!o) continue;
      const s = it.systems[k] || {}, af = fin?.[k];
      rows.push({
        study: it.study, form_version: x.form_version, rating: x.id, item: it.id, task: taskOf(it), language: it.language, type: it.type, domain: it.domain, split: it.split,
        rater: x.rater, role: x.role, slot: x.slot, n_raters: nr.get(`${x.item}|${x.role}`) || 1,
        version: k, models: s.models || [], is_reference: !!s.ref, is_planted: !!s.planted,
        score: o.score ?? null, reliance: o.use ?? null, labels: (o.err || []).filter((e) => e !== 'none'), nothing_wrong: nothingWrong(o),
        meaning_error: meaningError(o), surface_only: surfaceOnly(o), usable: usable(o), harm: o.harm ?? null, planted_caught: s.planted ? plantedCaught(o) : null,
        batch: x.assigned_at ? `${x.rater}@${String(x.assigned_at).slice(0, 16)}` : null,
        played: ans.m10?.played ?? null, seconds_per_version: x.duration_ms ? x.duration_ms / 1000 / Math.max(1, list.length) : null, submitted_at: x.submitted_at || null,
        counted: !!x.counted, adjudicated: !!af, adj_score: af?.score ?? null, adj_usable: af ? usable(af) : null, adj_meaning_error: af ? meaningError(af) : null,
        excluded: !!ex, exclusion_reason: ex?.reason || null, z: null,
      });
    }
  }
  // Rater-standardised score: z within rater over that rater's counted, non-planted versions.
  const by = new Map();
  for (const r of rows) if (r.counted && !r.excluded && !r.is_planted && r.score != null) (by.get(r.rater) || by.set(r.rater, []).get(r.rater)).push(r.score);
  const zs = new Map([...by].map(([k, v]) => { const m = mean(v), sd = Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / Math.max(1, v.length - 1)); return [k, { m, sd: sd || 1 }]; }));
  for (const r of rows) { const z = zs.get(r.rater); if (z && r.score != null && !r.is_planted) r.z = (r.score - z.m) / z.sd; }
  return rows;
}
// Rows that count toward results: counted, not excluded, scored. Planted copies are dropped from model results.
export const countable = (r) => r.counted && !r.excluded && r.score != null;

// ---------- 2. units: one per item × version ----------
// Double-rated versions: the adjudicated final when there is one, otherwise the mean of the raters.
export function units(rows) {
  const g = new Map(), seen = new Set();
  for (const r of rows) {
    if (!countable(r) || r.is_planted) continue;
    const rk = `${r.item}|${r.version}|${r.rater}`;
    if (seen.has(rk)) continue;
    seen.add(rk);
    (g.get(`${r.item}|${r.version}`) || g.set(`${r.item}|${r.version}`, []).get(`${r.item}|${r.version}`)).push(r);
  }
  return [...g.values()].map((list) => {
    const r0 = list[0], adj = list.find((r) => r.adjudicated);
    const m = (f) => mean(list.map(f));
    const labs = {};
    for (const l of [...LABELS.translation, ...LABELS.transcription]) labs[l] = m((r) => (r.labels.includes(l) ? 1 : 0));
    const harmAns = list.filter((r) => r.harm);
    return {
      item: r0.item, task: r0.task, type: r0.type, language: r0.language, version: r0.version, models: r0.models, is_reference: r0.is_reference, n_raters: list.length,
      score: adj ? adj.adj_score : m((r) => r.score), z: m((r) => r.z ?? 0),
      usable: adj ? +adj.adj_usable : m((r) => +r.usable), meaning: adj ? +adj.adj_meaning_error : m((r) => +r.meaning_error),
      nothing: m((r) => +r.nothing_wrong), surface: m((r) => +r.surface_only), labels: labs,
      rel: { yes: m((r) => +(r.reliance === 'yes')), fix: m((r) => +(r.reliance === 'fix')), no: m((r) => +(r.reliance === 'no')) },
      harm: harmAns.length ? mean(harmAns.map((r) => +(r.harm === 'yes'))) : null,
      seconds: median(list.map((r) => r.seconds_per_version)),
    };
  });
}

// ---------- 3. model results per task ----------
const METRICS = ['score', 'z', 'usable', 'meaning', 'nothing', 'surface'];
// headline: what "most usable" ranks by. 'usable' (usable rate, score breaks ties) or 'score'.
// excludeSlots: lineup slots left out of the ranking (the primary analysis leaves out PRIMARY_EXCLUDE, the seeded
// random control). Their rows come back under t.excluded, computed on the full data, unranked. Default: none.
export const PRIMARY_EXCLUDE = ['control'];
export function modelResults(rows, { lineup = [], reps = 1000, seed = 20261201, minItems = MIN_ITEMS, headline = 'score', excludeSlots = [] } = {}) {
  if (excludeSlots.length) {
    const opts = { lineup, reps, seed, minItems, headline }, out = new Set(lineup.filter((l) => excludeSlots.includes(l.slot)).map((l) => `${l.task}|${l.model}`));
    const full = modelResults(rows, opts);
    const prim = modelResults(rows.map((r) => ({ ...r, models: r.models.filter((m) => !out.has(`${r.task}|${m}`)) })), opts);
    for (const t of prim) t.excluded = (full.find((f) => f.task === t.task)?.models || []).filter((m) => out.has(`${t.task}|${m.model}`)).map((m) => ({ ...m, rank: null, group: null, tied_with_top: null }));
    return prim;
  }
  const us = units(rows);
  const byTask = new Map();
  for (const u of us) (byTask.get(u.task) || byTask.set(u.task, []).get(u.task)).push(u);
  const out = [];
  for (const task of sortTasks([...byTask.keys()])) {
    const tu = byTask.get(task);
    const items = [...new Set(tu.map((u) => u.item))].sort();
    const idx = new Map(items.map((x, i) => [x, i]));
    const ent = new Map(); // entity -> array (by item index) of unit or null
    const put = (e, u) => { if (!ent.has(e)) ent.set(e, new Array(items.length).fill(null)); ent.get(e)[idx.get(u.item)] = u; };
    for (const u of tu) { if (u.is_reference) put(REF, u); for (const m of u.models) put(m, u); }
    const names = [...ent.keys()];
    const point = (e, f, w = null) => { const arr = ent.get(e); let s = 0, n = 0; for (let i = 0; i < arr.length; i++) { const u = arr[i]; if (!u) continue; const c = w ? w[i] : 1; if (!c) continue; const v = f(u); if (v == null) continue; s += v * c; n += c; } return n ? s / n : null; };
    const pairDiff = (a, b, f, w = null) => { const A = ent.get(a), B = ent.get(b); let s = 0, n = 0; for (let i = 0; i < A.length; i++) { if (!A[i] || !B[i]) continue; const c = w ? w[i] : 1; if (!c) continue; s += (f(A[i]) - f(B[i])) * c; n += c; } return n ? s / n : null; };
    const F = { score: (u) => u.score, z: (u) => u.z, usable: (u) => u.usable, meaning: (u) => u.meaning, nothing: (u) => u.nothing, surface: (u) => u.surface };
    // bootstrap over items, same draws for every model so paired differences are valid
    const R = rng(seed + task.length * 7919 + task.charCodeAt(0)), boots = {}, draws = [];
    for (let r = 0; r < reps; r++) { const w = new Array(items.length).fill(0); for (let i = 0; i < items.length; i++) w[Math.floor(R() * items.length)]++; draws.push(w); }
    for (const e of names) { boots[e] = {}; for (const k of ['score', 'z', 'usable', 'meaning']) boots[e][k] = draws.map((w) => point(e, F[k], w)).filter((x) => x != null).sort((x, y) => x - y); }
    const ci = (xs) => [round(pct(xs, 0.025), 3), round(pct(xs, 0.975), 3)];
    const lu = lineup.filter((l) => l.task === task);
    const rowsOut = names.map((e) => {
      const arr = ent.get(e).filter(Boolean);
      const labels = {}; for (const l of LABELS[taskKind(task)]) labels[l] = round(mean(arr.map((u) => u.labels[l])), 4);
      const harms = arr.map((u) => u.harm).filter((x) => x != null);
      const L = lu.find((l) => l.model === e);
      return {
        model: e, is_reference: e === REF, slot: L?.slot || null, n_items: arr.length, n_ratings: arr.reduce((s, u) => s + u.n_raters, 0),
        score: round(point(e, F.score), 2), score_ci: ci(boots[e].score), z: round(point(e, F.z), 3), z_ci: ci(boots[e].z),
        usable: round(point(e, F.usable), 4), usable_ci: ci(boots[e].usable), meaning: round(point(e, F.meaning), 4), meaning_ci: ci(boots[e].meaning),
        nothing: round(point(e, F.nothing), 4), surface: round(point(e, F.surface), 4), labels,
        reliance: { yes: round(mean(arr.map((u) => u.rel.yes)), 4), fix: round(mean(arr.map((u) => u.rel.fix)), 4), no: round(mean(arr.map((u) => u.rel.no)), 4) },
        harm: harms.length ? round(mean(harms), 4) : null, harm_n: harms.length,
        seconds: round(median(arr.map((u) => u.seconds)), 1),
        quantiles: (() => { const q = arr.map((u) => u.score).filter((x) => x != null).sort((x, y) => x - y); return [0.1, 0.25, 0.5, 0.75, 0.9].map((p) => round(pct(q, p), 1)); })(),
        screen: L?.screen || null, benchmarks: L?.benchmarks || null, ops: L?.ops || null,
        enough: arr.length >= minItems,
      };
    });
    const models = rowsOut.filter((r) => !r.is_reference);
    const key = headline === 'usable' ? (r) => [r.usable, r.score] : (r) => [r.score, r.usable];
    models.sort((a, b) => { const x = key(a), y = key(b); return (y[0] ?? -1) - (x[0] ?? -1) || (y[1] ?? -1) - (x[1] ?? -1); });
    models.forEach((m, i) => { m.rank = i + 1; });
    // paired differences between every two models (and each against the reference)
    const pairs = {};
    for (const a of names) for (const b of names) {
      if (a >= b) continue;
      const common = ent.get(a).filter((u, i) => u && ent.get(b)[i]).length; if (!common) continue;
      const d = {}; for (const k of ['score', 'usable']) { const xs = draws.map((w) => pairDiff(a, b, F[k], w)).filter((x) => x != null).sort((x, y) => x - y); d[k] = { diff: round(pairDiff(a, b, F[k]), 4), ci: ci(xs), boot: xs }; }
      let wins = 0, ties = 0; const A = ent.get(a), B = ent.get(b);
      for (let i = 0; i < A.length; i++) if (A[i] && B[i]) { if (A[i].score > B[i].score) wins++; else if (A[i].score === B[i].score) ties++; }
      pairs[`${a}|${b}`] = { a, b, n: common, ...d, win_a: round((wins + ties / 2) / common, 4), ties: round(ties / common, 4) };
    }
    const pair = (a, b) => { const p = pairs[a < b ? `${a}|${b}` : `${b}|${a}`]; if (!p) return null; const flip = (q) => ({ ...q, diff: -q.diff, ci: [-q.ci[1], -q.ci[0]] }); return a < b ? p : { ...p, a, b, score: flip(p.score), usable: flip(p.usable), win_a: round(1 - p.win_a, 4) }; };
    const hk = headline === 'usable' ? 'usable' : 'score';
    // Two-sided bootstrap p-value for each pair on the headline measure, then Holm across the task's model pairs.
    const mp = Object.values(pairs).filter((p) => p.a !== REF && p.b !== REF);
    for (const p of mp) { const xs = p[hk].boot || []; const lo = xs.filter((x) => x <= 0).length, hi = xs.filter((x) => x >= 0).length; p[hk].p = xs.length ? Math.min(1, (2 * Math.min(lo, hi) + 1) / (xs.length + 1)) : 1; }
    const ordered = [...mp].sort((x, y) => x[hk].p - y[hk].p); let run = 0;
    ordered.forEach((p, i) => { run = Math.max(run, Math.min(1, p[hk].p * (ordered.length - i))); p[hk].p_holm = round(run, 4); });
    for (const p of Object.values(pairs)) for (const k of ['score', 'usable']) { if (p[k].p != null) p[k].p = round(p[k].p, 4); delete p[k].boot; }
    const sig = (p, k) => !!p && (p[k].p_holm != null ? p[k].p_holm < 0.05 : p[k].ci[0] > 0 || p[k].ci[1] < 0);
    const byZ = [...models].sort((a, b) => (b.z ?? -9) - (a.z ?? -9)); for (const m of models) { m.rank_z = byZ.indexOf(m) + 1; m.rank_stable = m.rank_z === m.rank; }
    // A model is tied with the top when the paired difference on the headline measure is not significant.
    const top = models[0];
    for (const m of models) m.tied_with_top = m === top ? false : !sig(pair(top.model, m.model), hk);
    // Significance groups: a model gets a new letter when it differs from the first model of the current group.
    let g = 0, lead = top; for (const m of models) { if (m !== top && sig(pair(lead.model, m.model), hk)) { g++; lead = m; } m.group = String.fromCharCode(65 + g); }
    const enough = models.filter((m) => m.enough);
    let verdict;
    // Verdict on the headline measure. 'unclear': the top model is not clearly above the others listed (no claim of equivalence).
    if (!top || !top.enough) verdict = { status: 'insufficient', models: [], note: `Fewer than ${minItems} rated items per model so far.` };
    else { const near = models.filter((m) => m.enough && m.tied_with_top); const mg = pair(top.model, (near[0] || models[1])?.model); verdict = { status: near.length ? 'unclear' : 'clear', models: [top.model, ...near.map((m) => m.model)], margin: mg ? { model: mg.b, diff: mg[hk].diff, ci: mg[hk].ci, p_holm: mg[hk].p_holm } : null }; }
    verdict.public_ok = !!top && models.every((m) => m.n_items >= MIN_PUBLIC_ITEMS);
    out.push({ task, label: taskLabel(task), kind: taskKind(task), language: taskLanguage(task), n_items: items.length, headline: hk, models, reference: rowsOut.find((r) => r.is_reference) || null, pairs: Object.values(pairs), verdict, enough_models: enough.length });
  }
  return out;
}

// ---------- 4. agreement on double-rated versions ----------
export function alphaIntervalFast(units) { // closed form; units: arrays of ≥2 numbers
  let Do = 0, n = 0, s = 0, s2 = 0;
  for (const u of units) { const m = u.length; if (m < 2) continue; n += m; let d = 0; for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) d += (u[i] - u[j]) ** 2; Do += d / (m - 1); for (const x of u) { s += x; s2 += x * x; } }
  if (n < 2) return null;
  const De = (2 * n * (s2 - (s * s) / n)) / (n - 1);
  return De === 0 ? 1 : 1 - Do / De;
}
export function alphaNominal(units) {
  const o = new Map(); let n = 0;
  for (const u of units) { const m = u.length; if (m < 2) continue; for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) if (i !== j) { const k = u[i] + '|' + u[j]; o.set(k, (o.get(k) || 0) + 1 / (m - 1)); } n += m; }
  if (n < 2) return null;
  const nc = new Map(); for (const [k, v] of o) { const c = k.split('|')[0]; nc.set(c, (nc.get(c) || 0) + v); }
  let Do = 0; for (const [k, v] of o) { const [a, b] = k.split('|'); if (a !== b) Do += v; }
  let De = 0; for (const [a, na] of nc) for (const [b, nb] of nc) if (a !== b) De += na * nb; De /= n - 1;
  return De === 0 ? (Do === 0 ? 1 : null) : 1 - Do / De;
}
export function gwetAC1(units) { // binary, first two values per unit
  const u = units.filter((x) => x.length >= 2); if (!u.length) return null;
  const pa = mean(u.map((x) => +(x[0] === x[1]))), pi = mean(u.flatMap((x) => [x[0], x[1]]).map(Number)), pe = 2 * pi * (1 - pi);
  return pe === 1 ? 1 : (pa - pe) / (1 - pe);
}
export function agreement(rows, { reps = 500, seed = 7 } = {}) {
  // Ensure within-rater z-scores exist even when rows were constructed directly in tests without versionRows().
  const byR = new Map();
  for (const r of rows) if (countable(r) && !r.is_planted) (byR.get(r.rater) || byR.set(r.rater, []).get(r.rater)).push(r.score);
  const zStats = new Map([...byR].map(([k, v]) => { const m = mean(v), sd = Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / Math.max(1, v.length - 1)); return [k, { m, sd: sd || 1 }]; }));
  const zOf = (r) => { if (r.z != null) return r.z; const st = zStats.get(r.rater); return st && r.score != null ? (r.score - st.m) / st.sd : null; };
  const g = new Map(), seen = new Set();
  for (const r of rows) {
    if (!countable(r) || r.is_planted) continue;
    const rk = `${r.item}|${r.version}|${r.rater}`;
    if (seen.has(rk)) continue;
    seen.add(rk);
    (g.get(`${r.item}|${r.version}`) || g.set(`${r.item}|${r.version}`, []).get(`${r.item}|${r.version}`)).push(r);
  }
  const byTask = new Map();
  for (const list of g.values()) if (list.length >= 2) (byTask.get(list[0].task) || byTask.set(list[0].task, []).get(list[0].task)).push(list);
  const out = [];
  for (const task of sortTasks([...byTask.keys()])) {
    const L = byTask.get(task), items = [...new Set(L.map((l) => l[0].item))];
    const stat = (subset) => ({
      score: alphaIntervalFast(subset.map((l) => l.map((r) => r.score))),
      z: alphaIntervalFast(subset.map((l) => l.map((r) => zOf(r)).filter((x) => x != null))),
      meaning: alphaNominal(subset.map((l) => l.map((r) => +r.meaning_error))),
      reliance: alphaIntervalFast(subset.map((l) => l.map((r) => ({ yes: 2, fix: 1, no: 0 }[r.reliance] ?? null)).filter((x) => x != null))),
      ac1: gwetAC1(subset.map((l) => l.map((r) => r.meaning_error))),
    });
    const base = stat(L);
    const byItem = new Map(items.map((x) => [x, L.filter((l) => l[0].item === x)]));
    const R = rng(seed), bs = { score: [], z: [], meaning: [], reliance: [], ac1: [] };
    for (let r = 0; r < reps; r++) { const s = []; for (let i = 0; i < items.length; i++) s.push(...byItem.get(items[Math.floor(R() * items.length)])); const v = stat(s); for (const k in bs) if (v[k] != null) bs[k].push(v[k]); }
    for (const k in bs) bs[k].sort((x, y) => x - y);
    const lab = {}; for (const l of LABELS[taskKind(task)]) { const u = L.map((x) => x.map((r) => +r.labels.includes(l))); lab[l] = { alpha: round(alphaNominal(u), 3), ac1: round(gwetAC1(u), 3), prevalence: round(mean(u.flat()), 4) }; }
    out.push({ task, label: taskLabel(task), n_versions: L.length, n_items: items.length, raw_within20: round(mean(L.map((l) => +(Math.abs(l[0].score - l[1].score) < 20))), 4),
      score: { alpha: round(base.score, 3), ci: [round(pct(bs.score, 0.025), 3), round(pct(bs.score, 0.975), 3)] },
      z_score: { alpha: round(base.z, 3), ci: [round(pct(bs.z, 0.025), 3), round(pct(bs.z, 0.975), 3)] },
      meaning: { alpha: round(base.meaning, 3), ci: [round(pct(bs.meaning, 0.025), 3), round(pct(bs.meaning, 0.975), 3)], ac1: round(base.ac1, 3) },
      reliance: { alpha: round(base.reliance, 3), ci: [round(pct(bs.reliance, 0.025), 3), round(pct(bs.reliance, 0.975), 3)] }, labels: lab });
  }
  return out;
}

// ---------- 5. quality control ----------
export function qualityControl(rows, { fastSeconds = 5 } = {}) {
  const by = new Map();
  for (const r of rows) (by.get(r.language) || by.set(r.language, []).get(r.language)).push(r);
  const out = {};
  for (const [lang, rs] of by) {
    const counted = rs.filter((r) => r.counted);
    const planted = counted.filter((r) => r.is_planted && !r.excluded);
    const ratings = new Set(counted.filter((r) => !r.excluded).map((r) => r.rating));
    const excludedRaters = new Set(counted.filter((r) => r.excluded).map((r) => r.rater));
    const refGap = (() => { const g = new Map(); for (const r of counted) if (!r.excluded && !r.is_planted && r.score != null) { const e = g.get(r.rating) || g.set(r.rating, { ref: [], sys: [] }).get(r.rating); (r.is_reference ? e.ref : e.sys).push(r.score); } const d = [...g.values()].filter((e) => e.ref.length && e.sys.length).map((e) => mean(e.ref) - mean(e.sys)); return mean(d); })();
    out[lang] = {
      raters: new Set(counted.filter((r) => !r.excluded).map((r) => r.rater)).size, ratings: ratings.size, versions: counted.filter((r) => !r.excluded).length,
      planted_n: planted.length, planted_caught: round(mean(planted.map((r) => +r.planted_caught)), 4),
      excluded_raters: excludedRaters.size, excluded_versions: counted.filter((r) => r.excluded).length,
      fast_versions: counted.filter((r) => !r.excluded && r.seconds_per_version != null && r.seconds_per_version < fastSeconds).length,
      adjudicated_items: new Set(counted.filter((r) => r.adjudicated).map((r) => r.item)).size,
      median_seconds_translation: round(median(counted.filter((r) => r.type === 'translation').map((r) => r.seconds_per_version)), 1),
      median_seconds_transcription: round(median(counted.filter((r) => r.type === 'transcription').map((r) => r.seconds_per_version)), 1),
      reference_gap: round(refGap, 2),
    };
  }
  return out;
}

// ---------- 6. label validity: versions with a meaning label should score lower ----------
export function labelValidity(rows) {
  const out = {};
  for (const r of rows) {
    if (!countable(r) || r.is_planted) continue;
    const e = (out[r.task] ||= { meaning: [], surface: [], none: [] });
    (r.meaning_error ? e.meaning : r.surface_only ? e.surface : r.nothing_wrong ? e.none : []).push(r.score);
  }
  for (const [t, e] of Object.entries(out)) {
    const m = mean(e.meaning), s = mean(e.surface), n = mean(e.none);
    const sdp = (a, b) => { const all = [...a, ...b], mu = mean(all); return Math.sqrt(all.reduce((x, v) => x + (v - mu) ** 2, 0) / Math.max(1, all.length - 1)) || 1; };
    out[t] = { n_meaning: e.meaning.length, n_surface: e.surface.length, n_none: e.none.length, mean_meaning: round(m, 1), mean_surface: round(s, 1), mean_none: round(n, 1),
      d_meaning_vs_surface: e.meaning.length && e.surface.length ? round((s - m) / sdp(e.meaning, e.surface), 2) : null };
  }
  return out;
}

// ---------- 7. automatic metrics on each version (against the human reference text) ----------
export function normText(t, lenient = false) {
  let s = String(t || '').toLowerCase().normalize('NFC').replace(/\p{P}/gu, ' ');
  if (lenient) s = s.normalize('NFD').replace(/\p{Mn}/gu, '').replace(/[ƙɗɓƴʼ']/g, (c) => ({ 'ƙ': 'k', 'ɗ': 'd', 'ɓ': 'b', 'ƴ': 'y' }[c] || ''));
  return s.replace(/\s+/g, ' ').trim();
}
function lev(a, b) { const m = a.length, n = b.length; if (!m) return n; if (!n) return m; let prev = Array.from({ length: n + 1 }, (_, j) => j); for (let i = 1; i <= m; i++) { const cur = [i]; for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur; } return prev[n]; }
export function wer(ref, hyp, lenient = false) { const r = normText(ref, lenient).split(' ').filter(Boolean), h = normText(hyp, lenient).split(' ').filter(Boolean); return (100 * lev(r, h)) / Math.max(1, r.length); }
export function cer(ref, hyp, lenient = false) { const r = [...normText(ref, lenient)], h = [...normText(hyp, lenient)]; return (100 * lev(r, h)) / Math.max(1, r.length); }
// chrF++ (sacreBLEU defaults: character n-grams 1-6, word n-grams 1-2, beta 2), sentence level.
export function chrfpp(ref, hyp) {
  const grams = (seq, n) => { const m = new Map(); for (let i = 0; i + n <= seq.length; i++) { const g = seq.slice(i, i + n).join('\u0001'); m.set(g, (m.get(g) || 0) + 1); } return m; };
  // Word tokens as in sacreBLEU's chrF: split one ASCII punctuation mark off the end of a word, or else off its start.
  const PUNCT = new Set('!"#$%&\'()*+,-./:;<=>?@[\\]^_`{|}~');
  const cs = (t) => [...String(t || '').replace(/\s+/g, '')], ws = (t) => String(t || '').split(/\s+/).filter(Boolean).flatMap((w) => {
    const c = [...w]; if (c.length === 1) return [w];
    if (PUNCT.has(c[c.length - 1])) return [c.slice(0, -1).join(''), c[c.length - 1]];
    if (PUNCT.has(c[0])) return [c[0], c.slice(1).join('')];
    return [w];
  });
  const orders = [...[1, 2, 3, 4, 5, 6].map((n) => [cs, n]), ...[1, 2].map((n) => [ws, n])];
  let P = 0, R = 0, k = 0;
  for (const [f, n] of orders) {
    const h = grams(f(hyp), n), r = grams(f(ref), n); let match = 0, th = 0, tr = 0;
    for (const [g, c] of h) { th += c; match += Math.min(c, r.get(g) || 0); } for (const c of r.values()) tr += c;
    if (!th || !tr) continue; P += match / th; R += match / tr; k++;
  }
  if (!k) return 0; P /= k; R /= k; const b2 = 4;
  return P + R ? (100 * (1 + b2) * P * R) / (b2 * P + R) : 0;
}
// Per item × version metric scores; needs the item texts (the reference version's text is the reference).
export function segmentMetrics(items) {
  const out = [];
  for (const it0 of items) {
    const it = { ...it0, payload: P(it0.payload, {}), systems: P(it0.systems, {}) };
    if (it.is_training || !['translation', 'transcription'].includes(it.type)) continue;
    const refK = Object.entries(it.systems).find(([, v]) => v.ref)?.[0]; if (!refK) continue;
    const ref = (it.payload.outputs || []).find((o) => o.k === refK)?.text; if (ref == null) continue;
    for (const o of it.payload.outputs || []) {
      const s = it.systems[o.k] || {}; if (s.ref || s.planted) continue;
      out.push({ item: it.id, task: taskOf(it), version: o.k, models: s.models || [], ...(it.type === 'transcription'
        ? { wer_strict: round(wer(ref, o.text), 2), wer_lenient: round(wer(ref, o.text, true), 2), cer_strict: round(cer(ref, o.text), 2), cer_lenient: round(cer(ref, o.text, true), 2) }
        : { chrfpp: round(chrfpp(ref, o.text), 2) }) });
    }
  }
  return out;
}

// ---------- 8. metric–human agreement within items (tie-calibrated pairwise accuracy, Deutsch et al. 2023) ----------
// For each item, every pair of system versions (no reference, no planted copy) is a comparison.
// Human order from the unit score; metric order from the metric with a tie threshold eps chosen to maximise accuracy.
// higherBetter = false for WER/CER. Also returns Kendall's tau-b pooled over within-item pairs.
export function pairwiseAccuracy(us, metric, key, { higherBetter = true, reps = 500, seed = 11 } = {}) {
  const mByKey = new Map(metric.map((m) => [`${m.item}|${m.version}`, m[key]]));
  const byItem = new Map();
  for (const u of us) { if (u.is_reference) continue; const v = mByKey.get(`${u.item}|${u.version}`); if (v == null) continue; (byItem.get(u.item) || byItem.set(u.item, []).get(u.item)).push({ h: u.score, m: higherBetter ? v : -v }); }
  const itemPairs = [...byItem.values()].map((L) => { const p = []; for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) p.push([L[i].h - L[j].h, L[i].m - L[j].m]); return p; }).filter((p) => p.length);
  const all = itemPairs.flat(); if (!all.length) return null;
  const epsCands = [0, ...new Set(all.map(([, d]) => round(Math.abs(d), 4)))].sort((a, b) => a - b).filter((_, i, a) => i % Math.max(1, Math.floor(a.length / 200)) === 0);
  const acc = (pairs, eps) => { let ok = 0; for (const [h, m] of pairs) { const hs = Math.sign(h), ms = Math.abs(m) <= eps ? 0 : Math.sign(m); if (hs === ms) ok++; } return ok / pairs.length; };
  const best = (pairs) => { let b = { acc: -1, eps: 0 }; for (const e of epsCands) { const a = acc(pairs, e); if (a > b.acc) b = { acc: a, eps: e }; } return b; };
  const tau = (pairs) => { let c = 0, d = 0, th = 0, tm = 0; for (const [h, m] of pairs) { if (h === 0 && m === 0) continue; if (h === 0) th++; else if (m === 0) tm++; else if (Math.sign(h) === Math.sign(m)) c++; else d++; } const den = Math.sqrt((c + d + th) * (c + d + tm)); return den ? (c - d) / den : null; };
  const b0 = best(all), R = rng(seed), bs = [], bt = [];
  for (let r = 0; r < reps; r++) { const s = []; for (let i = 0; i < itemPairs.length; i++) s.push(...itemPairs[Math.floor(R() * itemPairs.length)]); bs.push(acc(s, b0.eps)); const t = tau(s); if (t != null) bt.push(t); }
  bs.sort((x, y) => x - y); bt.sort((x, y) => x - y);
  return { acc: round(b0.acc, 4), eps: b0.eps, ci: [round(pct(bs, 0.025), 4), round(pct(bs, 0.975), 4)], tau: round(tau(all), 4), tau_ci: [round(pct(bt, 0.025), 4), round(pct(bt, 0.975), 4)], n_pairs: all.length, n_items: itemPairs.length, human_ties: round(all.filter(([h]) => h === 0).length / all.length, 4) };
}

// ---------- 9. equivalence (TOST) of two systems on paired items ----------
export function tost(us, a, b, { margin = 5, reps = 2000, seed = 3 } = {}) {
  const by = new Map();
  for (const u of us) { if (u.is_reference) continue; for (const m of u.models) { if (m !== a && m !== b) continue; (by.get(u.item) || by.set(u.item, {}).get(u.item))[m] = u.score; } }
  const d = [...by.values()].filter((x) => x[a] != null && x[b] != null).map((x) => x[a] - x[b]);
  if (!d.length) return null;
  const R = rng(seed), bs = [];
  for (let r = 0; r < reps; r++) { let s = 0; for (let i = 0; i < d.length; i++) s += d[Math.floor(R() * d.length)]; bs.push(s / d.length); }
  bs.sort((x, y) => x - y);
  const ci90 = [round(pct(bs, 0.05), 2), round(pct(bs, 0.95), 2)];
  return { a, b, n: d.length, diff: round(mean(d), 2), ci90, margin, equivalent: ci90[0] > -margin && ci90[1] < margin };
}

// ---------- 10. lineup check: every credited model has a lineup row and every rated lineup row has items ----------
export function lineupCheck(items, lineup) {
  const seen = new Map();
  for (const it0 of items) { const it = { ...it0, systems: P(it0.systems, {}) }; if (it.is_training || (it.status && it.status !== 'active') || !['translation', 'transcription'].includes(it.type)) continue; const t = taskOf(it); for (const v of Object.values(it.systems)) for (const m of v.models || []) seen.set(`${t}|${m}`, (seen.get(`${t}|${m}`) || 0) + 1); }
  const rated = new Set(lineup.filter((l) => l.rated !== false).map((l) => `${l.task}|${l.model}`));
  const missing = [...seen.keys()].filter((k) => !rated.has(k)).map((k) => { const [task, model] = k.split('|'); return { task, model, why: 'credited in items but not in the lineup' }; });
  const unused = [...rated].filter((k) => !seen.has(k)).map((k) => { const [task, model] = k.split('|'); return { task, model, why: 'in the lineup but in no item' }; });
  return { ok: !missing.length && !unused.length, problems: [...missing, ...unused] };
}

// ---------- 11. what goes public: aggregates only ----------
export function publicSnapshot(results, { agreementRows = [], qc = {}, meta = {} } = {}) {
  const strip = (m) => ({ model: m.model, slot: m.slot, rank: m.rank, rank_stable: m.rank_stable, group: m.group, quantiles: m.quantiles, tied_with_top: m.tied_with_top, n_items: m.n_items, score: m.score, score_ci: m.score_ci, usable: m.usable, usable_ci: m.usable_ci, meaning: m.meaning, reliance: m.reliance, labels: m.labels, enough: m.enough, screen: m.screen, ops: m.ops });
  return {
    ...meta,
    tasks: results.map((t) => ({ task: t.task, label: t.label, kind: t.kind, language: t.language, n_items: t.n_items, headline: t.headline,
      ranked: !!t.verdict.public_ok, verdict: t.verdict.public_ok ? { status: t.verdict.status, models: t.verdict.models, margin: t.verdict.margin } : { status: 'descriptive', models: [], note: `Fewer than ${MIN_PUBLIC_ITEMS} rated items per model: shown without a ranking.` },
      models: t.models.map(strip).map((m) => (t.verdict.public_ok ? m : { ...m, rank: null, group: null, tied_with_top: null })), reference: t.reference ? { score: t.reference.score, score_ci: t.reference.score_ci, usable: t.reference.usable, n_items: t.reference.n_items } : null,
      agreement: (agreementRows.find((a) => a.task === t.task) || {}).score || null })),
    quality: Object.fromEntries(Object.entries(qc).map(([l, q]) => [l, { raters: q.raters, versions: q.versions, planted_caught: q.planted_caught }])),
  };
}

// ---------- 12. rater severity: each rater's mean score on system versions, against the task mean ----------
export function raterSeverity(rows) {
  const by = new Map(), all = [];
  for (const r of rows) { if (!r.counted || r.score == null || r.is_planted || r.is_reference) continue; (by.get(r.rater) || by.set(r.rater, []).get(r.rater)).push(r); all.push(r.score); }
  const m0 = mean(all);
  return [...by].map(([rater, rs]) => ({ rater, n: rs.length, mean: round(mean(rs.map((r) => r.score)), 1), offset: round(mean(rs.map((r) => r.score)) - m0, 1), languages: [...new Set(rs.map((r) => r.language))], planted: rows.filter((r) => r.rater === rater && r.is_planted && r.counted).length, caught: rows.filter((r) => r.rater === rater && r.is_planted && r.counted && r.planted_caught).length, excluded: rows.some((r) => r.rater === rater && r.excluded) })).sort((a, b) => a.offset - b.offset);
}

// ---------- 13. registered exclusion rule: a batch with 3 or more planted copies missed ----------
// A batch is the set of items a rater downloaded together. Also lists raters below half overall (review only).
export const BATCH_MISS_RULE = 3;
export function exclusionSuggestions(rows) {
  const by = new Map();
  for (const r of rows) if (r.counted && r.is_planted && r.batch) (by.get(r.batch) || by.set(r.batch, []).get(r.batch)).push(r);
  const batches = [...by].map(([batch, rs]) => ({ batch, rater: rs[0].rater, checks: rs.length, missed: rs.filter((r) => !r.planted_caught).length,
    from_at: rows.filter((r) => r.batch === batch).map((r) => r.submitted_at).sort()[0], to_at: rows.filter((r) => r.batch === batch).map((r) => r.submitted_at).sort().at(-1),
    excluded: rows.some((r) => r.batch === batch && r.excluded) })).filter((b) => b.missed >= BATCH_MISS_RULE);
  const per = new Map();
  for (const r of rows) if (r.counted && r.is_planted) { const e = per.get(r.rater) || per.set(r.rater, { rater: r.rater, checks: 0, caught: 0 }).get(r.rater); e.checks++; if (r.planted_caught) e.caught++; }
  const review = [...per.values()].filter((e) => e.checks >= 5 && e.caught / e.checks < 0.5);
  return { rule: `A batch with ${BATCH_MISS_RULE} or more planted copies missed is excluded after review.`, batches, review };
}

// ---------- 14. paired difference in metric–human pairwise accuracy (e.g. strict vs lenient WER) ----------
// Each metric keeps its own tie threshold from the full data; items are resampled once for both, so the difference is paired.
export function pairwiseAccuracyDiff(us, metric, keyA, keyB, { higherBetter = true, reps = 1000, seed = 13 } = {}) {
  const a = pairwiseAccuracy(us, metric, keyA, { higherBetter, reps: 0 }), b = pairwiseAccuracy(us, metric, keyB, { higherBetter, reps: 0 });
  if (!a || !b) return null;
  const mk = (key) => { const mBy = new Map(metric.map((m) => [`${m.item}|${m.version}`, m[key]])); const byItem = new Map(); for (const u of us) { if (u.is_reference) continue; const v = mBy.get(`${u.item}|${u.version}`); if (v == null) continue; (byItem.get(u.item) || byItem.set(u.item, []).get(u.item)).push({ h: u.score, m: higherBetter ? v : -v }); } return byItem; };
  const A1 = mk(keyA), B1 = mk(keyB), items = [...A1.keys()].filter((k) => B1.has(k));
  const pairs = (L) => { const p = []; for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) p.push([L[i].h - L[j].h, L[i].m - L[j].m]); return p; };
  const PA = new Map(items.map((k) => [k, pairs(A1.get(k))])), PB = new Map(items.map((k) => [k, pairs(B1.get(k))]));
  const acc = (ps, eps) => { let ok = 0, n = 0; for (const p of ps) for (const [h, m] of p) { n++; if (Math.sign(h) === (Math.abs(m) <= eps ? 0 : Math.sign(m))) ok++; } return n ? ok / n : null; };
  const R = rng(seed), ds = [];
  for (let r = 0; r < reps; r++) { const s = items.map(() => items[Math.floor(R() * items.length)]); ds.push(acc(s.map((k) => PA.get(k)), a.eps) - acc(s.map((k) => PB.get(k)), b.eps)); }
  ds.sort((x, y) => x - y);
  return { a: keyA, b: keyB, acc_a: a.acc, acc_b: b.acc, diff: round(a.acc - b.acc, 4), ci: [round(pct(ds, 0.025), 4), round(pct(ds, 0.975), 4)], n_items: items.length };
}

// ---------- 15. usability pass (form u1): annotator-judged usability, one output per judgement ----------
// items: [{id, study, type, language, domain, source_id, need, model, systems}]; ratings as for versionRows.
export const USE_LEVELS = { yes: 2, fix: 1, no: 0 };
const excludedBy = (exclusions, x) => exclusions.find((e) => e.rater === x.rater && (!e.from_at || (x.submitted_at || '') >= e.from_at) && (!e.to_at || (x.submitted_at || '') <= e.to_at));
export function usabilityRows({ items, ratings, exclusions = [] }) {
  const byId = new Map(items.filter((i) => i.type === 'usability').map((i) => [i.id, { ...i, systems: P(i.systems, {}) }]));
  const n = new Map(); for (const x of ratings) if (x.counted && byId.has(x.item)) n.set(x.item, (n.get(x.item) || 0) + 1);
  const rows = [];
  for (const x of ratings) {
    const it = byId.get(x.item), a = P(x.answers, {}).u1 || {}; if (!it || !USE_LEVELS.hasOwnProperty(a.use)) continue;
    const s = Object.values(it.systems)[0] || {}, ex = excludedBy(exclusions, x);
    rows.push({ study: it.study, form_version: x.form_version, rating: x.id, item: it.id, instruction: it.source_id || null, language: it.language, domain: it.domain, slot: s.slot || null, model: (s.models || [])[0] || it.model || null,
      rater: x.rater, judgement: x.slot, n_judgements: n.get(it.id) || 0, need: it.need || 2, third: (it.need || 2) >= 3, answer: a.use, level: USE_LEVELS[a.use], usable: a.use !== 'no',
      duration_ms: x.duration_ms ?? null, submitted_at: x.submitted_at || null, counted: !!x.counted, excluded: !!ex, exclusion_reason: ex?.reason || null });
  }
  return rows;
}
// Agreement per language on outputs with 2+ counted judgements: interval α on yes = 2 / fix = 1 / no = 0, nominal α on the
// three answers, Gwet's AC1 on usable (yes or fix) against no, raw agreement of the first two; 95% ranges over items.
export function usabilityAgreement(rows, { reps = 500, seed = 5 } = {}) {
  const g = new Map();
  for (const r of rows) if (r.counted && !r.excluded) (g.get(r.item) || g.set(r.item, []).get(r.item)).push(r);
  const byLang = new Map();
  for (const l of g.values()) if (l.length >= 2) (byLang.get(l[0].language) || byLang.set(l[0].language, []).get(l[0].language)).push(l);
  const out = [];
  for (const [language, L] of [...byLang].sort()) {
    const stat = (s) => ({ interval: alphaIntervalFast(s.map((l) => l.map((r) => r.level))), nominal: alphaNominal(s.map((l) => l.map((r) => r.answer))), ac1: gwetAC1(s.map((l) => l.map((r) => r.usable))), raw: mean(s.map((l) => +(l[0].answer === l[1].answer))) });
    const base = stat(L), R = rng(seed), bs = { interval: [], nominal: [], ac1: [] };
    for (let k = 0; k < reps; k++) { const v = stat(L.map(() => L[Math.floor(R() * L.length)])); for (const x in bs) if (v[x] != null) bs[x].push(v[x]); }
    for (const x in bs) bs[x].sort((p, q) => p - q);
    const ci = (x) => [round(pct(bs[x], 0.025), 3), round(pct(bs[x], 0.975), 3)];
    out.push({ language, n_items: L.length, n_judgements: L.reduce((s, l) => s + l.length, 0), interval: { alpha: round(base.interval, 3), ci: ci('interval') }, nominal: { alpha: round(base.nominal, 3), ci: ci('nominal') }, ac1: { value: round(base.ac1, 3), ci: ci('ac1') }, raw: round(base.raw, 4) });
  }
  return out;
}
// Share of yes / after small fixes / no per language × lineup slot, each output weighted once (mean of its judgements).
export function usabilitySummary(rows) {
  const g = new Map();
  for (const r of rows) if (r.counted && !r.excluded) (g.get(r.item) || g.set(r.item, []).get(r.item)).push(r);
  const cell = new Map();
  for (const l of g.values()) { const k = `${l[0].language}|${l[0].slot || ''}`; (cell.get(k) || cell.set(k, []).get(k)).push(l); }
  return [...cell].map(([k, L]) => { const [language, slot] = k.split('|'); const sh = (a) => round(mean(L.map((l) => mean(l.map((r) => +(r.answer === a))))), 4); return { language, slot, n_outputs: L.length, yes: sh('yes'), fix: sh('fix'), no: sh('no') }; }).sort((a, b) => a.language.localeCompare(b.language) || a.slot.localeCompare(b.slot));
}

// ---------- 16. reader study (form r1; not used in this paper) ----------
// Allocation: the s-th reader to start in a study × language × mode gets form names[s mod F] and Latin-square row
// floor(s / F) mod V. Within a form, instruction j (its position in the form's list) is shown in version (j + row) mod V,
// so every F × V readers see every instruction in every version exactly once, and counts never differ by more than one.
export const READER_VERSIONS = ['frontier', 'commercial', 'open_mid', 'open_small', 'national', 'reference'];
export const CANT = 'cant';
export function seedOf(str) { let h = 2166136261; for (const c of String(str)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; }
export const readerSlot = (seq, forms, nVersions) => ({ form: forms[seq % forms.length], row: Math.floor(seq / forms.length) % nVersions });
// The reader's plan: every instruction of the form once, in a seeded random order, with the version to show.
export function readerPlan(list, { row = 0, versions = READER_VERSIONS, mode = 'main', seed = 1 } = {}) {
  const plan = list.map((instr, j) => ({ instr, version: mode === 'reference' ? 'reference' : mode === 'notext' ? 'none' : versions[(j + row) % versions.length] }));
  const R = rng(seed); for (let i = plan.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [plan[i], plan[j]] = [plan[j], plan[i]]; }
  return plan;
}
// A typed number: digits with an optional decimal part ("2", "2.5" or "2,5"). Anything else is not a number.
export function numberOf(s) { const t = String(s ?? '').trim().replace(',', '.'); return /^\d+(\.\d+)?$/.test(t) ? Number(t) : null; }
// Scoring by key: typed numbers are compared as numbers (2 = 2.0), choices by option key; "can't tell" is never correct.
export function scoreAnswer(q, answer) {
  if (answer == null || answer === CANT) return false;
  const keys = [].concat(q.key);
  if (q.answer_type === 'typed-number') { const v = numberOf(answer); return v != null && keys.some((k) => Math.abs(Number(k) - v) < 1e-9); }
  return keys.map(String).includes(String(answer));
}
