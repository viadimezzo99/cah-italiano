// Espulsione durante la partita: il motore toglie il giocatore (carte negli scarti, Re che esce, giudizio che si riallinea)
// e la stanza avvisa tutti, tiene il telefono fuori e, con meno di 3 giocatori, interrompe la partita.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { webcrypto } from "node:crypto";
import vm from "node:vm";
import { Game, seededRng, JOLLY } from "../src/game.js";

if (!globalThis.crypto) globalThis.crypto = webcrypto;
const root = new URL("../", import.meta.url);
const code = ["src/agreement.js", "src/humor.js", "src/game.js", "tools/room.js"]
  .map((f) => readFileSync(new URL(f, root), "utf8").replace(/^export /gm, "").replace(/^import .*$/gm, ""))
  .join("\n");
const cards = JSON.parse(readFileSync(new URL("data/cards.json", root), "utf8"));
vm.runInThisContext(code + "\nglobalThis.__createRoomHostKick = createRoomHost;");

// ---------------------------------------------------------------- motore
function engine(n = 4, seed = 9, opts = {}) {
  const white = Array.from({ length: 120 }, (_, i) => ({ id: "w" + i, text: "Carta " + i }));
  const black = Array.from({ length: 30 }, (_, i) => ({ id: "b" + i, text: "Nera ____ " + i, blanks: 1 }));
  const players = Array.from({ length: n }, (_, i) => ({ id: "p" + i, name: "G" + i }));
  const g = new Game(players, { white, black }, { rng: seededRng(seed), winScore: null, ...opts });
  g.start();
  return g;
}
const others = (g) => g.players.filter((p) => p.id !== g.judge.id);
const total = (g) => g.deck.length + g.discard.length + g.players.reduce((n, p) => n + p.hand.length, 0);

test("espulsione: durante le risposte, chi non ha risposto esce e le sue carte vanno negli scarti", () => {
  const g = engine(4);
  const target = others(g)[0];
  const hand = [...target.hand];
  const discardBefore = g.discard.length;
  g.removePlayer(target.id);
  assert.equal(g.players.length, 3);
  assert.ok(!g.players.some((p) => p.id === target.id));
  assert.equal(g.discard.length, discardBefore + hand.length, "la mano torna negli scarti");
  assert.equal(g.phase, "playing");
  assert.equal(g.judge.id !== target.id, true);
});

test("espulsione: se gli altri avevano già risposto tutti, si passa al giudizio", () => {
  const g = engine(4);
  const [x, y, z] = others(g);
  g.play(x.id, [x.hand[0]]); g.play(y.id, [y.hand[0]]);
  assert.equal(g.phase, "playing");
  g.removePlayer(z.id);                                         // l'unico che mancava esce
  assert.equal(g.phase, "judging");
  assert.equal(g.revealOrder.length, 2);
});

test("espulsione: chi aveva già risposto esce e la sua risposta non c'è più nel giudizio", () => {
  const g = engine(5);
  const o = others(g);
  for (const p of o) g.play(p.id, [p.hand[0]]);
  assert.equal(g.phase, "judging");
  g.peek = 3; g.selected = 3;
  g.removePlayer(o[1].id);
  assert.equal(g.phase, "judging");
  assert.equal(g.revealOrder.length, 3);
  assert.ok(!g.revealOrder.includes(o[1].id));
  assert.equal(g.selected, null, "la combinazione guardata dal Re non esiste più");
  assert.ok(g.peek <= 2);
  // il Re può scegliere tra quelle rimaste e il turno si chiude
  g.pick(g.judge.id, 0);
  assert.equal(g.phase, "roundEnd");
});

test("espulsione: se esce il Re il turno salta e riparte con il Re dopo di lui", () => {
  const g = engine(4);
  const re = g.judge;
  const order = g.players.map((p) => p.id);
  const next = order[(order.indexOf(re.id) + 1) % order.length];
  const round = g.round;
  const x = others(g)[0];
  g.play(x.id, [x.hand[0]]);
  g.removePlayer(re.id);
  assert.equal(g.phase, "playing");
  assert.equal(g.round, round + 1, "è un turno nuovo");
  assert.equal(g.judge.id, next, "il Re è chi veniva dopo");
  assert.equal(g.submissions.size, 0, "le risposte del turno saltato non contano");
  for (const p of g.players) assert.equal(p.hand.length, 10, `${p.id} ha la mano piena`);
});

test("espulsione: Re ultimo nell'ordine: il giro riparte dal primo", () => {
  const g = engine(4, 3, { firstJudge: 3 });
  assert.equal(g.judge.id, "p3");
  g.removePlayer("p3");
  assert.equal(g.judge.id, "p0");
});

test("espulsione: chi ha il jolly lo toglie dal tavolo e il jolly torna libero", () => {
  const g = engine(4, 5, { jolly: true });
  const holder = others(g)[0];
  g.jollyHolder = holder.id; holder.hand.unshift(JOLLY);
  g.removePlayer(holder.id);
  assert.equal(g.jollyHolder, null);
  assert.ok(!g.discard.includes(JOLLY), "il jolly non finisce negli scarti");
});

test("espulsione: il più veloce del Lampo che esce non lascia il bonus a nessuno", () => {
  const g = engine(4, 7);
  g.twist = "fast";
  const o = others(g);
  g.play(o[0].id, [o[0].hand[0]]);
  assert.equal(g.fastId, o[0].id);
  g.removePlayer(o[0].id);
  assert.equal(g.fastId, null);
});

test("espulsione: a turno concluso esce all'inizio del turno dopo, e il Re successivo è giusto", () => {
  const g = engine(5, 11);
  const re = g.judge.id;
  const order = g.players.map((p) => p.id);
  for (const p of others(g)) g.play(p.id, [p.hand[0]]);
  g.pick(re, 0);
  assert.equal(g.phase, "roundEnd");
  const winner = g.lastWinner;
  const out = others(g).find((p) => p.id !== winner).id;
  g.removePlayer(out);
  assert.equal(g.players.length, 5, "per ora c'è ancora: la schermata del turno non cambia");
  assert.ok(g.leaving.has(out));
  g.nextRound();
  assert.equal(g.players.length, 4);
  assert.ok(!g.players.some((p) => p.id === out));
  assert.equal(g.leaving.size, 0);
  // il Re del turno dopo è il primo, dopo il vecchio Re, che è rimasto
  let expected = null;
  for (let k = 1; k <= order.length && !expected; k++) { const id = order[(order.indexOf(re) + k) % order.length]; if (id !== out) expected = id; }
  assert.equal(g.judge.id, expected);
  assert.equal(g.phase, "playing");
});

test("espulsione: a turno concluso esce anche il Re appena passato", () => {
  const g = engine(5, 13);
  const re = g.judge.id;
  const order = g.players.map((p) => p.id);
  for (const p of others(g)) g.play(p.id, [p.hand[0]]);
  g.pick(re, 0);
  g.removePlayer(re);
  g.nextRound();
  assert.ok(!g.players.some((p) => p.id === re));
  assert.equal(g.judge.id, order[(order.indexOf(re) + 1) % order.length], "tocca a chi veniva dopo");
});

test("espulsione: con meno di 3 giocatori il motore rifiuta", () => {
  const g = engine(3);
  assert.throws(() => g.removePlayer(others(g)[0].id), /almeno 3/);
  const h = engine(4);
  const [x, y] = others(h);
  h.removePlayer(x.id);
  assert.throws(() => h.removePlayer(y.id), /almeno 3/);
});

test("espulsione: non si espelle a partita finita, né un giocatore che non c'è", () => {
  const g = engine(4, 21, { winScore: 1 });
  assert.throws(() => g.removePlayer("nessuno"), /sconosciuto/);
  for (const p of others(g)) g.play(p.id, [p.hand[0]]);
  g.pick(g.judge.id, 0);
  assert.equal(g.phase, "over");
  assert.throws(() => g.removePlayer("p1"), /Nessun turno/);
});

test("espulsione: nessuna carta si perde e la partita arriva in fondo anche dopo le uscite", () => {
  const g = engine(6, 31, { winScore: 3 });
  const start = total(g);
  g.removePlayer(others(g)[0].id);
  g.removePlayer(others(g)[0].id);
  for (let guard = 0; guard < 60 && g.phase !== "over"; guard++) {
    if (g.phase === "roundEnd") { g.nextRound(); continue; }
    if (g.phase === "playing") for (const p of others(g)) if (!g.submissions.has(p.id)) g.play(p.id, [p.hand[0]]);
    if (g.phase === "judging") g.pick(g.judge.id, 0);
  }
  assert.equal(g.phase, "over");
  assert.equal(g.players.length, 4);
  assert.ok(total(g) <= start, "il totale delle carte non aumenta");
});

test("espulsione: le uscite in sospeso si conservano nel salvataggio", () => {
  const g = engine(5, 41);
  const re = g.judge.id;
  for (const p of others(g)) g.play(p.id, [p.hand[0]]);
  g.pick(re, 0);
  const out = others(g).find((p) => p.id !== g.lastWinner).id;
  g.removePlayer(out);
  const cardsSet = { white: [...g.whiteById.values()], black: [...g.blackById.values()] };
  const back = Game.restore(JSON.parse(JSON.stringify(g.snapshot())), cardsSet);
  assert.ok(back.leaving.has(out));
  back.nextRound();
  assert.ok(!back.players.some((p) => p.id === out));
});

// ---------------------------------------------------------------- stanza
function phone(host, name) {
  const inbox = [];
  const conn = host.connection(name, (raw) => inbox.push(JSON.parse(raw)));
  return { conn, inbox, last: (type) => [...inbox].reverse().find((m) => !type || m.type === type) };
}
function room4(code) {
  const host = __createRoomHostKick({ cards, turnSeconds: 0 });
  const ph = ["a", "b", "c", "d"].map((n) => phone(host, n));
  host.handle(ph[0].conn, { type: "create", name: "Alice", code });
  ["Bruno", "Carla", "Dario"].forEach((n, i) => host.handle(ph[i + 1].conn, { type: "join", code, name: n }));
  host.handle(ph[0].conn, { type: "start", winScore: 5 });
  return { host, a: ph[0], b: ph[1], c: ph[2], d: ph[3], room: host.rooms.get(code) };
}

test("stanza: l'ospite espelle in partita: l'espulso lo sa, gli altri vengono avvisati e il turno prosegue", () => {
  const { host, a, b, c, d, room } = room4("KICA");
  assert.ok(room.game);
  const target = room.players.find((p) => p.name === "Dario");
  host.handle(a.conn, { type: "kick", id: target.id });
  assert.equal(d.last("kicked")?.type, "kicked", "l'espulso riceve l'avviso");
  assert.equal(room.players.length, 3);
  assert.equal(room.game.players.length, 3);
  const st = b.last("state");
  assert.equal(st.game.players.length, 3);
  assert.ok(st.notices.some((n) => n.kind === "kicked" && n.name === "Dario"));
  assert.equal(c.last("state").game.phase, "playing");
  // da quel telefono non si rientra
  assert.ok(room.banned.has("d"));
});

test("stanza: solo l'ospite espelle; non può espellere se stesso", () => {
  const { host, a, b, room } = room4("KICB");
  const alice = room.players.find((p) => p.name === "Alice");
  const carla = room.players.find((p) => p.name === "Carla");
  host.handle(b.conn, { type: "kick", id: carla.id });
  assert.match(b.last("error")?.message ?? "", /Solo chi ha creato/);
  host.handle(a.conn, { type: "kick", id: alice.id });
  assert.match(a.last("error")?.message ?? "", /te stesso/);
  assert.equal(room.players.length, 4);
});

test("stanza: espellere un bot in partita", () => {
  const host = __createRoomHostKick({ cards, turnSeconds: 0 });
  const a = phone(host, "a"), b = phone(host, "b"), c = phone(host, "c");
  host.handle(a.conn, { type: "create", name: "Alice", code: "KICC" });
  host.handle(b.conn, { type: "join", code: "KICC", name: "Bruno" });
  host.handle(c.conn, { type: "join", code: "KICC", name: "Carla" });
  host.handle(a.conn, { type: "addBot", avatar: 1 });
  host.handle(a.conn, { type: "start", winScore: 5 });
  const room = host.rooms.get("KICC");
  const bot = room.players.find((p) => p.isBot);
  host.handle(a.conn, { type: "kick", id: bot.id });
  assert.equal(room.players.length, 3);
  assert.equal(room.game.players.length, 3);
  assert.ok(!room.players.some((p) => p.isBot));
});

test("stanza: con meno di 3 giocatori la partita si interrompe e si torna alla sala d'attesa", () => {
  const { host, a, b, c, d, room } = room4("KICD");
  host.handle(a.conn, { type: "kick", id: room.players.find((p) => p.name === "Dario").id });
  assert.ok(room.game, "restano in 3: si continua");
  host.handle(a.conn, { type: "kick", id: room.players.find((p) => p.name === "Carla").id });
  assert.equal(room.game, null, "restano in 2: la partita si interrompe");
  assert.equal(room.players.length, 2);
  const st = b.last("state");
  assert.equal(st.game, null);
  assert.ok(st.notices.some((n) => n.kind === "short"));
  assert.ok(st.players.every((p) => p.ready === false || p.isBot));
});

test("stanza: a partita finita si espelle dalla sala d'attesa, non dalla schermata di vittoria", () => {
  const { host, a, room } = room4("KICE");
  room.game.phase = "over";
  host.handle(a.conn, { type: "kick", id: room.players.find((p) => p.name === "Dario").id });
  assert.match(a.last("error")?.message ?? "", /sala d'attesa/);
  assert.equal(room.players.length, 4);
});

test("stanza: espellere il Re in partita fa ripartire il turno con il Re successivo e arriva a tutti", () => {
  const { host, a, b, c, room } = room4("KICF");
  const g = room.game;
  g.judgeIndex = g.players.findIndex((p) => p.name === "Bruno");   // il Re è Bruno (nessuno ha ancora risposto)
  const re = g.judge.id;
  const round = g.round;
  host.handle(a.conn, { type: "kick", id: re });
  assert.equal(room.game.round, round + 1);
  assert.notEqual(room.game.judge.id, re);
  assert.equal(c.last("state")?.game?.round, round + 1, "gli altri vedono il turno nuovo");
  assert.equal(b.last("kicked")?.type, "kicked", "e Bruno, che era il Re, sa di essere stato espulso");
});
