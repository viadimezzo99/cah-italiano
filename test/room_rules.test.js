// Regole della stanza scelte dall'ospite nella sala d'attesa: punti per vincere e tempo per rispondere.
// Le vedono tutti i giocatori (stato della stanza), contano per la partita e sopravvivono alla ripresa della stanza.
import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { webcrypto } from "node:crypto";
import vm from "node:vm";
import { Game, seededRng } from "../src/game.js";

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
  host.handle(a.conn, { type: "setWin", winScore: 8 });
  assert.match(a.last("error")?.message ?? "", /già in corso/);
  assert.equal(room.answerChoice, undefined);
});

// ---------------------------------------------------------------- Lampo: ora è un round speciale (prove in game.test.js)
test("Lampo: non è più una scelta della stanza (niente setFast, niente campo fast nello stato)", () => {
  const { host, a, b, room } = lobby("RLFA");
  assert.equal(b.last("state").fast, undefined, "la lobby non ha più la scelta Lampo");
  host.handle(a.conn, { type: "setFast", fast: true });
  assert.ok(a.last("error"), "il messaggio non esiste più");
  assert.equal(room.fastChoice, undefined);
  host.handle(a.conn, { type: "start", winScore: 5 });
  assert.equal(room.game.opts.fast, undefined, "nemmeno tra le opzioni della partita");
  assert.equal(b.last("state").game.fast, false, "il Lampo c'è solo quando il round speciale è Lampo");
});

test("regole della stanza: tempo e punti sopravvivono a snapshot e ripresa", (t) => {
  mock.timers.enable({ apis: ["setTimeout"] });   // chi non è ricollegato ha il suo tempo di attesa: non deve restare un timer vero
  t.after(() => mock.timers.reset());
  const { host, a } = lobby("RLSA");
  host.handle(a.conn, { type: "setTime", seconds: 90 });
  host.handle(a.conn, { type: "setWin", winScore: 8 });
  const snap = JSON.parse(JSON.stringify(host.snapshot("RLSA")));
  const host2 = __createRoomHostRules({ cards, turnSeconds: 0 });
  host2.restore(snap, () => null);
  const back = host2.rooms.get("RLSA");
  assert.equal(back.answerChoice, 90);
  assert.equal(back.winChoice, 8);
  assert.equal(host2.info("RLSA").time, 90);
});

test("elenco delle stanze: mostra tempo e punti", () => {
  const { host, a } = lobby("RLIA", { turnSeconds: 60, answerSeconds: 0 });
  assert.equal(host.info("RLIA").time, 0);
  assert.equal(host.info("RLIA").fast, undefined);
  host.handle(a.conn, { type: "setTime", seconds: 60 });
  assert.equal(host.info("RLIA").time, 60);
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
