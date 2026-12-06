// Il mix audio: ogni brano arriva alla stessa sonorità, il brano di partita sta un po' sotto, la musica si abbassa sotto gli eventi,
// e gli effetti non superano mai il fondoscala. (I livelli degli effetti si misurano con tools/music/measure_sfx.cjs.)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const tracks = JSON.parse(readFileSync(new URL("../tools/music/tracks.json", import.meta.url), "utf8"));
const meta = Object.fromEntries(Object.entries(tracks).map(([n, m]) => [n, { src: n, lufs: m.lufs }]));
const source = readFileSync(new URL("../tools/audio.js", import.meta.url), "utf8").replace("/*TRACKS*/{}", JSON.stringify(meta));

/** Una pagina finta con il solo necessario: Audio, AudioContext, document, localStorage. */
function makePage({ android = false, blocked = false } = {}) {
  const listeners = {};
  const players = [];
  class FakeAudio {
    constructor(src) { this.src = src; this.volume = 1; this.paused = true; this.currentTime = 0; this.duration = 150; this.loop = false; players.push(this); }
    addEventListener() {}
    play() { if (blocked && !sandbox.__gesture) return Promise.reject(new Error("NotAllowedError")); this.paused = false; return Promise.resolve(); }
    pause() { this.paused = true; }
  }
  const param = new Proxy({ value: 0 }, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
  const node = () => new Proxy({ gain: param, frequency: param, Q: param }, {
    get: (t, k) => (k in t ? t[k] : (...a) => (String(k).startsWith("create") ? node() : undefined)),
    set: (t, k, v) => { t[k] = v; return true; },
  });
  class FakeContext {
    constructor() {
      const n = node();
      return Object.assign(n, { state: "running", currentTime: 0, sampleRate: 44100, destination: node(), createBuffer: (c, len) => ({ getChannelData: () => new Float32Array(len) }) });
    }
  }
  const sandbox = {
    Audio: FakeAudio, AudioContext: FakeContext, Math, Date, setInterval, clearInterval, setTimeout, clearTimeout, Promise, Float32Array, Proxy, console,
    navigator: { vibrate() {} },
    document: { hidden: false, addEventListener: (t, f) => { (listeners[t] ??= []).push(f); }, removeEventListener() {} },
    localStorage: { getItem: () => null, setItem() {} },
  };
  sandbox.window = sandbox;
  if (android) sandbox.AndroidBridge = {};
  const ctx = vm.createContext(sandbox);
  vm.runInContext(source + "\nglobalThis.Sound = Sound;", ctx);
  const press = () => { sandbox.__gesture = true; (listeners.pointerdown ?? []).forEach((f) => f({})); };
  return { Sound: sandbox.Sound, players, press, sandbox };
}
const db = (x) => 20 * Math.log10(x);
const START_LEVEL = Math.sin(0.2 * Math.PI / 2);   // all'avvio il brano parte da 0,2 della dissolvenza

test("ogni brano arriva alla stessa sonorità, e quello di partita sta 2 dB sotto", () => {
  const eff = {};
  for (let i = 0; i < 40 && Object.keys(eff).length < 4; i++) {
    const { Sound, players, press } = makePage();
    Sound.setVolume(0.6);
    Sound.setMusic(true); press();
    const p = players.find((x) => !x.paused);
    assert.ok(p, "un brano parte");
    eff[p.src] = tracks[p.src].lufs + db(p.volume / START_LEVEL);
    Sound.setMusic(false);
  }
  const menu = Object.entries(eff).filter(([n]) => n.startsWith("menu"));
  assert.ok(menu.length >= 3, `brani della home incontrati: ${menu.map(([n]) => n)}`);
  for (const [n, l] of menu) assert.ok(Math.abs(l - -26.4) < 0.3, `${n}: ${l.toFixed(1)} LUFS con il cursore al 60%`);
  const { Sound, players, press } = makePage();
  Sound.setVolume(0.6); Sound.setTheme("game"); Sound.setMusic(true); press();
  const g = players.find((x) => !x.paused);
  assert.equal(g.src, "game");
  const lg = tracks.game.lufs + db(g.volume / START_LEVEL);
  assert.ok(Math.abs(lg - -28.4) < 0.3, `game: ${lg.toFixed(1)} LUFS`);
  Sound.setMusic(false);
});

test("il cursore della musica a 0 la spegne, a 100% non supera il fondoscala", () => {
  const { Sound, players, press } = makePage();
  Sound.setVolume(1); Sound.setMusic(true); press();
  for (const p of players) assert.ok(p.volume >= 0 && p.volume <= 1, `volume ${p.volume}`);
  Sound.setVolume(0);
  for (const p of players) assert.equal(p.volume, 0);
  Sound.setMusic(false);
});

test("sotto un evento (vittoria) la musica si abbassa di 6 dB e poi torna", async () => {
  const { Sound, players, press } = makePage();
  Sound.setVolume(1); Sound.setMusic(true); press();
  const p = players.find((x) => !x.paused);
  // Salta la dissolvenza iniziale: porta il brano al massimo.
  await new Promise((r) => setTimeout(r, 6300));
  const normal = p.volume;
  assert.ok(normal > 0.05);
  Sound.play("win");
  await new Promise((r) => setTimeout(r, 800));
  const ducked = p.volume;
  assert.ok(Math.abs(db(ducked / normal) - -6) < 1, `abbassamento ${db(ducked / normal).toFixed(1)} dB`);
  await new Promise((r) => setTimeout(r, 3200));
  assert.ok(Math.abs(db(p.volume / normal)) < 0.7, `torna al livello di prima: ${db(p.volume / normal).toFixed(1)} dB`);
  Sound.setMusic(false);
});

test("effetti: ogni nome ha un trim e un riferimento, e tutti passano da un limitatore", () => {
  const trims = /const TRIM_DB = \{([\s\S]*?)\};/.exec(source)[1];
  const names = [...trims.matchAll(/(\w+):\s*(-?[\d.]+)/g)].map((m) => m[1]);
  assert.equal(names.length, 16);
  for (const n of ["shuffle", "slam", "win", "tap", "key", "tick", "trumpet"]) assert.ok(names.includes(n), n);
  assert.ok(/createWaveShaper\(\)/.test(source), "limitatore dolce sul master");
  assert.ok(/master\.gain\.value = 1;/.test(source), "nessuna attenuazione nascosta sul master");
});

const tick = (ms) => new Promise((r) => setTimeout(r, ms));

test("app Android: la musica parte da sola all'apertura, senza nessun tocco", async () => {
  const { Sound, players } = makePage({ android: true, blocked: false });
  Sound.setVolume(0.6); Sound.setMusic(true);
  await tick(20);
  assert.ok(players.some((p) => !p.paused), "il brano suona senza che nessuno abbia toccato");
  Sound.setMusic(false);
});

test("browser che lo permette: parte da solo; poi cambiando schermata (tema) la musica non si ferma", async () => {
  const { Sound, players } = makePage({ blocked: false });
  Sound.setVolume(0.6); Sound.setMusic(true);
  await tick(20);
  const first = players.find((p) => !p.paused);
  assert.ok(first, "parte senza tocco");
  Sound.setTheme("game");
  await tick(20);
  assert.ok(players.some((p) => !p.paused && p.src === "game"), "in partita suona il brano della partita");
  Sound.setMusic(false);
});

test("browser che lo vieta: niente errori, e al primo tocco la musica parte con il crescendo", async () => {
  const { Sound, players, press } = makePage({ blocked: true });
  Sound.setVolume(0.6); Sound.setMusic(true);
  await tick(20);
  assert.ok(players.every((p) => p.paused), "il browser ha rifiutato: ancora ferma");
  const v0 = Math.max(...players.map((p) => p.volume));
  press();
  await tick(20);
  const playing = players.find((p) => !p.paused);
  assert.ok(playing, "al primo tocco parte");
  assert.ok(playing.volume <= v0 + 0.2 && playing.volume < 0.25, `riparte piano (crescendo), non a tutto volume: ${playing.volume.toFixed(2)}`);
  Sound.setMusic(false);
});
