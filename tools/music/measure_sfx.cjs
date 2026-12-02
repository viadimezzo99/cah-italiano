// Misura gli effetti sonori di tools/audio.js e li confronta con i livelli di riferimento.
//
//   node tools/music/measure_sfx.cjs [effetto ...]
//
// Ogni effetto viene renderizzato offline (Web Audio, sette volte: alcuni usano rumore casuale) e se ne misurano il picco (dBFS) e la
// sonorità (K-weighting, BS.1770: "momentary" = massimo su 400 ms, "event" = su tutta la durata del suono). Il picco deve stare entro
// 1,5 dB dal riferimento di TARGET_PEAK (3 dB per gli effetti fatti di rumore casuale, il cui picco cambia da una volta all'altra); se no, correggere TRIM_DB in tools/audio.js (nuovo trim = vecchio + riferimento - misurato).
// Serve Playwright (con Chromium) installato; non fa parte dell'app.
//
// Il mix, con i cursori di default (musica 60%, effetti 100%): musica circa -26 LUFS (MUSIC_TARGET_LUFS -22 al 100%), eventi di gioco
// circa -21 LUFS di sonorità d'evento e picchi tra -11 e -8 dBFS, suoni d'interfaccia 5-10 dB più giù. Controllo dei brani: prepare_tracks.py.
const NOISY = new Set(['shuffle', 'slam', 'paper', 'tick', 'key', 'pick', 'deal', 'flip', 'tap']);   // effetti di rumore: picco variabile
const TARGET_PEAK = { shuffle: -9, slam: -8, paper: -9, tick: -19, key: -21, boom: -8, pick: -11, deal: -8, flip: -8, tap: -15, error: -9, win: -8, confirm: -10, turn: -9, trumpet: -8, pair: -10 };
const { chromium } = require('playwright');
const fs = require('fs');
const SRC = fs.readFileSync(require('path').join(__dirname, '..', 'audio.js'), 'utf8');
const SR = 44100;

function biquad(b, a) { // forma diretta II trasposta
  let z1 = 0, z2 = 0;
  return (x) => { const y = b[0] * x + z1; z1 = b[1] * x - a[1] * y + z2; z2 = b[2] * x - a[2] * y; return y; };
}
function kFilters() {
  // stadio 1: shelf alto; stadio 2: passa-alto RLB (coefficienti per 44.1 kHz da formule analogiche + bilinear)
  const f0 = 1681.974450955533, G = 3.999843853973347, Q = 0.7071752369554196;
  const K = Math.tan(Math.PI * f0 / SR), Vh = Math.pow(10, G / 20), Vb = Math.pow(Vh, 0.4996667741545416);
  const a0 = 1 + K / Q + K * K;
  const b1 = [(Vh + Vb * K / Q + K * K) / a0, 2 * (K * K - Vh) / a0, (Vh - Vb * K / Q + K * K) / a0];
  const a1 = [1, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0];
  const f1 = 38.13547087602444, Q1 = 0.5003270373238773, K1 = Math.tan(Math.PI * f1 / SR);
  const a0b = 1 + K1 / Q1 + K1 * K1;
  const b2 = [1, -2, 1], a2 = [1, 2 * (K1 * K1 - 1) / a0b, (1 - K1 / Q1 + K1 * K1) / a0b];
  return [biquad(b1, a1), biquad(b2, a2)];
}
function analyze(x) {
  let peak = 0; for (const v of x) peak = Math.max(peak, Math.abs(v));
  const [s1, s2] = kFilters();
  const kw = Float64Array.from(x, (v) => s2(s1(v)));
  const win = Math.round(0.4 * SR), hop = Math.round(0.1 * SR);
  let maxM = -Infinity;
  let sum = 0; for (let i = 0; i < win && i < kw.length; i++) sum += kw[i] * kw[i];
  const lu = (ms) => -0.691 + 10 * Math.log10(ms * 2 + 1e-12); // due canali uguali
  maxM = Math.max(maxM, lu(sum / win));
  for (let i = hop; i + win <= kw.length; i += hop) { let s = 0; for (let j = i; j < i + win; j++) s += kw[j] * kw[j]; maxM = Math.max(maxM, lu(s / win)); }
  // sonorità "dell'evento": energia K-pesata divisa per la durata attiva (da quando supera -50 dB di picco fino all'ultimo campione sopra -50 dB)
  const thr = peak * Math.pow(10, -50 / 20);
  let a = 0, b = x.length - 1; while (a < x.length && Math.abs(x[a]) < thr) a++; while (b > a && Math.abs(x[b]) < thr) b--;
  const dur = Math.max(1, b - a + 1); let e = 0; for (let i = a; i <= b; i++) e += kw[i] * kw[i];
  return { peak: 20 * Math.log10(peak + 1e-12), momentary: maxM, event: lu(e / dur), dur: dur / SR };
}
module.exports = { analyze };

if (require.main === module) (async () => {
  const names = process.argv.slice(2);
  const b = await chromium.launch();
  const all = Object.keys(TARGET_PEAK);
  const list = names.length ? names : all;
  const out = {};
  for (const n of list) {
    const runs = [];
    for (let r = 0; r < 7; r++) {
      const ctx = await b.newContext(); const p = await ctx.newPage();
      await p.goto('about:blank');
      await p.evaluate(() => { window.AudioContext = class extends OfflineAudioContext { constructor() { super(2, 44100 * 4, 44100); window.__ctx = this; } }; });
      await p.addScriptTag({ content: SRC });
      const data = await p.evaluate(async (name) => { Sound.play(name); const buf = await window.__ctx.startRendering(); return Array.from(buf.getChannelData(0)); }, n);
      runs.push(analyze(Float32Array.from(data)));
      await ctx.close();
    }
    const med = (k) => runs.map((x) => x[k]).sort((a, b) => a - b)[3];
    out[n] = { peak: +med('peak').toFixed(1), momentary: +med('momentary').toFixed(1), event: +med('event').toFixed(1), dur: +med('dur').toFixed(2) };
    console.log(n.padEnd(8), JSON.stringify(out[n]));
  }
  await b.close();
  let bad = 0;
  for (const n of list) {
    const d = out[n].peak - TARGET_PEAK[n];
    if (Math.abs(d) > (NOISY.has(n) ? 3 : 1.5)) { bad++; console.log(`FUORI  ${n}: picco ${out[n].peak} contro ${TARGET_PEAK[n]} (${d > 0 ? '+' : ''}${d.toFixed(1)} dB)`); }
  }
  console.log(bad ? `${bad} effetti fuori livello` : 'tutti gli effetti sono al livello di riferimento');
  process.exitCode = bad ? 1 : 0;
})();
