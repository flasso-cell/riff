// Oído para el tarareo: analiza la grabación entera (no a trocitos sueltos) y devuelve notas [{midi, start, dur}].
function hear(samples, rate) {
  const step = Math.max(1, Math.floor(rate / 11000)), sr = rate / step, x = new Float32Array(Math.floor(samples.length / step));
  for (let i = 0; i < x.length; i++) { let s = 0; for (let k = 0; k < step; k++) s += samples[i * step + k]; x[i] = s / step; }
  const hop = Math.round(sr * 0.01), win = Math.round(sr * 0.03), minLag = Math.floor(sr / 900), maxLag = Math.ceil(sr / 70);
  const frames = [];
  for (let at = 0; at + win + maxLag < x.length; at += hop) {
    let e = 0; for (let i = 0; i < win; i++) e += x[at + i] ** 2;
    const d = new Float32Array(maxLag + 2).fill(1); let run = 0;
    for (let lag = 1; lag <= maxLag + 1; lag++) {
      let s = 0; for (let i = 0; i < win; i++) { const v = x[at + i] - x[at + i + lag]; s += v * v; }
      run += s; d[lag] = run > 0 ? s * lag / run : 1;
    }
    // Varios candidatos por instante; luego se elige el camino más natural (evita saltos de octava).
    const c = [];
    for (let lag = minLag; lag <= maxLag; lag++) if (d[lag] < 0.6 && d[lag] <= d[lag - 1] && d[lag] < d[lag + 1]) {
      const den = d[lag - 1] - 2 * d[lag] + d[lag + 1], l = lag + (den ? 0.5 * (d[lag - 1] - d[lag + 1]) / den : 0);
      c.push({ p: 69 + 12 * Math.log2(sr / l / 440), cost: d[lag] + 0.02 * Math.log2(l / minLag) });
    }
    c.sort((a, b) => a.cost - b.cost);
    frames.push({ rms: Math.sqrt(e / win), c: c.slice(0, 5) });
  }
  if (!frames.length) return [];
  const loud = frames.map(f => f.rms).sort((a, b) => a - b)[Math.floor(frames.length * 0.95)], floor = Math.max(0.004, loud * 0.08);
  let prev = [{ p: null, total: 0, back: null }];
  for (const f of frames) {
    const options = [...(f.rms > floor ? f.c : []), { p: null, cost: f.rms > floor ? 0.45 : 0 }];
    prev = options.map(o => {
      let best, total = Infinity;
      for (const q of prev) {
        const jump = o.p === null || q.p === null ? (o.p === q.p ? 0 : 0.15) : Math.min(1, Math.abs(o.p - q.p) * 0.06);
        if (q.total + jump < total) { total = q.total + jump; best = q; }
      }
      return { p: o.p, total: total + o.cost, back: best };
    });
  }
  const path = [];
  for (let n = prev.reduce((a, b) => b.total < a.total ? b : a); n.back; n = n.back) path.unshift(n.p);
  // Cortar en notas: silencio, golpe nuevo de voz (la «t» de «ta») o cambio de altura que se mantiene.
  const notes = [];
  let now = [], from = 0, away = [], valley = Infinity, peak = 0;
  const median = a => [...a].sort((p, q) => p - q)[a.length >> 1];
  const close = () => { if (now.length >= 8) notes.push({ pitch: median(now.slice(Math.floor(now.length * 0.2), Math.ceil(now.length * 0.95))), start: from * 0.01, dur: now.length * 0.01 }); now = []; away = []; };
  path.forEach((p, i) => {
    const r = frames[i].rms;
    if (p === null) { close(); return; }
    if (now.length > 8 && valley < peak * 0.45 && r > valley * 1.8) close();
    if (!now.length) { from = i; peak = valley = r; now = [p]; return; }
    if (r > peak) { peak = r; valley = r; } else valley = Math.min(valley, r);
    if (Math.abs(p - median(now.slice(-30))) > 0.7) {
      away.push(p);
      if (away.length >= 9) { const next = away; away = []; close(); now = next; from = i - next.length + 1; peak = valley = r; }
    } else { now.push(...away, p); away = []; }
  });
  close();
  if (!notes.length) return [];
  // Si canta todo un pelín alto o bajo, se corrige entero antes de redondear.
  const turn = notes.reduce((a, n) => [a[0] + n.dur * Math.sin(n.pitch * 2 * Math.PI), a[1] + n.dur * Math.cos(n.pitch * 2 * Math.PI)], [0, 0]);
  const offset = Math.atan2(turn[0], turn[1]) / (2 * Math.PI);
  // Las notas a medio camino se deciden por la escala que mejor encaja con toda la melodía.
  const scale = root => [0, 2, 4, 5, 7, 9, 11].map(d => (d + root) % 12);
  const far = (p, tones) => Math.min(...[-1, 0, 1, 2].map(k => Math.floor(p) + k).filter(m => tones.includes(((m % 12) + 12) % 12)).map(m => Math.abs(p - m)));
  const tones = [...Array(12).keys()].map(scale).reduce((a, b) => {
    const cost = t => notes.reduce((sum, n) => sum + n.dur * far(n.pitch - offset, t), 0);
    return cost(b) < cost(a) ? b : a;
  });
  const inside = m => tones.includes(((m % 12) + 12) % 12);
  const out = notes.map(n => {
    const p = n.pitch - offset; let midi = Math.round(p);
    const other = midi + (p > midi ? 1 : -1);
    if (Math.abs(p - midi) > 0.25 && !inside(midi) && inside(other)) midi = other;
    return { midi, start: n.start, dur: n.dur };
  });
  // Igual con un arranque cortísimo fuera de escala, pegado a la nota a la que iba.
  out.forEach((n, i) => { const next = out[i + 1]; if (n.dur < 0.15 && !inside(n.midi) && next && Math.abs(next.midi - n.midi) === 1) n.midi = next.midi; });
  // Un toque muy corto justo antes de un salto grande es la voz cogiendo impulso, no una nota.
  return out.filter((n, i) => !(n.dur < 0.12 && out[i + 1] && out[i + 1].start - n.start - n.dur < 0.1 && Math.abs(out[i + 1].midi - n.midi) >= 5));
}
// Al formato que ya usa el resto de la app: un valor cada 80 ms y un hueco entre notas.
const hearFrames = notes => notes.flatMap(n => [...Array(Math.max(2, Math.round(n.dur / 0.08))).fill(n.midi), null]);
if (typeof module !== 'undefined') module.exports = { hear, hearFrames };
