#!/usr/bin/env python3
"""Figure 2: usable as is per deployment tier, English->Hausa and English->Yoruba, with the cost per
1,000 usable outputs for the two paid translation APIs.

Usage: python3 scripts/plot-fig-cost.py <folder containing generated/>
Reads generated/results-v4.json (scripts/paper-numbers-usable.py) and generated/numbers.tex (prices and costs from
scripts/paper-tables.mjs); writes figures/fig-cost.pdf. Every value drawn comes from those two files.
"""
import json, math, re, sys, matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt

P = sys.argv[1]
R = json.load(open(f'{P}/generated/results-v4.json'))
N = dict(re.findall(r'\\newcommand\{\\(\w+)\}\{([^}]*)\}', open(f'{P}/generated/numbers.tex').read()))

plt.rcParams.update({'font.family': 'serif', 'font.serif': ['Times New Roman', 'Times', 'DejaVu Serif'], 'font.size': 8,
                     'axes.spines.top': False, 'axes.spines.right': False, 'axes.linewidth': 0.6,
                     'xtick.major.width': 0.6, 'ytick.major.width': 0.6, 'pdf.fonttype': 42, 'savefig.bbox': 'tight',
                     'savefig.pad_inches': 0.02})
TIERS = [('gemini-3.1-pro', 'Gemini 3.1 Pro', 'Frontier'), ('google-translate', 'Google Translate', 'Commercial'),
         ('afriqueqwen-9b', 'AfriqueQwen 9B', None), ('nllb-200-3.3b', 'NLLB-200 3.3B', None), ('n-atlas', 'N-ATLaS', None)]
PANELS = [('eng-hau', 'EngHau', '(a) English$\\to$Hausa'), ('eng-yor', 'EngYor', '(b) English$\\to$Yorùbá')]
HI, INK, MUTED = '#0072B2', '#14201E', '#8A9491'

fig, axs = plt.subplots(2, 1, figsize=(3.3, 2.75), sharex=True)
for ax, (task, tk, title) in zip(axs, PANELS):
    ref = R[f'{task}|REF']['use'] * 100
    ax.axvline(ref, ls='--', lw=0.7, color=MUTED, zorder=0)
    ax.text(ref + 1, len(TIERS) - 0.15, 'benchmark reference', ha='left', va='bottom', fontsize=6.2, color=MUTED)
    for i, (m, name, tier) in enumerate(TIERS):
        y = len(TIERS) - 1 - i; d = R[f'{task}|{m}']
        c = HI if tier else INK
        ax.plot([100 * d['lo'], 100 * d['hi']], [y, y], color=c, lw=1.0, solid_capstyle='butt')
        ax.plot(100 * d['use'], y, 'o', color=c, ms=4.2, mec='white', mew=0.5, zorder=3)
        lab = f"{math.floor(100 * d['use'] + 0.5)}%"   # round half up, as the generated macros
        if tier:
            lab += f"   \\${N[f'dep{tk}{tier}Cost']} per 1,000 usable"
        ax.text(100 * d['hi'] + 1.5, y, lab.replace('\\$', '$\\$$'), va='center', fontsize=6.8, color=c)
    ax.set_yticks(range(len(TIERS))); ax.set_yticklabels([t[1] for t in TIERS][::-1], fontsize=7.2)
    for tl, (_, _, tier) in zip(ax.get_yticklabels(), TIERS[::-1]):
        tl.set_color(HI if tier else INK)
    ax.set_ylim(-0.6, len(TIERS) + 0.25)
    ax.set_title(title, loc='left', fontsize=8, fontweight='bold', pad=2)
    ax.tick_params(axis='y', length=0)
axs[-1].set_xlim(20, 112); axs[-1].set_xticks([20, 40, 60, 80, 100])
axs[-1].set_xlabel('Outputs native speakers rated usable as is (%)', fontsize=7.5)
fig.tight_layout(h_pad=0.6)
fig.savefig(f'{P}/figures/fig-cost.pdf')
fig.savefig(f'{P}/figures/fig-cost.png', dpi=250)
print('wrote figures/fig-cost.pdf')
