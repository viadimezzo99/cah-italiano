// Presenza in stanza: chi cade o esce viene segnalato agli altri, chi rientra si riaggancia da solo;
// l'ospite può interrompere la partita e tornare alla stanza; la stanza si riprende da una fotografia se l'app dell'ospite viene chiusa.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { webcrypto } from "node:crypto";
import vm from "node:vm";

if (!globalThis.crypto) globalThis.crypto = webcrypto;
const root = new URL("../", import.meta.url);
const code = ["src/agreement.js", "src/humor.js", "src/game.js", "tools/room.js"]
  .map((f) => readFileSync(new URL(f, root), "utf8").replace(/^export /gm, "").replace(/^import .*$/gm, ""))
  .join("\n");
const cards = JSON.parse(readFileSync(new URL("data/cards.json", root), "utf8"));
vm.runInThisContext(code + "\nglobalThis.__roomHostP = createRoomHost;\nglobalThis.__GameP = Game;");

function phone(host, name) {
  const inbox = [];
  const conn = host.connection(name, (raw) => inbox.push(JSON.parse(raw)));
  return { conn, inbox, last: (type) => [...inbox].reverse().find((m) => !type || m.type === type) };
}
const kinds = (p) => (p.last("state")?.notices ?? []).map((n) => `${n.kind}:${n.name}`);

function threeInRoom(opts = {}) {
  const host = __roomHostP({ cards, turnSeconds: 0, ...opts });
  const a = phone(host, "a"), b = phone(host, "b"), c = phone(host, "c");
  host.handle(a.conn, { type: "create", name: "Alice", code: "PRSN" });
  host.handle(b.conn, { type: "join", code: "PRSN", name: "Bruno" });
  host.handle(c.conn, { type: "join", code: "PRSN", name: "Carla" });
  return { host, a, b, c, room: host.rooms.get("PRSN") };
}

test("avvisi: entra, perde la connessione, rientra, esce", () => {
  const { host, a, b, c } = threeInRoom();
  assert.deepEqual(kinds(a).slice(-2), ["joined:Bruno", "joined:Carla"]);
  const token = b.last("joined").token;
  host.leave(b.conn);                                    // caduta di rete / app chiusa
  assert.equal(kinds(a).at(-1), "away:Bruno", "gli altri vengono avvisati");
  host.handle(b.conn, { type: "resume", code: "PRSN", token });
  assert.equal(kinds(a).at(-1), "back:Bruno", "e anche quando rientra");
  assert.equal(kinds(c).at(-1), "back:Bruno");
  // Un secondo "resume" della stessa connessione (rete che balbetta) non rifà l'avviso.
  const n = a.last("state").notices.length;
  host.handle(b.conn, { type: "resume", code: "PRSN", token });
  assert.equal(a.last("state").notices.length, n);
  host.handle(c.conn, { type: "leave" });
  assert.equal(kinds(a).at(-1), "left:Carla", "uscita voluta: ha lasciato la stanza");
});

test("in partita il posto resta: chi esce o cade può rientrare e ritrova la sua mano", () => {
  const { host, a, b, c, room } = threeInRoom();
  host.handle(a.conn, { type: "start", winScore: 5 });
  const tokenB = b.last("joined").token;
  const idB = b.last("joined").playerId;
  const handBefore = a.last("state") && b.last("state").game.players.find((p) => p.id === idB).hand.map((x) => x.id);
  host.handle(b.conn, { type: "leave" });                // esce di sua volontà (per sbaglio)
  assert.equal(kinds(a).at(-1), "left:Bruno");
  assert.equal(room.players.length, 3, "il posto in partita resta");
  assert.equal(a.last("state").game.players.find((p) => p.id === idB).connected, false, "e si vede che non è collegato");
  host.handle(b.conn, { type: "resume", code: "PRSN", token: tokenB });
  assert.equal(b.last("error"), undefined);
  assert.equal(kinds(a).at(-1), "back:Bruno");
  assert.deepEqual(b.last("state").game.players.find((p) => p.id === idB).hand.map((x) => x.id), handBefore, "stessa mano di prima");
  assert.equal(c.last("state").game.players.find((p) => p.id === idB).connected, true);
});

test("sala d'attesa: chi cade ha un po' di tempo, poi il posto si libera; chi non c'è non entra nella partita", async () => {
  const { host, a, b, room } = threeInRoom({ lobbyGraceMs: 30 });
  host.leave(b.conn);
  assert.equal(room.players.length, 3);
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(room.players.length, 2, "scaduto il tempo, il posto si libera");
  assert.equal(kinds(a).at(-1), "left:Bruno");
  // Con tre telefoni e uno caduto non si parte: servono tre giocatori collegati.
  const { host: h2, a: a2, c: c2 } = threeInRoom({ lobbyGraceMs: 60000 });
  h2.leave(c2.conn);
  h2.handle(a2.conn, { type: "start", winScore: 5 });
  assert.match(a2.last("error").message, /almeno 3/);
});

test("stop: solo l'ospite, interrompe la partita e riporta alla stanza con le stesse persone", () => {
  const { host, a, b, c, room } = threeInRoom();
  host.handle(a.conn, { type: "addBot", name: "Robo" });
  host.handle(a.conn, { type: "start", winScore: 5 });
  assert.ok(room.game);
  host.handle(b.conn, { type: "stop" });
  assert.match(b.last("error").message, /Solo chi ha creato/);
  assert.ok(room.game, "un ospite non può fermare la partita");
  host.handle(a.conn, { type: "stop" });
  assert.equal(room.game, null, "la partita è interrotta");
  const st = b.last("state");
  assert.equal(st.game, null, "tutti tornano alla stanza");
  assert.equal(kinds(b).at(-1), "stopped:Alice");
  assert.equal(st.players.length, 4, "gli stessi giocatori, bot compreso");
  assert.ok(st.players.every((p) => p.isBot || !p.ready), "nessuno è pronto: si decide di nuovo");
  // Ora l'ospite può cambiare regole e bot, poi ricominciare.
  host.handle(a.conn, { type: "setReshuffles", reshuffles: 0 });
  host.handle(a.conn, { type: "setTwists", twists: 2 });
  assert.equal(a.last("error"), undefined);
  host.handle(a.conn, { type: "removeBot" });
  host.handle(a.conn, { type: "addBot", name: "Ciro" });
  assert.equal(a.last("error"), undefined);
  assert.equal(a.last("state").twists, 2);
  host.handle(a.conn, { type: "start", winScore: 5 });
  assert.ok(room.game, "e si riparte");
  assert.equal(room.game.opts.reshuffles, 0);
  host.handle(a.conn, { type: "stop" });
  host.handle(a.conn, { type: "stop" });
  assert.match(a.last("error").message, /Nessuna partita/);
});

test("fotografia della stanza: l'app dell'ospite si chiude e riparte, la partita riprende dove era", () => {
  const { host, a, b, c, room } = threeInRoom();
  host.handle(a.conn, { type: "addBot", name: "Robo" });
  host.handle(a.conn, { type: "start", winScore: 5 });
  // Si gioca un po': chi non è il Re risponde.
  const st = a.last("state");
  const judgeId = st.game.judgeId;
  for (const p of [a, b, c]) {
    const me = p.last("state"); const myId = me.you;
    if (myId === judgeId) continue;
    const hand = me.game.players.find((x) => x.id === myId).hand;
    host.handle(p.conn, { type: "play", cards: hand.slice(0, me.game.black.blanks).map((x) => x.id) });
  }
  const snap = JSON.parse(JSON.stringify(host.snapshot("PRSN")));   // passa davvero per JSON, come nel salvataggio
  const wasPhase = room.game.phase, wasRound = room.game.round, wasBlack = room.game.currentBlack.id;
  const tokens = { a: a.last("joined"), b: b.last("joined"), c: c.last("joined") };

  // L'app dell'ospite è stata chiusa: stanza nuova, i telefoni degli altri sono ancora lì (stesse connessioni di rete).
  const host2 = __roomHostP({ cards, turnSeconds: 0 });
  const conns = new Map([["a", a.conn], ["b", b.conn], ["c", c.conn]]);
  for (const k of conns.values()) { k.room = null; }
  host2.restore(snap, (net) => conns.get(net) ?? null);
  const room2 = host2.rooms.get("PRSN");
  assert.equal(room2.game.phase, wasPhase);
  assert.equal(room2.game.round, wasRound);
  assert.equal(room2.game.currentBlack.id, wasBlack);
  assert.equal(room2.players.length, 4);
  assert.ok(room2.players.filter((p) => !p.isBot).every((p) => p.conn), "i telefoni collegati sono riagganciati subito");
  const sa = a.last("state");
  assert.equal(sa.game.phase, wasPhase);
  assert.equal(sa.you, tokens.a.playerId);
  // La partita continua davvero: il Re può scegliere, il turno finisce.
  const judge = [a, b, c].find((p) => p.last("state").you === judgeId);   // se il Re è il bot, giudica da sé
  if (sa.game.phase === "judging" && judge) {
    host2.handle(judge.conn, { type: "pick", index: 0 });
    assert.equal(judge.last("error"), undefined);
    assert.equal(room2.game.phase, "roundEnd");
  }
  // Chi non era collegato si riaggancia con il token alla vecchia maniera.
  const late = phone(host2, "late");
  host2.handle(late.conn, { type: "resume", code: "PRSN", token: tokens.b.token });
  assert.equal(late.last("error"), undefined);
});

test("Game.snapshot/restore: stessa partita, stessi mazzi, stessa mano", () => {
  const g = new __GameP([{ id: "p1", name: "A" }, { id: "p2", name: "B" }, { id: "p3", name: "C", isBot: true, humor: "a" }], cards, { winScore: 3, twists: 2 });
  g.start();
  const snap = JSON.parse(JSON.stringify(g.snapshot()));
  const h = __GameP.restore(snap, cards);
  assert.deepEqual(h.publicState("p1"), g.publicState("p1"));
  assert.deepEqual(h.deck, g.deck);
  assert.deepEqual([...h.pool.white].sort(), [...g.pool.white].sort());
  assert.throws(() => __GameP.restore({ ...snap, deck: ["inesistente"] }, cards), /mazzo è cambiato/);
});
