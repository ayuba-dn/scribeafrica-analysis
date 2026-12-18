// Statistics checks with no server: hand-computed values, reference implementations, and a small Monte Carlo
// of interval coverage and false winners. Usage: node scripts/test-analysis.mjs
import * as A from '../src/rater/analysis.js';

let fails = 0, passes = 0;
const check = (ok, msg) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); if (ok) passes++; else fails++; };
const near = (a, b, tol = 1e-3) => a != null && Math.abs(a - b) <= tol;

console.log('== Flags (form f4)');
const cases = [
  [{ err: ['none'], use: 'yes' }, { meaning: false, usable: true, surface: false, caught: false }],
  [{ err: ['grammar'], use: 'fix' }, { meaning: false, usable: true, surface: true, caught: false }],
  [{ err: ['tone', 'spelling'], use: 'no' }, { meaning: false, usable: false, surface: true, caught: true }],
  [{ err: ['numbers'], use: 'yes' }, { meaning: true, usable: false, surface: false, caught: true }],
  [{ err: ['unclear'], use: 'fix' }, { meaning: false, usable: true, surface: true, caught: false }],
];
for (const [o, w] of cases) check(A.meaningError(o) === w.meaning && A.usable(o) === w.usable && A.surfaceOnly(o) === w.surface && A.plantedCaught(o) === w.caught, `labels ${o.err.join('+')} / reliance ${o.use}: meaning ${w.meaning}, usable ${w.usable}, surface-only ${w.surface}, planted caught ${w.caught}`);
check(A.LABELS.transcription.includes('spelling') && !A.LABELS.translation.includes('harm') && !A.LABELS.transcription.includes('harm'), 'f4 label sets: harm is a follow-up, transcripts have a spelling label');

console.log('== Agreement (hand-computed)');
check(near(A.alphaIntervalFast([[1, 2], [3, 3]]), 1 - 2 / (22 / 3)), `interval alpha on [[1,2],[3,3]] = ${A.alphaIntervalFast([[1, 2], [3, 3]]).toFixed(4)} (hand: 0.7273)`);
check(near(A.alphaNominal([[1, 1], [0, 0], [1, 0], [0, 0]]), 1 - 2 / (30 / 7)), `nominal alpha = ${A.alphaNominal([[1, 1], [0, 0], [1, 0], [0, 0]]).toFixed(4)} (hand: 0.5333)`);
check(near(A.gwetAC1([[1, 1], [0, 0], [1, 0], [0, 0]]), (0.75 - 0.46875) / 0.53125), `Gwet AC1 = ${A.gwetAC1([[1, 1], [0, 0], [1, 0], [0, 0]]).toFixed(4)} (hand: 0.5294)`);

console.log('== Metrics (reference values from sacreBLEU 2.x and hand counts)');
check(near(A.chrfpp('the cat sat on the mat', 'the cat sat on a mat'), 67.4443505016402, 1e-6), 'chrF++ matches sacreBLEU sentence_chrf(word_order=2): 67.4444');
check(near(A.chrfpp('Birtaniya ta dasa bama bamai a teku.', 'Birtaniya ta saka nakiyoyi a ruwan kasa.'), 36.95171866840912, 1e-6), 'chrF++ on a Hausa pair matches sacreBLEU: 36.9517');
check(near(A.wer('a b c', 'a x c'), 100 / 3), 'WER: one substitution in three words = 33.3');
check(A.wer('Ọ̀rọ̀ náà dára', 'oro naa dara', true) === 0 && A.wer('Ọ̀rọ̀ náà dára', 'oro naa dara') === 100, 'lenient WER ignores tone marks and underdots; strict WER counts them');
check(A.wer('ƙasa ɗaya', 'kasa daya', true) === 0, 'lenient WER folds Hausa hooked letters');

console.log('== Metric–human pairwise accuracy (Deutsch et al. 2023, hand example)');
const us = [{ item: 'i', version: 'a', score: 80 }, { item: 'i', version: 'b', score: 60 }, { item: 'i', version: 'c', score: 60 }];
const pa = A.pairwiseAccuracy(us, [{ item: 'i', version: 'a', m: 0.9 }, { item: 'i', version: 'b', m: 0.5 }, { item: 'i', version: 'c', m: 0.6 }], 'm', { reps: 10 });
check(pa.acc === 1 && near(pa.eps, 0.1) && pa.n_pairs === 3 && near(pa.human_ties, 1 / 3, 1e-3), `tie-calibrated accuracy 1.0 at ε=${pa.eps} (a human tie is matched by a metric gap ≤ ε)`);
const pw = A.pairwiseAccuracy(us, [{ item: 'i', version: 'a', w: 10 }, { item: 'i', version: 'b', w: 40 }, { item: 'i', version: 'c', w: 40 }], 'w', { higherBetter: false, reps: 10 });
check(pw.acc === 1 && pw.eps === 0, 'lower-is-better metrics (WER) are flipped before comparing');

console.log('== Model results on a tiny hand dataset');
const row = (o) => ({ counted: true, excluded: false, is_planted: false, is_reference: false, task: 'eng-hau', type: 'translation', language: 'hausa', labels: [], reliance: 'yes', usable: true, meaning_error: false, nothing_wrong: true, surface_only: false, harm: null, z: 0, seconds_per_version: 10, adjudicated: false, rating: o.item + o.rater, ...o });
const tiny = [
  row({ item: 'i1', version: 'a', models: ['X'], rater: 'R1', score: 80 }), row({ item: 'i1', version: 'b', models: ['Y'], rater: 'R1', score: 50, usable: false, meaning_error: true, labels: ['meaning'], reliance: 'no', nothing_wrong: false }),
  row({ item: 'i2', version: 'a', models: ['X'], rater: 'R1', score: 70 }), row({ item: 'i2', version: 'a', models: ['X'], rater: 'R2', score: 90 }), row({ item: 'i2', version: 'b', models: ['Y'], rater: 'R1', score: 60 }), row({ item: 'i2', version: 'b', models: ['Y'], rater: 'R2', score: 40 }),
  row({ item: 'i2', version: 'p', models: [], is_planted: true, rater: 'R1', score: 0 }), row({ item: 'i2', version: 'r', models: [], is_reference: true, rater: 'R1', score: 95 }),
  row({ item: 'i3', version: 'a', models: ['X', 'Y'], rater: 'R3', score: 66, excluded: true }),
];
const tr = A.modelResults(tiny, { reps: 50, minItems: 1 })[0];
const X = tr.models.find((m) => m.model === 'X'), Y = tr.models.find((m) => m.model === 'Y');
check(X.score === 80 && X.n_items === 2, `X: mean of item means (80, mean(70, 90) = 80) = ${X.score}; the excluded rating is left out`);
check(Y.score === 50 && Y.usable === 0.5 && Y.meaning === 0.5, `Y: score ${Y.score}, usable ${Y.usable}, meaning error ${Y.meaning} (hand: 50, 0.5, 0.5)`);
check(tr.reference?.score === 95 && !tr.models.some((m) => m.model === '__reference__'), 'the reference is reported apart from the models; planted copies are dropped');
const tp = tr.pairs.find((p) => p.a === 'X' && p.b === 'Y');
check(tp.win_a === 1 && tp.score.diff === 30, `within-item: X beats Y on both items (win rate ${tp.win_a}, paired difference ${tp.score.diff})`);
const ad = A.units([row({ item: 'j', version: 'a', models: ['X'], rater: 'R1', score: 20, adjudicated: true, adj_score: 75, adj_usable: true, adj_meaning_error: false }), row({ item: 'j', version: 'a', models: ['X'], rater: 'R2', score: 90, adjudicated: true, adj_score: 75, adj_usable: true, adj_meaning_error: false })])[0];
check(ad.score === 75 && ad.usable === 1, 'an adjudicated final replaces the two raters’ mean');
const t1 = A.tost([1, 2, 3].flatMap((i) => [{ item: `i${i}`, models: ['A'], score: 70 + i }, { item: `i${i}`, models: ['B'], score: 69 + i }]), 'A', 'B', { reps: 100 });
check(t1.diff === 1 && t1.equivalent, 'TOST: a constant 1-point difference is equivalent within ±5');

console.log('== Monte Carlo (200 simulated studies, 100 items, true means 70, 70, 60)');
const R = A.rng(99), g = () => { const u = R() || 1e-9; return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * R()); };
let cover = 0, falseWin = 0, power = 0; const SIMS = 200;
for (let s = 0; s < SIMS; s++) {
  const rows = [];
  for (let i = 0; i < 100; i++) { const d = g() * 8; for (const [m, q] of [['P', 70], ['Q', 70], ['S', 60]]) rows.push(row({ item: `i${i}`, version: m, models: [m], rater: `R${i % 5}`, score: Math.max(0, Math.min(100, q + d + g() * 10)) })); }
  const t = A.modelResults(rows, { reps: 300, seed: s + 1 })[0], S = t.models.find((m) => m.model === 'S');
  if (S.score_ci[0] <= 60 && 60 <= S.score_ci[1]) cover++;
  if (t.verdict.status === 'clear') falseWin++;
  if (t.models.at(-1).model === 'S' && t.models.filter((m) => m.model !== 'S').every((m) => { const p = t.pairs.find((x) => (x.a === m.model && x.b === 'S') || (x.b === m.model && x.a === 'S')); return p.score.p_holm < 0.05; })) power++;
}
check(cover / SIMS >= 0.9 && cover / SIMS <= 0.99, `95% CI covers the true mean in ${(100 * cover / SIMS).toFixed(0)}% of studies`);
check(falseWin / SIMS <= 0.08, `a “clear” winner between two truly tied models in ${(100 * falseWin / SIMS).toFixed(1)}% of studies (Holm, α = 0.05)`);
check(power / SIMS >= 0.9, `a true 10-point gap is detected in ${(100 * power / SIMS).toFixed(0)}% of studies`);

console.log('\n== Instruction set, usability pass (u1) and reader study (r1)');
check(A.taskOf({ collection: 'eng-hau-instr' }) === 'eng-hau-instr' && A.taskLanguage('eng-yor-instr') === A.taskLanguage('eng-yor') && /instruction set/.test(A.taskLabel('eng-ibo-instr')) && A.TASK_ORDER.includes('asr-ibo'), 'task keys: eng-<lang>-instr recognised, labelled "(instruction set)"; asr-ibo in the task order');
{ const rows = []; const lu = ['P', 'Q', 'C'].map((m, k) => ({ task: 'eng-hau-instr', model: m, slot: ['frontier', 'open', 'control'][k] }));
  for (let i = 0; i < 30; i++) for (const [m, q] of [['P', 80], ['Q', 60], ['C', 10]]) rows.push(row({ task: 'eng-hau-instr', item: `x${i}`, version: m, models: [m], rater: `R${i % 4}`, score: q + (i % 7) }));
  const all = A.modelResults(rows, { lineup: lu, reps: 50 })[0], prim = A.modelResults(rows, { lineup: lu, reps: 50, excludeSlots: A.PRIMARY_EXCLUDE })[0];
  check(all.models.length === 3 && !all.excluded?.length, 'default results (and the published file) still rank every model, the control included');
  check(prim.models.map((m) => m.model).join() === 'P,Q' && prim.excluded.length === 1 && prim.excluded[0].model === 'C' && !prim.pairs.some((p) => p.a === 'C' || p.b === 'C'), 'primary results leave the control out of the ranking and the pairs, and report it separately'); }
{ const items = [0, 1, 2, 3].map((i) => ({ id: `u${i}`, type: 'usability', language: 'hausa', source_id: `I${i}`, systems: { u: { models: ['m'], slot: 'frontier' } }, need: 2 }));
  const ans = [['yes', 'yes'], ['no', 'no'], ['fix', 'fix'], ['yes', 'fix']];
  const ratings = ans.flatMap((p, i) => p.map((a, k) => ({ id: `r${i}${k}`, item: `u${i}`, rater: `R${k}`, slot: k + 1, counted: true, answers: { u1: { use: a } } })));
  const ur = A.usabilityRows({ items, ratings }), ag = A.usabilityAgreement(ur, { reps: 10 })[0];
  // interval α on levels [[2,2],[0,0],[1,1],[2,1]]: Do = 2·1/8·... computed by the same routine as the hand-checked case above
  check(ur.length === 8 && ur.every((r) => r.n_judgements === 2 && r.instruction), 'usability rows: one per judgement, with instruction and judgement count');
  check(near(ag.interval.alpha, A.alphaIntervalFast([[2, 2], [0, 0], [1, 1], [2, 1]]), 1e-3) && ag.raw === 0.75 && ag.n_items === 4, `usability agreement on yes = 2 / fix = 1 / no = 0: α ${ag.interval.alpha}, raw 0.75`); }
{ const forms = ['A', 'B'], V = A.READER_VERSIONS.length, cnt = {};
  for (let s = 0; s < forms.length * V; s++) { const { form, row: r } = A.readerSlot(s, forms, V); A.readerPlan(['i1', 'i2', 'i3'].map((x) => form + x), { row: r, seed: s }).forEach((p) => { cnt[`${p.instr}|${p.version}`] = (cnt[`${p.instr}|${p.version}`] || 0) + 1; }); }
  check(Object.keys(cnt).length === 6 * V && Object.values(cnt).every((c) => c === 1), `Latin square: ${forms.length * V} readers see every instruction in every version exactly once`);
  check(A.readerPlan(['a', 'b'], { mode: 'reference' }).every((p) => p.version === 'reference') && A.readerPlan(['a', 'b'], { mode: 'notext' }).every((p) => p.version === 'none'), 'pilot modes: reference readers see the reference, no-text readers see nothing'); }
const tq = { answer_type: 'typed-number', key: 2.5 }, cq = { answer_type: 'choice', key: 'b' };
check(A.scoreAnswer(tq, '2,5') && A.scoreAnswer(tq, ' 2.50 ') && !A.scoreAnswer(tq, '25') && !A.scoreAnswer(tq, '2.5 tablets') && !A.scoreAnswer(tq, 'cant'), 'typed numbers scored numerically (2,5 = 2.50 = 2.5); words and "can\'t tell" never correct');
check(A.scoreAnswer(cq, 'b') && !A.scoreAnswer(cq, 'a') && !A.scoreAnswer({ ...cq, key: 'cant' }, 'cant'), 'choices scored by option key; "can\'t tell" never correct');

console.log(`\n${passes} passed, ${fails} failed.`);
process.exit(fails ? 1 : 0);
