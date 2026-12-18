// Turn the ratings file into the paper's tables and numbers, so no result is typed by hand.
// Usage: node scripts/paper-tables.mjs analysis.csv lineup.json [outdir=generated] [--reps 2000] [--segments segments.csv] [--metrics metrics.csv]
// metrics.csv (optional): item,version,<metric>... with learned-metric scores run locally (AfriCOMET, SSA-COMET, ...); column names become metric names.
// Inputs: data/ratings/analysis.csv, data/ratings/segments.csv and data/screening/lineup.json.
// Writes: numbers.tex (macros), tab-qc.tex, tab-agreement.tex, tab-ranking.tex, tab-rq1.tex, fig-rq1.tex, tab-rq3.tex,
//         tab-speech.tex, tost.tex (TOST sentences), tab-labels.tex (per-label agreement), and results.json (everything, for checking).
//         RQ1 macros (rqOne*) follow the paper's method exactly: see scripts/paper-rq1.mjs.
// Every statistic comes from src/rater/analysis.js.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import * as A from '../src/rater/analysis.js';
import { rq1Accuracy, humanHuman, metricVsRaters, pairedDiff } from './paper-rq1.mjs';

const args = process.argv.slice(2), pos = args.filter((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'));
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const [csvPath, lineupPath, outDir = 'generated'] = pos;
if (!csvPath || !lineupPath) { console.log('Usage: node scripts/paper-tables.mjs analysis.csv lineup.json [outdir] [--reps 2000] [--segments segments.csv]'); process.exit(1); }
const REPS = Number(opt('reps', 2000));
const segPath = opt('segments', join(dirname(csvPath), 'segments.csv'));
mkdirSync(outDir, { recursive: true });

// ---------- read ----------
function parseCSV(t) { const rows = []; let row = [], f = '', q = false; for (let i = 0; i < t.length; i++) { const c = t[i]; if (q) { if (c === '"' && t[i + 1] === '"') { f += '"'; i++; } else if (c === '"') q = false; else f += c; } else if (c === '"') q = true; else if (c === ',') { row.push(f); f = ''; } else if (c === '\n') { row.push(f); rows.push(row); row = []; f = ''; } else if (c !== '\r') f += c; } if (f || row.length) { row.push(f); rows.push(row); } return rows; }
const [head, ...body] = parseCSV(readFileSync(csvPath, 'utf8'));
const ix = Object.fromEntries(head.map((h, i) => [h, i]));
const b = (v) => v === '1', n = (v) => (v === '' || v == null ? null : Number(v)), s = (v) => (v === '' ? null : v);
const rows = body.filter((r) => r.length > 3).map((r) => ({
  study: r[ix.study], form_version: r[ix.form_version], rating: r[ix.rating], item: r[ix.item], task: r[ix.task], language: r[ix.language], type: r[ix.type], domain: r[ix.domain], split: r[ix.split],
  rater: r[ix.rater], role: r[ix.role], slot: n(r[ix.slot]), n_raters: n(r[ix.n_raters]), version: r[ix.version], models: r[ix.models] ? r[ix.models].split('|') : [],
  is_reference: b(r[ix.is_reference]), is_planted: b(r[ix.is_planted]), score: n(r[ix.score]), z: n(r[ix.z]), reliance: s(r[ix.reliance]), labels: r[ix.labels] ? r[ix.labels].split('|') : [],
  nothing_wrong: b(r[ix.nothing_wrong]), meaning_error: b(r[ix.meaning_error]), surface_only: b(r[ix.surface_only]), usable: b(r[ix.usable]), harm: s(r[ix.harm]), planted_caught: r[ix.planted_caught] === '' ? null : b(r[ix.planted_caught]),
  played: n(r[ix.played]), seconds_per_version: n(r[ix.seconds_per_version]), submitted_at: s(r[ix.submitted_at]), counted: b(r[ix.counted]), adjudicated: b(r[ix.adjudicated]), adj_score: n(r[ix.adj_score]),
  adj_usable: r[ix.adj_usable] === '' ? null : b(r[ix.adj_usable]), adj_meaning_error: r[ix.adj_meaning_error] === '' ? null : b(r[ix.adj_meaning_error]), excluded: b(r[ix.excluded]), exclusion_reason: s(r[ix.exclusion_reason]),
}));
const lineup = lineupPath.split(',').flatMap((p) => JSON.parse(readFileSync(p, 'utf8')).lineup || []); // several lineups (main, instruction set) joined with commas
const forms = [...new Set(rows.map((r) => r.form_version))];
if (forms.some((f) => f !== A.FORM_VERSION)) console.warn(`Note: rows carry form versions ${forms.join(', ')}; this script reads ${A.FORM_VERSION}.`);

// ---------- compute ----------
const res = A.modelResults(rows, { lineup, reps: REPS });
const agr = A.agreement(rows, { reps: Math.min(REPS, 1000) });
const qc = A.qualityControl(rows);
const val = A.labelValidity(rows);
const us = A.units(rows);
let seg = null;
if (existsSync(segPath)) {
  const [h, ...sb] = parseCSV(readFileSync(segPath, 'utf8')); const si = Object.fromEntries(h.map((x, i) => [x, i]));
  const items = new Map();
  for (const r of sb) { if (r.length < 5) continue; const it = items.get(r[si.item]) || items.set(r[si.item], { id: r[si.item], collection: r[si.task], type: r[si.task].startsWith('asr-') ? 'transcription' : 'translation', payload: { outputs: [] }, systems: {} }).get(r[si.item]); it.payload.outputs.push({ k: r[si.version], text: r[si.text] }); it.systems[r[si.version]] = { models: r[si.models] ? r[si.models].split('|') : [], ref: r[si.is_reference] === '1', planted: r[si.is_planted] === '1' }; }
  seg = A.segmentMetrics([...items.values()]);
}
const metPath = opt('metrics', join(dirname(csvPath), 'metrics.csv'));
const metricMaps = {};
if (existsSync(metPath)) {
  const [h, ...mb] = parseCSV(readFileSync(metPath, 'utf8'));
  for (const col of h.filter((c) => !['item', 'version'].includes(c))) {
    metricMaps[col] = new Map(mb.filter((r) => r.length >= h.length && r[h.indexOf(col)] !== '').map((r) => [`${r[h.indexOf('item')]}|${r[h.indexOf('version')]}`, Number(r[h.indexOf(col)])]));
  }
}
if (seg) {
  for (const x of seg) {
    const k = `${x.item}|${x.version}`;
    for (const [col, mp] of Object.entries(metricMaps)) if (mp.has(k)) x[col] = mp.get(k);
  }
}
const rq1 = [], rq3 = {};
if (seg) {
  for (const t of res) {
    const tu = us.filter((u) => u.task === t.task), sm = seg.filter((x) => x.task === t.task);
    if (t.kind === 'translation') {
      const r = A.pairwiseAccuracy(tu, sm, 'chrfpp', { reps: Math.min(REPS, 1000) }); if (r) rq1.push({ task: t.task, metric: 'chrF++', ...r });
      for (const [col, lab] of [['africomet', 'AfriCOMET-MTL'], ['ssacomet', 'SSA-COMET']]) {
        if (!metricMaps[col]) continue;
        const rm = A.pairwiseAccuracy(tu, sm, col, { reps: Math.min(REPS, 1000) });
        if (rm) rq1.push({ task: t.task, metric: lab, ...rm });
      }
    } else {
      for (const [k, lab] of [['wer_strict', 'WER'], ['cer_strict', 'CER'], ['wer_lenient', 'WER (lenient)']]) { const r = A.pairwiseAccuracy(tu, sm, k, { higherBetter: false, reps: Math.min(REPS, 1000) }); if (r) rq1.push({ task: t.task, metric: lab, ...r }); }
      rq3[t.task] = A.pairwiseAccuracyDiff(tu, sm, 'wer_lenient', 'wer_strict', { higherBetter: false, reps: Math.min(REPS, 1000) });
    }
  }
}
for (const t of res.filter((x) => x.kind === 'transcription')) {
  const tr = rows.filter((r) => r.task === t.task && A.countable(r) && !r.is_planted && !r.is_reference);
  const tone = tr.filter((r) => r.labels.includes('tone')), toneOnly = tone.filter((r) => r.labels.length === 1);
  rq3[t.task] = { ...(rq3[t.task] || {}), tone_share: tr.length ? tone.length / tr.length : null, tone_only_share: tr.length ? toneOnly.length / tr.length : null, tone_only_not_reliable: toneOnly.length ? toneOnly.filter((r) => r.reliance === 'no').length / toneOnly.length : null, tone_only_mean: toneOnly.length ? toneOnly.reduce((x, r) => x + r.score, 0) / toneOnly.length : null, tone_meaning_share: tone.length ? tone.filter((r) => r.labels.includes('meaning')).length / tone.length : null };
}
const tostPairs = [['eng-hau', 'gemini-3.1-pro', 'google-translate'], ['eng-yor', 'gemini-3.1-pro', 'google-translate']];
const rq2 = tostPairs.map(([task, a, bb]) => ({ task, ...A.tost(us.filter((u) => u.task === task), a, bb, { reps: REPS }) }));

// ---------- Metric agreement (paper-rq1.mjs) ----------
const slotOf = new Map(lineup.filter((l) => l.rated !== false).map((l) => [`${l.task}|${l.model}`, l.slot]));
const controlOf = (t, m) => slotOf.get(`${t}|${m}`) === 'control';
if (seg) metricMaps.chrfpp = new Map(seg.filter((x) => x.chrfpp != null).map((x) => [`${x.item}|${x.version}`, x.chrfpp]));
const SETS = { Instr: (t) => /^eng-(hau|ibo|yor)-instr$/.test(t), Flores: (t) => /^(eng-(hau|ibo|yor)|(hau|ibo|yor)-eng)$/.test(t) };
const rowsC = rows.filter((r) => A.countable(r) && !r.is_planted);
const rqOne = {};
for (const [set, inSet] of Object.entries(SETS)) {
  const uS = us.filter((u) => inSet(u.task)), rS = rowsC.filter((r) => inSet(r.task)), hh = humanHuman(rS, { controlOf });
  const hhAcc = new Map([...hh].map(([k, v]) => [k, v.acc]));
  rqOne[set] = { human: hh.size ? pairedDiff(hhAcc, new Map([...hhAcc].map(([k]) => [k, 0])), { reps: REPS }) : null, metrics: {} };
  for (const [name, mp] of Object.entries(metricMaps)) {
    const acc = rq1Accuracy(uS, mp, { controlOf, reps: REPS }); if (!acc) continue;
    const vsR = metricVsRaters(hh, mp, acc.eps);
    rqOne[set].metrics[name] = { ...acc, per_item: undefined, perItem: acc.per_item, vsHuman: pairedDiff(vsR, hhAcc, { reps: REPS }) };
  }
  const withCtl = metricMaps.chrfpp ? rq1Accuracy(uS, metricMaps.chrfpp, { reps: REPS }) : null;
  rqOne[set].controlShift = withCtl && rqOne[set].metrics.chrfpp ? withCtl.acc - rqOne[set].metrics.chrfpp.acc : null;
}

// ---------- write ----------
const f1 = (x) => (x == null ? '\\tbd' : Number(x).toFixed(1)), f2 = (x) => (x == null ? '\\tbd' : Number(x).toFixed(2)), pc = (x) => (x == null ? '\\tbd' : (100 * x).toFixed(0));
const camel = (t) => t.split('-').map((p) => p[0].toUpperCase() + p.slice(1)).join('');
const LANGS = [['hausa', 'hau'], ['igbo', 'ibo'], ['yoruba', 'yor']];
const head0 = `% Generated by scripts/paper-tables.mjs from ${csvPath.split('/').pop()} on ${new Date().toISOString().slice(0, 10)}. Do not edit by hand.\n`;
const W = (f, t, width) => writeFileSync(join(outDir, f), head0 + (width ? `\\resizebox{${width}}{!}{%\n${t}}\n` : t));
const valid = rows.filter((r) => r.counted && !r.excluded);
const mac = [];
const M = (k, v) => mac.push(`\\newcommand{\\${k}}{${String(v).replace(/(^|[\s,(\[])-(?=\d)/g, '$1\\ensuremath{-}')}}`); // true minus signs in text and math
M('nRaters', new Set(valid.map((r) => r.rater)).size);
M('nRatings', new Set(valid.map((r) => r.rating)).size.toLocaleString('en-US'));
M('nVersions', valid.length.toLocaleString('en-US'));
M('nJudgements', (valid.length * 3).toLocaleString('en-US'));
M('nExcludedRaters', new Set(rows.filter((r) => r.excluded).map((r) => r.rater)).size);
const planted = valid.filter((r) => r.is_planted);
M('plantedFound', pc(planted.length ? planted.filter((r) => r.planted_caught).length / planted.length : null));
const gaps = Object.values(qc).map((q) => q.reference_gap).filter((x) => x != null);
M('refGap', f1(gaps.length ? gaps.reduce((x, y) => x + y, 0) / gaps.length : null));
const med = (xs) => { const v = xs.filter((x) => x != null).sort((p, q) => p - q); return v.length ? v[Math.floor(v.length / 2)] : null; };
M('medSecTranslation', f1(med(valid.filter((r) => r.type === 'translation').map((r) => r.seconds_per_version))));
M('medSecTranscription', f1(med(valid.filter((r) => r.type === 'transcription').map((r) => r.seconds_per_version))));
M('formVersion', A.FORM_VERSION);
for (const t of res) {
  const top = t.models[0], a = agr.find((x) => x.task === t.task);
  M(`score${camel(t.task)}Top`, top ? top.score.toFixed(1) : '\\tbd'); M(`model${camel(t.task)}Top`, top ? top.model : '\\tbd');
  M(`verdict${camel(t.task)}`, { clear: 'clear', unclear: 'no clear difference', insufficient: 'too few ratings' }[t.verdict.status]);
  M(`alpha${camel(t.task)}`, a?.score.alpha != null ? a.score.alpha.toFixed(2) : '\\tbd');
  M(`zAlpha${camel(t.task)}`, a?.z_score?.alpha != null ? a.z_score.alpha.toFixed(2) : '\\tbd');
  if (t.reference) M(`ref${camel(t.task)}`, t.reference.score.toFixed(1));
}
for (const r of rq2) if (r.n) { M(`tost${camel(r.task)}Diff`, f2(r.diff)); M(`tost${camel(r.task)}CI`, `${f2(r.ci90[0])}, ${f2(r.ci90[1])}`); M(`tost${camel(r.task)}Equivalent`, r.equivalent ? 'equivalent' : 'not shown to be equivalent'); }
const ci2 = (c) => (c && c[0] != null ? `${f2(c[0])} to ${f2(c[1])}` : '\\tbd');
for (const [set, pre] of [['Instr', 'rqOneInstr'], ['Flores', 'rqOne']]) {
  const R1 = rqOne[set], c = R1.metrics.chrfpp;
  M(`${pre}ChrfAcc`, f2(c?.acc)); M(`${pre}HumanAcc`, f2(c?.vsHuman?.mean_b)); M(`${pre}ChrfGap`, f2(c?.vsHuman?.diff)); M(`${pre}ChrfGapCI`, ci2(c?.vsHuman?.ci));
  for (const [key, mac] of [['africomet', 'Africomet'], ['ssacomet', 'Ssacomet']]) {
    const m = R1.metrics[key], d = m && c ? pairedDiff(m.perItem, c.perItem, { reps: REPS }) : null;
    M(`${pre}${mac}Diff`, f2(d?.diff)); M(`${pre}${mac}DiffCI`, ci2(d?.ci));
  }
  if (set === 'Flores') M('rqOneControlShift', f2(R1.controlShift));
}
{ // design counts the paper reports from the export (not typed by hand)
  const inS = (re) => valid.filter((r) => re.test(r.task));
  const instr = inS(/-instr$/), asrIbo = inS(/^asr-ibo$/);
  M('nOutputsInstr', instr.length ? new Set(instr.map((r) => `${r.item}|${r.version}`)).size.toLocaleString('en-US') : '\\tbd');
  const dbl = (L) => { const by = new Map(); for (const r of L) (by.get(r.item) || by.set(r.item, new Set()).get(r.item)).add(r.rater); return [...by.values()].filter((x) => x.size > 1).length; };
  M('nDoubleInstr', instr.length ? String(dbl(instr)) : '\\tbd');
  M('nItemsAsrIbo', asrIbo.length ? String(new Set(asrIbo.map((r) => r.item)).size) : '\\tbd');
  // median absolute difference between two raters' scores of the same FLORES+ translation output (no reference, no planted copy)
  const byV = new Map(); for (const r of valid) { if (r.is_reference || r.is_planted || r.score == null || !/^(eng-(hau|ibo|yor)|(hau|ibo|yor)-eng)$/.test(r.task)) continue; const k = `${r.item}|${r.version}`; (byV.get(k) || byV.set(k, []).get(k)).push(r.score); }
  const gaps2 = [...byV.values()].filter((L) => L.length >= 2).map((L) => Math.abs(L[0] - L[1])).sort((x, y) => x - y);
  M('medianRaterGap', gaps2.length ? f1(gaps2[Math.floor(gaps2.length / 2)]) : '\\tbd');
}
// Top-ranked output with a meaning error. Per item (no reference, no planted copy), the metric's top-ranked output is the one with the
// best chrF++ (translation) or strict WER (speech); tied top outputs share the count. An item counts when that output has a meaning error
// from at least one rater ('any') or from every rater ('all') while another system's output of the item has none.
// Baselines: a random pick (mean over the item's outputs) and the metric's last-ranked output. Hausa and Yoruba only (Igbo in the appendix).
const topErr = (() => {
  if (!seg) return null;
  const segMap = new Map(seg.map((x) => [`${x.item}|${x.version}`, x]));
  const flags = new Map();
  for (const r of rowsC) { if (r.is_reference) continue; const k = `${r.item}|${r.version}`; (flags.get(k) || flags.set(k, []).get(k)).push(r.meaning_error); }
  const byItem = new Map();
  for (const [k, fl] of flags) { const x = segMap.get(k); if (!x) continue; const m = x.chrfpp ?? (x.wer_strict != null ? -x.wer_strict : null); if (m == null) continue; (byItem.get(x.item) || byItem.set(x.item, { task: x.task, outs: [] }).get(x.item)).outs.push({ m, k: fl.filter(Boolean).length, n: fl.length }); }
  const out = {};
  for (const mode of ['any', 'all']) for (const { task, outs } of byItem.values()) {
    if (outs.length < 3) continue;
    const err = (o) => (mode === 'any' ? o.k > 0 : o.k === o.n), hit = (o) => (err(o) && outs.some((p) => p !== o && p.k === 0) ? 1 : 0);
    const share = (L) => L.reduce((a, o) => a + hit(o), 0) / L.length;
    const best = Math.max(...outs.map((o) => o.m)), worst = Math.min(...outs.map((o) => o.m));
    const t = ((out[mode] ??= {})[task] ??= { n: 0, top: 0, rand: 0, last: 0 });
    t.n++; t.top += share(outs.filter((o) => o.m === best)); t.rand += share(outs); t.last += share(outs.filter((o) => o.m === worst));
    (out[`${mode}Items`] ??= []).push({ task, top: share(outs.filter((o) => o.m === best)), rand: share(outs), last: share(outs.filter((o) => o.m === worst)) });
  }
  return out;
})();
if (topErr) {
  const grp = { Speech: /^asr-(hau|yor)$/, Mt: /^(eng-(hau|yor)|(hau|yor)-eng)$/, All: /^(asr-(hau|yor)|eng-(hau|yor)|(hau|yor)-eng)$/, Igbo: /^(eng-ibo|ibo-eng)$/ };
  for (const [mode, pre] of [['any', 'topErr'], ['all', 'topErrAll']]) for (const [g, re] of Object.entries(grp)) {
    const L = Object.entries(topErr[mode] || {}).filter(([t]) => re.test(t)).map(([, v]) => v);
    const sum = (f) => L.reduce((a, v) => a + v[f], 0), nI = sum('n');
    M(`${pre}${g}N`, nI ? String(nI) : '\\tbd'); M(`${pre}${g}Items`, nI ? String(Math.round(sum('top'))) : '\\tbd');
    for (const [f, mac] of [['top', 'Top'], ['rand', 'Random'], ['last', 'Last']]) M(`${pre}${g}${mac}`, nI ? (100 * sum(f) / nI).toFixed(1) : '\\tbd');
  }
  const order = ['eng-hau', 'hau-eng', 'eng-yor', 'yor-eng', 'asr-hau', 'asr-yor', 'eng-ibo', 'ibo-eng'];
  globalThis.writeTopErr = () =>W('tab-toperr.tex', `\\begin{tabular}{@{}lrrrrr@{}}\n\\toprule\nTask & Items & Top & Random & Last & Top (all raters) \\\\\n\\midrule\n${order.filter((t) => topErr.any[t]).map((t) => { const a = topErr.any[t], l = topErr.all[t]; return `${tl(t)} & ${a.n} & ${(100 * a.top / a.n).toFixed(1)} & ${(100 * a.rand / a.n).toFixed(1)} & ${(100 * a.last / a.n).toFixed(1)} & ${(100 * l.top / l.n).toFixed(1)} \\\\`; }).join('\n')}\n\\bottomrule\n\\end{tabular}\n`);
}
W('numbers.tex', mac.join('\n') + '\n');

const qcRow = (label, f) => `${label} & ${LANGS.map(([l]) => (qc[l] ? f(qc[l]) : '--')).join(' & ')} \\\\`;
W('tab-qc.tex', `\\begin{tabular}{@{}lrrr@{}}\n\\toprule\n & hau & ibo & yor \\\\\n\\midrule\n${[
  qcRow('Raters who rated', (q) => q.raters), qcRow('Human judgements', (q) => (q.versions * 3).toLocaleString('en-US')), qcRow('Versions rated', (q) => q.versions.toLocaleString('en-US')), qcRow('Item ratings (counted)', (q) => q.ratings.toLocaleString('en-US')),
  qcRow('Planted errors found (\\%)', (q) => pc(q.planted_caught)),
  // Exclusions, fast versions and adjudications were all zero in the frozen export; the paper states this in text.
 
  qcRow('Reference $-$ systems', (q) => f1(q.reference_gap)),
].join('\n')}\n\\bottomrule\n\\end{tabular}\n`);

const tl = (t) => (t.startsWith('asr-') ? `${A.taskLanguage(t)} ASR` : t.replace('-inhouse', '').replace(/^([a-z]{3})-([a-z]{3})$/, (_, x, y) => `${x}$\\to$${y}`)) + (t.endsWith('-inhouse') ? ' (in-house)' : '');
W('tab-agreement.tex', `\\begin{tabular}{@{}lrrrr@{}}\n\\toprule\nTask & $n$ & $\\alpha$ & $z$-$\\alpha$ & AC1 \\\\\n\\midrule\n${agr.map((a) => `${tl(a.task)} & ${a.n_versions} & ${f2(a.score.alpha)} & ${f2(a.z_score?.alpha)} & ${f2(a.meaning.ac1)} \\\\`).join('\n')}\n\\bottomrule\n\\end{tabular}\n`);

const labs = [...new Set(agr.flatMap((a) => Object.keys(a.labels)))];
W('tab-labels.tex', `\\begin{tabular}{@{}l${'r'.repeat(labs.length)}@{}}\n\\toprule\nTask & ${labs.map((l) => A.LABEL_NAMES[l]).join(' & ')} \\\\\n\\midrule\n${agr.map((a) => `${tl(a.task)} & ${labs.map((l) => (a.labels[l] ? `${f2(a.labels[l].ac1)} (${pc(a.labels[l].prevalence)}\\%)` : '--')).join(' & ')} \\\\`).join('\n')}\n\\bottomrule\n\\end{tabular}\n`, '\\textwidth');

const COLS = ['eng-hau', 'hau-eng', 'eng-ibo', 'ibo-eng', 'eng-yor', 'yor-eng', 'asr-hau', 'asr-yor'];
const SLOTS = [['__ref', 'Human reference'], ['frontier', 'Frontier'], ['commercial', 'Commercial'], ['open_mid', 'Open mid'], ['open_small', 'Open small'], ['national', 'Government-backed']];
const cell = (task, slot) => {
  const t = res.find((x) => x.task === task); if (!t) return '\\tbd';
  if (slot === '__ref') return t.reference ? f1(t.reference.score) : '--';
  const m = t.models.find((x) => x.slot === slot); if (!m) return '--';
  return `${f1(m.score)}${t.verdict.status !== 'insufficient' && m.group ? `\\textsuperscript{${m.group}}` : ''}`;
};
const zCell = (task, slot) => {
  const t = res.find((x) => x.task === task); if (!t) return '\\tbd';
  if (slot === '__ref') return t.reference && t.reference.z != null ? f2(t.reference.z) : '--';
  const m = t.models.find((x) => x.slot === slot); if (!m || m.z == null) return '--';
  return f2(m.z);
};
W('tab-ranking.tex', `\\begin{tabular}{@{}lrrrrrrrr@{}}\n\\toprule\n & \\multicolumn{2}{c}{Hausa} & \\multicolumn{2}{c}{Igbo} & \\multicolumn{2}{c}{\\Yoruba{}} & \\multicolumn{2}{c}{ASR} \\\\\n\\cmidrule(lr){2-3}\\cmidrule(lr){4-5}\\cmidrule(lr){6-7}\\cmidrule(lr){8-9}\nSystem & en$\\to$ & $\\to$en & en$\\to$ & $\\to$en & en$\\to$ & $\\to$en & hau & yor \\\\\n\\midrule\n${SLOTS.map(([k, l]) => `${l} & ${COLS.map((c) => cell(c, k)).join(' & ')} \\\\`).join('\n')}\n\\bottomrule\n\\end{tabular}\n`);
W('tab-z-ranking.tex', `\\begin{tabular}{@{}lrrrrrrrr@{}}\n\\toprule\n & \\multicolumn{2}{c}{Hausa} & \\multicolumn{2}{c}{Igbo} & \\multicolumn{2}{c}{\\Yoruba{}} & \\multicolumn{2}{c}{ASR} \\\\\n\\cmidrule(lr){2-3}\\cmidrule(lr){4-5}\\cmidrule(lr){6-7}\\cmidrule(lr){8-9}\nSystem & en$\\to$ & $\\to$en & en$\\to$ & $\\to$en & en$\\to$ & $\\to$en & hau & yor \\\\\n\\midrule\n${SLOTS.map(([k, l]) => `${l} & ${COLS.map((c) => zCell(c, k)).join(' & ')} \\\\`).join('\n')}\n\\bottomrule\n\\end{tabular}\n`);

const PCM_COLS = ['eng-pcm', 'pcm-eng', 'eng-pcm-inhouse', 'pcm-eng-inhouse'];
const PCM_SLOTS = [['__ref', 'Human reference'], ['frontier_a', 'Gemini 3.1 Pro'], ['frontier_b', 'GPT-5.5'], ['frontier_c', 'Claude Opus 5.5'], ['open_mid', 'Gemma-4-12B']];
W('tab-pidgin.tex', `\\begin{tabular}{@{}lrrrr@{}}\n\\toprule\n & \\multicolumn{2}{c}{MAFAND-MT} & \\multicolumn{2}{c}{In-house} \\\\\n\\cmidrule(lr){2-3}\\cmidrule(lr){4-5}\nSystem & en$\\to$pcm & pcm$\\to$en & en$\\to$pcm & pcm$\\to$en \\\\\n\\midrule\n${PCM_SLOTS.map(([k, l]) => `${l} & ${PCM_COLS.map((c) => cell(c, k)).join(' & ')} \\\\`).join('\n')}\n\\bottomrule\n\\end{tabular}\n`, '\\columnwidth');

const mtDirs = ['eng-hau', 'hau-eng', 'eng-ibo', 'ibo-eng', 'eng-yor', 'yor-eng'];
const asrDirs = ['asr-hau', 'asr-yor'];
const rq1Cell = (task, metric) => {
  const r = rq1.find((x) => x.task === task && x.metric === metric);
  return r ? f2(r.acc) : '--';
};
const rq1Pairs = (task) => {
  const r = rq1.find((x) => x.task === task);
  return r ? r.n_pairs : '--';
};
const fPool = rqOne.Flores?.metrics || {};
const poolCell = (k) => (fPool[k] ? f2(fPool[k].acc) : '--');
const poolPairs = fPool.chrfpp?.n_pairs ?? '--';
W('tab-rq1.tex', `\\begin{tabular}{@{}lrrrr@{}}\n\\toprule\nTask (MT) & Pairs & \\chrf{} & AfriCOMET & SSA-COMET \\\\\n\\midrule\n${mtDirs.map((t) => `${tl(t)} & ${rq1Pairs(t)} & ${rq1Cell(t, 'chrF++')} & ${rq1Cell(t, 'AfriCOMET-MTL')} & ${rq1Cell(t, 'SSA-COMET')} \\\\`).join('\n')}\n\\midrule\nPooled FLORES+ & ${poolPairs} & ${poolCell('chrfpp')} & ${poolCell('africomet')} & ${poolCell('ssacomet')} \\\\\n\\midrule\nTask (ASR) & Pairs & Strict WER & Lenient WER & Strict CER \\\\\n\\midrule\n${asrDirs.map((t) => `${tl(t)} & ${rq1Pairs(t)} & ${rq1Cell(t, 'WER')} & ${rq1Cell(t, 'WER (lenient)')} & ${rq1Cell(t, 'CER')} \\\\`).join('\n')}\n\\bottomrule\n\\end{tabular}\n`, '\\columnwidth');
// fig-rq1: dot and CI per task × metric, drawn with TikZ (x axis: pairwise accuracy 0.3–1.0).
const X = (v) => (((v - 0.3) / 0.7) * 6).toFixed(2);
W('fig-rq1.tex', `\\begin{tikzpicture}[x=1cm,y=0.42cm,font=\\scriptsize]\n${[0.3, 0.5, 0.7, 0.9, 1.0].map((v) => `\\draw[gray!40] (${X(v)},0.5) -- (${X(v)},${-rq1.length - 0.5}) node[below,black]{${v.toFixed(1)}};`).join('\n')}\n${rq1.map((r, i) => `\\node[left] at (0,${-i}) {${tl(r.task)} ${r.metric}};\\draw[line width=1.2pt,teal!60] (${X(r.ci[0] ?? r.acc)},${-i}) -- (${X(r.ci[1] ?? r.acc)},${-i});\\fill[teal!80!black] (${X(r.acc)},${-i}) circle (2.2pt);`).join('\n')}\n\\end{tikzpicture}\n`, '\\columnwidth');

const asr = ['asr-hau', 'asr-yor'];
const r3 = (f) => asr.map((t) => (rq3[t] ? f(rq3[t]) : '\\tbd')).join(' & ');
W('tab-speech.tex', `\\begin{tabular}{@{}lrr@{}}\n\\toprule\n & Hausa & \\Yoruba{} \\\\\n\\midrule\nacc$_{eq}$(strict WER, human) & ${r3((x) => f2(x.acc_b))} \\\\\nacc$_{eq}$(lenient WER, human) & ${r3((x) => f2(x.acc_a))} \\\\\nLenient $-$ strict [95\\% CI] & ${r3((x) => (x.diff != null ? `${f2(x.diff)} [${f2(x.ci[0])}, ${f2(x.ci[1])}]` : '\\tbd'))} \\\\\nTranscripts with the tone label (\\%) & ${r3((x) => pc(x.tone_share))} \\\\\n\\quad tone label only (\\%) & ${r3((x) => pc(x.tone_only_share))} \\\\\n\\quad of which judged not usable as is (\\%) & ${r3((x) => pc(x.tone_only_not_reliable))} \\\\\nTone label with a meaning label (\\%) & ${r3((x) => pc(x.tone_meaning_share))} \\\\\n\\bottomrule\n\\end{tabular}\n`, '\\columnwidth');

// tab-deploy: deployment view per tier. Shares are over all counted ratings of an output (planted copies out), as in the paper text.
// Prices: USD per 1,000 sentences into the African language, from the timed API calls of 10 Dec 2026 at list prices of 13 Dec 2026
// (appendix tab:api-ops). GPU hours per 100 audio hours = 100 x total real-time factor (appendix tab:local-ops).
const PRICE = { frontier: { hau: 8.49, ibo: 8.80, yor: 10.38 }, commercial: { hau: 2.44, ibo: 2.46, yor: 2.61 } };
const GPU_H = { 'asr-hau': { open_small: 1.9, open_mid: 21.1, national: 5.6 }, 'asr-yor': { open_small: 1.7, open_mid: 35.8, national: 10.8 } };
const resSlot = new Map(res.flatMap((t) => t.models.map((m) => [`${t.task}|${m.model}`, m.slot])));
const depShare = (task, slot) => {
  const v = rowsC.filter((r) => r.task === task && !r.is_reference && r.models.some((m) => resSlot.get(`${task}|${m}`) === slot));
  if (!v.length) return null;
  return { n: v.length, usable: v.filter((r) => r.reliance === 'yes').length / v.length, harm: v.filter((r) => r.meaning_error && r.harm === 'yes').length / v.length };
};
const DEP_SLOTS = SLOTS.filter(([k]) => k !== '__ref');
const depCells = (task, slot) => {
  const d = depShare(task, slot); if (!d) return '-- & -- & --';
  const p = PRICE[slot]?.[task.slice(-3)];
  const cost = task.startsWith('asr-') ? (GPU_H[task]?.[slot] != null ? `${GPU_H[task][slot].toFixed(1)}h` : '--') : (p != null ? `\\$${(p / d.usable).toFixed(2)}` : '--');
  return `${pc(d.usable)} & ${pc(d.harm)} & ${cost}`;
};
const depBlock = (label, [ta, tb]) => `\\multicolumn{7}{@{}l}{\\emph{${label}}} \\\\\n${DEP_SLOTS.map(([k, l]) => `${l} & ${depCells(ta, k)} & ${depCells(tb, k)} \\\\`).join('\n')}`;
W('tab-deploy.tex', `\\begin{tabular}{@{}lrrrrrr@{}}\n\\toprule\n & \\multicolumn{3}{c}{Hausa} & \\multicolumn{3}{c}{\\Yoruba{}} \\\\\n\\cmidrule(lr){2-4}\\cmidrule(lr){5-7}\nTier & Use\\% & Harm\\% & Cost & Use\\% & Harm\\% & Cost \\\\\n\\midrule\n${depBlock('Translation into the language (\\$ per 1,000 usable outputs)', ['eng-hau', 'eng-yor'])}\n\\midrule\n${depBlock('Speech recognition (offline GPU hours per 100 audio hours)', ['asr-hau', 'asr-yor'])}\n\\bottomrule\n\\end{tabular}\n`, '\\columnwidth');

// Macros for every deployment number the text quotes, so no figure is typed by hand (Dec 2026 audit).
{
  const SC = { frontier: 'Frontier', commercial: 'Commercial', open_mid: 'OpenMid', open_small: 'OpenSmall', national: 'National' };
  const share = (v, f) => (v.length ? v.filter(f).length / v.length : null);
  for (const task of ['eng-hau', 'eng-yor', 'asr-hau', 'asr-yor']) for (const [slot, sc] of Object.entries(SC)) {
    const v = rowsC.filter((r) => r.task === task && !r.is_reference && r.models.some((m) => resSlot.get(`${task}|${m}`) === slot));
    if (!v.length) continue;
    const k = `dep${camel(task)}${sc}`, use = share(v, (r) => r.reliance === 'yes'), use70 = share(v, (r) => r.score != null && r.score >= 70);
    M(`${k}Use`, pc(use)); M(`${k}Harm`, pc(share(v, (r) => r.meaning_error && r.harm === 'yes'))); M(`${k}Meaning`, pc(share(v, (r) => r.meaning_error)));
    const p = PRICE[slot]?.[task.slice(-3)];
    if (p != null && !task.startsWith('asr-')) { M(`${k}Cost`, (p / use).toFixed(2)); M(`${k}CostSeventy`, (p / use70).toFixed(2)); M(`${k}Price`, p.toFixed(2)); }
    if (GPU_H[task]?.[slot] != null) M(`${k}GpuH`, GPU_H[task][slot].toFixed(1));
  }
  // Benchmark references: share of reference ratings with a meaning error, per task.
  for (const t of res) { const v = rowsC.filter((r) => r.task === t.task && r.is_reference); if (v.length) M(`refMeaning${camel(t.task)}`, pc(share(v, (r) => r.meaning_error))); }
  // Same Gemini output, Yoruba vs Hausa: premium per sentence and per reliable output.
  const u = (t) => { const v = rowsC.filter((r) => r.task === t && !r.is_reference && r.models.some((m) => resSlot.get(`${t}|${m}`) === 'frontier')); return share(v, (r) => r.reliance === 'yes'); };
  M('premiumYorSentence', (100 * (PRICE.frontier.yor / PRICE.frontier.hau - 1)).toFixed(0));
  M('premiumYorReliable', (100 * ((PRICE.frontier.yor / u('eng-yor')) / (PRICE.frontier.hau / u('eng-hau')) - 1)).toFixed(0));
  W('numbers.tex', mac.join('\n') + '\n');
}
// ---------- Robustness checks ----------
// 1. Agreement on "usable as-is" (Gwet's AC1, "yes, as it is" vs other answers), added to the agreement table with item counts.
// 2. Usable-as-is shares per tier with the most active rater of the language removed, with that rater alone, and without raters
//    who caught under half of their planted copies; paired item-bootstrap 95% CIs for the differences the text quotes.
// 3. 95% CI for the top-ranked-output rate; a shuffled-metric baseline for tie-calibrated pairwise accuracy.
// 4. The Yoruba premium split into its price part and its usable-share part.
{
  const RS = A.rng(20261216), q = (xs, p) => xs[Math.min(xs.length - 1, Math.max(0, Math.floor(p * xs.length)))];
  const ciOf = (xs) => { const v = xs.filter((x) => x != null && Number.isFinite(x)).sort((a, b) => a - b); return v.length ? [q(v, 0.025), q(v, 0.975)] : [null, null]; };
  const boot = (units, stat, reps = REPS) => { const out = []; for (let i = 0; i < reps; i++) { const s = []; for (let j = 0; j < units.length; j++) s.push(units[Math.floor(RS() * units.length)]); out.push(stat(s)); } return ciOf(out); };

  // 1. usable-as-is agreement
  const grp = new Map(), seen = new Set();
  for (const r of rowsC) { const rk = `${r.item}|${r.version}|${r.rater}`; if (seen.has(rk)) continue; seen.add(rk); const k = `${r.item}|${r.version}`; (grp.get(k) || grp.set(k, []).get(k)).push(r); }
  const useAgr = {};
  for (const L of grp.values()) if (L.length >= 2 && L[0].reliance && L[1].reliance) (useAgr[L[0].task] ??= []).push(L);
  const useStat = {};
  for (const [t, L] of Object.entries(useAgr)) {
    const byI = new Map(); for (const l of L) (byI.get(l[0].item) || byI.set(l[0].item, []).get(l[0].item)).push(l);
    const st = (S) => A.gwetAC1(S.map((l) => l.map((r) => r.reliance === 'yes')));
    useStat[t] = { ac1: st(L), ci: boot([...byI.values()], (s) => st(s.flat()), 1000), raw: L.filter((l) => (l[0].reliance === 'yes') === (l[1].reliance === 'yes')).length / L.length, items: byI.size };
  }
  const sg = (x) => f2(x).replace(/^-/, '$-$');
  const agrTab = (L) => `\\begin{tabular}{@{}lrrrrrr@{}}\n\\toprule\n & & & \\multicolumn{2}{c}{0--100 score} & \\multicolumn{2}{c}{AC1} \\\\\n\\cmidrule(lr){4-5}\\cmidrule(lr){6-7}\nTask & Items & Outputs & $\\alpha$ & $z$-$\\alpha$ & Meaning & Usable \\\\\n\\midrule\n${L.map((a) => `${tl(a.task)} & ${a.n_items} & ${a.n_versions} & ${sg(a.score.alpha)} & ${sg(a.z_score?.alpha)} & ${sg(a.meaning.ac1)} & ${sg(useStat[a.task]?.ac1)} \\\\`).join('\n')}\n\\bottomrule\n\\end{tabular}\n`;
  W('tab-agreement.tex', agrTab(agr.filter((a) => /^(eng-(hau|ibo|yor)|(hau|ibo|yor)-eng|asr-(hau|yor))$/.test(a.task))), '\\columnwidth');
  W('tab-agreement-full.tex', agrTab(agr), '\\columnwidth');
  for (const t of ['eng-hau', 'hau-eng', 'eng-yor', 'yor-eng', 'asr-hau', 'asr-yor', 'eng-ibo', 'ibo-eng']) if (useStat[t]) { M(`useAcOne${camel(t)}`, f2(useStat[t].ac1)); M(`useRawAgree${camel(t)}`, pc(useStat[t].raw)); }
  const mainUse = ['eng-hau', 'hau-eng', 'eng-yor', 'yor-eng', 'asr-hau', 'asr-yor'].map((t) => useStat[t]?.ac1).filter((x) => x != null);
  M('useAcOneMin', f2(Math.min(...mainUse))); M('useAcOneMax', f2(Math.max(...mainUse)));
  // Limitations numbers (not typed by hand): double-rated items per language, meaning-error AC1 ranges, harm answers per language
  { const raters = new Map(); for (const r of rowsC) { if (r.is_reference) continue; (raters.get(`${r.language}|${r.item}`) || raters.set(`${r.language}|${r.item}`, new Set()).get(`${r.language}|${r.item}`)).add(r.rater); }
    for (const [lang, key] of [['hausa', 'Hau'], ['igbo', 'Ibo'], ['yoruba', 'Yor']]) M(`nDouble${key}`, String([...raters].filter(([k, v]) => k.startsWith(lang + '|') && v.size > 1).length));
    const mAc = (ts) => ts.map((t) => agr.find((a) => a.task === t)?.meaning?.ac1).filter((x) => x != null);
    const strong = mAc(['eng-hau', 'hau-eng', 'asr-hau', 'asr-yor']), yorMt = mAc(['eng-yor', 'yor-eng']);
    M('meanAcOneStrongMin', f2(Math.min(...strong))); M('meanAcOneStrongMax', f2(Math.max(...strong)));
    M('meanAcOneYorMtMin', f2(Math.min(...yorMt))); M('meanAcOneYorMtMax', f2(Math.max(...yorMt)));
    const hz = (ts) => { const v = rowsC.filter((r) => !r.is_reference && ts.includes(r.task) && r.meaning_error); return v.length ? v.filter((r) => r.harm === 'yes').length / v.length : null; };
    for (const [key, ts] of [['Hau', ['eng-hau', 'asr-hau']], ['Yor', ['eng-yor', 'asr-yor']]]) { // outputs in the language (into-language translation, speech); unanswered counts as not yes
      const per = ts.map((t) => hz([t])).filter((x) => x != null);
      M(`harmYes${key}Min`, pc(Math.min(...per))); M(`harmYes${key}Max`, pc(Math.max(...per)));
    }
    M('harmYesIbo', pc(hz(['eng-ibo'])));
  }

  // 2. rater sensitivity
  const byLang = new Map(); for (const r of rowsC) { if (r.is_reference) continue; const m = byLang.get(r.language) || byLang.set(r.language, new Map()).get(r.language); m.set(r.rater, (m.get(r.rater) || 0) + 1); }
  const topRater = new Map([...byLang].map(([l, m]) => { const [rt, n] = [...m].sort((a, b) => b[1] - a[1])[0]; const tot = [...m.values()].reduce((a, b) => a + b, 0); return [l, { rater: rt, share: n / tot }]; }));
  for (const [l, k] of [['hausa', 'Hau'], ['igbo', 'Ibo'], ['yoruba', 'Yor']]) if (topRater.get(l)) M(`topRaterShare${k}`, pc(topRater.get(l).share));
  const pl = new Map(); for (const r of valid) if (r.is_planted) { const x = pl.get(r.rater) || pl.set(r.rater, [0, 0]).get(r.rater); x[0] += r.planted_caught ? 1 : 0; x[1]++; }
  const lowCatch = new Set([...pl].filter(([, [c, n]]) => c / n < 0.5).map(([rt]) => rt));
  M('nLowCatchRaters', String(lowCatch.size));
  const VARIANTS = [['all', 'All ratings', () => true], ['noTop', 'Without the most active rater', (r) => r.rater !== topRater.get(r.language)?.rater], ['topOnly', 'Most active rater only', (r) => r.rater === topRater.get(r.language)?.rater], ['noLow', 'Without raters who caught $<$50\\% of planted copies', (r) => !lowCatch.has(r.rater)]];
  const TIERS = ['frontier', 'commercial', 'open_mid', 'open_small', 'national'];
  const cells = (task, keep) => { // per item: slot -> [yes, n]
    const it = new Map();
    for (const r of rowsC) {
      if (r.task !== task || r.is_reference || !keep(r)) continue;
      for (const m of r.models) { const sl = resSlot.get(`${task}|${m}`); if (!sl) continue; const o = it.get(r.item) || it.set(r.item, {}).get(r.item); const c = (o[sl] ??= [0, 0]); c[0] += r.reliance === 'yes' ? 1 : 0; c[1]++; }
    }
    return [...it.values()];
  };
  const shareOf = (U, sl) => { let y = 0, n = 0; for (const u of U) if (u[sl]) { y += u[sl][0]; n += u[sl][1]; } return n ? y / n : null; };
  const SENS = [['eng-hau', 'frontier', 'commercial'], ['eng-yor', 'frontier', 'commercial'], ['asr-hau', 'frontier', 'open_small'], ['asr-yor', 'frontier', 'open_small']];
  const rowsOut = [];
  for (const [task, a, bb] of SENS) for (const [vk, vl, keep] of VARIANTS) {
    const U = cells(task, keep); if (!U.length) continue;
    const d = shareOf(U, a) - shareOf(U, bb), ci = boot(U, (s) => shareOf(s, a) - shareOf(s, bb));
    const dTxt = `${(100 * d).toFixed(0)} [${(100 * ci[0]).toFixed(0)}, ${(100 * ci[1]).toFixed(0)}]`;
    M(`useDiff${camel(task)}${vk[0].toUpperCase()}${vk.slice(1)}`, dTxt.replace(/-/g, '\\ensuremath{-}'));
    rowsOut.push({ task, vk, vl, n: U.length, shares: TIERS.map((sl) => shareOf(U, sl)), dTxt });
  }
  const TL = { 'eng-hau': 'eng$\\to$hau', 'eng-yor': 'eng$\\to$yor', 'asr-hau': 'Hausa ASR', 'asr-yor': '\\Yoruba{} ASR' };
  const VL = { all: 'All ratings', noTop: 'Without top rater', topOnly: 'Top rater only', noLow: 'Without low-catch raters' };
  W('tab-sensitivity.tex', `\\begin{tabular}{@{}llrrrrrrl@{}}\n\\toprule\nTask & Ratings & Items & Front. & Comm. & Mid & Small & Nat. & Gap [95\\% CI] \\\\\n\\midrule\n${SENS.map(([task, a, bb]) => rowsOut.filter((r) => r.task === task && (r.vk === 'all' || r.vk === 'noLow')).map((r, i) => `${i ? '' : TL[task]} & ${VL[r.vk]} & ${r.n} & ${r.shares.map((x) => pc(x)).join(' & ')} & ${r.dTxt.replace(/-/g, '$-$')} \\\\`).join('\n')).join('\n\\midrule\n')}\n\\bottomrule\n\\end{tabular}\n`, '\\textwidth');
  const minItems = (vk) => Math.min(...rowsOut.filter((r) => r.vk === vk).map((r) => r.n));
  M('nItemsNoTopMin', String(minItems('noTop')));

  // 3a. CI for the top-ranked-output rate (Hausa and Yoruba, speech and translation together)
  if (topErr) for (const [mode, pre] of [['any', 'topErr'], ['all', 'topErrAll']]) {
    const L = (topErr[`${mode}Items`] || []).filter((x) => /^(asr-(hau|yor)|eng-(hau|yor)|(hau|yor)-eng)$/.test(x.task));
    for (const [f, mac] of [['top', 'Top'], ['rand', 'Random']]) { const c = boot(L, (s) => s.reduce((a, x) => a + x[f], 0) / s.length); M(`${pre}All${mac}CI`, `${(100 * c[0]).toFixed(1)}--${(100 * c[1]).toFixed(1)}`); }
  }
  // 3b. shuffled-metric baseline for acc_eq on FLORES+ pairs: chrF++ values permuted within each item, eps cross-fitted as for real metrics
  if (metricMaps.chrfpp) {
    const uS = us.filter((u) => SETS.Flores(u.task)), keys = [...metricMaps.chrfpp.keys()], byItem = new Map();
    for (const k of keys) { const it = k.split('|')[0]; (byItem.get(it) || byItem.set(it, []).get(it)).push(k); }
    const accs = [];
    for (let s = 0; s < 20; s++) {
      const R2 = A.rng(1000 + s), mp = new Map();
      for (const ks of byItem.values()) { const vals = ks.map((k) => metricMaps.chrfpp.get(k)); for (let i = vals.length - 1; i > 0; i--) { const j = Math.floor(R2() * (i + 1)); [vals[i], vals[j]] = [vals[j], vals[i]]; } ks.forEach((k, i) => mp.set(k, vals[i])); }
      const a = rq1Accuracy(uS, mp, { controlOf, reps: 1 }); if (a) accs.push(a.acc);
    }
    M('rqOneShuffledAcc', f2(accs.reduce((a, b) => a + b, 0) / accs.length));
  }
  // 5. Why agreement is low: share of 0-100 scores at 80 or above (ceiling), and what the eng-yor meaning-error disagreements are
  const hs = ['eng-hau', 'hau-eng', 'eng-yor', 'yor-eng', 'asr-hau', 'asr-yor'].map((t) => { const v = rowsC.filter((r) => r.task === t && r.score != null); return v.filter((r) => r.score >= 80).length / v.length; });
  M('highScoreMin', pc(Math.min(...hs))); M('highScoreMax', pc(Math.max(...hs)));
  const dis = [...grp.values()].filter((L) => L.length >= 2 && L[0].task === 'eng-yor' && L[0].meaning_error !== L[1].meaning_error);
  const omit = dis.filter((L) => (L[0].meaning_error ? L[0] : L[1]).labels.includes('missing')).length;
  M('yorOmitShare', pc(omit / dis.length)); M('yorOmitN', String(omit)); M('yorMeaningDisN', String(dis.length));
  // 4. Yoruba premium per reliable output = price ratio x usable-share ratio
  const uF = (t) => { const v = rowsC.filter((r) => r.task === t && !r.is_reference && r.models.some((m) => resSlot.get(`${t}|${m}`) === 'frontier')); return v.filter((r) => r.reliance === 'yes').length / v.length; };
  M('premiumYorUsablePart', (100 * (uF('eng-hau') / uF('eng-yor') - 1)).toFixed(0));
  W('numbers.tex', mac.join('\n') + '\n');
}
globalThis.writeTopErr?.();
W('tost.tex', rq2.map((r) => (r.n ? `% ${r.task}: ${r.a} − ${r.b}, n=${r.n} paired items\n${r.task === 'eng-hau' ? 'Into Hausa' : 'Into Yoruba'}, the mean paired difference is ${f2(r.diff)} points (90\\% CI ${f2(r.ci90[0])} to ${f2(r.ci90[1])}; $n=${r.n}$ items), so the two systems are ${r.equivalent ? 'equivalent' : 'not shown to be equivalent'} within the $\\pm${r.margin}$-point margin.` : `% ${r.task}: no paired items`)).join('\n') + '\n');

writeFileSync(join(outDir, 'results.json'), JSON.stringify({ generated: new Date().toISOString(), form_version: A.FORM_VERSION, reps: REPS, results: res, rqOne: Object.fromEntries(Object.entries(rqOne).map(([k, v]) => [k, { ...v, metrics: Object.fromEntries(Object.entries(v.metrics).map(([m, x]) => [m, { ...x, perItem: undefined }])) }])), agreement: agr, quality: qc, label_validity: val, rq1, rq2, rq3 }, null, 1));
console.log(`wrote ${outDir}: numbers.tex, tab-qc.tex, tab-agreement.tex, tab-labels.tex, tab-ranking.tex, tab-rq1.tex, fig-rq1.tex, tab-speech.tex, tab-deploy.tex, tab-toperr.tex, tost.tex, results.json (${rows.length} rows, ${res.length} tasks${seg ? `, ${seg.length} segments` : ', no segments.csv'})`);
