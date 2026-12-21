import { CODE, PROSIGNS, KOCH, timing, schedule, tokenize, align, decode, KeyTimer, callsign, qso, norm, pick } from './morse.js';
import { WORDS, ABBR, QCODES, PROS } from './data.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const sleep = ms => new Promise(r => setTimeout(r, ms));
const sum = a => a.reduce((x, y) => x + y, 0);
const pct = x => Math.round(x * 100) + '%';
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, Number(x) || lo));

function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v === true) e.setAttribute(k, '');
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  e.append(...kids.flat().filter(k => k != null && k !== false));
  return e;
}
const codeEl = code => h('span',
  { class: 'code', role: 'img', 'aria-label': [...code].map(x => (x === '.' ? 'dit' : 'dah')).join(' ') },
  [...code].map(x => h('i', { class: x === '.' ? 'di' : 'da' })));

// ---------- stored state (this browser only)
const KEY = 'morse-trainer-v1';
const DEF = { cwpm: 20, ewpm: 10, swpm: 15, tone: 600, vol: 60, level: 2, auto: true, mycall: '', keyer: 'straight', swap: false, hint: true, visual: false, separate: false };
const blank = () => ({ set: { ...DEF }, chars: {}, recent: [], hist: [], days: {}, send: { n: 0, ok: 0 } });
let st = blank();

function adopt(j) {
  if (!j || typeof j !== 'object' || typeof j.set !== 'object') return false;
  st = { ...blank(), ...j, set: { ...DEF, ...j.set } };
  return true;
}
try { adopt(JSON.parse(localStorage.getItem(KEY))); } catch {}
let saveT;
const flush = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch {} };
const save = () => { clearTimeout(saveT); saveT = setTimeout(flush, 400); };
addEventListener('pagehide', flush);

// ---------- audio: one oscillator, keyed by its gain
let ctx, osc, gain, playTok = 0, timers = [], playEnd = null;
function audio() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    osc = ctx.createOscillator();
    gain = ctx.createGain();
    gain.gain.value = 0;
    osc.connect(gain).connect(ctx.destination);
    osc.start();
  }
  if (ctx.state === 'suspended') ctx.resume();
  osc.frequency.cancelScheduledValues(0);
  osc.frequency.value = st.set.tone;
  return ctx;
}
const loud = () => 0.9 * (st.set.vol / 100) ** 2;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
function lamp(on, mark = '') {
  const visual = view === 'recognize' && st.set.visual;
  $('#lamp').classList.toggle('on', on && (visual || !reducedMotion.matches));
  if (view === 'recognize') {
    $('#rec-signal .lamp').classList.toggle('on', on);
    $('#rec-signal .code').dataset.mark = mark;
  }
}
function toneAt(t, d) {
  const g = gain.gain, v = loud(), r = Math.min(0.005, d / 3);
  g.setValueAtTime(0, t);
  g.linearRampToValueAtTime(v, t + r);
  g.setValueAtTime(v, t + d - r);
  g.linearRampToValueAtTime(0, t + d);
}
function keyTone(on) {
  if (!ctx && !on) return;
  audio();
  gain.gain.cancelScheduledValues(0);
  gain.gain.setTargetAtTime(on ? loud() : 0, ctx.currentTime, 0.003);
  lamp(on);
}
function stop() {
  playTok++;
  timers.forEach(clearTimeout);
  timers = [];
  keyTone(false);
  if (playEnd) { const f = playEnd; playEnd = null; f(false); }
}
function errorTone() {
  stop();
  const t = audio().currentTime + 0.02;
  osc.frequency.setValueAtTime(320, t);
  osc.frequency.exponentialRampToValueAtTime(160, t + 0.2);
  toneAt(t, 0.2);
}
// Plays text. Resolves true at the end, false if anything stopped it first.
function play(text, { c = st.set.cwpm, e = st.set.ewpm, lead = 0.1, onmark } = {}) {
  stop();
  const a = audio(), tok = playTok;
  const s = schedule(text, timing(c, Math.min(e, c)), a.currentTime + lead);
  const at = (t, fn) => timers.push(setTimeout(() => tok === playTok && fn(), (t - a.currentTime) * 1000));
  for (const x of s.tones) {
    toneAt(x.t, x.d);
    at(x.t, () => lamp(true, x.mark));
    at(x.t + x.d, () => lamp(false));
  }
  if (onmark) for (const m of s.marks) at(m.end, () => onmark(m));
  return new Promise(res => {
    playEnd = res;
    at(s.end + 0.03, () => { playEnd = null; res(true); });
  });
}

// ---------- shared drill state
const active = () => KOCH.slice(0, st.set.level);
const cs = c => st.chars[c] || (st.chars[c] = { n: 0, k: 0, acc: 0.5, rt: 1.5 });
// Weak, slow and new characters come up more often.
const weight = c => {
  const s = cs(c);
  return 0.4 + (1 - s.acc) * 3 + clamp((s.rt - 0.5) / 1.5, 0, 1) + (s.n < 10 ? 1.5 : 0);
};
function pickChar(set, not) {
  const pool = set.length > 2 ? set.filter(c => c !== not) : set;
  let r = Math.random() * sum(pool.map(weight));
  for (const c of pool) if ((r -= weight(c)) <= 0) return c;
  return pool[pool.length - 1];
}
const ready = () => st.set.level < KOCH.length && st.recent.length >= 40 && sum(st.recent) >= 36;
function addChar() {
  st.set.level++;
  st.recent = [];
  save();
  syncSettings();
  renderRec();
  return KOCH[st.set.level - 1];
}
const WORDLIST = [...new Set([...WORDS, ...Object.keys(ABBR), ...Object.keys(QCODES)])];
function wordPool(learned) {
  const set = active();
  return learned ? WORDLIST.filter(w => [...w].every(c => set.includes(c))) : WORDLIST;
}
function group(n) {
  let g = '', p;
  for (const set = active(); n--;) g += p = pickChar(set, p);
  return g;
}
function log(e) {
  st.hist.unshift({ d: Date.now(), ...e });
  st.hist.length = Math.min(st.hist.length, 30);
  save();
}

// ---------- Recognize: one character, one keypress
const rec = { on: false, run: 0, cur: null, t0: 0, done: true, n: 0, ok: 0, rts: 0 };
const rank = c => (/[A-Z]/.test(c) ? 0 : /\d/.test(c) ? 1 : 2);
function recIdle() {
  recShow('', '', [st.set.visual ? 'Press Start to watch the signal.' : 'Press Start to hear a character.']);
}

function renderRec() {
  const set = active();
  const keys = [...set].sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : 1));
  $('#rec-keys').replaceChildren(...keys.map(c =>
    h('button', { type: 'button', class: 'key', 'data-c': c, onclick: () => recAnswer(c) }, c)));
  $('#rec-set').textContent = set.join(' ');
  $('#rec-level').textContent = `${set.length} of ${KOCH.length}`;
  if (!rec.on) recIdle();
  recStats();
}
function recStats() {
  const r = st.recent, k = sum(r);
  $('#rec-sess').textContent = rec.n;
  $('#rec-acc').textContent = rec.n ? pct(rec.ok / rec.n) : '-';
  $('#rec-rt').textContent = rec.ok ? Math.round((rec.rts / rec.ok) * 1000) + ' ms' : '-';
  $('#rec-meter').value = k;
  $('#rec-meter-text').textContent = st.set.level >= KOCH.length ? 'All characters are in play.'
    : r.length < 40 ? `${r.length} of 40 answers with this set` : `${k} of the last 40 right, 36 needed`;
  $('#rec-add').hidden = !ready() || st.set.auto;
}
function recShow(text, cls = '', note = []) {
  const e = $('#rec-show');
  e.textContent = text;
  e.className = 'big ' + cls;
  $('#rec-msg').replaceChildren(...note);
}
async function intro(chars, run) {
  for (const c of chars) {
    recShow(c, 'new', ['New character', codeEl(CODE[c])]);
    const done = await play(`${c} ${c} ${c}`, { e: Math.min(st.set.ewpm, 10), lead: 0.6 });
    if (!done || rec.run !== run) return false;
    await sleep(700);
    if (rec.run !== run) return false;
  }
  return true;
}
async function recStart() {
  Object.assign(rec, { on: true, cur: null, done: true, n: 0, ok: 0, rts: 0 });
  const run = ++rec.run;
  $('#rec-go').textContent = 'Stop';
  $('#rec-replay').disabled = false;
  $('#rec-keys').focus();
  recStats();
  const fresh = active().filter(c => !cs(c).n);
  if (fresh.length && fresh.length <= 3 && !(await intro(fresh, run))) return;
  recNext(run);
}
function recStop() {
  if (!rec.on) return;
  rec.on = false;
  rec.run++;
  rec.cur = null;
  stop();
  $('#rec-go').textContent = 'Start';
  $('#rec-replay').disabled = true;
  recIdle();
}
async function recNext(run) {
  rec.cur = pickChar(active(), rec.cur);
  rec.done = false;
  rec.t0 = 0;
  recShow('?');
  if ((await play(rec.cur, { lead: 0.25 })) && rec.run === run && !rec.done) rec.t0 = performance.now();
}
function recReplay() {
  if (!rec.on || rec.done || !rec.cur) return;
  rec.t0 ||= performance.now();
  play(rec.cur);
}
async function recAnswer(ch) {
  if (!rec.on || rec.done || !rec.cur) return;
  rec.done = true;
  const run = rec.run, c = rec.cur, ok = ch === c, s = cs(c);
  // Response time runs from the end of the character; answering early counts as zero.
  const rt = rec.t0 ? Math.min(5, (performance.now() - rec.t0) / 1000) : 0;
  s.n++;
  s.k += +ok;
  s.acc += (+ok - s.acc) * 0.15;
  if (ok) s.rt += (rt - s.rt) * 0.2;
  else if (active().includes(ch)) cs(ch).acc *= 0.93;
  st.recent.push(+ok);
  if (st.recent.length > 40) st.recent.shift();
  rec.n++;
  rec.ok += +ok;
  if (ok) rec.rts += rt;
  save();
  recStats();
  for (const b of $$('#rec-keys button')) {
    const cls = b.dataset.c === c ? 'ok' : b.dataset.c === ch ? 'bad' : '';
    if (cls) { b.classList.add(cls); setTimeout(() => b.classList.remove(cls), ok ? 300 : 1200); }
  }
  const next = async () => {
    if (rec.run !== run) return;
    if (ready() && st.set.auto && !(await intro([addChar()], run))) return;
    recNext(run);
  };
  if (ok) {
    recShow(c, 'ok');
    setTimeout(next, 300);
  } else {
    recShow(c, 'bad', [
      h('strong', { class: 'bad' }, 'Incorrect. '), `You pressed ${ch}. `,
      h('span', { class: 'replay' }, `Replaying ${c}`, codeEl(CODE[c]))
    ]);
    errorTone();
    await sleep(700);
    if (rec.run !== run || !(await play(c))) return;
    setTimeout(next, 900);
  }
}
$('#rec-go').onclick = () => (rec.on ? recStop() : recStart());
$('#rec-replay').onclick = recReplay;
$('#rec-add').onclick = () => { recStop(); addChar(); recStart(); };

// ---------- Copy: streams scored at the end, or single items answered with Enter
const copy = { on: false, run: 0, src: 'groups', heard: '', pending: false, item: null, n: 0, ok: 0, wpm: 20, peak: 0, adapt: false };
const STREAM = ['groups', 'qso', 'custom'];
const SRC = { groups: 'Groups', words: 'Words', calls: 'Call signs', qso: 'QSO', custom: 'Your text' };
const copySrc = () => $('input[name=src]:checked').value;
const status = t => ($('#copy-status').textContent = t);

function copyUI() {
  const s = copySrc(), stream = STREAM.includes(s);
  $('#copy-len-wrap').hidden = s !== 'groups' && s !== 'qso';
  $('#copy-learned-wrap').hidden = s !== 'words';
  $('#copy-adapt-wrap').hidden = stream;
  $('#copy-custom-wrap').hidden = s !== 'custom';
  $('#copy-check').hidden = !stream;
  $('#copy-check').disabled = !copy.on && !copy.pending;
  $('#copy-go').textContent = copy.on ? 'Stop' : 'Start';
  for (const r of $$('input[name=src]')) r.disabled = copy.on;
}
function streamText(src) {
  const n = +$('#copy-len').value;
  if (src === 'custom') return $('#copy-custom').value;
  if (src === 'qso') return Array.from({ length: n / 10 }, () => qso(st.set.mycall)).join(' ');
  return Array.from({ length: n }, () => group(5)).join(' ');
}
function itemText(src) {
  if (src === 'calls') return callsign();
  const pool = wordPool($('#copy-learned').checked);
  return pool.length >= 8 ? pick(pool) : group(3 + Math.floor(Math.random() * 3));
}
const itemOpts = () => (copy.adapt ? { c: copy.wpm, e: copy.wpm, lead: 0.4 } : { lead: 0.4 });

async function copyStart() {
  const src = copySrc(), run = ++copy.run, inp = $('#copy-in');
  Object.assign(copy, { on: true, src, heard: '', pending: false, item: null, n: 0, ok: 0, peak: 0, wpm: st.set.cwpm, adapt: $('#copy-adapt').checked });
  inp.value = '';
  $('#copy-result').replaceChildren();
  status('');
  if (!STREAM.includes(src)) {
    if (src === 'words' && $('#copy-learned').checked && wordPool(true).length < 8)
      status('Too few words use only your characters so far. Sending short groups instead.');
    copyUI();
    inp.focus();
    copyItem();
    return;
  }
  const text = streamText(src);
  if (!tokenize(text).length) {
    copy.on = false;
    copyUI();
    status('Enter some text to send first.');
    return;
  }
  copyUI();
  inp.focus();
  status('Sending. Type as you hear it.');
  const done = await play(text, { lead: 1.5, onmark: m => (copy.heard += (m.sp ? ' ' : '') + m.ch) });
  if (copy.run !== run) return;
  copy.on = false;
  copy.pending = true;
  copyUI();
  if (done) status('Finished. Press Check to score your copy.');
}
function copyStop() {
  if (!copy.on) return;
  copy.on = false;
  copy.run++;
  stop();
  if (STREAM.includes(copy.src)) {
    copy.pending = !!copy.heard;
    status(copy.pending ? 'Stopped. Press Check to score what was sent.' : '');
  } else {
    if (copy.n) log({ src: copy.src, ok: copy.ok, n: copy.n, c: copy.adapt ? copy.peak : st.set.cwpm, adapt: copy.adapt });
    status(copy.n ? `Session: ${copy.ok} of ${copy.n} right.` : '');
  }
  copyUI();
}
function diffEls(ops) {
  const a = h('p', { class: 'diff' }, h('span', { class: 'lbl' }, 'Sent'));
  const b = h('p', { class: 'diff' }, h('span', { class: 'lbl' }, 'Typed'));
  const show = c => (c === ' ' ? '_' : c);
  for (const o of ops) {
    if (o.a !== undefined) a.append(o.a === o.b ? o.a : h('mark', {}, show(o.a)));
    if (o.b !== undefined) b.append(o.a === o.b ? o.b : h('mark', {}, show(o.b)));
  }
  return [a, b];
}
function copyCheck() {
  if (copy.on) { copy.on = false; copy.run++; stop(); }
  copy.pending = false;
  const strip = s => (copy.src === 'groups' ? s.replace(/ /g, '') : s);
  const sent = strip(norm(copy.heard)), got = strip(norm($('#copy-in').value));
  copy.heard = '';
  copyUI();
  if (!sent) return status('Nothing was sent yet.');
  const r = align(sent, got), c = st.set.cwpm, e = Math.min(st.set.ewpm, c);
  const out = [
    h('p', { class: r.acc >= 0.9 ? 'ok' : '' }, h('strong', {}, `${pct(r.acc)} right.`),
      ` ${r.dist} ${r.dist === 1 ? 'error' : 'errors'} in ${sent.length} characters at ${c}/${e} WPM.`),
    ...diffEls(r.ops)
  ];
  if (copy.src === 'groups' && r.acc >= 0.9 && sent.length >= 50 && st.set.level < KOCH.length) {
    if (st.set.auto) {
      const nc = addChar();
      out.push(h('p', {}, `90% reached, so ${nc}`, codeEl(CODE[nc]), 'joins your set. Meet it in Recognize first.'));
    } else out.push(h('p', {}, '90% reached. Add the next character in Settings when you are ready.'));
  }
  $('#copy-result').replaceChildren(...out);
  status('');
  log({ src: copy.src, acc: r.acc, n: sent.length, c, e });
}
function copyItem() {
  copy.item = itemText(copy.src);
  $('#copy-in').value = '';
  play(copy.item, itemOpts());
}
function copyEnter() {
  if (!copy.item) return;
  const got = norm($('#copy-in').value), run = copy.run;
  if (!got) return void play(copy.item, itemOpts());
  const sent = norm(copy.item), ok = got === sent;
  copy.n++;
  copy.ok += +ok;
  if (copy.adapt) {
    if (ok) copy.peak = Math.max(copy.peak, copy.wpm);
    copy.wpm = clamp(copy.wpm + (ok ? 1 : -1), 5, 60);
  }
  if (ok) stop(); else errorTone();
  copy.item = null;
  status('');
  $('#copy-result').replaceChildren(
    h('p', { class: ok ? 'ok' : 'bad' }, ok ? `Right: ${sent}` : `Sent ${sent}, you typed ${got}`),
    h('p', {}, `${copy.ok} of ${copy.n} right` + (copy.adapt ? `. Next at ${copy.wpm} WPM, best ${copy.peak || '-'}.` : '.')));
  setTimeout(() => copy.run === run && copy.on && copyItem(), ok ? 500 : 1500);
}
$('#copy-go').onclick = () => (copy.on ? copyStop() : copyStart());
$('#copy-check').onclick = copyCheck;
for (const r of $$('input[name=src]')) r.onchange = () => { copy.pending = false; copy.heard = ''; status(''); copyUI(); };
$('#copy-in').addEventListener('keydown', e => {
  if (e.key !== 'Enter' || STREAM.includes(copySrc())) return;
  e.preventDefault();
  copy.on ? copyEnter() : copyStart();
});

// ---------- Send: straight key or iambic keyer, decoded live
const send = { on: false, mode: 'free', target: '', got: '', cur: '', tape: '', hold: false, kt: new KeyTimer(15), down: {}, mem: {}, busy: false, lastEl: '', nextT: 0, t0: 0, last: 0, n: 0, ok: 0, marks: 0 };
const iambic = () => st.set.keyer !== 'straight';
const DIT = ['KeyZ', 'ArrowLeft', 'BracketLeft', 'ControlLeft'], DAH = ['KeyX', 'ArrowRight', 'BracketRight', 'ControlRight'];
function padFor(code) {
  const k = DIT.includes(code) ? 'dit' : DAH.includes(code) ? 'dah' : null;
  if (!iambic()) return k || code === 'Space' ? 'dit' : null;
  return k && st.set.swap ? (k === 'dit' ? 'dah' : 'dit') : k;
}
function sendUI() {
  const ia = iambic(), free = send.mode === 'free';
  $('#pad-dah').hidden = !ia;
  $('#pad-dit').textContent = ia ? 'Dit' : 'Key';
  $('#swap-wrap').hidden = !ia;
  $('#hint-wrap').hidden = free;
  $('.pads').classList.toggle('swap', ia && st.set.swap);
  $('#send-go').textContent = send.on ? 'Stop' : 'Start';
  $('#send-skip').hidden = free;
  $('#send-stage').hidden = free;
  sendShow();
}
function sendShow(cls = '', note) {
  const free = send.mode === 'free', t = $('#send-target');
  t.textContent = send.target;
  t.className = `big ${cls}${send.target.length > 3 ? ' long' : ''}`;
  const hint = st.set.hint && send.target ? tokenize(send.target).filter(k => !k.sp).map(k => codeEl(k.code)) : [];
  $('#send-hint').replaceChildren(...(note ? [note] : hint));
  $('#send-out').textContent = free ? send.tape : send.got;
  $('#send-cur').replaceChildren(...(send.cur ? [codeEl(send.cur)] : []));
  $('#send-wpm').textContent = ia_wpm();
  const ratio = send.kt.ratio;
  $('#send-ratio').textContent = !iambic() && ratio ? ratio.toFixed(1) : '-';
  $('#send-score').textContent = send.n ? `${send.ok} of ${send.n}` : '-';
}
const ia_wpm = () => (iambic() ? `${st.set.swpm} WPM` : send.marks >= 4 ? `${Math.round(send.kt.wpm)} WPM` : '-');

function sendStart() {
  if (send.on) return;
  Object.assign(send, { on: true, kt: new KeyTimer(st.set.swpm), got: '', cur: '', hold: false, n: 0, ok: 0, marks: 0, last: performance.now() });
  audio();
  $('.pads').focus();
  if (send.mode === 'free') sendUI(); else sendNext();
}
function sendStop() {
  if (!send.on) return;
  for (const t of [send.ct, send.wt, send.kTimer, send.jt]) clearTimeout(t);
  Object.assign(send, { on: false, down: {}, mem: {}, busy: false, cur: '', hold: false });
  keyTone(false);
  for (const p of $$('.pad')) p.classList.remove('down');
  sendUI();
}
function sendNext() {
  const pool = wordPool(true);
  send.got = '';
  send.hold = false;
  send.target = send.mode === 'chars' ? pickChar(active(), send.target)
    : send.mode === 'calls' ? callsign() : pick(pool.length >= 8 ? pool : WORDLIST);
  sendUI();
}
function gaps(dit) {
  clearTimeout(send.ct);
  clearTimeout(send.wt);
  send.ct = setTimeout(flushChar, dit * 2);
  send.wt = setTimeout(wordGap, dit * 6);
}
function padDown(k) {
  if (send.down[k]) return;
  if (!send.on) sendStart();
  send.down[k] = true;
  send.last = performance.now();
  $(`#pad-${k}`).classList.add('down');
  if (!iambic()) {
    clearTimeout(send.ct);
    clearTimeout(send.wt);
    send.t0 = performance.now();
    keyTone(true);
  } else if (!send.busy) keyerNext();
  else if (k !== (send.lastEl === '.' ? 'dit' : 'dah')) send.mem[k] = true;
}
function padUp(k) {
  if (!send.down[k]) return;
  send.down[k] = false;
  $(`#pad-${k}`).classList.remove('down');
  if (iambic()) return;
  keyTone(false);
  send.cur = send.kt.mark(performance.now() - send.t0);
  send.marks++;
  gaps(send.kt.dit);
  sendShow();
}
// Iambic keyer. A paddle pressed during an element is remembered. Mode B also
// sends one more alternate element after a squeeze is released.
function keyerNext() {
  const d = send.down, m = send.mem;
  const wd = d.dit || m.dit, wh = d.dah || m.dah;
  const el = wd && wh ? (send.lastEl === '.' ? '-' : '.') : wd ? '.' : wh ? '-' : '';
  send.mem = {};
  if (!el || !send.on) {
    send.busy = false;
    if (send.on) gaps(900 / st.set.swpm);
    return;
  }
  clearTimeout(send.ct);
  clearTimeout(send.wt);
  send.busy = true;
  send.lastEl = el;
  if (st.set.keyer === 'iambicB' && d.dit && d.dah) send.mem[el === '.' ? 'dah' : 'dit'] = true;
  const a = audio(), u = 1.2 / st.set.swpm, dur = el === '-' ? 3 * u : u;
  const t = Math.max(a.currentTime + 0.005, send.nextT);
  toneAt(t, dur);
  send.nextT = t + dur + u;
  setTimeout(() => send.on && lamp(true), (t - a.currentTime) * 1000);
  setTimeout(() => lamp(false), (t + dur - a.currentTime) * 1000);
  send.cur += el;
  send.last = performance.now();
  sendShow();
  send.kTimer = setTimeout(keyerNext, (send.nextT - a.currentTime) * 1000 - 8);
}
function flushChar() {
  if (!send.cur) return;
  const ch = decode(send.cur) || '*';
  send.cur = '';
  send.kt.next();
  if (ch === '<HH>') {
    send.got = '';
    send.tape = send.tape.replace(/\S*\s*$/, '');
  } else if (send.mode === 'free') send.tape = (send.tape + ch).slice(-240);
  else if (!send.hold) return judge(ch);
  sendShow();
}
function wordGap() {
  if (send.mode !== 'free' || !send.tape || send.tape.endsWith(' ')) return;
  send.tape += ' ';
  sendShow();
}
function judge(ch) {
  const want = norm(send.target).replace(/ /g, '');
  send.got += ch;
  const done = send.got === want;
  if (!done && want.startsWith(send.got)) return sendShow();
  send.n++;
  send.ok += +done;
  st.send.n++;
  st.send.ok += +done;
  save();
  send.hold = true;
  sendShow(done ? 'ok' : 'bad', done ? '' : `You sent ${send.got}. Try again.`);
  send.jt = setTimeout(() => {
    if (done) return sendNext();
    send.got = '';
    send.hold = false;
    sendShow();
  }, done ? 500 : 1100);
}
for (const k of ['dit', 'dah']) {
  const p = $(`#pad-${k}`);
  p.addEventListener('pointerdown', e => { e.preventDefault(); p.setPointerCapture(e.pointerId); padDown(k); });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) p.addEventListener(ev, () => padUp(k));
  p.addEventListener('contextmenu', e => e.preventDefault());
}
$('#send-go').onclick = () => (send.on ? sendStop() : sendStart());
$('#send-skip').onclick = () => send.on && sendNext();
$('#send-clear').onclick = () => { send.tape = send.got = send.cur = ''; sendShow(); };
for (const r of $$('input[name=smode]')) r.onchange = () => { sendStop(); send.mode = r.value; send.target = ''; sendUI(); };

// ---------- keyboard
addEventListener('keydown', e => {
  if (e.metaKey || e.altKey) return;
  if (e.key === 'Escape') { recStop(); copyStop(); sendStop(); return; }
  if (/^(TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.type === 'text') return;
  if (view === 'recognize' && rec.on && !e.ctrlKey) {
    const c = e.key.toUpperCase();
    if (e.code === 'Space' && e.target.type !== 'checkbox') { e.preventDefault(); recReplay(); }
    else if (active().includes(c)) { e.preventDefault(); recAnswer(c); }
  } else if (view === 'send' && send.on) {
    const k = padFor(e.code);
    if (k || e.code === 'Space') e.preventDefault();
    if (k && !e.repeat) padDown(k);
  }
});
addEventListener('keyup', e => {
  if (view === 'send' && send.on) {
    const k = padFor(e.code);
    if (k || e.code === 'Space') e.preventDefault();
    if (k) padUp(k);
  } else if (view === 'recognize' && rec.on && e.code === 'Space' && e.target.type !== 'checkbox') e.preventDefault();
});
addEventListener('blur', () => { padUp('dit'); padUp('dah'); });

// ---------- Reference
function renderRef() {
  const mine = new Set(active());
  const cell = (label, code, say, note) => h('button',
    { type: 'button', class: 'ref' + (mine.has(label) ? ' on' : ''), onclick: () => play(say, { e: st.set.cwpm }) },
    h('b', {}, label), codeEl(code), note && h('small', {}, note));
  const chars = test => Object.keys(CODE).filter(test).sort().map(c => cell(c, CODE[c], c));
  const grid = (title, cells) => [h('h3', {}, title), h('div', { class: 'refgrid' }, cells)];
  const defs = (title, map) => [h('h3', {}, title), h('dl', { class: 'defs' }, Object.entries(map).map(([k, v]) =>
    h('div', {}, h('dt', {}, h('button', { type: 'button', class: 'link', onclick: () => play(k, { e: st.set.cwpm }) }, k)), h('dd', {}, v))))];
  $('#ref-body').replaceChildren(
    ...grid('Letters', chars(c => /[A-Z]/.test(c))),
    ...grid('Digits', chars(c => /\d/.test(c))),
    ...grid('Punctuation', chars(c => !/[A-Z0-9]/.test(c))),
    ...grid('Prosigns', Object.entries(PROS).map(([p, note]) => cell(p, PROSIGNS[p], `<${p}>`, note))),
    ...defs('Abbreviations', ABBR),
    ...defs('Q codes', QCODES));
}

// ---------- Progress
const day = (d = new Date()) => d.toLocaleDateString('sv');
const dayAgo = i => { const d = new Date(); d.setDate(d.getDate() - i); return st.days[day(d)] || 0; };
function renderProgress() {
  const mins = s => Math.round(s / 60) + ' min';
  const stat = (k, v) => h('div', {}, h('dt', {}, k), h('dd', {}, v));
  let streak = 0;
  for (let i = dayAgo(0) >= 60 ? 0 : 1; dayAgo(i) >= 60; i++) streak++;
  const cells = KOCH.map((c, i) => {
    const s = st.chars[c], on = i < st.set.level, p = s?.n ? s.k / s.n : 0;
    return h('div', { class: 'pc' + (on ? '' : ' off') }, h('b', {}, c), codeEl(CODE[c]),
      h('span', { class: 'acc' }, h('i', { style: `width:${Math.round(p * 100)}%` })),
      h('small', {}, s?.n ? `${pct(p)}, ${Math.round(s.rt * 1000)} ms` : on ? 'new' : 'later'));
  });
  const rows = st.hist.map(e => h('tr', {},
    h('td', {}, new Date(e.d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })),
    h('td', {}, SRC[e.src] || e.src),
    h('td', {}, e.acc != null ? pct(e.acc) : `${e.ok} of ${e.n}`),
    h('td', {}, e.adapt ? `best ${e.c || '-'} WPM` : e.e && e.e !== e.c ? `${e.c}/${e.e} WPM` : `${e.c} WPM`)));
  $('#prog-body').replaceChildren(
    h('dl', { class: 'stats' },
      stat('Characters', `${st.set.level} of ${KOCH.length}`),
      stat('Today', mins(dayAgo(0))),
      stat('Last 7 days', mins(sum([0, 1, 2, 3, 4, 5, 6].map(dayAgo)))),
      stat('Streak', `${streak} ${streak === 1 ? 'day' : 'days'}`),
      stat('Answers', sum(Object.values(st.chars).map(s => s.n))),
      stat('Sent right', `${st.send.ok} of ${st.send.n}`)),
    h('h3', {}, 'Characters'),
    h('p', { class: 'hint' }, 'Accuracy and typical response time in Recognize, in learning order.'),
    h('div', { class: 'pcgrid' }, cells),
    h('h3', {}, 'Copy sessions'),
    rows.length
      ? h('table', {}, h('thead', {}, h('tr', {}, ['Date', 'Material', 'Result', 'Speed'].map(x => h('th', { scope: 'col' }, x)))), h('tbody', {}, rows))
      : h('p', { class: 'hint' }, 'None yet.'));
}
const dataMsg = t => ($('#data-msg').textContent = t);
$('#data-export').onclick = () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(st, null, 1)], { type: 'application/json' }));
  h('a', { href: url, download: 'morse-trainer-progress.json' }).click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
};
$('#data-import').onchange = async e => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  let ok = false;
  try { ok = adopt(JSON.parse(await f.text())); } catch {}
  if (ok) { flush(); syncSettings(); renderProgress(); }
  dataMsg(ok ? 'Imported.' : 'That file is not a Morse trainer export.');
};
let armed = 0;
$('#data-reset').onclick = e => {
  if (Date.now() - armed > 4000) {
    armed = Date.now();
    e.target.textContent = 'Press again to erase everything';
    setTimeout(() => (e.target.textContent = 'Reset'), 4000);
    return;
  }
  armed = 0;
  st = blank();
  flush();
  syncSettings();
  renderProgress();
  e.target.textContent = 'Reset';
  dataMsg('Progress and settings erased.');
};

// ---------- Settings
const OUT = {
  cwpm: () => `${st.set.cwpm} WPM`, ewpm: () => `${st.set.ewpm} WPM`, swpm: () => `${st.set.swpm} WPM`, tone: () => `${st.set.tone} Hz`,
  vol: () => `${st.set.vol}%`, level: () => `${st.set.level} of ${KOCH.length}`, set: () => active().join(' ')
};
function syncSettings() {
  const s = st.set;
  s.cwpm = clamp(s.cwpm, 10, 50);
  s.ewpm = clamp(s.ewpm, 4, s.cwpm);
  s.swpm = clamp(s.swpm, 5, 40);
  s.tone = clamp(s.tone, 350, 1000);
  s.vol = clamp(s.vol, 0, 100);
  s.level = Math.round(clamp(s.level, 2, KOCH.length));
  for (const el of $$('[data-set]')) {
    const v = s[el.dataset.set];
    if (el.type === 'checkbox') el.checked = !!v;
    else if (el.type === 'radio') el.checked = el.value === v;
    else if (el.value !== String(v)) el.value = v;
  }
  for (const o of $$('[data-out]')) o.textContent = OUT[o.dataset.out]();
  $('#separate-wrap').hidden = !s.visual;
  $('#rec-signal').hidden = !s.visual;
  $('#rec-signal .lamp').hidden = s.separate;
  $('#rec-signal .code').hidden = !s.separate;
  $('#speed').textContent = `${s.cwpm}/${s.ewpm} WPM`;
}
for (const el of $$('[data-set]')) {
  el.addEventListener(el.type === 'range' || el.type === 'text' ? 'input' : 'change', () => {
    const k = el.dataset.set, s = st.set;
    s[k] = el.type === 'checkbox' ? el.checked : el.type === 'range' ? +el.value
      : el.type === 'text' ? el.value.toUpperCase().replace(/[^A-Z0-9/]/g, '') : el.value;
    if (k === 'cwpm') s.ewpm = Math.min(s.ewpm, s.cwpm);
    if (k === 'ewpm') s.cwpm = Math.max(s.cwpm, s.ewpm);
    if (k === 'visual' && !rec.on) recIdle();
    if (k === 'level') st.recent = [];
    if (['keyer', 'swap', 'hint', 'swpm'].includes(k)) { sendStop(); sendUI(); }
    if (ctx) osc.frequency.value = s.tone;
    syncSettings();
    save();
  });
}
$('#s-sample').onclick = () => play(`VVV DE ${st.set.mycall || 'TEST'}`);

// ---------- Install: Chrome and Edge hand over a prompt; elsewhere, say where the browser keeps it
let installEvt = null;
const standalone = matchMedia('(display-mode: standalone)');
function installUI() {
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  $('#install-go').hidden = !installEvt;
  $('#install-msg').textContent = standalone.matches || navigator.standalone ? 'Installed. This is the app.'
    : installEvt ? 'Puts the trainer on your home screen or in your apps, in its own window. It works offline.'
    : ios ? 'In Safari, tap Share, then Add to Home Screen.'
    : 'Chrome and Edge show an install icon in the address bar, or Install in the browser menu. In Safari on a Mac, use File, then Add to Dock.';
}
addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  installEvt = e;
  installUI();
});
addEventListener('appinstalled', () => { installEvt = null; installUI(); });
standalone.addEventListener('change', installUI);
$('#install-go').onclick = async () => {
  if (!installEvt) return;
  installEvt.prompt();
  await installEvt.userChoice;
  installEvt = null;
  installUI();
};

// ---------- views
const VIEWS = { recognize: renderRec, copy: copyUI, send: sendUI, reference: renderRef, progress: renderProgress, settings: syncSettings };
let view = '';
function route(focus) {
  const id = location.hash.slice(1) in VIEWS ? location.hash.slice(1) : 'recognize';
  if (id === view) return;
  recStop();
  copyStop();
  sendStop();
  stop();
  view = id;
  for (const v of $$('.view')) v.hidden = v.id !== id;
  for (const a of $$('nav a')) a.hash === '#' + id ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  VIEWS[id]();
  if (focus) $(`#${id} h2`).focus({ preventScroll: true });
}
addEventListener('hashchange', () => {
  // The hash names a section, so the browser scrolls to it and hides the header.
  scrollTo(0, 0);
  route(true);
});

// Practice time per local day, counted while a drill is running.
setInterval(() => {
  if (document.hidden || !(rec.on || copy.on || (send.on && performance.now() - send.last < 15000))) return;
  st.days[day()] = (st.days[day()] || 0) + 5;
  save();
}, 5000);

syncSettings();
installUI();
route(false);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
