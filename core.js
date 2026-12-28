// Lógica musical y sonido: la misma que en la versión de iPhone.
'use strict';
const SR = 44100;
const NOTE_NAMES = {
  en: ['C','C♯','D','E♭','E','F','F♯','G','A♭','A','B♭','B'],
  de: ['C','Cis','D','Es','E','F','Fis','G','As','A','B','H'],
  fr: ['Do','Do♯','Ré','Mi♭','Mi','Fa','Fa♯','Sol','La♭','La','Si♭','Si'],
  pt: ['Dó','Dó♯','Ré','Mi♭','Mi','Fá','Fá♯','Sol','Lá♭','Lá','Si♭','Si'],
  es: ['Do','Do♯','Re','Mi♭','Mi','Fa','Fa♯','Sol','La♭','La','Si♭','Si'],
  it: ['Do','Do♯','Re','Mi♭','Mi','Fa','Fa♯','Sol','La♭','La','Si♭','Si'],
};
const sysLang = (typeof navigator !== 'undefined' ? navigator.language : 'es').slice(0, 2);
const LANG = NOTE_NAMES[sysLang] ? sysLang : 'en';
const NOTES = NOTE_NAMES[LANG];
const T = k => (DATOS.tr[k] && DATOS.tr[k][LANG]) || k;
const freq = m => 440 * Math.pow(2, (m - 69) / 12);
const SCALES = DATOS.families.flatMap(f => f[1]);
const CHORDS = DATOS.chords.map(([suffix, intervals, e, a]) => ({ suffix, intervals, e, a }));
const chordType = s => CHORDS.find(c => c.suffix === s);
const chordName = c => NOTES[c.root] + c.type;
// «Instrumento» es la afinación estándar; «Instrumento · nombre», las demás. Cuerdas en orden, de la de arriba a la de abajo.
const INSTRUMENTS = [
  ['Guitarra', [40,45,50,55,59,64]], ['Guitarra · Drop D', [38,45,50,55,59,64]],
  ['Guitarra · medio tono abajo', [39,44,49,54,58,63]], ['Guitarra · un tono abajo', [38,43,48,53,57,62]],
  ['Guitarra · DADGAD', [38,45,50,55,57,62]], ['Guitarra · Sol abierto', [38,43,50,55,59,62]], ['Guitarra · Re abierto', [38,45,50,54,57,62]],
  ['Bajo', [28,33,38,43]], ['Bajo · Drop D', [26,33,38,43]], ['Bajo · medio tono abajo', [27,32,37,42]], ['Bajo · 5 cuerdas', [23,28,33,38,43]],
  ['Ukelele', [67,60,64,69]], ['Ukelele · Sol grave', [55,60,64,69]], ['Ukelele · en Re', [69,62,66,71]], ['Ukelele · barítono', [50,55,59,64]],
  ['Timple', [67,72,64,69,74]], ['Timple · medio tono arriba', [68,73,65,70,75]], ['Timple · un tono arriba', [69,74,66,71,76]],
  ['Bandurria', [56,61,66,71,76,81]], ['Laúd', [44,49,54,59,64,69]], ['Mandolina', [55,62,69,76]], ['Cuatro venezolano', [57,62,66,59]],
  ['Charango', [67,72,64,69,76]], ['Banjo', [67,50,55,59,62]], ['Banjo · Do doble', [67,48,55,60,62]], ['Violín', [55,62,69,76]],
];
const MODE_NAMES = ['Mayor (jónico)','Dórico','Frigio','Lidio','Mixolidio','Menor natural (eólico)','Locrio'];
const MODES = MODE_NAMES.map(n => SCALES.find(s => s[0] === n));
// Cada nota de la escala lleva una letra distinta; entre Do♯ y Re♭ se elige la tonalidad con menos alteraciones.
function spelling(root, mode, plain) {
  const natural = [0,2,4,5,7,9,11], steps = MODES[mode][1], off = (pc, letter) => ((pc - natural[letter] + 18) % 12) - 6;
  const tried = natural.map((_, l) => l).filter(l => Math.abs(off(root, l)) <= (natural.includes(root) ? 0 : 1)).map(first => {
    const notes = steps.map((step, i) => { const letter = (first + i) % 7, pc = (root + step) % 12; return { pc, letter, acc: off(pc, letter) }; });
    return { notes, cost: notes.reduce((a, n) => a + Math.abs(n.acc), 0), usual: plain[root].startsWith('CDEFGAB'[first]) };
  }).sort((a, b) => a.cost - b.cost || b.usual - a.usual);
  const notes = tried[0].notes, flats = notes.some(n => n.acc < 0), sharps = notes.some(n => n.acc > 0);
  return Array.from({ length: 12 }, (_, pc) => {
    const n = notes.find(n => n.pc === pc);
    if (n) return { letter: n.letter, acc: n.acc };
    let letter = natural.indexOf(pc);
    if (letter < 0) letter = flats ? natural.indexOf(pc + 1) : sharps ? natural.indexOf(pc - 1) : 'CDEFGAB'.indexOf(plain[pc][0]);
    return { letter, acc: off(pc, letter) };
  });
}
const accidental = n => (n < 0 ? '♭' : '♯').repeat(Math.abs(n));
const PROGRESSIONS = [
  [[1,5,6,4],[1,6,4,5],[2,5,1,1],[1,4,5,4]], [[1,4,1,4],[1,7,4,1],[1,2,3,2]], [[1,2,1,2],[1,2,3,2],[1,7,6,2]],
  [[1,2,1,2],[1,2,1,5],[4,5,1,1]], [[1,7,4,1],[1,5,4,4],[1,4,7,4]], [[1,6,3,7],[1,4,5,1],[1,7,6,7]],
  [[1,2,1,2],[1,5,4,1]],
];
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const key = c => c.root + ',' + c.type;

function keyChords(root, mode, sevenths) {
  const s = MODES[mode][1];
  return s.map((step, d) => {
    const iv = o => (s[(d + o) % 7] - step + 12) % 12;
    const triad = [0, iv(2), iv(4)];
    let type = ['', 'm', 'dim', 'aug'].find(t => same(chordType(t).intervals, triad));
    if (sevenths) type = ['maj7','7','m7','m7♭5'].find(t => same(chordType(t).intervals, [...triad, iv(6)])) ?? type;
    return { root: (root + step) % 12, type };
  });
}
function borrowed(root, mode, sevenths) {
  const seen = new Set(keyChords(root, mode, sevenths).map(key)), out = [];
  for (const m of MODES[mode][1].includes(3) ? [0,1,4] : [5,4,1])
    for (const c of keyChords(root, m, sevenths))
      if (c.type !== 'dim' && c.type !== 'm7♭5' && !seen.has(key(c))) { seen.add(key(c)); out.push(c); }
  return out.slice(0, 8);
}
function roman(c, root) {
  const n = ['I','♭II','II','♭III','III','IV','♯IV','V','♭VI','VI','♭VII','VII'][(c.root - root + 12) % 12];
  const base = chordType(c.type).intervals.includes(3) ? n.toLowerCase() : n;
  const extra = { '': '', m: '', '7': '7', m7: '7', maj7: 'maj7', dim: '°', 'm7♭5': 'ø', aug: '+' };
  return base + (extra[c.type] ?? c.type);
}
function degreeChord(text, root) {
  const m = /^([♭#]?)([ivIV]+)(.*)$/.exec(text);
  if (!m) return null;
  const step = { i:0, ii:2, iii:4, iv:5, v:7, vi:9, vii:11 }[m[2].toLowerCase()];
  const minor = m[2] === m[2].toLowerCase();
  const type = { '': minor ? 'm' : '', '7': minor ? 'm7' : '7', maj7: 'maj7', 'ø': 'm7♭5', '°': 'dim', '+': 'aug', sus2: 'sus2', sus4: 'sus4' }[m[3]];
  if (step === undefined || type === undefined) return null;
  return { root: (root + step + (m[1] === '♭' ? -1 : m[1] === '#' ? 1 : 0) + 12) % 12, type };
}

// ---------- Formas de acordes ----------
const OPEN = { '0':[null,3,2,0,1,0], '2':[null,null,0,2,3,2], '2m':[null,null,0,2,3,1], '7':[3,2,0,0,0,3],
  '27':[null,null,0,2,1,2], '77':[3,2,0,0,0,1], '07':[null,3,2,3,1,0], '0maj7':[null,3,2,0,0,0], '117':[null,2,1,2,0,2] };
function voicings(root, suffix, tuning) {
  const type = chordType(suffix);
  if (same(tuning, INSTRUMENTS[0][1])) {
    const out = [];
    if (OPEN[root + suffix]) out.push(OPEN[root + suffix]);
    [type.e, type.a].forEach((shape, string) => {
      if (!shape) return;
      let base = (root - tuning[string] % 12 + 12) % 12;
      if (shape.some(f => (f ?? 0) + base < 0)) base += 12;
      const frets = shape.map(f => f === null ? null : f + base);
      if (!out.some(o => same(o, frets))) out.push(frets);
    });
    const low = f => Math.min(...f.filter(x => x > 0), 99) % 99;
    return out.sort((a, b) => low(a) - low(b));
  }
  return generated(root, type, tuning);
}
function generated(root, type, tuning) {
  const uke = tuning.length <= 5 && tuning[0] >= 50;
  const wanted = new Set(type.intervals.map(i => (root + i) % 12));
  const required = new Set(wanted);
  if (type.intervals.length === 4 && type.intervals.includes(7)) required.delete((root + 7) % 12);
  const result = [];
  for (let base = 1; base <= 9 && result.length < 4; base++) {
    let best = null, bestScore = -1e9;
    const cur = [];
    const search = string => {
      if (string === tuning.length) {
        const s = score(cur);
        if (s !== null && s > bestScore) { bestScore = s; best = cur.slice(); }
        return;
      }
      const options = [0, base, base+1, base+2, base+3].filter(f => wanted.has((tuning[string] + f) % 12));
      if (!uke && cur.every(f => f === null)) options.push(null);
      for (const o of options) { cur.push(o); search(string + 1); cur.pop(); }
    };
    const score = frets => {
      const notes = [], pressed = [];
      let open = 0;
      frets.forEach((f, s) => { if (f === null) return; notes.push(tuning[s] + f); if (f > 0) pressed.push(f); else open++; });
      if (notes.length < (uke ? tuning.length : 3)) return null;
      const pcs = new Set(notes.map(n => n % 12));
      if (![...required].every(p => pcs.has(p))) return null;
      if (!uke && Math.min(...notes) % 12 !== root) return null;
      const low = pressed.length ? Math.min(...pressed) : 0;
      if ((pressed.length ? Math.max(...pressed) : 0) - low > 3) return null;
      const fingers = open === 0 && pressed.length ? 1 + pressed.filter(f => f > low).length : pressed.length;
      if (fingers > 4) return null;
      return notes.length * 20 + open * 3 - pressed.reduce((a, b) => a + b, 0) - fingers * 2;
    };
    search(0);
    if (best && !result.some(r => same(r, best))) result.push(best);
  }
  return result;
}
const stringSets = tuning => {
  const order = tuning.map((_, i) => i).sort((a, b) => tuning[a] - tuning[b]);
  return Array.from({ length: order.length - 2 }, (_, i) => order.slice(i, i + 3));
};
function triad(root, suffix, inv, strings, tuning) {
  const iv = chordType(suffix).intervals, order = [0,1,2].map(i => iv[(i + inv) % 3]);
  let best = null, bestCost = 1e9;
  for (let first = 0; first <= 15; first++) {
    let pitch = tuning[strings[0]] + first;
    if (pitch % 12 !== (root + order[0]) % 12) continue;
    const midi = [pitch], frets = [first];
    for (let v = 1; v < 3; v++) { pitch += (order[v] - order[v-1] + 12) % 12; midi.push(pitch); frets.push(pitch - tuning[strings[v]]); }
    if (!frets.every(f => f >= 0 && f <= 16)) continue;
    const pressed = frets.filter(f => f > 0);
    const span = pressed.length ? Math.max(...pressed) - Math.min(...pressed) : 0;
    if (span > 7) continue;
    const cost = Math.max(0, span - 4) * 100 + Math.max(...frets);
    if (cost >= bestCost) continue;
    const all = tuning.map(() => null), degrees = tuning.map(() => null);
    strings.forEach((s, v) => { all[s] = frets[v]; degrees[s] = { 0:'1', 3:'♭3', 4:'3', 6:'♭5', 7:'5', 8:'♯5' }[order[v]]; });
    best = { frets: all, degrees, midi }; bestCost = cost;
  }
  return best;
}

// ---------- Letras con acordes ----------
const SOLFEGE = [['Sol',7],['Do',0],['Dó',0],['Re',2],['Ré',2],['Mi',4],['Fa',5],['Fá',5],['La',9],['Lá',9],['Si',11]];
const LETTERS = [['C',0],['D',2],['E',4],['F',5],['G',7],['A',9],['B',11]];
const QUALITIES = ['maj','min','dim','aug','sus','add','m','M','+','-','°','(',')','♭','♯','#','b'];
function parseNote(text, by) {
  for (const [table, lang] of [[SOLFEGE,'es'],[LETTERS,'en']]) {
    const m = table.find(t => text.startsWith(t[0]));
    if (!m) continue;
    let rest = text.slice(m[0].length), i = m[1];
    if (rest && '#♯b♭'.includes(rest[0])) { i += '#♯'.includes(rest[0]) ? 1 : -1; rest = rest.slice(1); }
    const moved = ((i + by) % 12 + 12) % 12;
    return { name: NOTE_NAMES[lang][moved], index: moved, rest };
  }
  return null;
}
function isQuality(t) {
  while (t) {
    if (/\d/.test(t[0])) t = t.slice(1);
    else { const q = QUALITIES.find(q => t.startsWith(q)); if (!q) return false; t = t.slice(q.length); }
  }
  return true;
}
function transpose(chord, by) {
  const p = chord.split('/');
  if (p.length > 2) return null;
  const main = parseNote(p[0], by);
  if (!main || !isQuality(main.rest)) return null;
  let r = main.name + main.rest;
  if (p.length === 2) { const b = parseNote(p[1], by); if (!b || b.rest) return null; r += '/' + b.name; }
  return r;
}
function chordLine(line, by) {
  let out = '', col = 0, found = false;
  while (col < line.length) {
    if (line[col] === ' ') { col++; continue; }
    let end = col;
    while (end < line.length && line[end] !== ' ') end++;
    const w = line.slice(col, end), bar = w === '|' || w === '-';
    const c = bar ? w : transpose(w, by);
    if (c === null) return null;
    if (!bar) found = true;
    out += ' '.repeat(Math.max(col - out.length, out ? 1 : 0)) + c;
    col = end;
  }
  return found ? out : null;
}
function songLines(song, by) {
  return song.split('\n').flatMap(raw => {
    const line = raw.replace(/\r/g, '');
    if (line.includes('[')) {
      let chords = '', lyrics = '', rest = line, m;
      while ((m = /^(.*?)\[([^\]]*)\]/.exec(rest))) {
        lyrics += m[1];
        if (chords && chords.length >= lyrics.length) lyrics += ' '.repeat(chords.length + 1 - lyrics.length);
        chords += ' '.repeat(Math.max(0, lyrics.length - chords.length)) + (transpose(m[2], by) ?? m[2]);
        rest = rest.slice(m[0].length);
      }
      lyrics += rest;
      const r = [];
      if (chords) r.push({ text: chords, chords: true });
      if (lyrics || !r.length) r.push({ text: lyrics, chords: false });
      return r;
    }
    const c = chordLine(line, by);
    return [c !== null ? { text: c, chords: true } : { text: line, chords: false }];
  });
}
function songChords(song, by) {
  const out = [];
  for (const l of songLines(song, by)) {
    if (!l.chords) continue;
    for (const w of l.text.split(' ')) {
      const c = w && transpose(w, 0);
      if (!c) continue;
      const main = parseNote(c.split('/')[0], 0), s = main.rest.replace('b5', '♭5');
      const type = chordType(s) ? s : s.startsWith('maj') ? 'maj7' : s.startsWith('m7') ? 'm7' : s.startsWith('m') ? 'm' : /[79]/.test(s) ? '7' : '';
      const chord = { root: main.index, type };
      if (!out.length || key(out[out.length-1]) !== key(chord)) out.push(chord);
    }
  }
  return out;
}

// ---------- Síntesis ----------
function wave(seconds, f) {
  const a = new Float32Array(Math.floor(seconds * SR));
  for (let i = 0; i < a.length; i++) a[i] = f(i / SR);
  return a;
}
function noise(seconds, env) {
  let state = 12345, prev = 0;
  return wave(seconds, t => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const white = state / 4294967295 * 2 - 1, high = white - prev;
    prev = white;
    return high * 0.5 * env(t);
  });
}
const click = accent => wave(0.05, t => Math.sin(2*Math.PI*(accent ? 1760 : 1175)*t) * Math.exp(-t*90) * 0.8);
const kick = () => wave(0.25, t => Math.sin(2*Math.PI*(50*t + 100/30*(1 - Math.exp(-t*30)))) * Math.exp(-t*14) * 0.9);
const snare = () => { const w = noise(0.18, t => Math.exp(-t*25)*0.6); return wave(0.18, t => Math.sin(2*Math.PI*190*t)*Math.exp(-t*30)*0.3).map((v, i) => v + w[i]); };
const hiHat = () => noise(0.06, t => Math.exp(-t*90) * 0.3);
const tone = (f, seconds) => wave(seconds, t => {
  const w = 2*Math.PI*f*t;
  return (Math.sin(w) + 0.5*Math.sin(2*w) + 0.2*Math.sin(3*w)) * Math.min(1, t/0.008) * Math.min(1, Math.max(0, (seconds - t)/0.03)) * Math.exp(-t*2.5) * 0.35;
});
function mix(sound, loop, start, gain = 1) { for (let i = 0; i < sound.length; i++) loop[(start + i) % loop.length] += sound[i] * gain; }
function strum(notes, seconds) {
  const out = new Float32Array(Math.floor(seconds * SR));
  notes.forEach((n, i) => {
    const start = Math.floor(i * 0.02 * SR), s = tone(freq(n), seconds - i * 0.02);
    for (let j = 0; j < s.length && start + j < out.length; j++) out[start + j] += s[j] * 0.4;
  });
  return out.map(v => Math.max(-1, Math.min(1, v)));
}
const concat = parts => { const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
function metronome(bpm, beats, sub, accents) {
  const beat = 60 / bpm * SR, loop = new Float32Array(Math.round(beat * beats));
  for (let i = 0; i < beats; i++) {
    const a = accents[i] ?? (i === 0 ? 1 : 0);
    if (a !== 2) mix(click(a === 1), loop, Math.floor(beat * i));
    for (let p = 1; p < sub; p++) mix(click(false), loop, Math.floor(beat * (i + p / sub)), 0.35);
  }
  return loop;
}
const every = (n, from = 0, to = 16) => Array.from({ length: Math.ceil((to - from) / n) }, (_, i) => from + i * n);
const STYLES = {
  'Rock': { kick:[0,8,10], snare:[4,12], hat:every(2), bass:every(2).map(s => [s,0]), comp:[[0,4],[4,4],[8,4],[12,4]] },
  'Pop': { kick:[0,7,8], snare:[4,12], hat:every(2), bass:[[0,0],[6,0],[8,0],[14,1]], comp:[[0,6],[6,4],[10,6]] },
  'Funk': { kick:[0,3,10,11], snare:[4,12], hat:every(1), bass:[[0,0],[3,0],[6,1],[10,0],[14,1]], comp:[[4,1],[7,1],[10,1],[15,1]] },
  'Balada': { kick:[0,8], snare:[8], hat:every(2), bass:[[0,0],[6,0],[8,1]], comp:[[0,16]] },
  'Blues': { kick:[0,8], snare:[4,12], hat:every(2), bass:[[0,0],[4,1],[8,0],[12,1]], comp:[[2,2],[6,2],[10,2],[14,2]], swing:0.66 },
  'Reggae': { kick:[8], snare:[8], hat:every(2), bass:[[0,0],[3,0],[8,1],[12,0]], comp:[[4,2],[12,2]] },
  'Bossa nova': { kick:[0,3,4,7,8,11,12,15], snare:[0,3,6,10,13], hat:every(2), bass:[[0,0],[6,1],[8,1],[14,0]], comp:[[0,3],[3,3],[6,4],[10,3],[13,3]] },
};
// Cuerda pulsada (Karplus-Strong): un golpe de ruido que da vueltas y se va apagando.
function pluck(f, seconds) {
  const out = new Float32Array(Math.floor(seconds * SR)), period = SR / f - 0.5, size = Math.floor(period), frac = period - size;
  let seed = Math.round(f * 1000) % 2147483646 + 1, soft = 0;
  for (let i = 0; i <= size + 1 && i < out.length; i++) { seed = seed * 16807 % 2147483647; soft += 0.55 * (seed / 1073741823.5 - 1 - soft); out[i] = soft; }
  const keep = Math.pow(0.001, 1 / (f * 2.6));
  for (let i = size + 2; i < out.length; i++) {
    const a = out[i - size] * (1 - frac) + out[i - size - 1] * frac, b = out[i - size - 1] * (1 - frac) + out[i - size - 2] * frac;
    out[i] = keep * 0.5 * (a + b);
  }
  const tail = Math.min(out.length, Math.floor(SR * 0.012));
  for (let i = 0; i < tail; i++) out[out.length - 1 - i] *= i / tail;
  return out;
}
// Las notas de la postura de guitarra: la fundamental en el bajo y cada cuerda en su primer traste del acorde.
function guitarShape(chord) {
  const notes = chordType(chord.type).intervals.map(i => (chord.root + i) % 12), open = [40, 45, 50, 55, 59, 64], out = [];
  for (const string of open) {
    for (let fret = 0; fret <= 4; fret++) {
      const m = string + fret;
      if (out.length ? notes.includes(m % 12) : m % 12 === chord.root) { out.push(m); break; }
    }
  }
  return out;
}
function rasgueo(chord, seconds, up) {
  const notes = guitarShape(chord), played = up ? notes.slice(-4).reverse() : notes, out = new Float32Array(Math.floor(seconds * SR));
  played.forEach((m, i) => {
    const start = Math.floor(i * (up ? 0.009 : 0.014) * SR);
    if (start < out.length) pluck(freq(m), seconds - start / SR).forEach((v, j) => { out[start + j] += v * (up ? 0.22 : 0.3); });
  });
  return out;
}
// Sala pequeña (ecos cortos realimentados). Da dos vueltas para que la cola del final entre en el principio del bucle.
function reverb(dry, amount) {
  const wet = new Float32Array(dry.length);
  for (const ms of [29.7, 37.1, 41.1, 43.7]) {
    const d = Math.floor(ms * SR / 1000), line = new Float32Array(d);
    let low = 0;
    for (let i = 0; i < dry.length * 2; i++) {
      const out = line[i % d]; low += 0.5 * (out - low);
      line[i % d] = dry[i % dry.length] + low * 0.82;
      if (i >= dry.length) wet[i - dry.length] += out / 4;
    }
  }
  for (const ms of [5, 1.7]) {
    const d = Math.floor(ms * SR / 1000), line = new Float32Array(d), x = wet.slice();
    for (let i = 0; i < x.length * 2; i++) {
      const old = line[i % d], v = x[i % x.length] + old * 0.6;
      line[i % d] = v;
      if (i >= x.length) wet[i - x.length] = old - v * 0.6;
    }
  }
  return dry.map((v, i) => v + wet[i] * amount);
}
function backing(chords, styleName, bpm, parts) {
  const st = STYLES[styleName], step = 60 / bpm / 4 * SR, bar = step * 16;
  const loop = new Float32Array(Math.round(bar * chords.length));
  const k = kick(), s = snare(), h = hiHat(), guitar = new Float32Array(loop.length);
  chords.forEach((c, index) => {
    const at = x => Math.floor(bar * index + step * (x + (x % 4 === 2 ? st.swing ?? 0 : 0)));
    const iv = chordType(c.type).intervals;
    if (parts.drums) { st.kick.forEach(x => mix(k, loop, at(x))); st.snare.forEach(x => mix(s, loop, at(x))); st.hat.forEach(x => mix(h, loop, at(x))); }
    if (parts.bass) {
      const fifth = iv.find(i => i >= 6 && i <= 8) ?? 7, len = step * 2 / SR;
      const low = tone(freq(36 + c.root), len), high = tone(freq(36 + c.root + fifth), len);
      st.bass.forEach(([x, f]) => mix(f ? high : low, loop, at(x)));
    }
    if (parts.chords) {
      st.comp.forEach(([x, length], i) => {
        // Los golpes largos dejan sonar las cuerdas hasta el siguiente; los cortos se apagan.
        const next = st.comp[i + 1]?.[0] ?? 16, beats = length >= 4 ? Math.max(length, next - x) : length;
        mix(rasgueo(c, Math.max(0.1, beats * step / SR), x % 4 !== 0), guitar, at(x), 0.45);
      });
    }
  });
  if (parts.chords) mix(reverb(guitar, 0.5), loop, 0);
  return loop.map(v => Math.max(-1, Math.min(1, v)));
}
// ---------- Detección de tono (YIN) ----------
function detectPitch(x, sampleRate, threshold = 0.15) {
  const maxLag = Math.floor(sampleRate / 30), minLag = Math.max(2, Math.floor(sampleRate / 1500)), win = x.length - maxLag;
  if (win <= maxLag / 2) return null;
  let energy = 0;
  for (const v of x) energy += v * v;
  if (Math.sqrt(energy / x.length) <= 0.005) return null;
  const diff = new Float32Array(maxLag + 1).fill(1);
  let running = 0;
  for (let lag = 1; lag <= maxLag; lag++) {
    let sum = 0;
    for (let i = 0; i < win; i++) { const d = x[i] - x[i + lag]; sum += d * d; }
    running += sum;
    diff[lag] = running > 0 ? sum * lag / running : 1;
    // En cuanto pasa el mínimo que cumple el umbral, no hace falta seguir.
    if (lag > minLag + 1 && diff[lag - 1] < threshold && diff[lag] >= diff[lag - 1]) {
      const a = diff[lag - 2], b = diff[lag - 1], c = diff[lag], den = a - 2*b + c;
      return sampleRate / (lag - 1 + (den ? 0.5 * (a - c) / den : 0));
    }
  }
  return null;
}
// --- Tablatura y acordes a partir del sonido ---
function melodyNotes(frames) {
  const voiced = frames.filter(f => f !== null);
  if (!voiced.length) return [];
  const offset = Math.atan2(voiced.reduce((a, f) => a + Math.sin(f * 2 * Math.PI), 0), voiced.reduce((a, f) => a + Math.cos(f * 2 * Math.PI), 0)) / (2 * Math.PI);
  const rounded = frames.map(f => f === null ? null : Math.round(f - offset)), out = [];
  for (let i = 0, j = 0; i < rounded.length; i = j) {
    for (j = i; j < rounded.length && rounded[j] === rounded[i]; j++);
    if (j - i >= 2 && rounded[i] !== null) out.push(rounded[i]);
  }
  return out;
}
function tablature(melody, t) {
  if (!melody.length) return [];
  const low = Math.min(...t), high = Math.max(...t);
  const score = s => melody.reduce((a, m) => a + (m + s >= low && m + s <= high + 12 ? 100 : 0) - Math.abs(m + s - (low + 19)), 0);
  const shift = [-24,-12,0,12,24].reduce((a, b) => score(b) > score(a) ? b : a);
  const options = melody.map(m => { let n = m + shift; while (n < low) n += 12; while (n > high + 19) n -= 12;
    return t.map((open, string) => ({ string, fret: n - open })).filter(p => p.fret >= 0 && p.fret <= 19); });
  let cost = options[0].map(p => 0.15 * p.fret);
  const back = [];
  for (let i = 1; i < options.length; i++) {
    const from = [];
    cost = options[i].map(p => { const steps = options[i - 1].map((q, j) => cost[j] + (p.fret && q.fret ? Math.abs(p.fret - q.fret) : 0) + 0.4 * Math.abs(p.string - q.string) + 0.15 * p.fret);
      const best = steps.indexOf(Math.min(...steps)); from.push(best); return steps[best]; });
    back.push(from);
  }
  let index = cost.indexOf(Math.min(...cost));
  const path = [options[options.length - 1][index]];
  for (let i = options.length - 2; i >= 0; i--) { index = back[i][index]; path.unshift(options[i][index]); }
  return path;
}
function detectChord(samples, rate) {
  const n = samples.length;
  if (!n || Math.sqrt(samples.reduce((a, x) => a + x * x, 0) / n) <= 0.01) return null;
  const chroma = Array(12).fill(0);
  for (let midi = 40; midi <= 76; midi++) {
    const w = 2 * Math.PI * freq(midi) / rate, k = 2 * Math.cos(w);
    let s1 = 0, s2 = 0;
    for (let i = 0; i < n; i++) { const s0 = samples[i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / (n - 1))) + k * s1 - s2; s2 = s1; s1 = s0; }
    chroma[midi % 12] += Math.sqrt(Math.max(0, s1 * s1 + s2 * s2 - k * s1 * s2)) * (midi < 52 ? 1.3 : 1);
  }
  const norm = Math.hypot(...chroma);
  if (!norm) return null;
  let best = null, top = 0.55;
  for (const [type, penalty] of [['',0],['m',0],['7',.04],['m7',.05],['maj7',.05]]) for (let root = 0; root < 12; root++) {
    const tones = chordType(type).intervals.map(i => (root + i) % 12);
    const score = tones.reduce((a, t) => a + chroma[t], 0) / norm / Math.sqrt(tones.length) + 0.08 * chroma[root] / norm - penalty;
    if (score > top) { top = score; best = { root, type }; }
  }
  return best;
}
function chordProgression(readings) {
  const id = c => c ? c.root + ':' + c.type : null;
  const smooth = readings.map((r, i) => {
    const around = readings.slice(Math.max(0, i - 2), i + 3).filter(Boolean);
    if (around.length < 3 || !r) return null;
    const count = c => around.filter(x => id(x) === id(c)).length;
    return around.reduce((a, b) => count(b) > count(a) ? b : a);
  });
  const out = [];
  for (let i = 0, j = 0; i < smooth.length; i = j) {
    for (j = i; j < smooth.length && id(smooth[j]) === id(smooth[i]); j++);
    if (j - i >= 5 && smooth[i] && id(out[out.length - 1]) !== id(smooth[i])) out.push(smooth[i]);
  }
  return out;
}

if (typeof module !== 'undefined') module.exports = { pluck, guitarShape, backing, melodyNotes, tablature, detectChord, chordProgression, SR, chordName,  NOTES, SCALES, CHORDS, INSTRUMENTS, keyChords, borrowed, roman, degreeChord, voicings, stringSets, triad, transpose, songLines, songChords, metronome, backing, STYLES, detectPitch, strum, tone, freq };
