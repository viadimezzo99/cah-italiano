// Regole della stanza scelte dall'ospite nella sala d'attesa: punti per vincere, tempo per rispondere e modalità Lampo.
// Le vedono tutti i giocatori (stato della stanza), contano per la partita e sopravvivono alla ripresa della stanza.
import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { webcrypto } from "node:crypto";
import vm from "node:vm";
import { Game, seededRng, FAST_BONUS } from "../src/game.js";

if (!globalThis.crypto) globalThis.crypto = webcrypto;
const root = new URL("../", import.meta.url);
const code = ["src/agreement.js", "src/humor.js", "src/game.js", "tools/room.js"]
  .map((f) => readFileSync(new URL(f, root), "utf8").replace(/^export /gm, "").replace(/^import .*$/gm, ""))
  .join("\n");
const cards = JSON.parse(readFileSync(new URL("data/cards.json", root), "utf8"));
vm.runInThisContext(code + "\nglobalThis.__createRoomHostRules = createRoomHost;");

function phone(host, name) {
  const inbox = [];
  const conn = host.connection(name, (raw) => inbox.push(JSON.parse(raw)));
  return { conn, inbox, last: (type) => [...inbox].reverse().find((m) => !type || m.type === type) };
}
function lobby(code, opts = { turnSeconds: 0 }) {
  const host = __createRoomHostRules({ cards, ...opts });
  const a = phone(host, "a"), b = phone(host, "b"), c = phone(host, "c");
  host.handle(a.conn, { type: "create", name: "Alice", code });
  host.handle(b.conn, { type: "join", code, name: "Bruno" });
  host.handle(c.conn, { type: "join", code, name: "Carla" });
  return { host, a, b, c, room: host.rooms.get(code) };
}

// ---------------------------------------------------------------- punti per vincere
test("punti per vincere: l'ospite li sceglie, li vedono tutti, e valgono all'avvio", () => {
  const { host, a, b, room } = lobby("RLWA");
  assert.equal(b.last("state").win, 5, "di default 5");
  host.handle(a.conn, { type: "setWin", winScore: 8 });
  assert.equal(b.last("state").win, 8);
  host.handle(a.conn, { type: "setWin", winScore: 99 });
  assert.equal(b.last("state").win, 5, "un valore strano torna al predefinito");
  host.handle(a.conn, { type: "setWin", winScore: 3 });
  host.handle(a.conn, { type: "start" });                      // senza winScore nel messaggio: vale la scelta della stanza
  assert.equal(room.game.opts.winScore, 3);
  host.handle(b.conn, { type: "setWin", winScore: 8 });
  assert.match(b.last("error")?.message ?? "", /Solo chi ha creato/);
});

test("punti per vincere: dopo una partita la lobby ricorda la scelta, e il nuovo giro la usa", () => {
  const { host, a, room } = lobby("RLWB");
  host.handle(a.conn, { type: "start", winScore: 8 });
  assert.equal(room.winChoice, 8);
  room.game = null;                                             // la partita è finita (stanza in lobby)
  host.handle(a.conn, { type: "setWin", winScore: 3 });
  for (const p of room.players.slice(1)) p.ready = true;       // gli altri sono già pronti: manca solo l'ospite
  host.handle(a.conn, { type: "ready" });
  assert.equal(room.game?.opts.winScore, 3, "il nuovo giro riparte con i punti scelti dopo la partita");
});

// ---------------------------------------------------------------- tempo per rispondere
test("tempo: l'ospite lo sceglie, lo vedono tutti; solo i valori previsti; di default senza limite", () => {
  const { host, a, b } = lobby("RLTA", { turnSeconds: 60, answerSeconds: 0 });
  assert.equal(b.last("state").turnSeconds, 0, "di default nessun limite");
  for (const s of [30, 60, 90, 120, 0]) {
    host.handle(a.conn, { type: "setTime", seconds: s });
    assert.equal(a.last("state").turnSeconds, s);
    assert.equal(b.last("state").turnSeconds, s, `lo vede anche chi non è l'ospite (${s})`);
  }
  host.handle(a.conn, { type: "setTime", seconds: 45 });
  assert.equal(b.last("state").turnSeconds, 0, "un valore non previsto vale «senza limite»");
  host.handle(b.conn, { type: "setTime", seconds: 30 });
  assert.match(b.last("error")?.message ?? "", /Solo chi ha creato/);
  assert.equal(a.last("state").turnSeconds, 0, "e non cambia nulla");
});

test("tempo: la scelta della stanza comanda sul valore con cui nasce l'ospite (scade al tempo scelto)", (t) => {
  mock.timers.enable({ apis: ["setTimeout"] });
  t.after(() => mock.timers.reset());
  const { host, a, room } = lobby("RLTB", { turnSeconds: 60, answerSeconds: 0 });
  host.handle(a.conn, { type: "setTime", seconds: 30 });
  host.handle(a.conn, { type: "start", winScore: 5 });
  const g = room.game;
  assert.equal(g.phase, "playing");
  mock.timers.tick(29_000);
  assert.equal(g.phase, "playing", "prima dei 30 secondi non scade");
  mock.timers.tick(2_000);
  assert.equal(g.phase, "judging", "a 30 secondi gioca il motore per chi non ha risposto");
  // Con «senza limite» non scade mai
  const other = lobby("RLTC", { turnSeconds: 60, answerSeconds: 30 });
  other.host.handle(other.a.conn, { type: "setTime", seconds: 0 });
  other.host.handle(other.a.conn, { type: "start", winScore: 5 });
  mock.timers.tick(3 * 60 * 60 * 1000);
  assert.equal(other.room.game.phase, "playing", "senza limite nessuno gioca al posto degli altri");
});

test("tempo e regole: non si cambiano a partita iniziata", () => {
  const { host, a, room } = lobby("RLTD");
  host.handle(a.conn, { type: "start", winScore: 5 });
  host.handle(a.conn, { type: "setTime", seconds: 30 });
  assert.match(a.last("error")?.message ?? "", /già in corso/);
  host.handle(a.conn, { type: "setFast", fast: true });
  assert.match(a.last("error")?.message ?? "", /già in corso/);
  host.handle(a.conn, { type: "setWin", winScore: 8 });
  assert.match(a.last("error")?.message ?? "", /già in corso/);
  assert.equal(room.answerChoice, undefined);
  assert.equal(room.fastChoice, undefined);
});

// ---------------------------------------------------------------- Lampo: motore
const ids = ["a", "b", "c", "d"].map((id) => ({ id, name: id }));
function playersOf(g) { return g.players.filter((p) => p.id !== g.judge.id); }
function answer(g, id) { const p = g.players.find((x) => x.id === id); g.play(id, p.hand.slice(0, g.currentBlack.blanks)); }
function pickOf(g, id) { const i = g.revealOrder.indexOf(id); g.pick(g.judge.id, i); }

test("Lampo: il più veloce, se vince, prende 2 punti", () => {
  const g = new Game(ids, cards, { rng: seededRng(11), fast: true, twists: 0 });
  g.start();
  const [p1, p2, p3] = playersOf(g);
  answer(g, p2.id); answer(g, p1.id); answer(g, p3.id);
  assert.equal(g.fastId, p2.id, "il primo che ha risposto");
  pickOf(g, p2.id);
  assert.equal(p2.score, 1 + FAST_BONUS);
  assert.equal(p2.score, 2);
  assert.deepEqual(g.lastFast, { id: p2.id, won: true });
});

test("Lampo: il più veloce che non vince prende 0, e chi vince senza essere il più veloce prende 1 come sempre", () => {
  const g = new Game(ids, cards, { rng: seededRng(12), fast: true, twists: 0 });
  g.start();
  const [p1, p2, p3] = playersOf(g);
  answer(g, p1.id); answer(g, p2.id); answer(g, p3.id);
  pickOf(g, p3.id);
  assert.equal(p3.score, 1, "vince senza essere il più veloce: un punto");
  assert.equal(p1.score, 0, "il più veloce non ha vinto: nulla");
  assert.equal(p2.score, 0);
  assert.deepEqual(g.lastFast, { id: p1.id, won: false });
});

test("Lampo: spento, il punto è uno solo per tutti e non si tiene traccia del più veloce", () => {
  const g = new Game(ids, cards, { rng: seededRng(13), twists: 0 });
  g.start();
  const [p1, p2, p3] = playersOf(g);
  answer(g, p1.id); answer(g, p2.id); answer(g, p3.id);
  assert.equal(g.fastId, null);
  pickOf(g, p1.id);
  assert.equal(p1.score, 1);
  assert.equal(g.lastFast, null);
  assert.equal(g.publicState(p1.id).fast, false);
});

test("Lampo: il bonus si somma al «punto doppio»; ogni turno riparte da capo", () => {
  const g = new Game(ids, cards, { rng: seededRng(14), fast: true, twists: 0 });
  g.start();
  g.twist = "double";
  const [p1, p2, p3] = playersOf(g);
  answer(g, p1.id); answer(g, p2.id); answer(g, p3.id);
  pickOf(g, p1.id);
  assert.equal(p1.score, 2 + FAST_BONUS, "doppio (2) + Lampo (1)");
  g.nextRound();
  assert.equal(g.fastId, null, "nel turno nuovo nessuno è ancora il più veloce");
  assert.equal(g.lastFast, null);
});

test("Lampo: se il tempo scade non conta come «più veloce» chi gioca il motore", () => {
  const g = new Game(ids, cards, { rng: seededRng(15), fast: true, twists: 0 });
  g.start();
  const [p1, p2, p3] = playersOf(g);
  g.autoPlay(p1.id, true);                       // scaduto: gioca il motore
  assert.equal(g.fastId, null, "nessun bonus per una giocata automatica a tempo scaduto");
  answer(g, p2.id);                              // chi risponde dopo non è «il primo» (c'è già una risposta)
  g.autoPlay(p3.id, true);
  assert.equal(g.fastId, null);
  pickOf(g, p2.id);
  assert.equal(p2.score, 1);
  assert.equal(g.lastFast, null, "nessun più veloce, nessun esito");
});

test("Lampo: un bot che risponde per primo vale come il più veloce", () => {
  const g = new Game(ids, cards, { rng: seededRng(16), fast: true, twists: 0 });
  g.start();
  const bot = playersOf(g)[0];
  bot.isBot = true;
  g.autoPlay(bot.id);
  assert.equal(g.fastId, bot.id);
});

test("Lampo: lo stato non svela il più veloce al Re; lo sa chi lo è, e tutti a fine turno", () => {
  const g = new Game(ids, cards, { rng: seededRng(17), fast: true, twists: 0 });
  g.start();
  const [p1, p2, p3] = playersOf(g);
  answer(g, p1.id);
  assert.equal(g.publicState(p1.id).fastMine, true, "chi ha risposto per primo lo sa");
  assert.equal(g.publicState(p2.id).fastMine, false);
  answer(g, p2.id); answer(g, p3.id);
  const judging = g.publicState(g.judge.id);
  assert.equal(judging.fast, true);
  assert.equal(judging.fastMine, false);
  assert.equal(judging.fastResult, null, "durante la scelta nessuno sa chi era il più veloce");
  assert.ok(!JSON.stringify(judging).includes('"fastId"'), "l'id non viaggia nello stato pubblico");
  pickOf(g, p1.id);
  assert.deepEqual(g.publicState(p3.id).fastResult, { id: p1.id, won: true }, "a turno concluso lo sanno tutti");
  assert.equal(g.publicState(p1.id).fastMine, false);
});

test("Lampo: la fotografia della partita conserva il più veloce", () => {
  const g = new Game(ids, cards, { rng: seededRng(18), fast: true, twists: 0 });
  g.start();
  const [p1, p2] = playersOf(g);
  answer(g, p2.id); answer(g, p1.id);
  const back = Game.restore(JSON.parse(JSON.stringify(g.snapshot())), cards);
  assert.equal(back.fastId, p2.id);
  assert.equal(back.opts.fast, true);
  answer(back, playersOf(back)[2].id);
  pickOf(back, p2.id);
  assert.equal(back.players.find((p) => p.id === p2.id).score, 2);
});

// ---------------------------------------------------------------- Lampo: stanza
test("Lampo: l'ospite lo accende nella lobby, lo vedono tutti, la partita parte con la regola", () => {
  const { host, a, b, room } = lobby("RLFA");
  assert.equal(b.last("state").fast, false, "spento di default");
  host.handle(a.conn, { type: "setFast", fast: true });
  assert.equal(b.last("state").fast, true);
  host.handle(b.conn, { type: "setFast", fast: false });
  assert.match(b.last("error")?.message ?? "", /Solo chi ha creato/);
  assert.equal(a.last("state").fast, true, "un ospite non lo cambia");
  host.handle(a.conn, { type: "start", winScore: 5 });
  assert.equal(room.game.opts.fast, true);
  assert.equal(b.last("state").game.fast, true);
});

test("regole della stanza: tempo, Lampo e punti sopravvivono a snapshot e ripresa", (t) => {
  mock.timers.enable({ apis: ["setTimeout"] });   // chi non è ricollegato ha il suo tempo di attesa: non deve restare un timer vero
  t.after(() => mock.timers.reset());
  const { host, a } = lobby("RLSA");
  host.handle(a.conn, { type: "setTime", seconds: 90 });
  host.handle(a.conn, { type: "setFast", fast: true });
  host.handle(a.conn, { type: "setWin", winScore: 8 });
  const snap = JSON.parse(JSON.stringify(host.snapshot("RLSA")));
  const host2 = __createRoomHostRules({ cards, turnSeconds: 0 });
  host2.restore(snap, () => null);
  const back = host2.rooms.get("RLSA");
  assert.equal(back.answerChoice, 90);
  assert.equal(back.fastChoice, true);
  assert.equal(back.winChoice, 8);
  assert.equal(host2.info("RLSA").time, 90);
  assert.equal(host2.info("RLSA").fast, true);
});

test("elenco delle stanze: mostra tempo e Lampo", () => {
  const { host, a } = lobby("RLIA", { turnSeconds: 60, answerSeconds: 0 });
  assert.equal(host.info("RLIA").time, 0);
  assert.equal(host.info("RLIA").fast, false);
  host.handle(a.conn, { type: "setTime", seconds: 60 });
  host.handle(a.conn, { type: "setFast", fast: true });
  assert.equal(host.info("RLIA").time, 60);
  assert.equal(host.info("RLIA").fast, true);
});

test("mazzi: l'ospite dice quanti ne ha scelti, lo vedono tutti; solo lui, e i numeri sono ripuliti", () => {
  const { host, a, b } = lobby("RLDA");
  assert.equal(b.last("state").decks, null, "finché l'ospite non dice nulla non c'è nessun dato");
  host.handle(a.conn, { type: "setDecks", n: 2, w: 1200, b: 340 });
  assert.deepEqual(b.last("state").decks, { n: 2, w: 1200, b: 340 });
  host.handle(a.conn, { type: "setDecks", n: -3, w: "tanti", b: 1e9 });
  assert.deepEqual(b.last("state").decks, { n: 0, w: 0, b: 99999 });
  host.handle(b.conn, { type: "setDecks", n: 9, w: 9, b: 9 });
  assert.match(b.last("error")?.message ?? "", /Solo chi ha creato/);
  assert.deepEqual(a.last("state").decks, { n: 0, w: 0, b: 99999 });
});
