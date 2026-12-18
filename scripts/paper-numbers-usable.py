#!/usr/bin/env python3
"""Usable-as-is shares, near-ties, reference comparisons and the per-rater check.

Usage: python3 scripts/paper-numbers-usable.py <exports-dir> <lineup.json> <outdir>
  <exports-dir>: folder holding analysis.csv
  <lineup.json>: data/screening/lineup.json (benchmark screening scores: FLORES+ devtest chrF++, FLEURS test WER)
  <outdir>:      output folder

Writes numbers-v4.tex (\\newcommand macros) and tab-usable.tex (appendix table with 95% item-bootstrap intervals).
Counting rules match scripts/paper-tables.mjs: counted, non-excluded, non-planted ratings; an output shared by
several systems (identical text, shown once) counts for each of them; harm = meaning error flagged as able to
cause real harm. Standard library only, fixed seed.
"""
import csv, json, math, random, sys, collections as C

IN, LINEUP, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
random.seed(20261218)
B = 2000

rows = [x for x in csv.DictReader(open(f'{IN}/analysis.csv')) if x['counted'] == '1' and x['excluded'] != '1']
main = [x for x in rows if x['is_planted'] == '0']

SYS = {'gemini-3.1-pro': 'Gemini', 'google-translate': 'Google', 'nllb-200-3.3b': 'Nllb', 'afriqueqwen-9b': 'AfriqueQwen',
       'n-atlas': 'Natlas', 'omniasr-llm-1b': 'Omni', 'clear-w2vbert': 'Clear', 'ncair': 'Ncair',
       'gpt-transcribe': 'GptTranscribe', 'africanvoice-large': 'AfricanVoice', 'REF': 'Ref'}
NAME = {'gemini-3.1-pro': 'Gemini 3.1 Pro', 'google-translate': 'Google Translate', 'nllb-200-3.3b': 'NLLB-200 3.3B',
        'afriqueqwen-9b': 'AfriqueQwen 9B', 'n-atlas': 'N-ATLaS', 'omniasr-llm-1b': 'OmniASR-LLM 1B',
        'clear-w2vbert': 'CLEAR w2v-BERT', 'ncair': 'NCAIR', 'gpt-transcribe': 'gpt-transcribe',
        'africanvoice-large': 'AfricanVoice', 'REF': 'Benchmark reference'}
TASKS = ['eng-hau', 'hau-eng', 'eng-yor', 'yor-eng', 'eng-ibo', 'ibo-eng', 'asr-hau', 'asr-yor']
TASKMAC = {'eng-hau': 'EngHau', 'hau-eng': 'HauEng', 'eng-yor': 'EngYor', 'yor-eng': 'YorEng', 'eng-ibo': 'EngIbo',
           'ibo-eng': 'IboEng', 'asr-hau': 'AsrHau', 'asr-yor': 'AsrYor'}
TASKLAB = {'eng-hau': 'English$\\to$Hausa', 'hau-eng': 'Hausa$\\to$English', 'eng-yor': 'English$\\to$\\Yoruba{}',
           'yor-eng': '\\Yoruba{}$\\to$English', 'eng-ibo': 'English$\\to$Igbo', 'ibo-eng': 'Igbo$\\to$English',
           'asr-hau': 'Hausa speech', 'asr-yor': '\\Yoruba{} speech'}

mac = []
def M(k, v): mac.append(f'\\newcommand{{\\{k}}}{{{v}}}')
def pc(x): return str(math.floor(100 * x + 0.5))   # round half up, as JavaScript Math.round in paper-tables.mjs
def comma(n): return f'{n:,}'

# ---- scale -------------------------------------------------------------------------------------------------------
M('vNRatings', comma(len(rows)))                                    # every counted output rating, incl. references and planted checks
M('vNJudgements', comma(3 * len(rows)))                             # three answers per output rating: score, what is wrong, reliance
M('vNItems', comma(len({x['item'] for x in main})))
M('vNOutputsRated', comma(len({(x['item'], x['version']) for x in rows})))           # same basis as vNRatings (incl. planted checks)
M('vNOutputsNoPlanted', comma(len({(x['item'], x['version']) for x in main})))
M('vNRaters', str(len({x['rater'] for x in rows})))
M('vNRaterLangHau', str(len({x['rater'] for x in rows if x['language'] == 'hausa'})))
M('vNRaterLangIbo', str(len({x['rater'] for x in rows if x['language'] == 'igbo'})))
M('vNRaterLangYor', str(len({x['rater'] for x in rows if x['language'] == 'yoruba'})))
tk = lambda f: len({x['item'] for x in main if f(x['task'])})
M('vNItemsMt', str(tk(lambda t: t in TASKS and not t.startswith('asr'))))          # FLORES+ devtest, six directions
M('vNItemsAsr', str(tk(lambda t: t.startswith('asr'))))                             # FLEURS test, Hausa and Yoruba
M('vNItemsInhouse', str(tk(lambda t: t.endswith('-inhouse') and 'pcm' not in t)))   # unpublished everyday sentences
M('vNItemsPcm', str(tk(lambda t: 'pcm' in t)))                                      # exploratory Nigerian Pidgin
M('vNRaterLangPcm', str(len({x['rater'] for x in rows if 'pcm' in x['task']})))
M('vNPlantedItems', str(len({x['item'] for x in rows if x['is_planted'] == '1'})))
_r = C.defaultdict(set)
for x in main: _r[x['item']].add(x['rater'])
M('vNDoubleItems', str(sum(len(v) > 1 for v in _r.values())))
M('vNReferenceRatings', comma(sum(x['is_reference'] == '1' for x in main)))
secs = [float(x['seconds_per_version']) for x in rows if x['seconds_per_version']]
M('vHoursRating', f'{sum(secs) / 3600:.0f}')
_h = C.defaultdict(float)
for x in rows:
    if x['task'] in TASKS and x['seconds_per_version']: _h[x['task']] += float(x['seconds_per_version'])
M('vHoursTaskMin', f'{min(_h.values()) / 3600:.0f}'); M('vHoursTaskMax', f'{max(_h.values()) / 3600:.0f}')   # rating time per task (about 100 items, all tiers)
M('vMedianSeconds', f'{sorted(secs)[len(secs) // 2]:.0f}')

# ---- per task x system --------------------------------------------------------------------------------------------
by = C.defaultdict(lambda: C.defaultdict(list))   # (task, sys) -> item -> [rating rows]
for x in main:
    if x['task'] not in TASKS: continue
    for m in (['REF'] if x['is_reference'] == '1' else x['models'].split('|')):
        by[(x['task'], m)][x['item']].append(x)

def rate(d, f):
    v = [f(r) for its in d.values() for r in its]
    return sum(v) / len(v)

def boot(d, f):
    items = list(d); s = []
    for _ in range(B):
        v = [f(r) for i in random.choices(items, k=len(items)) for r in d[i]]
        s.append(sum(v) / len(v))
    s.sort(); return s[int(.025 * B)], s[int(.975 * B) - 1]

USE = lambda r: r['reliance'] == 'yes'
MEAN = lambda r: r['meaning_error'] == '1'
HARM = lambda r: r['meaning_error'] == '1' and r['harm'] == 'yes'

lin = json.load(open(LINEUP))['lineup']
bench = {(x['task'], x['model']): (x.get('screen') or {}) for x in lin if x.get('rated')}

stats = {}
for (t, m), d in by.items():
    if m not in SYS: continue
    s = dict(use=rate(d, USE), mean=rate(d, MEAN), harm=rate(d, HARM), n=sum(len(v) for v in d.values()), items=len(d))
    s['use_ci'] = boot(d, USE)
    sc = bench.get((t, m), {})
    s['bench'] = sc.get('value'); s['bench_lenient'] = sc.get('lenient')
    stats[(t, m)] = s
    k = TASKMAC[t] + SYS[m]
    M(f'vUse{k}', pc(s['use'])); M(f'vMeaning{k}', pc(s['mean'])); M(f'vHarm{k}', pc(s['harm']))
    if s['bench'] is not None: M(f'vBench{k}', f"{s['bench']:.1f}")

# ---- headline derived numbers -------------------------------------------------------------------------------------
g = lambda t, m, f='use': stats[(t, m)][f]
# English->Hausa: three systems within under one chrF++ point on FLORES+ devtest
tie = ['gemini-3.1-pro', 'google-translate', 'nllb-200-3.3b']
bs = [g('eng-hau', m, 'bench') for m in tie]; us = [g('eng-hau', m) for m in tie]; hs = [g('eng-hau', m, 'harm') for m in tie]
M('vTieEngHauChrfSpread', f'{max(bs) - min(bs):.1f}')
M('vTieEngHauUseGap', str(int(pc(max(us))) - int(pc(min(us)))))
M('vTieEngHauHarmRatio', f'{max(hs) / min(hs):.0f}')
# Hausa speech: Gemini and OmniASR within under one WER point on FLEURS test
M('vTieAsrHauWerGap', f"{abs(g('asr-hau', 'gemini-3.1-pro', 'bench') - g('asr-hau', 'omniasr-llm-1b', 'bench')):.1f}")
M('vTieAsrHauUseGap', str(int(pc(g('asr-hau', 'gemini-3.1-pro'))) - int(pc(g('asr-hau', 'omniasr-llm-1b')))))
# English->Yoruba: Gemini and Google within under one chrF++ point; usable rates also close (benchmarks and raters agree)
M('vTieEngYorChrfGap', f"{g('eng-yor', 'gemini-3.1-pro', 'bench') - g('eng-yor', 'google-translate', 'bench'):.1f}")
# best system vs the benchmark's own reference, per translation direction
mt = [t for t in TASKS if not t.startswith('asr')]
beat = 0
for t in mt:
    best = max((m for (tt, m) in stats if tt == t and m != 'REF'), key=lambda m: g(t, m))
    M(f'vBest{TASKMAC[t]}', NAME[best]); M(f'vBestUse{TASKMAC[t]}', pc(g(t, best)))
    beat += g(t, best) > g(t, 'REF')
M('vRefBeatDirs', str(beat)); M('vRefDirs', str(len(mt)))
# a widely used speech API
gt = [g(t, 'gpt-transcribe') for t in ('asr-hau', 'asr-yor')]
M('vGptTranscribeUseMax', pc(max(gt)))

# ---- what potential-harm flags are (system outputs, eight core tasks) ----------------------------------------------------
hf = [x for x in main if x['task'] in TASKS and x['is_reference'] == '0' and HARM(x)]
lab = C.Counter(l for x in hf for l in x['labels'].split('|'))
M('vHarmN', str(len(hf)))
M('vHarmShareMeaning', pc(lab['meaning'] / len(hf)))      # meaning wrong or opposite
M('vHarmShareMissing', pc(lab['missing'] / len(hf)))      # something left out or added
M('vHarmShareHausa', pc(sum(x['language'] == 'hausa' for x in hf) / len(hf)))

# ---- per-rater direction check --------------------------------------------------------------------------------------
PAIRS = [('eng-hau', 'gemini-3.1-pro', 'google-translate'), ('eng-hau', 'gemini-3.1-pro', 'nllb-200-3.3b'),
         ('asr-hau', 'gemini-3.1-pro', 'omniasr-llm-1b'), ('asr-hau', 'gemini-3.1-pro', 'gpt-transcribe'),
         ('asr-yor', 'gemini-3.1-pro', 'gpt-transcribe')]
cases = same = 0; prows = []
for t, a, b in PAIRS:
    pooled = g(t, a) - g(t, b)
    per = C.defaultdict(lambda: {a: [], b: []})
    for x in main:
        if x['task'] == t and x['is_reference'] == '0':
            for m in x['models'].split('|'):
                if m in (a, b): per[x['rater']][m].append(USE(x))
    diffs = [sum(v[a]) / len(v[a]) - sum(v[b]) / len(v[b]) for v in per.values() if len(v[a]) >= 10 and len(v[b]) >= 10]
    cases += len(diffs); same += sum((d > 0) == (pooled > 0) for d in diffs)
    prows.append((t, a, b, pooled, diffs))
M('vRaterDirCases', str(cases)); M('vRaterDirSame', str(same))

# ---- appendix table ---------------------------------------------------------------------------------------------------
L = ['% Generated by scripts/paper-numbers-usable.py. Do not edit by hand.',
     '\\begin{tabular}{@{}llrrrrr@{}}', '\\toprule',
     'Task & System & Benchmark & Usable as is (95\\% CI) & Meaning error & Potential harm & $n$ \\\\', '\\midrule']
for t in TASKS:
    ms = sorted((m for (tt, m) in stats if tt == t), key=lambda m: (m == 'REF', -g(t, m)))
    for i, m in enumerate(ms):
        s = stats[(t, m)]; b = '--' if s['bench'] is None else f"{s['bench']:.1f}"
        L.append(f"{TASKLAB[t] if i == 0 else ''} & {NAME[m]} & {b} & {pc(s['use'])} ({pc(s['use_ci'][0])}--{pc(s['use_ci'][1])}) & {pc(s['mean'])} & {pc(s['harm'])} & {s['n']} \\\\")
    L.append('\\midrule' if t != TASKS[-1] else '\\bottomrule')
L.append('\\end{tabular}')
L.append('% Benchmark: chrF++ on FLORES+ devtest (translation) or strict WER on FLEURS test (speech), from the screening run.')

open(f'{OUT}/numbers-v4.tex', 'w').write('% Generated by scripts/paper-numbers-usable.py from analysis.csv. Do not edit by hand.\n' + '\n'.join(mac) + '\n')
open(f'{OUT}/tab-usable.tex', 'w').write('\n'.join(L) + '\n')
json.dump({f'{t}|{m}': dict(use=s['use'], lo=s['use_ci'][0], hi=s['use_ci'][1], harm=s['harm'], meaning=s['mean'], n=s['n'], bench=s['bench'])
           for (t, m), s in stats.items()}, open(f'{OUT}/results-v4.json', 'w'), indent=1)   # for figure scripts

# ---- console summary for checking -------------------------------------------------------------------------------------
print(f'{len(mac)} macros; per-rater cases {same}/{cases} same direction')
for t, a, b, pooled, diffs in prows:
    print(f'  {t} {a} - {b}: pooled {100 * pooled:+.0f}; raters {[round(100 * d) for d in diffs]}')
for t in TASKS:
    print(t, ' | '.join(f"{SYS[m]} {pc(stats[(t, m)]['use'])}" for m in sorted((m for (tt, m) in stats if tt == t), key=lambda m: -g(t, m))))
