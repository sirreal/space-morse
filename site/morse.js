// Morse tables, timing, text generators and scoring. No DOM access.
import { NAMES, QTHS, RIGS, ANTS, WXS, PFX } from './data.js';

export const CODE = {
  A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.', H: '....', I: '..', J: '.---', K: '-.-',
  L: '.-..', M: '--', N: '-.', O: '---', P: '.--.', Q: '--.-', R: '.-.', S: '...', T: '-', U: '..-', V: '...-',
  W: '.--', X: '-..-', Y: '-.--', Z: '--..',
  0: '-----', 1: '.----', 2: '..---', 3: '...--', 4: '....-', 5: '.....', 6: '-....', 7: '--...', 8: '---..', 9: '----.',
  '.': '.-.-.-', ',': '--..--', '?': '..--..', '/': '-..-.', '=': '-...-', '+': '.-.-.', '-': '-....-',
  "'": '.----.', '(': '-.--.', ')': '-.--.-', ':': '---...', '"': '.-..-.', '@': '.--.-.', '!': '-.-.--'
};

export const PROSIGNS = {
  AR: '.-.-.', SK: '...-.-', BT: '-...-', KN: '-.--.', AS: '.-...', BK: '-...-.-', HH: '........', SOS: '...---...'
};

// Order in which LCWO introduces characters for the Koch method.
export const KOCH = [...'KMURESNAPTLWI.JZ=FOY,VG5/Q92H38B?47C1D60X'];

const REV = {};
for (const [c, k] of Object.entries(CODE)) REV[k] = c;
for (const p of ['AR', 'SK', 'KN', 'AS', 'BK', 'HH', 'SOS']) REV[PROSIGNS[p]] = `<${p}>`;
export const decode = code => REV[code] ?? null;

export const pick = a => a[Math.floor(Math.random() * a.length)];
export const norm = s => s.toUpperCase().replace(/[<>]/g, '').replace(/\s+/g, ' ').trim();

// Text to tokens. <XX> is a prosign: its letters run together with no gap.
export function tokenize(text) {
  const out = [];
  const re = /<([A-Z]+)>|(\s+)|(.)/gi;
  let m;
  while ((m = re.exec(text))) {
    if (m[1]) {
      const k = m[1].toUpperCase();
      const code = PROSIGNS[k] || [...k].map(c => CODE[c] || '').join('');
      if (code) out.push({ ch: `<${k}>`, code });
    } else if (m[2]) {
      if (out.length && !out[out.length - 1].sp) out.push({ sp: true });
    } else {
      const c = m[3].toUpperCase();
      if (CODE[c]) out.push({ ch: c, code: CODE[c] });
    }
  }
  while (out.length && out[out.length - 1].sp) out.pop();
  return out;
}

// Element and gap lengths in seconds. With e < c the gaps stretch (ARRL Farnsworth timing).
export function timing(c, e = c) {
  const dit = 1.2 / c;
  if (e >= c) return { dit, char: 3 * dit, word: 7 * dit };
  const ta = (60 * c - 37.2 * e) / (e * c);
  return { dit, char: (3 * ta) / 19, word: (7 * ta) / 19 };
}

// Tone start times and lengths for a text, plus one mark per character.
export function schedule(text, tm, t0 = 0) {
  const tones = [], marks = [];
  let t = t0, sp = false;
  for (const k of tokenize(text)) {
    if (k.sp) { t += tm.word - tm.char; sp = true; continue; }
    const start = t;
    [...k.code].forEach((s, i) => {
      if (i) t += tm.dit;
      const d = s === '-' ? 3 * tm.dit : tm.dit;
      tones.push({ t, d, mark: s });
      t += d;
    });
    marks.push({ ch: k.ch, t: start, end: t, sp });
    sp = false;
    t += tm.char;
  }
  return { tones, marks, end: marks.length ? marks[marks.length - 1].end : t0 };
}

// Edit-distance alignment of what was sent against what was typed.
export function align(sent, got) {
  const n = sent.length, m = got.length, d = [];
  for (let i = 0; i <= n; i++) d[i] = [i];
  for (let j = 1; j <= m; j++) d[0][j] = j;
  for (let i = 1; i <= n; i++)
    for (let j = 1; j <= m; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (sent[i - 1] !== got[j - 1]));
  const ops = [];
  let i = n, j = m;
  while (i || j) {
    if (i && j && d[i][j] === d[i - 1][j - 1] + (sent[i - 1] !== got[j - 1])) {
      ops.push({ a: sent[--i], b: got[--j] });
    } else if (i && d[i][j] === d[i - 1][j] + 1) ops.push({ a: sent[--i] });
    else ops.push({ b: got[--j] });
  }
  return { ops: ops.reverse(), dist: d[n][m], acc: n ? Math.max(0, 1 - d[n][m] / n) : 0 };
}

// Classifies straight-key marks as dits and dahs. The dit estimate starts at the
// set speed and follows the sender within half to double that speed.
export class KeyTimer {
  constructor(wpm) { this.base = this.dit = 1200 / wpm; this.cur = []; this.els = ''; this.dits = []; this.dahs = []; }
  // Adds a mark to the current character and returns that character's elements so far.
  mark(ms) {
    this.cur.push(ms);
    const lo = Math.min(...this.cur), hi = Math.max(...this.cur), mixed = hi >= 2 * lo;
    // A character holding both lengths sets its own threshold, which can reclassify earlier marks.
    const cut = mixed ? Math.sqrt(lo * hi) : 2 * this.dit;
    const short = this.cur.filter(x => x <= cut);
    const unit = mixed ? short.reduce((a, b) => a + b, 0) / short.length : ms > cut ? ms / 3 : ms;
    this.dit = Math.min(this.base * 2, Math.max(this.base / 2, this.dit * 0.7 + unit * 0.3));
    return (this.els = this.cur.map(x => (x > cut ? '-' : '.')).join(''));
  }
  // Ends the current character.
  next() {
    this.cur.forEach((ms, i) => (this.els[i] === '-' ? this.dahs : this.dits).push(ms));
    this.dits = this.dits.slice(-20);
    this.dahs = this.dahs.slice(-20);
    this.cur = [];
    this.els = '';
  }
  get wpm() { return 1200 / this.dit; }
  get ratio() {
    const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
    return this.dits.length && this.dahs.length ? avg(this.dahs) / avg(this.dits) : 0;
  }
}

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
export function callsign() {
  const r = Math.random(), n = r < 0.1 ? 1 : r < 0.45 ? 2 : 3;
  let s = pick(PFX) + Math.floor(Math.random() * 10);
  for (let i = 0; i < n; i++) s += pick(LETTERS);
  return Math.random() < 0.08 ? s + pick(['/P', '/M', '/QRP']) : s;
}

// One transmission from a typical contact. `my` is the listener's own call sign.
export function qso(my) {
  const a = my || callsign(), b = callsign(), nm = pick(NAMES), q = pick(QTHS);
  const rst = pick(['599', '589', '579', '569', '559', '449', '339']);
  const nr = String(Math.ceil(Math.random() * 400)).padStart(3, '0');
  return pick([
    `CQ CQ CQ DE ${b} ${b} K`,
    `${a} DE ${b} = GM OM TNX FER CALL = UR RST ${rst} ${rst} = NAME ${nm} ${nm} = QTH ${q} ${q} = HW? <AR> ${a} DE ${b} K`,
    `${a} DE ${b} = R FB = RIG ${pick(RIGS)} PWR ${pick([5, 10, 50, 100])}W = ANT ${pick(ANTS)} = WX ${pick(WXS)} TEMP ${Math.floor(Math.random() * 35)}C = BTU ${a} DE ${b} K`,
    `${a} DE ${b} = TNX FER QSO = HPE CUAGN = 73 ES GL <SK> ${a} DE ${b}`,
    `${a} DE ${b} UR ${rst} ${rst} IN ${q} BK`,
    `CQ TEST ${b} ${b}`,
    `${a} 5NN ${nr}`,
    `CQ POTA DE ${b} ${b} K`,
    `QRZ? DE ${b} PSE AGN K`
  ]);
}
