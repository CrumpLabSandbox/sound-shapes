// Subtext round 1: the page shell. Each experiment is a module in js/st1/
// with the same small interface (build, enter, leave, tick, draw, key).

import { AU, audio, el, report } from './st1/core.js';
import nextdoor from './st1/nextdoor.js';
import windowExp from './st1/window.js';
import clap from './st1/clap.js';
import slices from './st1/slices.js';
import outthere from './st1/outthere.js';

const $ = (id) => document.getElementById(id);
const EXPS = [nextdoor, windowExp, clap, slices, outthere];
const NAMES = Object.fromEntries(EXPS.map((e) => [e.id, e.name]));
let cur = null;

// What every experiment uses to talk to the listener.
const ui = {
  say(html) { $('trial').innerHTML = html; },
  status(text) { $('status').textContent = text; },
  label(text) { $('shapeName').textContent = text; },
  where(text) { $('where').textContent = text; },
  answers(list) {
    const box = $('answers');
    box.innerHTML = '';
    for (const [label, fn, cls] of list) box.append(el('button', { text: label, class: cls || '', onclick: fn }));
  },
  ask(placeholder, onDone) {
    const box = $('answers');
    box.innerHTML = '';
    const input = el('input', { type: 'text', placeholder, style: 'flex:1;min-width:200px;font:inherit;background:var(--bg);color:var(--text);border:1px solid var(--line);border-radius:6px;padding:6px 10px' });
    const done = () => onDone(input.value.trim());
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') done(); });
    box.append(input, el('button', { text: 'Done', class: 'primary', onclick: done }), el('button', { text: 'Skip', onclick: () => onDone('') }));
    input.focus();
  },
  audio,
};

function select(exp) {
  if (cur) cur.leave();
  cur = exp;
  document.querySelectorAll('#modes .mode').forEach((b) => b.classList.toggle('on', b.dataset.id === exp.id));
  $('ctrl').innerHTML = '';
  $('answers').innerHTML = '';
  ui.say('');
  ui.status('');
  ui.label('');
  ui.where('');
  $('modeAbout').innerHTML = exp.about;
  const n = report.data.notes[exp.id] || {};
  $('felt').value = n.felt || '';
  $('keep').value = n.keep || '';
  $('notes').value = n.text || '';
  exp.build($('ctrl'), ui);
  exp.enter(ui);
  try { localStorage.setItem('subtextRound1Tab', exp.id); } catch { /* fine */ }
}

for (const exp of EXPS) {
  $('modes').append(el('button', { class: 'mode', 'data-id': exp.id, html: `<b>${exp.name}</b><span>${exp.blurb}</span>`, onclick: () => select(exp) }));
}

for (const id of ['felt', 'keep']) $(id).addEventListener('change', () => report.note(cur.id, id, $(id).value));
$('notes').addEventListener('input', () => report.note(cur.id, 'text', $('notes').value));

function showResults() {
  const rows = report.data.results.slice(-8).reverse();
  $('results').innerHTML = rows.length
    ? '<tr><th>Experiment</th><th>Result</th></tr>' + rows.map((r) => `<tr><td>${NAMES[r.page] || r.page}</td><td>${r.summary}</td></tr>`).join('')
    : '<tr><td class="hint">No results yet.</td></tr>';
}
document.addEventListener('report-changed', showResults);
showResults();

$('copy').addEventListener('click', async () => {
  const text = report.text(NAMES);
  try {
    await navigator.clipboard.writeText(text);
    $('copied').textContent = `Copied (${text.length} characters).`;
  } catch {
    const ta = el('textarea', { rows: 8, style: 'width:100%;font-size:11px' });
    ta.value = text;
    $('copied').textContent = 'Could not reach the clipboard. Select and copy this:';
    $('copied').after(ta);
    ta.select();
  }
});
$('clear').addEventListener('click', () => { if (confirm('Clear every result and note on this page?')) { report.clear(); select(cur); } });

$('stop').addEventListener('click', () => { cur.leave(); cur.enter(ui); });
$('vol').addEventListener('input', () => {
  $('volOut').textContent = Math.round($('vol').value * 100) + '%';
  if (AU.vol) AU.vol.gain.setTargetAtTime(+$('vol').value, AU.ctx.currentTime, 0.03);
});

// ---------- Keys, pointer, drawing ----------

const typing = (e) => ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName) && e.target.type !== 'range' && e.target.type !== 'checkbox';
addEventListener('keydown', (e) => {
  if (typing(e) || e.metaKey || e.ctrlKey) return;
  if (cur.key && cur.key(e.code, true, e.repeat)) e.preventDefault();
});
addEventListener('keyup', (e) => { if (cur.key) cur.key(e.code, false, false); });

const stage = $('stage');
const g = stage.getContext('2d');
function pointer(kind, e) {
  if (!cur.pointer) return;
  const r = stage.getBoundingClientRect();
  cur.pointer(kind, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
}
stage.addEventListener('pointerdown', (e) => { stage.setPointerCapture(e.pointerId); pointer('down', e); });
stage.addEventListener('pointermove', (e) => pointer('move', e));
stage.addEventListener('pointerup', (e) => pointer('up', e));

let last = performance.now();
function frame(t) {
  const dt = Math.min(0.1, (t - last) / 1000);
  last = t;
  const r = stage.getBoundingClientRect();
  const dpr = Math.min(2, devicePixelRatio || 1);
  const W = Math.round(r.width * dpr), H = Math.round(r.height * dpr);
  if (stage.width !== W || stage.height !== H) { stage.width = W; stage.height = H; }
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, W, H);
  if (cur) {
    try { cur.tick(dt); cur.draw(g, W, H, dpr); } catch (err) { console.error(err); }
  }
  requestAnimationFrame(frame);
}
// Sound must keep its timing when the tab is hidden, so the tick also runs
// on a timer; whichever fires first does the work.
setInterval(() => { if (document.hidden && cur) { const t = performance.now(); const dt = Math.min(0.1, (t - last) / 1000); last = t; try { cur.tick(dt); } catch (err) { console.error(err); } } }, 30);

let first = EXPS[0];
try { first = EXPS.find((e) => e.id === localStorage.getItem('subtextRound1Tab')) || first; } catch { /* fine */ }
select(first);
requestAnimationFrame(frame);

window.subtext1 = { EXPS, report, AU, get cur() { return cur; } };
