// Tests for scripts/paper-rq1.mjs on synthetic data with known answers.
import { rq1Accuracy, humanHuman, metricVsRaters, pairedDiff, seededRng } from './paper-rq1.mjs';
let pass = 0, fail = 0;
const ok = (c, msg) => { if (c) pass++; else { fail++; console.log('FAIL', msg); } };

const R = seededRng(5), units = [], rows = [];
const models = ['m1', 'm2', 'm3', 'm4', 'ctl'];
for (let i = 0; i < 120; i++) {
  for (const [k, m] of models.entries()) {
    const q = R() * 100;
    units.push({ item: `i${i}`, version: `v${k}`, task: 'eng-hau', models: [m], is_reference: false, score: q });
    rows.push({ item: `i${i}`, version: `v${k}`, task: 'eng-hau', models: [m], is_reference: false, is_planted: false, rater: 'a', submitted_at: '1', score: q });
    if (i < 40) rows.push({ item: `i${i}`, version: `v${k}`, task: 'eng-hau', models: [m], is_reference: false, is_planted: false, rater: 'b', submitted_at: '2', score: q + (R() - 0.5) * 20 });
  }
}
const controlOf = (t, m) => m === 'ctl';
const exact = new Map(units.map((u) => [`${u.item}|${u.version}`, u.score]));
const noise = new Map(units.map((u) => [`${u.item}|${u.version}`, R() * 100]));
const inverted = new Map(units.map((u) => [`${u.item}|${u.version}`, -u.score]));

const a1 = rq1Accuracy(units, exact, { controlOf, reps: 200 });
ok(a1 && a1.acc > 0.99, `metric equal to the ratings: accuracy ${a1?.acc}`);
ok(a1.n_items === 120 && a1.n_pairs === 120 * 6, `control left out: 4 candidates give 6 pairs per item (${a1.n_pairs})`);
const a2 = rq1Accuracy(units, noise, { controlOf, reps: 200 });
ok(a2.acc > 0.3 && a2.acc < 0.65, `random metric near chance: ${a2.acc}`);
const a3 = rq1Accuracy(units, inverted, { controlOf, reps: 200 });
ok(a3.acc < 0.05, `reversed metric near zero: ${a3.acc}`);
ok(rq1Accuracy(units, inverted, { controlOf, higherBetter: false, reps: 200 }).acc > 0.99, 'higherBetter=false flips a lower-is-better metric');
ok(a1.ci[0] <= a1.acc && a1.acc <= a1.ci[1] + 1e-9, 'interval contains the estimate');
ok(Array.isArray(a1.eps) && a1.eps.length === 2, 'eps cross-fitted per half');
const withCtl = rq1Accuracy(units, exact, { reps: 50 });
ok(withCtl.n_pairs === 120 * 10, 'with the control: 5 versions give 10 pairs');

const hh = humanHuman(rows, { controlOf });
ok(hh.size === 40, `double-rated items found: ${hh.size}`);
const hhAcc = new Map([...hh].map(([k, v]) => [k, v.acc]));
const hm = [...hhAcc.values()].reduce((x, y) => x + y, 0) / hh.size;
ok(hm > 0.6 && hm < 1, `human-human accuracy with noisy second rater: ${hm.toFixed(2)}`);
const vs = metricVsRaters(hh, exact, a1.eps);
const d = pairedDiff(vs, hhAcc, { reps: 200 });
ok(d && d.diff > 0, `metric equal to rater 1 beats rater 2 against rater 1: ${d?.diff?.toFixed(2)}`);
ok(pairedDiff(new Map([['x', 1]]), new Map([['x', 0]])) === null, 'too few items gives null');

console.log(`paper RQ1: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
