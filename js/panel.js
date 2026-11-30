// The synthesizer panel: presets and one control per synth setting.
// Shared by every page.


const WAVES = ['Sine', 'Triangle', 'Saw', 'Square', 'Pulse'];
const DEFAULTS = {
  wave: [2, 2, 2], oct: [0, 0, 0], fine: [0, 7, -7], lvl: [1, 0, 0],
  noise: 0, cutoff: 3000, reso: 0.2, envAmt: 0, key: 0, drive: 0.1,
  fa: 0.005, fd: 0.3, fs: 0.5, fr: 0.2,
  aa: 0.005, ad: 0.2, as: 1, ar: 0.12,
  glide: 12, vol: 0.6,
};
const PRESETS = {
  'Bright saw': {},
  'Pure sine': { wave: [0, 0, 0], cutoff: 12000, reso: 0, drive: 0 },
  'Hollow square': { wave: [3, 3, 3], cutoff: 2200, reso: 0.3 },
  'Three oscillators': { lvl: [1, 0.8, 0.7], oct: [0, 0, -1], cutoff: 2600, reso: 0.25, drive: 0.25 },
  'Resonant pluck': { cutoff: 700, reso: 0.65, envAmt: 3, fd: 0.15, fs: 0.1, ad: 0.25, as: 0.6 },
  'Soft triangle': { wave: [1, 1, 1], lvl: [1, 0.5, 0], cutoff: 5000, reso: 0.05, aa: 0.03, ar: 0.3 },
};
const P = structuredClone(DEFAULTS);

const hz = (v) => (v >= 1000 ? `${(v / 1000).toFixed(1)} kHz` : `${Math.round(v)} Hz`);
const sec = (v) => (v < 1 ? `${Math.round(v * 1000)} ms` : `${v.toFixed(2)} s`);
export const pct = (v) => `${Math.round(v * 100)}%`;
const time = (key, label) => ({ key, label, min: 0.001, max: 3, log: true, fmt: sec });

const oscGroup = (o) => ({
  title: `Oscillator ${o + 1}`,
  items: [
    { key: 'wave', idx: o, label: 'Wave', choices: WAVES },
    { key: 'oct', idx: o, label: 'Octave', choices: ['-2', '-1', '0', '+1', '+2'], offset: -2 },
    { key: 'fine', idx: o, label: 'Fine tune', min: -50, max: 50, fmt: (v) => `${Math.round(v)} ct` },
    { key: 'lvl', idx: o, label: 'Level', min: 0, max: 1, fmt: pct },
  ],
});

const GROUPS = [
  oscGroup(0), oscGroup(1), oscGroup(2),
  {
    title: 'Mixer',
    items: [
      { key: 'noise', label: 'Noise', min: 0, max: 1, fmt: pct },
      { key: 'drive', label: 'Overload', min: 0, max: 1, fmt: pct },
    ],
  },
  {
    title: 'Filter',
    items: [
      { key: 'cutoff', label: 'Cutoff', min: 100, max: 16000, log: true, fmt: hz },
      { key: 'reso', label: 'Emphasis', min: 0, max: 1, fmt: pct },
      { key: 'envAmt', label: 'Contour amount', min: 0, max: 5, fmt: (v) => `${v.toFixed(1)} oct` },
      { key: 'key', label: 'Follow pitch', min: 0, max: 1, fmt: pct },
    ],
  },
  { title: 'Filter contour', items: [time('fa', 'Attack'), time('fd', 'Decay'), { key: 'fs', label: 'Sustain', min: 0, max: 1, fmt: pct }, time('fr', 'Release')] },
  { title: 'Loudness contour', items: [time('aa', 'Attack'), time('ad', 'Decay'), { key: 'as', label: 'Sustain', min: 0, max: 1, fmt: pct }, time('ar', 'Release')] },
  {
    title: 'Glide and output',
    items: [
      { key: 'glide', label: 'Glide', min: 1, max: 500, log: true, fmt: (v) => `${Math.round(v)} ms` },
      { key: 'vol', label: 'Volume', min: 0, max: 1, fmt: pct },
    ],
  },
];

let synth = null;
const getP = (it) => (it.idx === undefined ? P[it.key] : P[it.key][it.idx]);
const setP = (it, v) => {
  if (it.idx === undefined) P[it.key] = v;
  else P[it.key][it.idx] = v;
  synth.setParams(structuredClone(P));
};
const syncers = [];

export function buildSynthPanel(synth_, root, sel, extra = {}) {
  synth = synth_;
  Object.assign(P, extra);
  for (const g of GROUPS) {
    const box = document.createElement('div');
    box.className = 'group';
    box.innerHTML = `<h4>${g.title}</h4>`;
    const knobs = document.createElement('div');
    knobs.className = 'knobs';
    for (const it of g.items) {
      const row = document.createElement('label');
      row.className = 'row';
      row.append(it.label + ' ');
      if (it.choices) {
        const sel = document.createElement('select');
        it.choices.forEach((c, i) => sel.add(new Option(c, i + (it.offset || 0))));
        sel.onchange = () => setP(it, Number(sel.value));
        syncers.push(() => { sel.value = getP(it); });
        row.append(sel);
      } else {
        const out = document.createElement('output');
        const inp = document.createElement('input');
        inp.type = 'range';
        inp.min = 0;
        inp.max = 1;
        inp.step = 0.001;
        const toV = (t) => (it.log ? it.min * Math.pow(it.max / it.min, t) : it.min + (it.max - it.min) * t);
        const toT = (v) => (it.log ? Math.log(v / it.min) / Math.log(it.max / it.min) : (v - it.min) / (it.max - it.min));
        inp.oninput = () => {
          const v = toV(Number(inp.value));
          out.textContent = it.fmt(v);
          setP(it, v);
        };
        syncers.push(() => {
          inp.value = toT(getP(it));
          out.textContent = it.fmt(getP(it));
        });
        row.append(out, inp);
      }
      knobs.append(row);
    }
    box.append(knobs);
    root.append(box);
  }
  Object.keys(PRESETS).forEach((n) => sel.add(new Option(n, n)));
  sel.onchange = () => {
    Object.assign(P, structuredClone(DEFAULTS), structuredClone(PRESETS[sel.value]));
    synth.setParams(structuredClone(P));
    syncers.forEach((f) => f());
  };
  syncers.forEach((f) => f());
  synth.setParams(structuredClone(P));
}
