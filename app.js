'use strict';
const $app = document.getElementById('app');
// ---------- utilidades ----------
const store = {
  get: (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') e.className = v;
    else if (k === 'style') e.style.cssText = v;
    else if (k.startsWith('on') || k === 'value' || k === 'checked' || k === 'selected') e[k] = v;
    else if (k === 'html') e.innerHTML = v;
    else e.setAttribute(k, v);
  }
  for (const kid of kids.flat(Infinity)) if (kid !== null && kid !== undefined && kid !== false) e.append(kid);
  return e;
}
const h = t => el('h4', {}, t);
const grey = (t, cls = '') => el('div', { class: 'grey ' + cls }, t);
const chip = (text, on, onclick) => el('button', { class: 'chip' + (on ? ' on' : ''), onclick }, text);
const chips = (cols, list) => el('div', { class: 'grid', style: `grid-template-columns:repeat(${cols},1fr)` }, list);
const ring = (icon, onclick, small) => el('button', { class: 'ring' + (small ? ' small' : ''), onclick }, icon);
const row = (...k) => el('div', { class: 'row' }, k);
const lamp = on => el('i', { class: 'lamp' + (on ? ' g' : '') });
const stepper = (label, value, min, max, step, onchange) => el('div', { class: 'row between' }, grey(label),
  el('div', { class: 'row', style: 'width:auto' },
    ring('−', () => onchange(Math.max(min, value - step)), true), el('span', { style: 'min-width:42px;text-align:center' }, String(value)),
    ring('+', () => onchange(Math.min(max, value + step)), true)));
const select = (options, value, onchange) => el('select', { onchange: e => onchange(e.target.value) },
  options.map(o => Array.isArray(o) && Array.isArray(o[1])
    ? el('optgroup', { label: o[0] }, o[1].map(([v, t]) => el('option', { value: v, selected: v === value }, t)))
    : el('option', { value: o[0], selected: o[0] === value }, o[1])));

// ---------- sonido ----------
let ctx, sources = [], playing = null, startedAt = 0, cleanup = [];
const session = type => { try { if (navigator.audioSession) navigator.audioSession.type = type; } catch {} };
const audio = () => { if (!ctx) session('playback'); ctx ??= new AudioContext({ sampleRate: SR }); ctx.resume(); return ctx; };
function source(samples, loop) {
  const b = audio().createBuffer(1, samples.length, SR);
  b.copyToChannel(samples, 0);
  const s = ctx.createBufferSource();
  s.buffer = b; s.loop = loop; s.connect(ctx.destination);
  sources.push(s);
  return s;
}
function stopSound() { sources.forEach(s => { try { s.stop(); } catch {} }); sources = []; playing = null; }
// Con la progresión en bucle, las notas y acordes sueltos suenan por encima sin cortarla.
let overlay = null;
const hush = () => { try { overlay?.stop(); } catch {} overlay = null; };
// Para lo que esté sonando en el mástil, pero deja la base.
const quiet = () => playing === 'bucle' ? hush() : stopSound();
function play(samples, loop, id) {
  if (playing === 'bucle' && ['nota', 'escala', 'acorde'].includes(id)) { hush(); (overlay = source(samples, false)).start(); return; }
  stopSound(); source(samples, loop).start(); playing = id; startedAt = ctx.currentTime;
}
window.stopAll = () => { stopSound(); cleanup.forEach(f => f()); cleanup = []; if (route()[0] !== 'inicio') render(); };
const animate = f => { let id; const tick = () => { f(); id = requestAnimationFrame(tick); }; tick(); cleanup.push(() => cancelAnimationFrame(id)); };

// ---------- ajustes ----------
let instrument = store.get('instrumento', 'Guitarra'), lefty = store.get('zurdo', false);
// Si el que estaba elegido ya no existe, vuelve a guitarra.
if (!INSTRUMENTS.some(i => i[0] === instrument)) instrument = 'Guitarra';
const tuning = () => (INSTRUMENTS.find(i => i[0] === instrument) ?? INSTRUMENTS[0])[1];
const isBass = () => instrument.startsWith('Bajo');
const mirrored = a => lefty ? a.slice().reverse() : a;
// En el banjo la 5.ª cuerda es el bordón: se afina, pero no entra en acordes ni escalas.
const fretted = () => instrument.startsWith('Banjo') ? tuning().slice(1) : tuning();

// ---------- piezas ----------
const rootPicker = (root, set) => chips(6, NOTES.map((n, i) => chip(n, i === root, () => set(i))));
function meter(value) {
  let ticks = '';
  for (let i = 0; i <= 40; i++) {
    const r = (-48 + 2.4 * i) * Math.PI / 180, m = i % 5 === 0, a = m ? 146 : 153;
    ticks += `<line x1="${150+160*Math.sin(r)}" y1="${200-160*Math.cos(r)}" x2="${150+a*Math.sin(r)}" y2="${200-a*Math.cos(r)}" stroke="#2a2018" stroke-width="${m?1.8:.8}"/>`;
  }
  const box = el('div', { style: 'width:100%;max-width:320px', html:
    `<svg width="100%" viewBox="0 0 300 200" style="border:4px solid #3b2d20;border-radius:14px;background:radial-gradient(circle at 50% 100%,#fff3cf,#e9cf94)">${ticks}<text x="150" y="122" text-anchor="middle" font-family="serif" font-size="46" fill="#2a2018"></text><text x="150" y="142" text-anchor="middle" font-family="serif" font-size="11" letter-spacing="3" fill="#2a2018">${value}</text><line class="n" x1="150" y1="200" x2="150" y2="32" stroke="#b3261e" stroke-width="2"/><circle cx="150" cy="200" r="22" fill="#2a2018"/></svg>` });
  box.set = (angle, text = '') => {
    box.querySelector('.n').setAttribute('transform', `rotate(${Math.max(-48, Math.min(48, angle))} 150 200)`);
    box.querySelector('text').textContent = text;
  };
  return box;
}
const neck = { byPosition: true, start: 0, pos: 1, bpm: 80 };
// Las notas (cuerda y traste) de una posición: la 1 empieza en la tónica de la cuerda grave.
// Tres notas por cuerda en las escalas de siete, dos en las pentatónicas; las demás, en caja de cinco trastes.
function scalePosition(intervals, root, t, number) {
  const inScale = m => intervals.includes(((m - root) % 12 + 12) % 12);
  let start = t[0] + ((root - t[0]) % 12 + 12) % 12;
  for (let k = 1; k < number; k++) do start++; while (!inScale(start));
  if (start - t[0] >= 12) start -= 12;
  const ascending = t.every((open, i) => !i || open > t[i - 1]);
  const perString = !ascending ? 0 : intervals.length === 5 ? 2 : intervals.length >= 7 ? 3 : 0;
  for (let octave = 0; ; octave += 12) {
    const out = [];
    if (perString) {
      let m = start + octave;
      t.forEach((open, string) => { for (let k = 0; k < perString; k++) { out.push({ string, fret: m - open, midi: m }); do m++; while (!inScale(m)); } });
    } else {
      const first = start + octave - t[0];
      t.forEach((open, string) => { for (let fret = first; fret <= first + 4; fret++) if (inScale(open + fret)) out.push({ string, fret, midi: open + fret }); });
    }
    if (out.every(n => n.fret >= 0)) return out;
  }
}
function fretboard(intervals, root, names = NOTES) {
  const t = fretted(), order = mirrored(t.map((_, i) => i)), count = intervals.length;
  if (neck.pos > count) neck.pos = 1;
  const rows = el('div'), ideas = el('div', { style: 'width:100%;display:flex;flex-direction:column;gap:8px;text-align:center' });
  const shape = neck.byPosition ? scalePosition(intervals, root, t, neck.pos) : null;
  const first = shape ? Math.max(0, Math.min(...shape.map(n => n.fret))) : 0, end = shape ? Math.max(first + 3, ...shape.map(n => n.fret)) : 22;
  const cells = new Map();
  let timers = [];
  const halt = () => { timers.forEach(clearTimeout); timers = []; cells.forEach(b => b.style.boxShadow = ''); };
  cleanup.push(halt);
  const draw = () => {
    cells.clear();
    rows.replaceChildren(...Array.from({ length: end - first + 1 }, (_, k) => {
      const f = first + k;
      return el('div', { style: `display:flex;height:42px;border-bottom:${f ? '1px solid #3b2d20' : '2px solid #e9cf94'}` },
        el('span', { class: 'grey', style: 'width:22px;align-self:center' }, f ? String(f) : ''),
        order.map(s => {
          const midi = t[s] + f, n = midi % 12;
          const show = shape ? shape.some(x => x.string === s && x.fret === f) : intervals.includes((n - root + 12) % 12);
          const dot = show && el('button', { style: `width:31px;height:31px;border-radius:50%;font-size:12px;border:1px solid #e9cf9480;background:${n===root?'#e9cf94':'#17110d'};color:${n===root?'#2a2018':'#f2e8d5'}`,
            onclick: () => { neck.note = n; play(tone(freq(midi), 0.6), false, 'nota'); draw(); } }, names[n]);
          if (dot) cells.set(s + ':' + f, dot);
          return el('div', { style: 'flex:1;display:flex;align-items:center;justify-content:center;background:linear-gradient(#3b2d20,#3b2d20) center/1px 100% no-repeat' }, dot);
        }));
    }));
  };
  // Sube y baja la posición al tempo elegido, encendiendo cada nota.
  const run = () => {
    halt();
    const path = [...shape, ...shape.slice(0, -1).reverse()], seconds = 60 / neck.bpm;
    play(concat(path.map(n => tone(freq(n.midi), seconds))), false, 'escala');
    path.forEach((n, i) => timers.push(setTimeout(() => { cells.forEach(b => b.style.boxShadow = ''); const b = cells.get(n.string + ':' + n.fret); if (b) b.style.boxShadow = '0 0 0 4px #f2e8d5'; }, i * seconds * 1000)));
  };
  draw();
  return el('div', { style: 'width:100%;display:flex;flex-direction:column;gap:12px;align-items:center' },
    chips(2, [chip(T('Por posiciones'), neck.byPosition, () => { quiet(); neck.byPosition = true; render(); }),
      chip(T('Todo el mástil'), !neck.byPosition, () => { quiet(); neck.byPosition = false; render(); })]),
    shape && [chips(count > 5 ? Math.min(count, 8) : 5, Array.from({ length: count }, (_, k) => chip(String(k + 1), neck.pos === k + 1, () => { quiet(); neck.pos = k + 1; render(); }))),
      grey(`Posición ${neck.pos} · ${T('Trastes')} ${first}–${end}`),
      stepper('BPM', neck.bpm, 40, 240, 10, v => { quiet(); neck.bpm = v; render(); }),
      el('button', { class: 'pill', onclick: run }, 'Practicar esta posición')],
    rows, ideas);
}
function diagram(frets, labels = []) {
  const shown = mirrored(frets), names = mirrored(frets.map((_, i) => labels[i] ?? ''));
  const pressed = frets.filter(f => f > 0), high = pressed.length ? Math.max(...pressed) : 0;
  const first = high <= 4 ? 1 : Math.min(...pressed), rows = Math.max(4, high - first + 1);
  const dot = t => el('i', { style: 'font-style:normal;width:24px;height:24px;border-radius:50%;background:#e9cf94;color:#2a2018;font-size:11px;font-weight:600;display:flex;align-items:center;justify-content:center' }, t);
  const cell = (kid, height, line) => el('div', { style: `width:38px;height:${height}px;display:flex;align-items:center;justify-content:center;${line?'background:linear-gradient(#3b2d20,#3b2d20) center/1px 100% no-repeat':''}` }, kid);
  return el('div', {},
    el('div', { style: 'display:flex' }, shown.map((f, i) => cell(f === null ? el('span', { class: 'grey' }, '×') : f === 0 ? (names[i] ? dot(names[i]) : el('span', { class: 'grey' }, '○')) : '', 28))),
    el('div', { style: first === 1 ? 'border-top:3px solid #e9cf94' : 'border-top:1px solid #3b2d20' },
      Array.from({ length: rows }, (_, r) => el('div', { style: 'display:flex;border-bottom:1px solid #3b2d20;position:relative' },
        r === 0 && first > 1 && el('span', { class: 'grey', style: 'position:absolute;left:-18px;top:12px' }, String(first)),
        shown.map((f, i) => cell(f === first + r ? dot(names[i]) : '', 44, true))))));
}
const chordCard = (c, root, onclick, on) => el('button', { class: 'card' + (on ? ' on' : ''), onclick },
  chordName(c), root !== undefined && el('small', {}, roman(c, root)));

// ---------- propuestas ----------
const MOVES = [[3,4,5],[4,6],[5,3],[4,0,1],[0,5,3],[1,3],[0,2]];
const IDEA_SCALES = ["Mayor (jónico)", "Lidio", "Mixolidio", "Pentatónica mayor", "Menor natural (eólico)", "Dórico", "Frigio", "Pentatónica menor", "Blues", "Menor armónica", "Locrio", "Locrio ♮2", "Alterada", "Lidio aumentado"];
function nextChords(chord, root, mode, sevenths) {
  let list = keyChords(root, mode, sevenths), d = list.findIndex(c => c.root === chord.root);
  if (d < 0) { list = keyChords(chord.root, chordType(chord.type).intervals.includes(3) ? 5 : 0, sevenths); d = 0; }
  return MOVES[d].map(i => list[i]);
}
const scalesOver = type => IDEA_SCALES.map(n => SCALES.find(s => s[0] === n)).filter(s => chordType(type).intervals.every(i => s[1].includes(i % 12)) || (type === '7' && s[0] === 'Blues')).slice(0, 5);
function chordsWith(note, root, intervals) {
  const allowed = intervals.map(i => (root + i) % 12), out = [];
  for (const step of intervals) for (const type of ['', 'm']) {
    const r = (root + step) % 12, notes = chordType(type).intervals.map(i => (r + i) % 12);
    if (notes.includes(note) && notes.every(n => allowed.includes(n))) out.push({ root: r, type });
  }
  return out;
}
const chordSound = c => play(strum(chordType(c.type).intervals.map(i => 48 + c.root + i), 1.2), false, 'acorde');
const scaleIdeas = (root, type) => [grey(T('Para improvisar encima')),
  chips(1, scalesOver(type).map(s => chip(`${NOTES[root]} ${T(s[0])}`, false, () => { sc.root = root; sc.index = SCALES.indexOf(s); go('escalas'); })))];

const SECTIONS = [[[[1,5,6,4],[1,6,4,5]],[[4,5,1,1],[4,1,5,6]],[[6,4,1,5],[2,3,4,5]]],[[[1,4,1,4],[1,2,3,2]],[[4,1,7,1],[1,3,4,4]],[[7,4,1,1],[3,4,1,1]]],[[[1,2,1,2],[1,2,3,2]],[[2,3,1,1],[6,7,1,1]],[[4,3,2,1],[6,2,1,1]]],[[[1,2,1,2],[1,2,1,5]],[[2,1,5,1],[1,5,2,1]],[[6,2,1,1],[3,2,1,1]]],[[[1,7,4,1],[1,5,4,4]],[[7,4,1,1],[4,7,1,1]],[[6,7,1,1],[2,4,1,1]]],[[[1,6,3,7],[1,4,1,5]],[[6,7,1,1],[3,7,1,6]],[[4,6,3,7],[6,3,4,5]]],[[[1,2,1,2],[1,7,1,2]],[[2,3,1,1],[1,6,2,1]],[[6,5,1,1],[4,5,2,1]]]];

// ---------- pantallas ----------
const screens = {};
const TOOLS = {
  afinador: ['Afinador','Afina tu instrumento'], metronomo: ['Metrónomo','Marca el pulso'], rutinas: ['Ejercicios','Calentamiento y técnica'],
  base: ['Base','Batería, bajo y acordes'], cancionero: ['Cancionero','Tus canciones'], grabadora: ['Grabar','Ensayos e ideas'],
  tararear: ['Tararear','Notas y tablatura'],
  componer: ['Componer','Beta · en pruebas'],
  mastil: ['Notas del mástil','Juego para aprenderlas'],
  oido: ['Oído','Juego de intervalos y acordes'],
  escalas: ['Escalas','En el mástil'], acordes: ['Acordes','Cómo se tocan'], progresiones: ['Progresiones','Ideas por modos'],
};
screens.inicio = () => [
  el('div', { style: 'width:100%;text-align:center;position:relative' },
    el('div', { class: 'serif', style: 'font-style:italic;font-size:52px' }, 'Riff'),
    el('div', { style: 'width:40px;height:1px;background:#e9cf94;margin:4px auto 8px' }),
    el('div', { style: 'font-size:11px;letter-spacing:3px;text-transform:uppercase;color:#e9cf94' }, T('Afina · Practica · Toca')),
    el('button', { style: 'position:absolute;right:-6px;top:6px;font-size:24px;color:#998b73;padding:8px', onclick: () => go('ajustes') }, '⚙︎')),
  [['Prepárate',['afinador','metronomo','rutinas']],['Toca',['base','cancionero','grabadora']],['Aprende',['mastil','oido','escalas','acordes','progresiones']]].map(([s, ids]) =>
    el('div', { style: 'width:100%' }, el('div', { style: 'font-size:10px;letter-spacing:4px;color:#998b73;text-transform:uppercase;margin-bottom:2px' }, T(s)),
      ids.map(id => el('button', { class: 'item', onclick: () => { if (id === 'componer') Object.assign(idea, { step: 1, message: '' }); go(id); } },
        el('span', { html: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round">${DATOS.icons[{ componer: 'progresiones', tararear: 'grabadora' }[id] ?? id]}</svg>` }),
        el('span', { style: 'flex:1' }, el('b', {}, T(TOOLS[id][0])), el('span', { class: 'grey' }, T(TOOLS[id][1]))), el('span', { class: 'grey' }, '›'))))),
];
screens.ajustes = () => {
  const kind = n => n.split(' · ')[0], kinds = [...new Set(INSTRUMENTS.map(([n]) => kind(n)))];
  const pick = n => { instrument = n; store.set('instrumento', n); render(); };
  return [h(T('Ajustes')), grey(T('Instrumento')),
  chips(2, kinds.map(k => chip(T(k), k === kind(instrument), () => { if (k !== kind(instrument)) pick(k); }))),
  grey(T('Afinación')),
  chips(2, INSTRUMENTS.filter(([n]) => kind(n) === kind(instrument)).map(([n, t]) => chip(n.includes(' · ') ? T(n.split(' · ')[1]) : T('Estándar'), n === instrument, () => pick(n)))),
  grey(tuning().map(m => NOTES[m % 12]).join(' · ')),
  chip(T('Modo zurdo') + (lefty ? ' ✓' : ''), lefty, () => { lefty = !lefty; store.set('zurdo', lefty); render(); })];
};

// --- Afinador ---
async function microphone() {
  session('play-and-record');
  return navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
}
screens.afinador = () => {
  const m = meter('CENTS'), name = el('div', { class: 'big' }, '–'), hz = grey(' ');
  const lamps = [lamp(), lamp(), lamp()], strings = mirrored(tuning()).map(n => ({ n, e: el('div', { class: 'chip', style: 'text-align:center;padding-top:10px' }, NOTES[n % 12]) }));
  const error = grey('');
  m.set(0);
  let alive = true, stream, timer;
  cleanup.push(() => { alive = false; clearInterval(timer); stream?.getTracks().forEach(t => t.stop()); });
  const asked = microphone();
  // Oído propio, creado ya (con el toque que abre la pantalla) y a la frecuencia del micrófono:
  // en iPhone y iPad el de los sonidos, a 44100 Hz o creado más tarde, puede recibir solo silencio.
  const ear = new AudioContext();
  ear.resume();
  cleanup.push(() => ear.close());
  asked.then(s => {
    if (!alive) return s.getTracks().forEach(t => t.stop());
    stream = s;
    ear.resume();
    const analyser = ear.createAnalyser();
    analyser.fftSize = 4096;
    ear.createMediaStreamSource(s).connect(analyser);
    const data = new Float32Array(4096);
    let silent = 0;
    timer = setInterval(() => {
      analyser.getFloatTimeDomainData(data);
      // Si no llega nada en tres segundos, se dice: no es lo mismo que no reconocer la nota.
      silent = data.some(v => v) ? 0 : silent + 1;
      error.textContent = silent > 33 ? 'No me llega sonido del micrófono. Cierra la app del todo y vuelve a abrirla.' : '';
      const f = detectPitch(data, ear.sampleRate);
      if (!f) return;
      const exact = 69 + 12 * Math.log2(f / 440), midi = Math.round(exact), cents = (exact - midi) * 100, ok = Math.abs(cents) < 5;
      name.textContent = NOTES[((midi % 12) + 12) % 12];
      hz.textContent = f.toFixed(1) + ' Hz';
      m.set(cents * 48 / 50);
      lamps[0].className = 'lamp' + (!ok && cents < 0 ? ' r' : '');
      lamps[1].className = 'lamp' + (ok ? ' g' : '');
      lamps[2].className = 'lamp' + (!ok && cents > 0 ? ' r' : '');
      strings.forEach(x => x.e.classList.toggle('on', x.n === midi));
    }, 90);
  }).catch(() => { error.textContent = 'No puedo usar el micrófono. Permite el acceso e inténtalo de nuevo.'; });
  return [h(T('Afinador')), m, name, hz, chips(strings.length, strings.map(x => x.e)), row(...lamps), error];
};

// --- Metrónomo ---
const met = { bpm: 100, beats: 4, sub: 1, accents: {}, train: false, target: 140, inc: 5, bars: 4, kit: false };
// El metrónomo como batería: bombo y caja alternos, charles en cada clic; respeta los tiempos silenciados.
function drumBeat(bpm, beats, sub, accents) {
  const beat = 60 / bpm * SR, loop = new Float32Array(Math.round(beat * beats));
  const k = kick(), n = snare(), h = hiHat();
  for (let i = 0; i < beats; i++) {
    const a = accents[i] ?? (i === 0 ? 1 : 0);
    if (a !== 2) mix(i % 2 ? n : k, loop, Math.floor(beat * i), a === 1 ? 1 : 0.8);
    for (let p = 0; p < sub; p++) if (p || a !== 2) mix(h, loop, Math.floor(beat * (i + p / sub)), p ? 0.6 : 1);
  }
  return loop.map(v => Math.max(-1, Math.min(1, v)));
}
// Negra, dos corcheas, tresillo y cuatro semicorcheas, dibujadas.
function figure(n) {
  const x = Array.from({ length: n }, (_, i) => 30 - (n - 1) * 6 + i * 12);
  const beam = y => `<rect x="${x[0] + 3.4}" y="${y}" width="${x[n - 1] - x[0] + 1.4}" height="3.2"/>`;
  return `<svg viewBox="0 0 60 36" width="60" height="36" fill="currentColor" style="display:block;margin:auto" aria-hidden="true">` +
    x.map(v => `<ellipse cx="${v}" cy="30" rx="4.6" ry="3.4" transform="rotate(-22 ${v} 30)"/><rect x="${v + 3.4}" y="9" width="1.4" height="20.5"/>`).join('') +
    (n > 1 ? beam(9) : '') + (n === 4 ? beam(14.5) : '') +
    (n === 3 ? `<text x="${x[1] + 4}" y="7.5" font-size="10" font-style="italic" font-family="serif" text-anchor="middle">3</text>` : '') + '</svg>';
}
screens.metronomo = () => {
  const m = meter('BPM'), lamps = Array.from({ length: met.beats }, () => lamp());
  let taps = screens.metronomo.taps ?? [];
  const tempos = () => {
    if (!met.train || met.target <= met.bpm) return [met.bpm];
    const out = [];
    for (let t = met.bpm; t < met.target; t += met.inc) out.push(t);
    return [...out, met.target];
  };
  const start = () => {
    stopSound();
    const list = tempos();
    let when = audio().currentTime + 0.05;
    startedAt = when;
    const plan = [];
    list.forEach((bpm, i) => {
      const samples = (met.kit ? drumBeat : metronome)(bpm, met.beats, met.sub, met.accents), last = i === list.length - 1;
      const times = last ? 1 : met.bars;
      plan.push({ bpm, from: when, beat: 60 / bpm });
      for (let k = 0; k < times; k++) { source(samples, last).start(when); if (!last) when += samples.length / SR; }
    });
    screens.metronomo.plan = plan;
    playing = 'metronomo';
  };
  const change = () => { if (playing === 'metronomo') start(); render(); };
  animate(() => {
    let bpm = met.bpm, beat = -1;
    if (playing === 'metronomo') {
      const p = screens.metronomo.plan.filter(p => p.from <= ctx.currentTime).pop();
      if (p) { bpm = p.bpm; beat = Math.floor((ctx.currentTime - p.from) / p.beat) % met.beats; }
    }
    m.set((bpm - 130) * 48 / 90, String(bpm));
    lamps.forEach((l, i) => l.className = 'lamp' + (i === beat ? ' g' : ''));
  });
  return [h(T('Metrónomo')), m,
    chips(2, [false, true].map(v => chip(T(v ? 'Batería' : 'Clic'), met.kit === v, () => { met.kit = v; change(); }))),
    row(...lamps.map((l, i) => {
      const a = met.accents[i] ?? (i === 0 ? 1 : 0);
      return el('button', { style: `padding:8px 3px;opacity:${a === 2 ? .25 : 1}`, onclick: () => { met.accents[i] = (a + 1) % 3; change(); } },
        el('span', { style: `display:inline-block;padding:3px;border-radius:50%;border:1px solid ${a === 1 ? '#e9cf94' : 'transparent'}` }, l));
    })),
    grey(T('Toca una luz para acentuar o silenciar ese tiempo')),
    el('input', { type: 'range', min: 40, max: 220, value: met.bpm, oninput: e => met.bpm = +e.target.value, onchange: change }),
    chip(T('Marcar tempo'), false, () => {
      const now = performance.now() / 1000;
      if (taps.length && now - taps[taps.length - 1] > 2) taps = [];
      taps = [...taps, now].slice(-6);
      screens.metronomo.taps = taps;
      if (taps.length > 1) { met.bpm = Math.round(Math.min(220, Math.max(40, 60 * (taps.length - 1) / (taps[taps.length - 1] - taps[0])))); change(); }
    }),
    grey(T('Clics en cada tiempo')),
    chips(4, [1, 2, 3, 4].map((n, i) => { const b = chip('', met.sub === n, () => { met.sub = n; change(); }); b.innerHTML = figure(n); b.setAttribute('aria-label', ['Negra', 'Corcheas', 'Tresillo', 'Semicorcheas'][i]); return b; })),
    stepper(T('Tiempos por compás'), met.beats, 1, 12, 1, v => { met.beats = v; change(); }),
    chip(T('Subir velocidad poco a poco'), met.train, () => { met.train = !met.train; change(); }),
    met.train && [stepper(T('Hasta BPM'), met.target, 40, 220, 5, v => { met.target = v; change(); }),
      stepper(T('Subir BPM'), met.inc, 2, 20, 1, v => { met.inc = v; change(); }),
      stepper(T('Cada tantos compases'), met.bars, 1, 8, 1, v => { met.bars = v; change(); })],
    ring(playing === 'metronomo' ? '■' : '▶', () => { playing === 'metronomo' ? stopSound() : start(); render(); })];
};

// --- Escalas ---
const sc = { root: 0, index: 0 };
screens.escalas = () => {
  const [name, intervals] = SCALES[sc.index];
  const move = d => { sc.index = (sc.index + d + SCALES.length) % SCALES.length; render(); };
  let n = 0;
  return [h(T('Escalas')),
    row(ring('‹', () => move(-1), true),
      select(DATOS.families.map(f => [T(f[0]), f[1].map(s => [String(n++), T(s[0])])]), String(sc.index), v => { sc.index = +v; render(); }),
      ring('›', () => move(1), true)),
    rootPicker(sc.root, r => { sc.root = r; render(); }),
    grey(intervals.map(i => NOTES[(sc.root + i) % 12]).join('  ')),
    ring('▶', () => play(concat([...intervals, 12].map(i => tone(freq(60 + sc.root + i), 0.35))), false, 'escala')),
    fretboard(intervals, sc.root)];
};

// --- Acordes ---
const ch = { root: 0, type: '', position: 0, triads: false, inv: 0, set: null };
screens.acordes = () => {
  const t = fretted(), type = chordType(ch.type);
  const upd = o => { Object.assign(ch, o); render(); };
  const list = ch.triads ? ['', 'm', 'dim', 'aug'].map(chordType) : CHORDS;
  let body;
  if (ch.triads) {
    const sets = stringSets(t), chosen = Math.min(ch.set ?? sets.length - 1, sets.length - 1);
    const shape = triad(ch.root, ch.type, ch.inv, sets[chosen], t);
    body = [chips(3, ['Fundamental','1ª inversión','2ª inversión'].map((n, i) => chip(T(n), i === ch.inv, () => upd({ inv: i })))),
      grey(T('Cuerdas')),
      chips(2, sets.map((s, i) => chip(s.map(x => NOTES[t[x] % 12]).join(' · '), i === chosen, () => upd({ set: i })))),
      shape ? [diagram(shape.frets, shape.degrees), el('div', { class: 'serif', style: 'font-size:22px' }, shape.midi.map(m => NOTES[m % 12]).join('  –  ')),
        grey(T('De grave a agudo')),
        ring('▶', () => play(concat([...shape.midi.map(m => tone(freq(m), 0.4)), strum(shape.midi, 1.2)]), false, 'acorde'))]
        : grey(T('No hay una forma cómoda en esta afinación'))];
  } else if (isBass()) {
    body = fretboard(type.intervals, ch.root);
  } else {
    const shapes = voicings(ch.root, ch.type, t), i = Math.min(ch.position, shapes.length - 1);
    body = shapes.length ? [diagram(shapes[i]),
      shapes.length > 1 && chips(shapes.length, shapes.map((_, k) => chip(String(k + 1), k === i, () => upd({ position: k })))),
      ring('▶', () => play(strum(shapes[i].map((f, s) => f === null ? null : t[s] + f).filter(x => x !== null).sort((a, b) => a - b), 1.6), false, 'acorde'))]
      : grey(T('No hay una forma cómoda en esta afinación'));
  }
  return [h(T('Acordes')),
    chips(2, [chip(T('Acorde'), !ch.triads, () => upd({ triads: false })),
      chip(T('Triadas e inversiones'), ch.triads, () => upd({ triads: true, type: ['', 'm', 'dim', 'aug'].includes(ch.type) ? ch.type : type.intervals.includes(3) ? 'm' : '' }))]),
    rootPicker(ch.root, r => upd({ root: r, position: 0 })),
    chips(ch.triads ? 4 : 5, list.map(c => chip(c.suffix || 'maj', c.suffix === ch.type, () => upd({ type: c.suffix, position: 0 })))),
    el('div', { class: 'serif', style: 'font-size:52px' }, chordName({ root: ch.root, type: ch.type })),
    body,
    grey(T('Después suele ir')),
    chips(3, nextChords({ root: ch.root, type: ch.type }, ch.root, type.intervals.includes(3) ? 5 : 0, false).map(c => chip(chordName(c), false, () => { chordSound(c); upd({ root: c.root, type: c.suffix ?? c.type, position: 0, triads: ch.triads && ['', 'm', 'dim', 'aug'].includes(c.type) }); }))),
    scaleIdeas(ch.root, ch.type)];
};

// --- Progresiones ---
const pr = { mode: 0, sevenths: false, style: '' };
screens.progresiones = () => {
  const root = store.get('tonalidad', 0), song = store.get('progresion', []);
  const upd = o => { Object.assign(pr, o); render(); };
  const sound = list => play(concat(list.map(c => strum(chordType(c.type).intervals.map(i => 48 + c.root + i), 1))), false, 'progresion');
  const setSong = s => { store.set('progresion', s); render(); };
  const scale = MODES[pr.mode];
  const inKey = keyChords(root, pr.mode, false);
  const fifths = Array.from({ length: 12 }, (_, i) => i * 7 % 12);
  const at = fifths.indexOf(root);
  const spelled = spelling(root, pr.mode, TAB_LETTERS);
  keyNames = spelled.map(n => 'CDEFGAB'[n.letter] + accidental(n.acc));
  // Los mismos nombres, en Do Re Mi, para el mástil.
  soloNames = spelled.map(n => NOTES[[0,2,4,5,7,9,11][n.letter]] + accidental(n.acc));
  const circle = el('div', { style: 'position:relative;width:290px;height:290px;flex:none;touch-action:none' },
    el('div', { style: 'position:absolute;inset:23px;border:1px solid #3b2d20;border-radius:50%' }),
    el('div', { style: 'position:absolute;left:0;right:0;top:112px;text-align:center' },
      el('div', { class: 'grey' }, T('Tonalidad')), el('div', { style: 'font:44px serif;color:#e9cf94' }, keyNames[root])));
  const setKey = note => { if (note === root) return; if (playing === 'bucle') stopSound(); pr.target = -1; pr.scale = 0; store.set('tonalidad', note); chordSound({ root: note, type: keyChords(note, pr.mode, false)[0].type }); render(); };
  const notes = fifths.map(note => {
    const c = inKey.find(c => c.root === note);
    // En el círculo, cifrado como en los tabs: C mayor, Cm menor, Cdim disminuido.
    const letter = keyNames[note];
    const label = letter + (c ? c.type : '');
    return el('button', { style: `position:absolute;width:46px;height:46px;border-radius:50%;font:${label.length > 3 ? 14 : 18}px serif;border:1px solid ${c?'#e9cf94':'#3b2d20'};background:${note===root?'#e9cf94':'#17110d'};color:${note===root?'#2a2018':c?'#f2e8d5':'#998b73'}`,
      onclick: () => { if (!dragged) chordSound(c ?? { root: note, type: '' }); } }, label);
  });
  const place = turn => notes.forEach((b, i) => {
    const a = (i - at) * Math.PI / 6 + turn;
    b.style.left = 122 + 122 * Math.sin(a) + 'px'; b.style.top = 122 - 122 * Math.cos(a) + 'px';
  });
  place(0); circle.append(...notes);
  let from = null, turn = 0, dragged = false;
  const angle = e => { const r = circle.getBoundingClientRect(); return Math.atan2(e.clientY - r.top - r.height / 2, e.clientX - r.left - r.width / 2); };
  circle.onpointerdown = e => { from = { a: angle(e), x: e.clientX, y: e.clientY }; turn = 0; dragged = false; };
  circle.onpointermove = e => {
    if (!from) return;
    if (!dragged && Math.hypot(e.clientX - from.x, e.clientY - from.y) < 8) return;
    if (!dragged) { dragged = true; circle.setPointerCapture(e.pointerId); }
    turn = angle(e) - from.a;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    place(turn);
  };
  circle.onpointerup = circle.onpointercancel = () => {
    if (from && dragged) { if (playing === 'bucle') stopSound(); pr.target = -1; pr.scale = 0; store.set('tonalidad', fifths[((at - Math.round(turn / (Math.PI / 6))) % 12 + 12) % 12]); render(); }
    from = null;
  };
  const grid = list => chips(4, list.map(c => chordCard(c, root, () => { if (song.length < 32) store.set('progresion', [...song, c]); render(); sound([c]); })));
  const group = DATOS.library.find(g => g[0] === pr.style);
  const chordsKey = keyChords(root, pr.mode, pr.sevenths);
  const ideas = group ? group[1].map(([name, degrees]) => [name ? T(name) : degrees, degrees.split(' ').map(d => degreeChord(d, root))])
    : PROGRESSIONS[pr.mode].map(d => ['', d.map(x => chordsKey[x - 1])]);
  return [h(T('Progresiones')),
    grey(T('Elige el tono')),
    chips(6, TAB_LETTERS.map((_, n) => { const s = spelling(n, pr.mode, TAB_LETTERS)[n]; return chip('CDEFGAB'[s.letter] + accidental(s.acc), n === root, () => setKey(n)); })),
    circle,
    grey(T('Toca un círculo de la rueda para oírlo.')),
    grey(T('Modo')),
    chips(2, MODE_NAMES.map((n, i) => chip(T(n), pr.mode === i, () => upd({ mode: i })))),
    ...proposalBlock(root, sound),
    ...soloBlock(root)];
};
const TAB_LETTERS = ['C','C♯','D','E♭','E','F','F♯','G','A♭','A','B♭','B'];
let keyNames = TAB_LETTERS, soloNames = NOTES;
const letters = c => keyNames[c.root] + c.type;
const chosenChords = root => pr.degrees ? pr.degrees.map(x => keyChords(root, pr.mode, false)[x - 1]) : [];
// Nada propuesto hasta que se pide: cada toque saca una distinta, al azar.
const loop = list => play(backing(list, bs.style, bs.bpm, bs.parts), true, 'bucle');
function proposalBlock(root, sound) {
  if (pr.degreesMode !== pr.mode) { pr.degrees = null; pr.target = -1; pr.scale = 0; pr.degreesMode = pr.mode; }
  const list = chosenChords(root);
  const dice = el('button', { class: 'pill', style: 'width:100%', onclick: () => {
    const all = [...new Set([...SECTIONS[pr.mode].flat(), ...PROGRESSIONS[pr.mode]].map(d => d.join()))].filter(d => d !== pr.degrees?.join());
    pr.degrees = all[Math.floor(Math.random() * all.length)].split(',').map(Number); pr.making = false; pr.target = -1; pr.scale = 0;
    const chords = chosenChords(root); store.set('progresion', chords); playing === 'bucle' ? loop(chords) : sound(chords); render();
  } }, T(list.length ? 'Otra progresión' : 'Proponme una progresión'));
  const keep = degrees => { pr.degrees = degrees.length ? degrees : null; pr.target = -1; pr.scale = 0; if (playing === 'bucle') stopSound(); store.set('progresion', chosenChords(root)); render(); };
  // La tuya: los acordes del tono, se van añadiendo al tocarlos.
  const inKey = keyChords(root, pr.mode, false);
  const own = [chip(T('Crear la mía'), pr.making, () => { pr.making = !pr.making; if (pr.making) keep([]); else render(); }),
    pr.making && grey(T('Toca los acordes en orden')),
    pr.making && chips(4, inKey.map((c, i) => chip(letters(c), false, () => { if ((pr.degrees?.length ?? 0) >= 8) return; keep([...(pr.degrees ?? []), i + 1]); chordSound(c); }))),
    pr.making && list.length > 0 && chips(2, [chip(T('Quitar el último'), false, () => keep(pr.degrees.slice(0, -1))), chip(T('Vaciar'), false, () => keep([]))])];
  // En bucle, para improvisar encima: se ilumina el acorde que va sonando.
  if (playing === 'bucle' && !list.length) stopSound();
  const names = list.map(c => el('span', { style: 'padding:0 7px' }, letters(c)));
  animate(() => { const now = playing === 'bucle' ? Math.floor((ctx.currentTime - startedAt) * bs.bpm / 240) % list.length : -1; names.forEach((n, i) => n.style.color = i === now ? '#e9cf94' : ''); });
  return [dice, ...own, list.length > 0 && el('button', { class: 'card on', style: 'font-size:24px;flex-direction:row;flex-wrap:wrap', onclick: () => sound(list) }, ...names),
    list.length > 0 && el('button', { class: 'pill', style: 'width:100%', onclick: () => { playing === 'bucle' ? stopSound() : loop(list); render(); } }, T(playing === 'bucle' ? '■ Parar' : '▶ Reproducir en bucle')),
    list.length > 0 && stepper(T('Velocidad'), bs.bpm, 50, 200, 5, v => { bs.bpm = v; if (playing === 'bucle') loop(list); render(); }),
    list.length > 0 && el('button', { class: 'grey', style: 'padding:6px', onclick: () => { baseChords = list.slice(); go('base'); } }, T('Tocar con la base'))];
}
// Sobre qué improvisar: toda la tonalidad o un acorde de la progresión, con sus escalas en el mástil.
function soloBlock(root) {
  const list = chosenChords(root), chord = list[pr.target] ?? null;
  const mode = MODES[pr.mode], major = mode[1].includes(4), named = n => SCALES.find(x => x[0] === n);
  const options = chord ? scalesOver(chord.type) : [mode, named(major ? 'Pentatónica mayor' : 'Pentatónica menor'), !major && named('Blues')].filter(Boolean);
  const scale = options[pr.scale] ?? options[0], base = chord ? chord.root : root;
  return [grey(T('Para improvisar encima'), 'left'),
    list.length > 0 && chips(5, [chip(T('Todo'), !chord, () => { pr.target = -1; pr.scale = 0; render(); }),
      ...list.map((c, i) => chip(letters(c), pr.target === i, () => { pr.target = i; pr.scale = 0; render(); }))]),
    chips(2, options.map(o => chip(`${keyNames[base]} ${T(o[0])}`, o === scale, () => { pr.scale = options.indexOf(o); render(); }))),
    fretboard(scale[1], base, soloNames)];
}

// --- Base ---
let baseChords = null;
const bs = { style: 'Rock', bpm: 90, parts: { drums: true, bass: true, chords: true }, sel: null };
screens.base = () => {
  baseChords = (baseChords?.length ? baseChords : [{root:9,type:'m'},{root:5,type:''},{root:0,type:''},{root:7,type:''}]).slice(0, 32);
  const list = baseChords;
  const start = () => play(backing(list, bs.style, bs.bpm, bs.parts), true, 'base');
  const change = () => { if (playing === 'base') start(); render(); };
  const cards = list.map((c, i) => { const l = lamp(); const b = el('button', { class: 'card' + (bs.sel === i ? ' on' : ''), style: 'min-height:80px;gap:10px', onclick: () => { bs.sel = bs.sel === i ? null : i; render(); } }, l, chordName(c)); b.l = l; return b; });
  animate(() => {
    const cur = playing === 'base' ? Math.floor((ctx.currentTime - startedAt) * bs.bpm / 240) % list.length : -1;
    cards.forEach((c, i) => c.l.className = 'lamp' + (i === cur ? ' g' : ''));
  });
  const sel = bs.sel !== null ? list[bs.sel] : null;
  const part = (k, n) => chip(T(n), bs.parts[k], () => { bs.parts[k] = !bs.parts[k]; change(); });
  return [h(T('Base')),
    chips(3, Object.keys(STYLES).map(s => chip(T(s), s === bs.style, () => { bs.style = s; change(); }))),
    chips(3, [part('drums','Batería'), part('bass','Bajo'), part('chords','Acordes')]),
    stepper('Tempo', bs.bpm, 50, 200, 5, v => { bs.bpm = v; change(); }),
    chips(4, [...cards, list.length < 32 && el('button', { class: 'card', style: 'min-height:80px', onclick: () => { list.push({ ...list[list.length - 1] }); change(); } }, '+')]),
    sel ? [rootPicker(sel.root, r => { sel.root = r; change(); }),
      chips(5, CHORDS.map(c => chip(c.suffix || 'maj', c.suffix === sel.type, () => { sel.type = c.suffix; change(); }))),
      list.length > 1 && el('button', { class: 'pill', onclick: () => { list.splice(bs.sel, 1); bs.sel = null; change(); } }, T('Quitar compás'))]
      : grey(T('Nota') + ' · ' + T('Tipo') + ': ▢'),
    ring(playing === 'base' ? '■' : '▶', () => { playing === 'base' ? stopSound() : start(); render(); })];
};

// --- Cancionero ---
const songs = () => store.get('canciones', []);
const saveSong = s => { const all = songs(), i = all.findIndex(x => x.id === s.id); i < 0 ? all.push(s) : all[i] = s; store.set('canciones', all); };
screens.cancionero = () => [h(T('Cancionero')),
  songs().map(s => el('button', { class: 'item', onclick: () => go('cancion/' + s.id) }, el('span', { style: 'flex:1' }, el('b', {}, s.title || '—')), el('span', { class: 'grey' }, '›'))),
  el('button', { class: 'pill', onclick: () => { screens.editar.from = false; go('editar/' + Date.now()); } }, '+ ' + (LANG === 'es' ? 'Nueva canción' : LANG === 'de' ? 'Neuer Song' : LANG === 'fr' ? 'Nouvelle chanson' : LANG === 'it' ? 'Nuova canzone' : LANG === 'pt' ? 'Nova canção' : 'New song'))];
// Los acordes puestos encima de la letra (dos líneas) se pasan a [Do]letra para poder tocarlos uno a uno.
function toInline(text) {
  const lines = text.replace(/\r/g, '').split('\n'), out = [];
  for (let i = 0; i < lines.length; i++) {
    const words = lines[i].includes('[') ? [] : [...lines[i].matchAll(/\S+/g)];
    if (!words.length || !words.every(w => transpose(w[0], 0))) { out.push(lines[i]); continue; }
    const next = lines[i + 1];
    if (!next?.trim() || next.includes('[') || next.trim().split(/\s+/).every(w => transpose(w, 0))) { out.push(words.map(w => `[${w[0]}]`).join(' ')); continue; }
    let lyric = next;
    for (const w of words.reverse()) {
      const at = w.index >= lyric.length ? lyric.length : lyric.lastIndexOf(' ', w.index) + 1;
      lyric = lyric.slice(0, at) + `[${w[0]}]` + lyric.slice(at);
    }
    out.push(lyric); i++;
  }
  return out.join('\n');
}
// Cada línea, en trozos {acorde, palabra}.
const songTokens = text => toInline(text).split('\n').map(line => {
  const list = []; let chord = '';
  for (const m of line.matchAll(/\[([^\]]*)\]|([^\s\[]+\s*)|(\s+)/g)) {
    if (m[1] !== undefined) { if (chord) list.push({ c: chord, w: '' }); chord = m[1]; }
    else { list.push({ c: chord, w: m[2] ?? m[3] }); chord = ''; }
  }
  if (chord) list.push({ c: chord, w: '' });
  return list;
});
const tokensText = lines => lines.map(l => l.map((t, i) => (t.c ? `[${t.c}]` : '') + t.w + (!t.w && i < l.length - 1 ? ' ' : '')).join('').trimEnd()).join('\n');

screens.editar = id => {
  const s = songs().find(x => x.id === id) ?? { id, title: '', text: '', transpose: 0 };
  let value = s.text, lines, picked = null;
  const title = el('input', { type: 'text', value: s.title, placeholder: T('Título') });
  const body = el('div', { style: 'width:100%;display:flex;flex-direction:column;gap:12px' });
  const panel = el('div', { style: 'position:sticky;bottom:0;width:100%;background:#17110d;border-top:1px solid #e9cf94;padding:8px 0;display:none' });
  const small = (label, on, onclick) => el('button', { style: `border:1px solid ${on ? '#e9cf94' : '#3b2d20'};border-radius:18px;padding:8px 11px;font-family:serif`, onclick }, label);
  const wrap = (...items) => el('div', { style: 'display:flex;flex-wrap:wrap;gap:6px;justify-content:center;margin:4px 0' }, ...items);
  const close = () => { picked = null; panel.style.display = 'none'; drawSong(); };
  const put = c => { picked.token.c = c; value = tokensText(lines); drawSong(); drawPanel(); };
  const drawPanel = () => {
    const now = picked.token.c, used = [...new Set(lines.flat().map(t => t.c).filter(Boolean))];
    const base = /^(Do|Re|Mi|Fa|Sol|La|Si|[A-G])[#♯b♭]?/.exec(now)?.[0];
    panel.style.display = 'block';
    panel.replaceChildren(...[
      el('div', { class: 'grey', style: 'text-align:center' }, `${T('Acorde para')} «${picked.token.w.trim() || '♪'}»`),
      used.length > 0 && wrap(...used.map(c => small(c, c === now, () => { put(c); close(); }))),
      wrap(...NOTES.map(n => small(n, n === base, () => put(n)))),
      base && wrap(...['', 'm', '7', 'm7', 'maj7', 'sus2', 'sus4', 'add9', 'dim'].map(q => small(base + q, base + q === now, () => put(base + q)))),
      wrap(small(T('Quitar'), false, () => { put(''); close(); }), small('✓ ' + T('Listo'), true, close))].filter(Boolean));
  };
  const token = (line, t) => el('button', { style: `display:flex;flex-direction:column;align-items:flex-start;padding:2px 3px;min-width:30px;border-radius:6px;background:${picked?.token === t ? '#3b2d20' : 'none'}`,
    onclick: () => { picked = { token: t }; drawSong(); drawPanel(); } },
    el('b', { style: 'color:#e9cf94;font:bold 15px serif;min-height:20px' }, t.c), el('span', { style: 'font-size:17px' }, t.w.trim() || '·'));
  const drawSong = () => body.replaceChildren(
    el('div', { class: 'grey', style: 'text-align:center' }, T('Toca una palabra para ponerle un acorde')),
    ...lines.map(line => el('div', { style: 'display:flex;flex-wrap:wrap;align-items:flex-end;gap:3px' }, ...line.map(t => token(line, t)),
      el('button', { class: 'grey', style: 'padding:2px 8px;border:1px dashed #3b2d20;border-radius:6px', onclick: () => { const t = { c: '', w: '' }; if (line.length) { const last = line[line.length - 1]; last.w = last.w.trimEnd() + ' '; } line.push(t); picked = { token: t }; drawSong(); drawPanel(); } }, '+'))),
    el('button', { class: 'pill', onclick: writing }, T('Escribir o cambiar la letra')));
  const writing = () => {
    lines = null; picked = null; panel.style.display = 'none';
    const text = el('textarea', { value, placeholder: T('Escribe o pega aquí la letra'), oninput: e => { value = e.target.value; } });
    body.replaceChildren(text, el('button', { class: 'pill', onclick: chording }, T('Poner acordes')));
  };
  const chording = () => { if (!value.trim()) return; lines = songTokens(value); value = tokensText(lines); drawSong(); };
  value.trim() ? chording() : writing();
  return [h(T('Cancionero')), title, body, panel,
    row(ring('✓', () => { saveSong({ ...s, title: title.value.trim(), text: value }); back(); }),
      el('button', { class: 'grey', style: 'padding:12px', onclick: () => { store.set('canciones', songs().filter(x => x.id !== id)); back(screens.editar.from ? 2 : 1); } }, T('Borrar')))];
};
screens.cancion = id => {
  const s = songs().find(x => x.id === id);
  if (!s) return [grey('—')];
  const size = store.get('letra', 14), chords = songChords(s.text, s.transpose);
  const box = el('div', { class: 'song' }, songLines(s.text, s.transpose).map(l => el('pre', { style: `--f:${size}px;color:${l.chords ? '#e9cf94' : '#f2e8d5'};min-height:1em` }, l.text)));
  let scrolling = false, speed = 0, pos = 0;
  animate(() => { if (scrolling) { pos += speed; box.scrollTop = pos; } });
  const button = chip('▶ Auto', false, () => { scrolling = !scrolling; pos = box.scrollTop; speed = 0.25; button.classList.toggle('on', scrolling); });
  const first = chords[0], minor = first && (first.type === 'm' || first.type === 'm7');
  return [h(T('Cancionero')), el('div', { class: 'serif', style: 'font-size:22px' }, s.title),
    first && chips(3, [chip(T('Base'), false, () => { baseChords = chords; go('base'); }),
      chip(T('Escala'), false, () => { sc.root = first.root; sc.index = SCALES.indexOf(MODES[minor ? 5 : 0]); go('escalas'); }),
      chip(T('Acordes'), false, () => { Object.assign(ch, { root: first.root, type: first.type, triads: false, position: 0 }); go('acordes'); })]),
    box,
    stepper('♭ ♯', s.transpose, -11, 11, 1, v => { saveSong({ ...s, transpose: v }); render(); }),
    stepper('A a', size, 10, 24, 2, v => { store.set('letra', v); render(); }),
    chips(2, [button, chip(T('Editar'), false, () => { screens.editar.from = true; go('editar/' + s.id); })])];
};

// --- Ejercicios ---
const EXERCISES = [["Cromático 1-2-3-4", "Calentamiento", "Un dedo por traste. Deja los dedos apoyados y alterna la púa: abajo, arriba."], ["Araña", "Calentamiento", "Salta entre dos cuerdas sin levantar los dedos más de lo necesario."], ["Dedos cruzados 1-3-2-4", "Calentamiento", "El mismo recorrido con otro orden de dedos, para darles independencia."], ["Saltos de cuerda", "Técnica", "Salta una cuerda y vuelve. Mira la mano derecha."], ["Ligados", "Técnica", "Toca solo la primera con la púa: la segunda, martilleando el dedo."], ["Por todo el mástil", "Técnica", "Sube un traste cada cuatro notas sin perder el pulso."], ["Pentatónica menor de La", "Escalas", "La caja más usada para improvisar. Sube y baja sin cortar."], ["Escala de Do mayor", "Escalas", "Di el nombre de cada nota mientras la tocas."], ["Arpegios Do · Lam · Fa · Sol", "Arpegios", "Las notas de cada acorde, una a una. Escucha cómo cambia el color."]];
// Los demás ejercicios: cada uno con la función que da sus notas (cuerda y traste) para la afinación elegida.
const cells = t => t.map((_, i) => i);
const position = (t, intervals, root, n = 1) => scalePosition(intervals, root, t, n).map(x => ({ s: x.string, f: x.fret }));
const thereAndBack = path => [...path, ...path.slice(0, -1).reverse()];
// Secuencias: la escala en grupos (de 3, de 4) o saltando de dos en dos (terceras), subiendo y bajando.
const sequence = (path, shape) => [path, path.slice().reverse()].flatMap(p => p.flatMap((_, i) => i + Math.max(...shape) < p.length ? shape.map(k => p[i + k]) : []));
const MAJOR = [0,2,4,5,7,9,11], MINOR = [0,2,3,5,7,8,10], HARMONIC = [0,2,3,5,7,8,11], PENTA = [0,3,5,7,10], PENTA_MAJOR = [0,2,4,7,9], BLUES = [0,3,5,6,7,10];
const perString = frets => t => cells(t).flatMap(s => frets.map(f => ({ s, f })));
const arpeggios = chords => t => chords.flatMap(([root, intervals]) => thereAndBack(position(t, intervals, root)));
EXERCISES.push(
  ['Dedos 1-4-2-3', 'Calentamiento', 'Cuesta más que el cromático. Despacio y sin levantar de más.', perString([1,4,2,3])],
  ['Cromático al revés 4-3-2-1', 'Calentamiento', 'Empieza por el meñique y deja los demás preparados.', perString([4,3,2,1])],
  ['Estiramiento 1-2-4', 'Calentamiento', 'Abre la mano sin forzar. Si duele, para.', perString([5,6,8])],
  ['Púa alterna en una cuerda', 'Técnica', 'Abajo y arriba, siempre igual de fuerte.', t => cells(t).flatMap(s => [5,5,5,5,7,7,7,7,8,8,8,8].map(f => ({ s, f })))],
  ['Cambio de cuerda', 'Técnica', 'Dos cuerdas vecinas sin romper el abajo-arriba.', t => cells(t).slice(0, -1).flatMap(s => [{ s, f: 5 }, { s: s + 1, f: 5 }, { s, f: 7 }, { s: s + 1, f: 7 }])],
  ['Ligados de bajada', 'Técnica', 'Púa solo en la primera: la segunda suena al tirar del dedo.', perString([7,5,8,5])],
  ['Trinos', 'Técnica', 'Una púa y el resto con la mano izquierda. Que suenen iguales.', perString([5,7,5,7,5,7,5,7])],
  ['Octavas', 'Técnica', 'La misma nota, grave y aguda. Apaga la cuerda de en medio.', t => cells(t).slice(0, -2).flatMap(s => [3,5,7,8].flatMap(f => { const high = t[s] + f + 12 - t[s + 2]; return high >= 0 && high <= 22 ? [{ s, f }, { s: s + 2, f: high }] : []; }))],
  ['Pentatónica menor, 2.ª posición', 'Escalas', 'La caja siguiente a la de siempre. Únelas.', t => thereAndBack(position(t, PENTA, 9, 2))],
  ['Pentatónica en grupos de 3', 'Escalas', 'Tres notas y vuelve a empezar desde la siguiente.', t => sequence(position(t, PENTA, 9), [0,1,2])],
  ['Pentatónica en grupos de 4', 'Escalas', 'Acentúa la primera de cada cuatro.', t => sequence(position(t, PENTA, 9), [0,1,2,3])],
  ['Pentatónica mayor de Do', 'Escalas', 'El sonido alegre del country y del pop.', t => thereAndBack(position(t, PENTA_MAJOR, 0))],
  ['Escala de blues de La', 'Escalas', 'La pentatónica con una nota de paso. Apóyate poco en ella.', t => thereAndBack(position(t, BLUES, 9))],
  ['La menor natural', 'Escalas', 'Las mismas notas que Do mayor, empezando en La.', t => thereAndBack(position(t, MINOR, 9))],
  ['La menor armónica', 'Escalas', 'La séptima sube: suena clásico, casi oriental.', t => thereAndBack(position(t, HARMONIC, 9))],
  ['Do mayor en terceras', 'Escalas', 'Salta una nota cada vez. Muy útil para hacer melodías.', t => sequence(position(t, MAJOR, 0), [0,2])],
  ['Do mayor en grupos de 3', 'Escalas', 'Tres notas y vuelve a empezar desde la siguiente.', t => sequence(position(t, MAJOR, 0), [0,1,2])],
  ['Do mayor en grupos de 4', 'Escalas', 'La secuencia clásica para ganar velocidad.', t => sequence(position(t, MAJOR, 0), [0,1,2,3])],
  ['Arpegios mayores Do · Fa · Sol', 'Arpegios', 'Fundamental, tercera y quinta. Que no se monten las notas.', arpeggios([[0,[0,4,7]],[5,[0,4,7]],[7,[0,4,7]]])],
  ['Arpegios menores Lam · Rem · Mim', 'Arpegios', 'Escucha la tercera menor.', arpeggios([[9,[0,3,7]],[2,[0,3,7]],[4,[0,3,7]]])],
  ['Arpegios de séptima Rem7 · Sol7 · Domaj7', 'Arpegios', 'El ii-V-I del jazz, nota a nota.', arpeggios([[2,[0,3,7,10]],[7,[0,4,7,10]],[0,[0,4,7,11]]])],
);
const GROUPS = ['Calentamiento','Técnica','Escalas','Arpegios'];
function exerciseSteps(id, t) {
  if (EXERCISES[id][3]) return EXERCISES[id][3](t);
  const strings = t.map((_, i) => i), step = (s, f) => ({ s, f });
  const up = (notes, from, to) => { const path = strings.flatMap(s => Array.from({ length: to - from + 1 }, (_, i) => from + i).filter(f => notes.includes((t[s] + f) % 12)).map(f => step(s, f))); return [...path, ...path.slice(0, -1).reverse()]; };
  if (id === 0) return [...strings.flatMap(s => [1,2,3,4].map(f => step(s, f))), ...strings.slice().reverse().flatMap(s => [4,3,2,1].map(f => step(s, f)))];
  if (id === 1) return strings.slice(0, -1).flatMap(s => [step(s,1), step(s+1,3), step(s,2), step(s+1,4)]);
  if (id === 2) return strings.flatMap(s => [1,3,2,4].map(f => step(s, f)));
  if (id === 3) return strings.slice(0, -2).flatMap(s => [step(s,1), step(s+2,2), step(s,3), step(s+2,4)]);
  if (id === 4) return strings.flatMap(s => [5,7,5,7].map(f => step(s, f)));
  if (id === 5) return [1,2,3,4,5,6,7,8].flatMap(p => [0,1,2,3].map(i => step(p % 2, p + i)));
  if (id === 6) return up([9,0,2,4,7], 5, 8);
  if (id === 7) return up([0,2,4,5,7,9,11], 7, 10);
  return [[0,4,7],[9,0,4],[5,9,0],[7,11,2]].flatMap(c => up(c, 0, 3));
}
const exerciseRow = i => el('button', { class: 'card', onclick: () => { ex.session = null; go('ejercicio/' + i); } }, T(EXERCISES[i][0]));
let exerciseGroup = 'Calentamiento';
screens.rutinas = () => [h(T('Ejercicios')),
  chips(2, GROUPS.map(g => chip(T(g), g === exerciseGroup, () => { exerciseGroup = g; render(); }))),
  chips(1, EXERCISES.map((e, i) => e[1] === exerciseGroup ? exerciseRow(i) : null).filter(Boolean))];
const ex = { bpm: 70, faster: false };
screens.ejercicio = id => {
  const [name, , tip] = EXERCISES[id], t = fretted(), steps = exerciseSteps(id, t);
  const now = el('div', { class: 'serif', style: 'font-size:44px;color:#e9cf94' }), tab = el('div', { style: 'width:100%;font:15px monospace' });
  const playingThis = () => playing === 'ejercicio';
  let drawn = -1;
  const draw = current => {
    if (current === drawn) return;
    drawn = current;
    now.textContent = `${NOTES[t[steps[current].s] % 12]} · ${steps[current].f}`;
    const first = current - current % 8;
    tab.replaceChildren(...t.map((_, i) => t.length - 1 - i).map(s => el('div', { style: 'display:flex' },
      el('span', { class: 'grey', style: 'width:38px' }, NOTES[t[s] % 12]),
      Array.from({ length: 8 }, (_, k) => { const x = steps[first + k], here = x?.s === s;
        return el('span', { style: `flex:1;text-align:center;line-height:1.7;color:${here ? (first + k === current ? '#17110d;background:#e9cf94' : '#f2e8d5') : '#3b2d20'}` }, here ? String(x.f) : '—'); }))));
  };
  const start = () => {
    const beat = 60 / ex.bpm, n = Math.round(beat * SR), round = new Float32Array(n * steps.length), tick = click(false);
    steps.forEach((x, i) => { mix(tone(freq(t[x.s] + x.f), beat), round, i * n); mix(tick, round, i * n, 0.4); });
    play(round, true, 'ejercicio');
  };
  animate(() => {
    let current = 0;
    if (playingThis()) {
      const elapsed = ctx.currentTime - startedAt;
      if (elapsed >= steps.length * 60 / ex.bpm) {
        const x = ex.session;
        if (x && ctx.currentTime - x.since >= x.secs) {
          stopSound();
          if (x.i + 1 < x.ids.length) { x.i++; ex.autostart = true; stack[stack.length - 1] = 'ejercicio/' + x.ids[x.i]; }
          render(); return;
        }
        if (ex.faster) { ex.bpm = Math.min(200, ex.bpm + 5); start(); render(); return; }
      }
      current = Math.floor(elapsed / (60 / ex.bpm)) % steps.length;
    }
    draw(Math.max(0, current));
  });
  if (ex.autostart) { ex.autostart = false; queueMicrotask(() => { start(); ex.session.since = ctx.currentTime; render(); }); }
  return [h(T('Ejercicios')), ex.session && grey(`${T(ex.session.name)} — ${ex.session.i + 1} / ${ex.session.ids.length}`), el('div', { class: 'serif', style: 'font-size:24px;text-align:center' }, T(name)),
    el('div', { class: 'grey', style: 'text-align:center' }, T(tip)), now, tab,
    stepper('Tempo', ex.bpm, 40, 200, 5, v => { ex.bpm = v; if (playingThis()) start(); render(); }),
    chip(T('Subir velocidad en cada vuelta'), ex.faster, () => { ex.faster = !ex.faster; render(); }),
    ring(playingThis() ? '■' : '▶', () => { if (playingThis()) stopSound(); else { start(); if (ex.session) ex.session.since = ctx.currentTime; } render(); })];
};

// --- Notas del mástil: el juego ---
// Método: una cuerda cada vez, primero las naturales, en orden aleatorio y repitiendo las que fallas.
DATOS.icons.mastil = '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2"/>';
const game = { find: false, string: 0, sharps: false, show: false, timed: false };
screens.mastil = () => {
  const t = fretted(), natural = [0,2,4,5,7,9,11], pc = q => (t[q.s] + q.f) % 12;
  if (game.string >= t.length) game.string = 0;
  const strings = game.string < 0 ? t.map((_, i) => i) : [game.string];
  const pool = strings.flatMap(s => Array.from({ length: 13 }, (_, f) => ({ s, f }))).filter(q => game.sharps || natural.includes(pc(q)));
  const key = `record:${instrument}:${game.find}:${game.string}:${game.sharps}`;
  const missed = [];
  let q, done = false, right = 0, streak = 0, left = 60, clock, pause;
  cleanup.push(() => { clearInterval(clock); clearTimeout(pause); });
  const score = grey(''), ask = el('div', { class: 'serif', style: 'font-size:22px;text-align:center;min-height:34px' }), note = grey(''), neck = el('div', { style: 'width:100%' }), answers = el('div', { style: 'width:100%' });
  const status = () => score.textContent = game.show ? '' : game.timed ? `${left} s · Aciertos ${right} · Récord ${store.get(key, 0)}` : `Aciertos ${right} · Seguidas ${streak}`;
  const string = s => `${t.length - s}.ª cuerda (${NOTES[t[s] % 12]})`;
  const draw = () => neck.replaceChildren(
    ...t.map((_, i) => t.length - 1 - i).map(s => el('div', { style: `display:flex;${lefty ? 'flex-direction:row-reverse;' : ''}height:34px;opacity:${strings.includes(s) ? 1 : .35}` },
      Array.from({ length: 13 }, (_, f) => {
        const here = { s, f }, asked = q && q.s === s && q.f === f;
        let text = null, colour = '#17110d', ink = '#f2e8d5';
        if (game.show) { if (strings.includes(s) && (game.sharps || natural.includes(pc(here)))) text = NOTES[pc(here)]; }
        else if (done && done.right.some(x => x.s === s && x.f === f)) { text = NOTES[pc(here)]; colour = '#8fe05a'; ink = '#17110d'; }
        else if (done && done.wrong && done.wrong.s === s && done.wrong.f === f) { text = NOTES[pc(here)]; colour = '#d9453a'; }
        else if (!game.find && asked) { text = '?'; colour = '#e9cf94'; ink = '#2a2018'; }
        return el('button', { 'data-pos': `${s}:${f}`, style: `flex:1;min-width:0;display:flex;align-items:center;justify-content:center;border-${lefty ? 'left' : 'right'}:${f ? '1px solid #3b2d20' : '3px solid #e9cf94'};background:linear-gradient(#5a4632,#5a4632) center/100% 1px no-repeat`,
          onclick: () => { if (game.find && !game.show && s === q?.s) answer(pc(here) === pc(q), here); else if (game.show) play(tone(freq(t[s] + f), 0.6), false, 'nota'); } },
          text && el('span', { style: `width:24px;height:24px;border-radius:50%;border:1px solid #e9cf94;font-size:10px;line-height:22px;text-align:center;flex:none;background:${colour};color:${ink}` }, text));
      }))),
    el('div', { style: `display:flex;${lefty ? 'flex-direction:row-reverse' : ''}` }, Array.from({ length: 13 }, (_, f) => el('span', { class: 'grey', style: 'flex:1;text-align:center;font-size:10px;padding-top:2px' }, [0,3,5,7,9,12].includes(f) ? String(f) : ''))));
  const next = () => {
    done = false; note.textContent = ' ';
    // Las falladas vuelven pronto.
    const again = missed.length && Math.random() < 0.4 ? missed.shift() : null;
    let pick = again;
    while (!pick || (q && pick.s === q.s && pick.f === q.f && pool.length > 1)) pick = pool[Math.floor(Math.random() * pool.length)];
    q = pick;
    ask.textContent = game.find ? `Toca un ${NOTES[pc(q)]} en la ${string(q.s)}` : '¿Qué nota es?';
    draw();
  };
  const answer = (ok, tapped) => {
    if (done || left <= 0) return;
    if (game.timed && !clock) clock = setInterval(() => {
      left--; status();
      if (left > 0) return;
      clearInterval(clock); clearTimeout(pause);
      const best = store.get(key, 0);
      if (right > best) store.set(key, right);
      ask.textContent = `Tiempo: ${right} aciertos${right > best ? ' · ¡récord!' : ''}`; note.textContent = '';
      answers.replaceChildren(chip('Otra ronda', true, () => render()));
      status();
    }, 1000);
    const goal = game.find ? pool.concat(q).filter(x => x.s === q.s && pc(x) === pc(q)) : [q];
    done = { right: ok && tapped ? [tapped] : goal, wrong: !ok && tapped };
    play(tone(freq(t[q.s] + q.f), 0.6), false, 'nota');
    if (ok) { right++; streak++; } else {
      streak = 0; missed.push(q);
      // Pista para fijarla: la referencia más cercana.
      const open = NOTES[t[q.s] % 12];
      note.textContent = `Era ${NOTES[pc(q)]}: ${string(q.s)}, traste ${goal[0].f}${goal[0].f === 0 ? ' (al aire)' : goal[0].f === 12 ? `, como al aire (${open})` : ''}.`;
    }
    status(); draw();
    pause = setTimeout(next, ok ? 500 : 1800);
  };
  const names = natural.concat(game.sharps ? [1,3,6,8,10] : []).sort((a, b) => a - b);
  if (!game.show && !game.find) answers.replaceChildren(chips(game.sharps ? 6 : 7, names.map(n => chip(NOTES[n], false, () => answer(n === pc(q))))));
  const set = o => { Object.assign(game, o); render(); };
  status();
  if (game.show) { ask.textContent = 'Míralas y tócalas'; draw(); } else next();
  return [h(T('Notas del mástil')),
    chips(3, [chip('¿Qué nota es?', !game.show && !game.find, () => set({ find: false, show: false })), chip('Encuéntrala', !game.show && game.find, () => set({ find: true, show: false })), chip('Ver las notas', game.show, () => set({ show: true }))]),
    score, ask, neck, note, answers,
    grey('Empieza por una cuerda. Cuando la tengas, pasa a la siguiente.'),
    chips(4, [...t.map((_, i) => chip(`${t.length - i}.ª ${NOTES[t[i] % 12]}`, game.string === i, () => set({ string: i }))), chip('Todas', game.string < 0, () => set({ string: -1 }))]),
    chips(2, [chip('Con sostenidos y bemoles', game.sharps, () => set({ sharps: !game.sharps })), chip('Contrarreloj (60 s)', game.timed, () => set({ timed: !game.timed }))])];
};

// --- Juego de oído ---
// Se empieza con pocas opciones; cada seis aciertos se añade una.
DATOS.icons.oido = '<path d="M6 9a6 6 0 0 1 12 0c0 4-4 4.5-4 8a3 3 0 0 1-6 .5M9.5 9a2.5 2.5 0 0 1 5 0c0 1.5-1.5 2-2.5 3"/>';
const EAR = {
  intervals: { start: 3, list: [['Octava',[0,12]], ['Quinta',[0,7]], ['Tercera mayor',[0,4]], ['Tercera menor',[0,3]], ['Cuarta',[0,5]], ['Segunda mayor',[0,2]], ['Sexta mayor',[0,9]], ['Segunda menor',[0,1]], ['Séptima menor',[0,10]], ['Séptima mayor',[0,11]], ['Sexta menor',[0,8]], ['Tritono',[0,6]]] },
  chords: { start: 2, list: [['Mayor',[0,4,7]], ['Menor',[0,3,7]], ['Séptima',[0,4,7,10]], ['Disminuido',[0,3,6]], ['Aumentado',[0,4,8]], ['Mayor séptima',[0,4,7,11]], ['Menor séptima',[0,3,7,10]]] },
};
const hearing = { kind: 'intervals' };
screens.oido = () => {
  const set = EAR[hearing.kind], key = 'oido:' + hearing.kind;
  const level = () => Math.min(set.list.length, set.start + Math.floor(store.get(key, 0) / 6));
  let q, heard = false, done = false, right = 0, streak = 0, wait;
  cleanup.push(() => clearTimeout(wait));
  const score = grey(''), ask = el('div', { class: 'serif', style: 'font-size:22px;text-align:center' }), note = grey(' '), answers = el('div', { style: 'width:100%' });
  const status = () => score.textContent = `Aciertos ${right} · Seguidas ${streak} · ${level()} de ${set.list.length} opciones`;
  // Intervalo: una nota y después la otra. Acorde: las notas una a una y luego juntas.
  const sound = ([, steps]) => {
    const chord = hearing.kind === 'chords', gap = chord ? 0.22 : 0.7, out = new Float32Array(Math.round(SR * (chord ? 2.8 : 2)));
    steps.forEach((x, i) => {
      const one = pluck(freq(q.root + x), 1.2);
      mix(one, out, Math.round(SR * gap * i), 0.45);
      if (chord) mix(one, out, Math.round(SR * 1.4), 0.3);
    });
    play(out, false, 'oido');
  };
  const listen = () => { sound(q.answer); heard = true; if (!done) { ask.textContent = '¿Qué has oído?'; note.textContent = ' '; } };
  const draw = () => answers.replaceChildren(...[chips(2, set.list.slice(0, level()).map(a => {
    const c = chip(a[0], false, () => choose(a));
    if (done && a === q.answer) c.style.cssText += 'border-color:#8fe05a;color:#8fe05a';
    if (done && a === done.chosen && a !== q.answer) c.style.cssText += 'border-color:#d9453a;color:#d9453a';
    return c;
  })), done && done.chosen !== q.answer && el('div', { style: 'padding-top:10px' }, chip('Siguiente', true, () => { next(); listen(); }))].filter(Boolean));
  const next = () => {
    const options = set.list.slice(0, level());
    let a = options[Math.floor(Math.random() * options.length)];
    q = { answer: a, root: 48 + Math.floor(Math.random() * 13) };
    done = false; heard = false; ask.textContent = 'Toca y escucha'; note.textContent = ' '; draw();
  };
  const choose = a => {
    // Después de fallar, se pueden tocar las opciones para compararlas.
    if (done) { if (done.chosen !== q.answer) sound(a); return; }
    if (!heard) return;
    done = { chosen: a };
    if (a === q.answer) {
      right++; streak++;
      const before = level();
      store.set(key, store.get(key, 0) + 1);
      note.textContent = level() > before ? `Nueva opción: ${set.list[level() - 1][0]}` : '¡Bien!';
      wait = setTimeout(() => { next(); listen(); }, level() > before ? 1800 : 900);
    } else {
      streak = 0;
      note.textContent = `Era ${q.answer[0]}. Toca las opciones para compararlas.`;
    }
    status(); draw();
  };
  next(); status();
  return [h(T('Oído')),
    chips(2, [['intervals','Intervalos'], ['chords','Acordes']].map(([k, n]) => chip(n, hearing.kind === k, () => { hearing.kind = k; render(); }))),
    score, ask, ring('▶', listen), note, answers];
};

// --- Grabadora ---
const db = () => new Promise((ok, fail) => {
  const r = indexedDB.open('riff', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('audios', { keyPath: 'id' });
  r.onsuccess = () => ok(r.result);
  r.onerror = () => fail(r.error);
});
const tx = async (mode, f) => {
  const d = await db();
  return new Promise((ok, fail) => { const t = d.transaction('audios', mode), r = f(t.objectStore('audios')); t.oncomplete = () => ok(r.result); t.onerror = () => fail(t.error); });
};
const addAudio = (name, blob, cat = 'Ideas') => tx('readwrite', s => s.put({ id: Date.now(), name, blob, cat }));
const categories = () => ['Ensayos', 'Ideas', ...store.get('categorias', [])];
let shelf = 'Ensayos';
screens.grabadora = () => {
  const list = el('div', { style: 'width:100%' }), light = el('i', { class: 'lamp' }), error = grey('');
  const reload = () => tx('readonly', s => s.getAll()).then(all => {
    const mine = all.filter(a => (a.cat ?? 'Ensayos') === shelf);
    list.replaceChildren(...(mine.length ? mine.reverse().map(row_) : [grey(T('Todavía no hay nada aquí'))]));
  });
  // Un solo reproductor: ▶ suena ahí mismo, sin cambiar de pantalla.
  const player = new Audio();
  let sounding;
  const silence = () => { player.pause(); if (player.src) URL.revokeObjectURL(player.src); if (sounding) sounding.textContent = '▶'; sounding = null; };
  cleanup.push(silence);
  player.onended = silence;
  const save = a => tx('readwrite', s => s.put(a)).then(reload);
  // Campo para escribir un nombre, con el propuesto ya puesto.
  const naming = (value, done, other) => {
    const input = el('input', { type: 'text', value, onfocus: e => e.target.select(), onkeydown: e => { if (e.key === 'Enter') done(input.value.trim()); } });
    return { input, box: el('div', { style: 'width:100%' }, input, el('div', { class: 'row', style: 'padding-top:8px' },
      el('button', { class: 'pill', onclick: () => done(input.value.trim()) }, T('Guardar')), other)) };
  };
  const row_ = a => {
    const small = (text, onclick) => el('button', { class: 'grey', style: 'padding:8px 6px', onclick }, text);
    const title = el('span', { style: 'flex:1' }, el('b', {}, a.name));
    const item = el('div', { style: 'width:100%;border-bottom:1px solid #2d2219;padding:4px 0' },
      el('div', { class: 'row' },
        el('button', { style: 'padding:14px 10px 14px 0;color:#e9cf94;font-size:20px', onclick: e => { const me = e.currentTarget, was = sounding === me; silence(); if (was) return; stopSound(); session('playback'); player.src = URL.createObjectURL(a.blob); player.play(); sounding = me; me.textContent = '■'; } }, '▶'),
        title),
      el('div', { class: 'row', style: 'justify-content:flex-end' },
        small(T('Renombrar'), () => {
          const edit = naming(a.name, v => v ? save({ ...a, name: v }) : reload(), el('button', { class: 'grey', style: 'padding:8px', onclick: reload }, T('Cancelar')));
          silence(); item.replaceChildren(edit.box); edit.input.focus();
        }),
        small(T('Borrar'), e => { const t = e.currentTarget; if (t.dataset.sure) { silence(); tx('readwrite', s => s.delete(a.id)).then(reload); } else { t.dataset.sure = '1'; t.textContent = T('¿Seguro?'); } })));
    return item;
  };
  // Al parar se propone un nombre; se puede cambiar antes de guardar.
  const asking = el('div', { style: 'width:100%' });
  let pending = null;
  const keep = name => {
    if (!pending) return;
    const { blob, cat, proposed } = pending;
    pending = null; asking.replaceChildren();
    addAudio(name || proposed, blob, cat).then(reload);
  };
  reload();
  let recorder;
  const stop = () => { if (recorder?.state === 'recording') recorder.stop(); };
  cleanup.push(stop, () => keep(asking.querySelector('input')?.value.trim()));
  const button = ring('●', async () => {
    if (recorder?.state === 'recording') return stop();
    try {
      silence();
      keep(asking.querySelector('input')?.value.trim());
      const stream = await microphone(), parts = [];
      recorder = new MediaRecorder(stream);
      recorder.ondataavailable = e => parts.push(e.data);
      recorder.onstop = () => {
        stream.getTracks().forEach(t => t.stop());
        light.className = 'lamp'; button.textContent = '●';
        const d = new Date();
        pending = { blob: new Blob(parts, { type: recorder.mimeType }), cat: shelf, proposed: `${d.toLocaleDateString()} ${d.toLocaleTimeString().slice(0, 5)}` };
        // Si ya has salido de la pantalla, se guarda con ese nombre para no perderlo.
        if (!asking.isConnected) return keep();
        const edit = naming(pending.proposed, keep, el('button', { class: 'grey', style: 'padding:8px', onclick: e => {
          const t = e.currentTarget; if (!t.dataset.sure) { t.dataset.sure = '1'; t.textContent = T('¿Seguro?'); return; }
          pending = null; asking.replaceChildren();
        } }, T('Descartar')));
        asking.replaceChildren(grey(T('Ponle nombre')), edit.box);
      };
      recorder.start(1000);
      light.className = 'lamp r'; button.textContent = '■';
    } catch { error.textContent = 'No puedo usar el micrófono. Permite el acceso e inténtalo de nuevo.'; }
  });
  // Categorías: las dos de siempre y las que cree cada uno.
  if (!categories().includes(shelf)) shelf = 'Ensayos';
  const name = el('input', { type: 'text', placeholder: T('Nombre de la categoría') });
  const adder = el('div', { style: 'display:none;width:100%;gap:8px;align-items:center' }, name,
    el('button', { class: 'pill', onclick: () => { const n = name.value.trim(); if (!n) return; if (!categories().includes(n)) store.set('categorias', [...store.get('categorias', []), n]); shelf = n; render(); } }, T('Crear')));
  const tabs = chips(3, [...categories().map(c => chip(T(c), c === shelf, () => { shelf = c; render(); })),
    chip('+ ' + T('Categoría'), false, () => { adder.style.display = 'flex'; name.focus(); })]);
  // Una categoría propia se puede borrar; sus audios pasan a Ideas.
  const remove = store.get('categorias', []).includes(shelf) && el('button', { class: 'grey', style: 'padding:8px', onclick: e => {
    const t = e.currentTarget; if (!t.dataset.sure) { t.dataset.sure = '1'; t.textContent = T('¿Seguro? Sus audios pasan a Ideas'); return; }
    const gone = shelf;
    tx('readonly', s => s.getAll()).then(all => Promise.all(all.filter(a => a.cat === gone).map(a => tx('readwrite', s => s.put({ ...a, cat: 'Ideas' }))))).then(() => { store.set('categorias', store.get('categorias', []).filter(c => c !== gone)); shelf = 'Ideas'; render(); });
  } }, T('Borrar esta categoría'));
  return [h(T('Grabar')), tabs, adder, light, button, grey(`${T('Toca ● para grabar. Se guarda en')} «${T(shelf)}».`), error, asking, list, remove];
};
screens.bucle = id => {
  const box = el('div', { style: 'width:100%;display:flex;flex-direction:column;align-items:center;gap:18px' });
  const player = new Audio();
  player.preservesPitch = true;
  let url, speed = 100, a = 0, b = 0;
  cleanup.push(() => { player.pause(); if (url) URL.revokeObjectURL(url); });
  const fmt = s => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
  tx('readonly', s => s.get(id)).then(async item => {
    if (!item) return;
    // La duración de una grabación se calcula decodificando: el archivo no siempre la trae.
    const duration = (await audio().decodeAudioData(await item.blob.arrayBuffer())).duration;
    url = URL.createObjectURL(item.blob);
    player.src = url;
    b = duration;
    const button = ring('▶', () => {
      if (player.paused) { player.currentTime = a; player.playbackRate = speed / 100; player.play(); button.textContent = '■'; }
      else { player.pause(); button.textContent = '▶'; }
    });
    player.onended = () => { player.currentTime = a; player.play(); };
    animate(() => { if (!player.paused && player.currentTime >= b) player.currentTime = a; });
    const point = (label, value, set) => {
      const shown = el('span', {}, fmt(value));
      return el('div', { style: 'width:100%' }, el('div', { class: 'row between' }, grey(T(label)), shown),
        el('input', { type: 'range', min: 0, max: duration, step: 0.1, value, oninput: e => { set(+e.target.value); shown.textContent = fmt(+e.target.value); }, onchange: () => { if (!player.paused) player.currentTime = a; } }));
    };
    const speedRow = () => stepper(T('Velocidad') + ' %', speed, 50, 150, 5, v => { speed = v; player.playbackRate = v / 100; const next = speedRow(); sp.replaceWith(next); sp = next; });
    let sp = speedRow();
    box.append(el('div', { class: 'serif', style: 'font-size:20px' }, item.name), point('Inicio', a, v => a = v), point('Final', b, v => b = v), sp, button);
  });
  return [h(T('Bucle')), box];
};

// ---------- de tarareo a acordes ----------
const PROFILE = [[6.35,2.23,3.48,2.33,4.38,4.09,2.52,5.19,2.39,3.66,2.29,2.88], [6.33,2.68,3.52,5.38,2.60,3.53,2.54,4.75,3.98,2.69,3.34,3.17]];
function humNotes(frames) {
  const voiced = frames.filter(f => f !== null);
  if (!voiced.length) return [];
  const offset = Math.atan2(voiced.reduce((a, f) => a + Math.sin(f * 2 * Math.PI), 0), voiced.reduce((a, f) => a + Math.cos(f * 2 * Math.PI), 0)) / (2 * Math.PI);
  const rounded = frames.map(f => f === null ? null : Math.round(f - offset)), clean = rounded.map(() => null);
  for (let i = 0, j = 0; i < rounded.length; i = j) {
    for (j = i; j < rounded.length && rounded[j] === rounded[i]; j++);
    if (j - i >= 2 && rounded[i] !== null) clean.fill(((rounded[i] % 12) + 12) % 12, i, j);
  }
  const first = clean.findIndex(n => n !== null);
  if (first < 0) return [];
  let last = clean.length - 1;
  while (clean[last] === null) last--;
  return clean.slice(first, last + 1);
}
function humKeys(notes) {
  const h = Array(12).fill(0);
  notes.forEach(n => n !== null && h[n]++);
  const corr = (p, root) => {
    const a = p.map((_, i) => h[(i + root) % 12]), ma = a.reduce((x, y) => x + y) / 12, mb = p.reduce((x, y) => x + y) / 12;
    let top = 0, da = 0, db = 0;
    for (let i = 0; i < 12; i++) { top += (a[i] - ma) * (p[i] - mb); da += (a[i] - ma) ** 2; db += (p[i] - mb) ** 2; }
    return da ? top / Math.sqrt(da * db) : 0;
  };
  const out = [];
  for (let root = 0; root < 12; root++) for (const minor of [0, 1]) out.push({ root, minor, score: corr(PROFILE[minor], root) + (notes[notes.length - 1] === root ? 0.15 : 0) });
  return out.sort((a, b) => b.score - a.score);
}
const PALETTE = {
  Pop: ['Pop', [[0,'',.3],[7,'',.22],[9,'m',.2],[5,'',.22],[2,'m',0],[4,'m',0]], [[0,'m',.3],[8,'',.22],[3,'',.2],[10,'',.2],[5,'m',.05],[7,'m',0]]],
  Rock: ['Rock', [[0,'',.3],[5,'',.25],[10,'',.22],[7,'',.18],[9,'m',.05]], [[0,'m',.3],[10,'',.25],[8,'',.22],[3,'',.1],[5,'',.08]]],
  Balada: ['Balada', [[0,'',.2],[9,'m',.25],[2,'m',.2],[4,'m',.18],[5,'',.15],[7,'',.1]], [[0,'m',.28],[5,'m',.22],[7,'',.18],[8,'',.12],[3,'',.1],[10,'',.05]]],
  Blues: ['Blues', [[0,'7',.35],[5,'7',.22],[7,'7',.18]], [[0,'m7',.35],[5,'m7',.22],[7,'7',.18]]],
  Jazz: ['Bossa nova', [[0,'maj7',.22],[2,'m7',.22],[7,'7',.2],[9,'m7',.1],[5,'maj7',.08],[4,'m7',.05]], [[0,'m7',.25],[2,'m7♭5',.18],[7,'7',.22],[5,'m7',.15],[3,'maj7',.08],[8,'maj7',.08]]],
};
function humProposals(notes, key, bars) {
  if (!notes.length) return [];
  const parts = Array.from({ length: bars }, (_, bar) => {
    const h = Array(12).fill(0), from = Math.floor(bar * notes.length / bars), to = Math.max(Math.floor((bar + 1) * notes.length / bars), from + 1);
    for (let i = from; i < Math.min(to, notes.length); i++) if (notes[i] !== null) h[notes[i]]++;
    const total = h.reduce((a, b) => a + b);
    return total ? h.map(x => x / total) : h;
  });
  return Object.entries(PALETTE).flatMap(([style, [back, maj, min]]) => {
    const options = (key.minor ? min : maj).map(([step, type, weight]) => ({ root: (key.root + step) % 12, type, step, weight }));
    let beam = [{ path: [], score: 0 }];
    parts.forEach((h, bar) => {
      const next = [];
      for (const item of beam) options.forEach((c, index) => {
        let score = item.score + c.weight;
        const intervals = chordType(c.type).intervals;
        h.forEach((w, note) => { if (!w) return; const pos = intervals.findIndex(i => i % 12 === (note - c.root + 12) % 12); score += 2 * w * (pos < 0 ? -0.6 : [1, .9, .8, .5][Math.min(pos, 3)]); });
        if (bar === 0 && c.step === 0) score += 0.3;
        if (bar === bars - 1 && (c.step === 0 || c.step === 7)) score += 0.15;
        if (item.path.length) {
          const prev = item.path[item.path.length - 1];
          if (prev === index) score -= 0.25;
          if ((options[prev].root - c.root + 12) % 12 === 7) score += style === 'Jazz' ? 0.3 : 0.08;
        }
        next.push({ path: [...item.path, index], score });
      });
      beam = next.sort((a, b) => b.score - a.score).slice(0, 200);
    });
    const best = beam[0], need = Math.max(1, bars / 4);
    const other = beam.find(x => x.path.filter((v, i) => v !== best.path[i]).length >= need);
    return [best, other].filter(Boolean).map(x => ({ style, back, chords: x.path.map(i => ({ root: options[i].root, type: options[i].type })) }));
  });
}
const hum = { frames: [], bars: 4, key: 0, wish: '', ideas: null, busy: false, error: '' };
// Ideas de la base de estilos, con las que mejor acompañan la melodía primero.
function rankedStyle(style, notes, key) {
  const [, mode, , , list] = style, minor = mode === 'n' ? 1 : 0;
  const root = minor === key.minor ? key.root : (key.root + (minor ? 9 : 3)) % 12;
  const fit = chords => notes.reduce((score, n, i) => { if (n === null) return score; const c = chords[Math.floor(i * chords.length / notes.length)];
    return score + (chordType(c.type).intervals.some(x => x % 12 === (n - c.root + 12) % 12) ? 1 : -0.6); }, 0);
  return list.split(';').map(degrees => ({ degrees, chords: degrees.split(' ').map(d => degreeChord(d, root)) }))
    .map((x, i) => ({ ...x, i, score: fit(x.chords) })).sort((a, b) => b.score - a.score || a.i - b.i);
}
const plain = s => s.normalize('NFD').toLowerCase().replace(/[^a-z0-9]/g, '');
function styleForGroup(text) {
  const wanted = plain(text);
  if (wanted.length < 2) return null;
  const find = test => DATOS.groups.find(([, list]) => list.split(';').some(g => test(plain(g))))?.[0];
  return find(g => g === wanted || g === 'the' + wanted) ?? (wanted.length < 4 ? null : find(g => g.startsWith(wanted))) ?? null;
}
const SESSIONS = [["Antes de tocar · 5 min", [0, 1, 2, 3, 6], 60, 60], ["Para terminar · 5 min", [8, 7, 0], 100, 50]];
const GENRE_RULES = [["skate punk|melodic hardcore|pop punk|punk pop|melodic punk", "Punk melódico"], ["punk|hardcore", "Punk"], ["alternative country|alt-country|americana|roots rock", "Indie americano / alt-country"], ["grunge", "Grunge"], ["metal", "Heavy metal"], ["hard rock", "Hard rock"], ["britpop", "Britpop"], ["shoegaz|dream pop", "Shoegaze / dream pop"], ["progressive", "Progresivo"], ["psychedel", "Psicodelia"], ["indie|alternative", "Indie rock"], ["bossa", "Bossa nova"], ["flamenco|rumba", "Rumba flamenca"], ["reggaeton|urbano music", "Reguetón"], ["reggae|dub", "Reggae"], ["ska", "Ska"], ["blues rock", "Blues mayor"], ["rhythm and blues|r&b", "R&B"], ["blues", "Blues mayor"], ["swing", "Swing"], ["jazz", "Jazz standard"], ["funk", "Funk"], ["neo soul", "Neo soul"], ["soul", "Soul"], ["gospel", "Gospel"], ["disco", "Disco"], ["country", "Country"], ["celtic", "Celta"], ["folk", "Folk"], ["bolero", "Bolero"], ["tango", "Tango"], ["salsa|son cubano", "Salsa / son"], ["cumbia", "Cumbia"], ["ranchera|mariachi", "Ranchera"], ["electro|techno|house|synth", "Electrónica"], ["rock and roll|rockabilly", "Rock and roll"], ["pop", "Pop"], ["rock", "Rock clásico"]];
function stylesForGenres(genres) {
  const count = new Map(), order = new Map();
  for (const g of genres) {
    const i = GENRE_RULES.findIndex(([k]) => k.split('|').some(w => g.toLowerCase().includes(w)));
    if (i >= 0) { const name = GENRE_RULES[i][1]; count.set(name, (count.get(name) ?? 0) + 1); order.set(name, i); }
  }
  return [...count.keys()].sort((a, b) => count.get(b) - count.get(a) || order.get(a) - order.get(b)).slice(0, 3);
}
async function searchBand() {
  hum.searching = true; hum.found = []; hum.note = ''; render();
  try {
    const styles = stylesForGenres(await bandGenres(hum.group));
    hum.found = styles;
    if (styles.length) store.set('estiloBase', styles[0]); else hum.note = 'No lo he encontrado: elige el estilo a mano';
  } catch { hum.note = 'No he podido buscar. Revisa la conexión y prueba otra vez.'; }
  hum.searching = false;
  if (route()[0] === 'tararear') render();
}
// En la demo web la página no puede salir a internet: busca Claude y solo devuelve los géneros.
let sampler = null;
window.claude?.use('sample').then(s => { sampler = s; if (route()[0] === 'tararear' && !hum.recording) render(); });
const canSearch = () => !!sampler;
async function bandGenres(name) {
  const r = await sampler.json(`Busca en internet el grupo o artista musical ${JSON.stringify(name)}. Responde SOLO con JSON: {"generos":["..."]} con sus géneros en inglés, como aparecen en las fuentes (p. ej. "skate punk", "alternative country"). Si no existe, {"generos":[]}.`, { webSearch: true });
  return (r?.generos ?? []).map(String);
}
screens.tararear = () => {
  const info = grey(T('Tararea con «la la la» o «ta ta ta» y toca parar al terminar')), light = el('i', { class: 'lamp' });
  let stream, finish, on = false, alive = true;
  const close = () => { on = false; stream?.getTracks().forEach(t => t.stop()); stream = null; };
  cleanup.push(() => { alive = false; close(); hum.recording = false; });
  const button = ring('●', async () => {
    if (on) {
      close(); info.textContent = 'Escuchando con calma lo que has cantado…';
      return setTimeout(() => { hum.frames = finish(); hum.recording = false; hum.key = 0; hum.ideas = null; if (alive) render(); }, 30);
    }
    stopSound();
    try {
      const s = await microphone();
      if (!alive) return s.getTracks().forEach(t => t.stop());
      stream = s; on = true; hum.recording = true; hum.frames = [];
      // Se guarda el sonido entero y se analiza al parar.
      const source = audio().createMediaStreamSource(s), tap = ctx.createScriptProcessor(4096, 1, 1), parts = [];
      tap.onaudioprocess = e => { if (on && parts.length < 700) parts.push(e.inputBuffer.getChannelData(0).slice()); };
      source.connect(tap); tap.connect(ctx.destination);
      finish = () => {
        source.disconnect(); tap.disconnect();
        const all = new Float32Array(parts.reduce((a, q) => a + q.length, 0));
        parts.reduce((at, q) => { all.set(q, at); return at + q.length; }, 0);
        return hearFrames(hear(all, ctx.sampleRate));
      };
      button.textContent = '■'; light.className = 'lamp r'; info.textContent = T('Escuchando…');
      results.replaceChildren();
    } catch { info.textContent = 'No puedo usar el micrófono. Permite el acceso e inténtalo de nuevo.'; }
  });
  const results = el('div', { style: 'width:100%;display:flex;flex-direction:column;gap:12px;text-align:center' });
  const notes = humNotes(hum.frames), ready = notes.filter(n => n !== null).length >= 8;
  if (ready) {
    const keys = humKeys(notes).slice(0, 3), key = keys[hum.key];
    const heard = notes.filter((n, i) => n !== null && n !== notes[i - 1]).map(n => NOTES[n]);
    const path = tablature(melodyNotes(hum.frames), tuning());
    results.append(grey(T('Tablatura de tu melodía')), ...tabView(path, tuning()),
      row(ring('▶', () => play(concat(path.map(p => tone(freq(tuning()[p.string] + p.fret), 0.35))), false, 'melodia'), true)));
    results.append(grey(T('Las notas que he entendido')), el('div', { class: 'serif', style: 'font-size:18px;line-height:1.6' }, heard.join(' · ')),
      grey(T('Tu melodía suena en')),
      chips(3, keys.map((k, i) => chip(`${NOTES[k.root]} ${T(k.minor ? 'menor' : 'mayor')}`, i === hum.key, () => { hum.key = i; render(); }))),
      chips(2, [4, 8].map(n => chip(T(`${n} compases`), hum.bars === n, () => { hum.bars = n; render(); }))),
      ...humProposals(notes, key, hum.bars).map(p => {
        const use = () => { store.set('tonalidad', key.root); store.set('progresion', p.chords); };
        return el('div', { class: 'card', style: 'padding:10px' }, el('small', { style: 'color:#e9cf94' }, T(p.style)),
          el('button', { style: 'font:18px serif;padding:6px', onclick: () => { use(); play(concat(p.chords.map(c => strum(chordType(c.type).intervals.map(i => 48 + c.root + i), 1))), false, 'progresion'); } }, '▶ ' + p.chords.map(chordName).join(' · ')),
          el('button', { class: 'grey', style: 'padding:4px', onclick: () => { use(); baseChords = p.chords.slice(); bs.style = p.back; go('base'); } }, T('Tocar con la base')));
      }));
  } else if (hum.frames.length) results.append(grey(T('No te he oído bien. Prueba otra vez, más cerca del micrófono.')));
  const style = DATOS.styles.find(s => s[0] === store.get('estiloBase', '')) ?? DATOS.styles[0];
  const found = ready ? humKeys(notes)[hum.key] : { root: store.get('tonalidad', 0), minor: style[1] === 'n' ? 1 : 0 };
  const missing = () => hum.group && plain(hum.group).length >= 3 && !styleForGroup(hum.group);
  const group = el('input', { type: 'text', value: hum.group ?? '', placeholder: T('Escribe un grupo: Wilco, NOFX…'),
    onchange: e => { hum.group = e.target.value; const found = styleForGroup(hum.group); if (found) store.set('estiloBase', found); hum.found = []; hum.note = ''; } , oninput: e => { hum.group = e.target.value; } });
  const library = [grey(T('Base de estilos')), group,
    canSearch() && el('button', { class: 'pill', onclick: () => { if ((hum.group ?? '').trim().length > 1 && !hum.searching) searchBand(); } }, T(hum.searching ? 'Buscando…' : 'Buscar el grupo en internet')),
    hum.note && grey(T(hum.note)),
    hum.found?.length > 0 && chips(hum.found.length, hum.found.map(n => chip(T(n), n === style[0], () => { store.set('estiloBase', n); render(); }))),
    select(DATOS.styles.map(s => [s[0], T(s[0])]), style[0], v => { store.set('estiloBase', v); render(); }),
    rankedStyle(style, ready ? notes : [], found).map(p => {
      const use = () => { store.set('tonalidad', found.root); store.set('progresion', p.chords); };
      return el('div', { class: 'card', style: 'padding:10px;text-align:center' },
        el('button', { style: 'font:18px serif;padding:6px', onclick: () => { use(); play(concat(p.chords.map(c => strum(chordType(c.type).intervals.map(i => 48 + c.root + i), 1))), false, 'progresion'); } }, '▶ ' + p.chords.map(chordName).join(' · ')),
        el('small', {}, p.degrees),
        el('button', { class: 'grey', style: 'padding:4px', onclick: () => { use(); baseChords = p.chords.slice(); bs.style = style[2]; bs.bpm = +style[3]; go('base'); } }, T('Tocar con la base')));
    })];
  return [h(T('Tararear')), info, light, button, results, library];
};

function tabView(path, t) {
  return Array.from({ length: Math.ceil(path.length / 10) }, (_, r) => el('div', { style: 'width:100%;font:14px monospace' },
    t.map((_, i) => t.length - 1 - i).map(s => el('div', { style: 'display:flex' }, el('span', { class: 'grey', style: 'width:38px' }, NOTES[t[s] % 12]),
      Array.from({ length: 10 }, (_, k) => { const p = path[r * 10 + k]; return el('span', { style: `flex:1;text-align:center;color:${p?.string === s ? '#f2e8d5' : '#3b2d20'}` }, p?.string === s ? String(p.fret) : '—'); })))));
}
const draft = { chords: [], saved: false, tried: false };
screens.borrador = () => {
  const now = el('div', { class: 'serif', style: 'font-size:64px;color:#e9cf94;min-height:84px' }), error = grey('');
  let timer, stream, recorder, on = false, alive = true, readings = [], parts = [];
  const close = () => { on = false; clearInterval(timer); if (recorder?.state === 'recording') recorder.stop(); else stream?.getTracks().forEach(t => t.stop()); };
  cleanup.push(() => { alive = false; close(); });
  const button = ring('●', async () => {
    if (on) { close(); draft.chords = chordProgression(readings); draft.tried = true; return render(); }
    stopSound();
    try {
      const s = await microphone();
      if (!alive) return s.getTracks().forEach(t => t.stop());
      stream = s; on = true; readings = []; parts = []; Object.assign(draft, { chords: [], saved: false, tried: false });
      recorder = new MediaRecorder(s);
      recorder.ondataavailable = e => parts.push(e.data);
      recorder.onstop = () => { s.getTracks().forEach(t => t.stop()); addAudio(`${T('Borrador')} ${new Date().toLocaleString().slice(0, 16)}`, new Blob(parts, { type: recorder.mimeType })); };
      recorder.start(1000);
      const analyser = audio().createAnalyser();
      analyser.fftSize = 8192;
      ctx.createMediaStreamSource(s).connect(analyser);
      const data = new Float32Array(8192);
      timer = setInterval(() => { analyser.getFloatTimeDomainData(data); const c = detectChord(data, ctx.sampleRate); readings.push(c); now.textContent = c ? chordName(c) : '–'; }, 100);
      button.textContent = '■'; result.replaceChildren();
    } catch { error.textContent = 'No puedo usar el micrófono. Permite el acceso e inténtalo de nuevo.'; }
  });
  const result = el('div', { style: 'width:100%;display:flex;flex-direction:column;gap:12px;text-align:center' });
  const list = draft.chords;
  if (list.length) {
    const notes = [...list.flatMap(c => chordType(c.type).intervals.map(i => (c.root + i) % 12)), list[0].root, list[0].root];
    const key = humKeys(notes)[0], mode = key.minor ? 5 : 0, inKey = keyChords(key.root, mode, false);
    const sound = l => play(concat(l.map(c => strum(chordType(c.type).intervals.map(i => 48 + c.root + i), 1))), false, 'progresion');
    result.append(grey(T('Toca un acorde para quitarlo')),
      chips(4, list.map((c, i) => chip(chordName(c), true, () => { list.splice(i, 1); draft.saved = false; render(); }))),
      el('button', { class: 'pill', onclick: () => { if (draft.saved) return; saveSong({ id: Date.now(), title: `${T('Borrador')} ${new Date().toLocaleString().slice(0, 16)}`, text: list.map(chordName).join('  '), transpose: 0 }); draft.saved = true; render(); } }, T(draft.saved ? 'Guardado en el cancionero' : 'Guardar como borrador')),
      el('button', { class: 'grey', style: 'padding:6px', onclick: () => { baseChords = list.slice(); go('base'); } }, T('Tocar con la base')),
      el('div', { class: 'serif', style: 'font-size:18px' }, `${T('Para seguir, en')} ${NOTES[key.root]} ${T(key.minor ? 'menor' : 'mayor')}`),
      ...[1, 2].flatMap(part => [grey(T(['Estrofa','Estribillo','Puente'][part])), ...SECTIONS[mode][part].map(d => { const next = d.map(x => inKey[x - 1]); return el('button', { class: 'card', onclick: () => sound(next) }, next.map(chordName).join('  ·  ')); })]));
  } else if (draft.tried) result.append(grey(T('No he reconocido acordes. Prueba más cerca y sin ruido.')));
  return [h(T('Borrador')), grey(T('Toca los acordes, uno detrás de otro, dejando sonar cada uno')), now, button, error, result];
};

// --- Aprender acordes ---
const LEVELS = [["Primeros acordes",[[4,"m",[0,2,2,0,0,0],[0,2,3,0,0,0]],[9,"m",[-1,0,2,2,1,0],[0,0,2,3,1,0]],[4,"",[0,2,2,1,0,0],[0,2,3,1,0,0]],[9,"",[-1,0,2,2,2,0],[0,0,1,2,3,0]],[2,"",[-1,-1,0,2,3,2],[0,0,0,1,3,2]]]],["Para tus canciones",[[0,"",[-1,3,2,0,1,0],[0,3,2,0,1,0]],[7,"",[3,2,0,0,0,3],[2,1,0,0,0,3]],[2,"m",[-1,-1,0,2,3,1],[0,0,0,2,3,1]],[4,"7",[0,2,0,1,0,0],[0,2,0,1,0,0]],[9,"7",[-1,0,2,0,2,0],[0,0,2,0,3,0]],[2,"7",[-1,-1,0,2,1,2],[0,0,0,2,1,3]]]],["Cejillas",[[5,"",[-1,-1,3,2,1,1],[0,0,3,2,1,1]],[11,"7",[-1,2,1,2,0,2],[0,2,1,3,0,4]],[5,"",[1,3,3,2,1,1],[1,3,4,2,1,1]],[11,"m",[-1,2,4,4,3,2],[0,1,3,4,2,1]]]]];
const LESSONS = LEVELS.flatMap(l => l[1]).map(([root, type, frets, fingers], id) => ({ id, root, type, frets, fingers }));
const STANDARD = [40,45,50,55,59,64];
const lessonName = c => chordName(c) + (c.id === 11 ? ' ' + T('fácil') : '');
const lessonSound = c => strum(c.frets.map((f, s) => f < 0 ? null : STANDARD[s] + f).filter(n => n !== null), 1.6);
function fingerBox(c, width = 230) {
  const x = s => 30 + 32 * (lefty ? 5 - s : s), y = f => 40 + 46 * (f - .5);
  let g = '<rect x="30" y="34" width="160" height="7" fill="#f2e8d5"/>';
  for (let f = 1; f <= 4; f++) g += `<line x1="30" x2="190" y1="${40 + 46 * f}" y2="${40 + 46 * f}" stroke="#5a4a36"/>`;
  c.frets.forEach((f, s) => {
    g += `<line x1="${x(s)}" x2="${x(s)}" y1="40" y2="224" stroke="#998b73" stroke-width="${2.6 - s * .35}"/>`;
    if (f <= 0) g += `<text x="${x(s)}" y="22" font-size="17" text-anchor="middle" fill="${f ? '#998b73' : '#e9cf94'}">${f ? '✕' : '○'}</text>`;
    else g += `<circle cx="${x(s)}" cy="${y(f)}" r="14" fill="#e9cf94"/><text x="${x(s)}" y="${y(f) + 6}" font-size="17" font-weight="700" text-anchor="middle" fill="#17110c">${c.fingers[s]}</text>`;
  });
  return el('div', { html: `<svg viewBox="0 0 220 232" width="${width}">${g}</svg>`, style: 'text-align:center' });
}
const lesson = { id: 0, from: 0, to: 1, bpm: 60, faster: true };
screens.aprender = () => {
  const known = store.get('aprendidos', []);
  return [h(T('Aprender acordes')), grey(T('Para guitarra en afinación estándar')),
    ...LEVELS.flatMap(([name], n) => { const first = LEVELS.slice(0, n).reduce((a, l) => a + l[1].length, 0);
      return [grey(T(name)), chips(3, LESSONS.slice(first, first + LEVELS[n][1].length).map(c => chip(lessonName(c) + (known.includes(c.id) ? ' ✓' : ''), known.includes(c.id), () => { lesson.id = c.id; go('leccion'); })))]; }),
    el('button', { class: 'pill', onclick: () => go('cambios') }, T('Practicar cambios'))];
};
screens.leccion = () => {
  const c = LESSONS[lesson.id], heard = grey(T('Toca las cuerdas de una pasada y deja que suenen')), error = grey('');
  let timer, stream, alive = true, hits = 0;
  const close = () => { clearInterval(timer); stream?.getTracks().forEach(t => t.stop()); stream = null; };
  cleanup.push(() => { alive = false; close(); });
  const listen = el('button', { class: 'pill', onclick: async () => {
    if (stream) return;
    stopSound(); hits = 0;
    try {
      const s = await microphone();
      if (!alive) return s.getTracks().forEach(t => t.stop());
      stream = s;
      const analyser = audio().createAnalyser(); analyser.fftSize = 8192; ctx.createMediaStreamSource(s).connect(analyser);
      const data = new Float32Array(8192);
      heard.textContent = T('Escuchando…');
      timer = setInterval(() => {
        const got = (analyser.getFloatTimeDomainData(data), detectChord(data, ctx.sampleRate));
        if (!got) return;
        const good = got.root === c.root && got.type === c.type;
        hits = good ? hits + 1 : 0;
        heard.textContent = good ? `${T('Suena bien')}: ${chordName(got)}` : `${T('Oigo')} ${chordName(got)}`;
        if (hits >= 4) { close(); heard.textContent = `✓ ${T('Acorde conseguido')}`; const k = store.get('aprendidos', []); if (!k.includes(c.id)) store.set('aprendidos', [...k, c.id]); }
      }, 110);
    } catch { error.textContent = 'No puedo usar el micrófono. Permite el acceso e inténtalo de nuevo.'; }
  } }, T('Tócalo'));
  return [h(lessonName(c)), fingerBox(c), grey(T('1 índice · 2 corazón · 3 anular · 4 meñique')),
    row(ring('▶', () => play(lessonSound(c), false, 'acorde'), true)), listen, heard, error];
};
screens.cambios = () => {
  const names = LESSONS.map(c => [String(c.id), lessonName(c)]);
  const pick = key => select(names, String(lesson[key]), v => { lesson[key] = +v; render(); });
  const box = el('div', {}, fingerBox(LESSONS[lesson.from])), title = el('div', { class: 'serif', style: 'font-size:44px;color:#e9cf94' }, lessonName(LESSONS[lesson.from])), info = grey('');
  let timer, beat = 0, bpm = lesson.bpm;
  const stop = () => { clearTimeout(timer); timer = null; };
  cleanup.push(stop);
  const tick = () => {
    const c = LESSONS[Math.floor(beat / 4) % 2 ? lesson.to : lesson.from];
    if (beat % 4 === 0) { box.replaceChildren(fingerBox(c)); title.textContent = lessonName(c); }
    // Cada dos vueltas completas, un poco más rápido.
    if (lesson.faster && beat && beat % 16 === 0) bpm = Math.min(160, bpm + 4);
    source(click(beat % 4 === 0), false).start();
    info.textContent = `${bpm} BPM · ${beat % 4 + 1}`;
    beat++;
    timer = setTimeout(tick, 60000 / bpm);
  };
  const button = ring('▶', () => { if (timer) { stop(); button.textContent = '▶'; } else { beat = 0; bpm = lesson.bpm; button.textContent = '■'; tick(); } });
  return [h(T('Practicar cambios')), row(pick('from'), pick('to')), title, box, info, button,
    stepper('BPM', lesson.bpm, 40, 160, 5, v => { lesson.bpm = v; render(); }),
    chip(T('Subir la velocidad poco a poco') + (lesson.faster ? ' ✓' : ''), lesson.faster, () => { lesson.faster = !lesson.faster; render(); })];
};

// --- Componer: tres pasos, una cosa cada vez ---
const idea = { step: 1, kind: null, frames: [], chords: [], style: null, saved: null, message: '' };
const soundOf = list => concat(list.map(c => strum(chordType(c.type).intervals.map(i => 48 + c.root + i), 1)));
// Con internet: busca cómo suele componer ese grupo (grados habituales, no canciones suyas).
async function bandHarmony(name) {
  const r = await sampler.json(`Busca en internet cómo compone el grupo o artista ${JSON.stringify(name)}: géneros y giros armónicos habituales en su música. Responde SOLO con JSON: {"generos":["..."],"modo":"mayor" o "menor","progresiones":["I ♭VII IV I"],"rasgo":"una frase corta en español sobre su armonía"}. "generos" en inglés. "progresiones": de 4 a 6 secuencias de 4 grados en números romanos (mayúscula mayor, minúscula menor, con ♭ si hace falta; sufijos permitidos 7, maj7, sus2, sus4, °, +) típicas de su estilo, sin reproducir ninguna canción concreta. Si no encuentras al artista, {"generos":[],"progresiones":[]}.`, { webSearch: true });
  const progressions = (r?.progresiones ?? []).map(x => String(x).trim().split(/[\s–—-]+/).filter(Boolean)).filter(x => x.length >= 2 && x.length <= 8 && x.every(d => degreeChord(d, 0))).map(x => x.join(' '));
  return { styles: stylesForGenres((r?.generos ?? []).map(String)), mode: r?.modo === 'menor' ? 'n' : 'M', progressions: progressions.slice(0, 6), trait: String(r?.rasgo ?? '').slice(0, 200) };
}
screens.componer = () => {
  const title = t => el('div', { class: 'serif', style: 'font-size:28px;text-align:center;margin:12px 0' }, t);
  const big = (text, onclick) => el('button', { class: 'card', style: 'font:22px serif;padding:22px;width:100%', onclick }, text);
  const again = el('button', { class: 'grey', style: 'padding:14px', onclick: () => { stopSound(); Object.assign(idea, { step: 1, saved: null, message: '' }); render(); } }, 'Empezar de nuevo');
  const dots = grey(`Paso ${idea.step} de 3`);
  if (idea.step === 1) {
    let stream, timer, alive = true, frames = [], readings = [];
    const close = () => { clearInterval(timer); stream?.getTracks().forEach(t => t.stop()); stream = null; };
    cleanup.push(() => { alive = false; close(); });
    const box = el('div', { style: 'width:100%;display:flex;flex-direction:column;gap:14px;align-items:center' });
    const start = async kind => {
      stopSound();
      try {
        const s = await microphone();
        if (!alive) return s.getTracks().forEach(t => t.stop());
        stream = s;
        const analyser = audio().createAnalyser(); analyser.fftSize = kind === 'voz' ? 4096 : 8192; ctx.createMediaStreamSource(s).connect(analyser);
        const data = new Float32Array(analyser.fftSize), now = el('div', { class: 'serif', style: 'font-size:56px;color:#e9cf94;min-height:76px' }, '•••');
        timer = setInterval(() => {
          analyser.getFloatTimeDomainData(data);
          if (kind === 'voz') { const f = detectPitch(data, ctx.sampleRate); frames.push(f && f > 70 ? 69 + 12 * Math.log2(f / 440) : null); }
          else { const c = detectChord(data, ctx.sampleRate); readings.push(c); now.textContent = c ? chordName(c) : '•••'; }
        }, kind === 'voz' ? 80 : 100);
        box.replaceChildren(title(kind === 'voz' ? 'Tararea tu idea' : 'Toca tus acordes'), now, ring('■', () => {
          close();
          Object.assign(idea, { key: 0, kind, frames, chords: chordProgression(readings), saved: null, message: '' });
          const ok = kind === 'voz' ? humNotes(frames).filter(n => n !== null).length >= 8 : idea.chords.length > 0;
          if (ok) idea.step = 2; else idea.message = 'No te he oído bien. Acércate al móvil y prueba otra vez.';
          render();
        }), grey('Cuando termines, toca el cuadrado'));
      } catch { box.append(grey('No puedo usar el micrófono. Permite el acceso e inténtalo de nuevo.')); }
    };
    box.append(title('¿Qué idea tienes?'), big('La tarareo', () => start('voz')), big('La toco', () => start('guitarra')), idea.message && grey(idea.message) || '');
    return [dots, box];
  }
  if (idea.step === 2) {
    let alive = true;
    cleanup.push(() => alive = false);
    const pickStyle = (style, group, custom = null, trait = '') => { Object.assign(idea, { style, group, custom, trait, open: null, saved: null, step: 3, message: '' }); render(); };
    const message = grey('');
    const input = el('input', { type: 'text', placeholder: 'Wilco, Extremoduro, NOFX…', style: 'width:100%;font-size:22px;padding:14px;text-align:center' });
    let busy = false;
    const search = async name => {
      name = name.trim();
      if (name.length < 2 || busy) return;
      const local = styleForGroup(name);
      // Sin internet: lo que trae la app, o elegir estilo.
      if (!canSearch() || navigator.onLine === false) return local ? pickStyle(local, name) : void (message.textContent = 'Sin internet no conozco ese grupo. Elige un estilo abajo.');
      busy = true; message.textContent = `Buscando cómo compone ${name}…`;
      try {
        const found = await bandHarmony(name);
        if (!alive) return;
        const base = DATOS.styles.find(x => x[0] === (found.styles[0] ?? local)) ?? DATOS.styles.find(x => x[0] === 'Indie rock');
        if (found.progressions.length) return pickStyle(base[0], name, [base[0], found.mode, base[2], base[3], found.progressions.join(';')], found.trait);
        if (found.styles[0] || local) return pickStyle(found.styles[0] ?? local, name);
        message.textContent = 'No lo he encontrado. Prueba con otro o elige un estilo abajo.';
      } catch {
        if (local) return pickStyle(local, name);
        message.textContent = 'No he podido buscar. Prueba otra vez o elige un estilo abajo.';
      }
      busy = false;
    };
    input.onkeydown = e => { if (e.key === 'Enter') search(input.value); };
    const styles = el('div', { style: 'width:100%' });
    const known = ['Wilco', 'The Rolling Stones', 'The Beatles', 'Nirvana', 'Radiohead', 'NOFX', 'Extremoduro', 'Bob Marley'].filter(styleForGroup);
    return [dots, title('¿A qué grupo quieres sonar?'), input, el('button', { class: 'pill', onclick: () => search(input.value) }, 'Sonar como este grupo'), message,
      chips(2, known.map(n => chip(n, false, () => search(n)))),
      el('button', { class: 'grey', style: 'padding:12px', onclick: e => { e.currentTarget.remove(); styles.append(chips(2, DATOS.styles.map(x => chip(x[0], false, () => pickStyle(x[0], null))))); } }, 'Prefiero elegir un estilo'),
      styles, again];
  }
  const notes = idea.kind === 'voz' ? humNotes(idea.frames)
    : [...idea.chords.flatMap(c => chordType(c.type).intervals.map(i => (c.root + i) % 12)), idea.chords[0].root, idea.chords[0].root];
  const keys = humKeys(notes).slice(0, 3), key = keys[idea.key ?? 0], style = idea.custom ?? DATOS.styles.find(x => x[0] === idea.style) ?? DATOS.styles[0];
  const shapes = list => el('div', { style: 'display:flex;gap:18px;overflow-x:auto;width:100%;padding:8px 0' }, [...new Map(list.map(c => [chordName(c), c])).values()].map(c =>
    el('div', { style: 'flex:none;text-align:center' }, el('div', { class: 'serif', style: 'font-size:20px;color:#e9cf94' }, chordName(c)), diagram(voicings(c.root, c.type, STANDARD)[0]))));
  const card = (list, id, label) => el('div', { class: 'card', style: 'padding:14px;text-align:center;width:100%;overflow:hidden' }, label && el('small', { style: 'color:#e9cf94' }, label),
    el('button', { style: 'font:22px serif;padding:10px', onclick: () => play(soundOf(list), false, id) }, '▶  ' + list.map(chordName).join(' · ')),
    el('button', { class: 'grey', style: 'padding:8px', onclick: () => { idea.open = idea.open === id ? null : id; render(); } }, idea.open === id ? 'Ocultar acordes' : 'Ver cómo se ponen'),
    idea.open === id && shapes(list),
    el('button', { class: 'grey', style: 'padding:8px', onclick: () => {
      if (idea.saved === id) return;
      const text = (idea.kind === 'guitarra' && id !== 'mia' ? idea.chords.map(chordName).join('  ') + '\n' : '') + list.map(chordName).join('  ');
      saveSong({ id: Date.now(), title: `Idea ${new Date().toLocaleString().slice(0, 16)}`, text, transpose: 0 });
      idea.saved = id; render();
    } }, idea.saved === id ? '✓ Guardada en el cancionero' : 'Me quedo con esta'));
  return [dots, title(idea.kind === 'voz' ? 'Elige tus acordes' : '¿Cómo sigues?'), grey(idea.group ? `Al estilo de ${idea.group} (${idea.style}). ¿En qué tono está tu idea?` : `Suena a ${idea.style}. ¿En qué tono está tu idea?`),
    chips(3, keys.map((k, i) => chip(`${NOTES[k.root]} ${k.minor ? 'menor' : 'mayor'}`, i === (idea.key ?? 0), () => { idea.key = i; idea.open = idea.saved = null; stopSound(); render(); }))),
    idea.group && grey(idea.custom ? `Buscado en internet. ${idea.trait}` : 'Sin búsqueda: propuestas generales de su estilo'),
    idea.kind === 'guitarra' && card(idea.chords, 'mia', 'Lo que has tocado'),
    ...rankedStyle(style, idea.kind === 'voz' ? notes : [], key).map((p, i) => card(p.chords, 'p' + i)),
    el('button', { class: 'pill', onclick: () => { idea.step = 2; idea.saved = null; stopSound(); render(); } }, 'Probar otro grupo'), again];
};

// ---------- navegación ----------
const stack = ['inicio'];
function route() { const [name, id] = stack[stack.length - 1].split('/'); return [screens[name] ? name : 'inicio', id && +id]; }
const go = r => { stack.push(r); render(); };
const back = (n = 1) => { stack.splice(Math.max(1, stack.length - n)); render(); };
let shown = '';
function render() {
  const [name, id] = route(), here = stack.join('>'), y = here === shown ? scrollY : 0;
  cleanup.forEach(f => f()); cleanup = [];
  if (here !== shown) stopSound();
  shown = here;
  $app.replaceChildren(...[name !== 'inicio' && el('button', { class: 'back', onclick: () => back() }, '‹ Riff'), screens[name](id)].flat(Infinity).filter(Boolean));
  scrollTo(0, y);
}
render();

// Volver atrás arrastrando desde el borde izquierdo (instalada, el móvil no trae ese gesto).
let swipeFrom = null;
addEventListener('touchstart', e => {
  const t = e.touches[0];
  swipeFrom = e.touches.length === 1 && t.clientX < 32 && !e.target.closest('input,textarea') ? { x: t.clientX, y: t.clientY } : null;
}, { passive: true });
addEventListener('touchend', e => {
  if (!swipeFrom) return;
  const t = e.changedTouches[0], dx = t.clientX - swipeFrom.x, dy = Math.abs(t.clientY - swipeFrom.y);
  swipeFrom = null;
  if (dx > 70 && dy < dx / 2 && stack.length > 1) back();
});
