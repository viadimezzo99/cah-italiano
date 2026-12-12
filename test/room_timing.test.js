// Tempi di turno online: il conto alla rovescia parte all'inizio della fase e non riparte con le azioni.
import { test, mock } from "node:test";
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
vm.runInThisContext(code + "\nglobalThis.__createRoomHost = createRoomHost;");

function phone(host, name) {
  const inbox = [];
  const conn = host.connection(name, (raw) => inbox.push(JSON.parse(raw)));
  return { conn, inbox, last: (type) => [...inbox].reverse().find((m) => !type || m.type === type) };
}

// Stanza con tre telefoni, partita avviata con turno da 60 secondi.
function startRoom() {
  const host = __createRoomHost({ cards, turnSeconds: 60 });
  const a = phone(host, "a"), b = phone(host, "b"), c = phone(host, "c");
  host.handle(a.conn, { type: "create", name: "Alice", code: "TIME" });
  host.handle(b.conn, { type: "join", code: "TIME", name: "Bruno" });
  host.handle(c.conn, { type: "join", code: "TIME", name: "Carla" });
  host.handle(a.conn, { type: "start", winScore: 5 });
  const room = host.rooms.get("TIME");
  const seats = [a, b, c].map((ph) => ({ ph, id: ph.last("joined").playerId, token: ph.last("joined").token }));
  const judgeId = room.game.judge.id;
  const players = seats.filter((s) => s.id !== judgeId);
  return { host, room, seats, players };
}

function playOne(host, room, seat) {
  const p = room.game.players.find((x) => x.id === seat.id);
  host.handle(seat.ph.conn, { type: "play", cards: p.hand.slice(0, room.game.currentBlack.blanks) });
  assert.equal(seat.ph.last("error"), undefined, "la giocata deve riuscire");
}

test("il turno scade dopo il tempo previsto, anche se qualcuno ha già giocato", (t) => {
  mock.timers.enable({ apis: ["setTimeout"] });
  t.after(() => mock.timers.reset());
  const { host, room, players } = startRoom();
  mock.timers.tick(30_000);
  playOne(host, room, players[0]);                  // il primo risponde a metà turno
  mock.timers.tick(29_000);                         // t = 59 s: il secondo non ha ancora risposto
  assert.equal(room.game.phase, "playing", "prima dei 60 secondi il turno non scade");
  mock.timers.tick(2_000);                          // t = 61 s: scade, la risposta mancante è automatica
  assert.equal(room.game.phase, "judging", "allo scadere il turno passa al Re");
});

// Nessun limite per rispondere (answerSeconds: 0, come nell'app): nessuno gioca al posto di chi è lento; resta solo la pausa tra i round.
test("senza limite per rispondere: né risposte automatiche né scelta automatica, anche dopo ore", (t) => {
  mock.timers.enable({ apis: ["setTimeout"] });
  t.after(() => mock.timers.reset());
  const host = __createRoomHost({ cards, turnSeconds: 60, answerSeconds: 0 });
  const a = phone(host, "a"), b = phone(host, "b"), c = phone(host, "c");
  host.handle(a.conn, { type: "create", name: "Alice", code: "FREE" });
  host.handle(b.conn, { type: "join", code: "FREE", name: "Bruno" });
  host.handle(c.conn, { type: "join", code: "FREE", name: "Carla" });
  host.handle(a.conn, { type: "start", winScore: 5 });
  const room = host.rooms.get("FREE");
  assert.equal(a.last("state").turnSeconds, 0, "i telefoni sanno che non c'è un limite");
  const seats = [a, b, c].map((ph) => ({ ph, id: ph.last("joined").playerId }));
  const g = room.game;
  const players = seats.filter((x) => x.id !== g.judge.id);
  mock.timers.tick(3 * 60 * 60 * 1000);                       // tre ore senza che nessuno risponda
  assert.equal(g.phase, "playing", "nessuna risposta automatica");
  assert.equal(g.submissions.size, 0);
  playOne(host, room, players[0]);
  mock.timers.tick(3 * 60 * 60 * 1000);
  assert.equal(g.phase, "playing", "se manca ancora uno, si aspetta");
  assert.equal(g.submissions.size, 1);
  playOne(host, room, players[1]);
  assert.equal(g.phase, "judging", "risposto l'ultimo, tocca al Re");
  mock.timers.tick(3 * 60 * 60 * 1000);
  assert.equal(g.phase, "judging", "il Re non viene scelto a caso: ha tutto il tempo");
  assert.equal(g.selected ?? null, null);
});

test("senza limite per rispondere la pausa tra i round resta (4 secondi)", (t) => {
  mock.timers.enable({ apis: ["setTimeout"] });
  t.after(() => mock.timers.reset());
  const host = __createRoomHost({ cards, turnSeconds: 60, answerSeconds: 0 });
  const a = phone(host, "a"), b = phone(host, "b"), c = phone(host, "c");
  host.handle(a.conn, { type: "create", name: "Alice", code: "PAUS" });
  host.handle(b.conn, { type: "join", code: "PAUS", name: "Bruno" });
  host.handle(c.conn, { type: "join", code: "PAUS", name: "Carla" });
  host.handle(a.conn, { type: "start", winScore: 5 });
  const room = host.rooms.get("PAUS");
  const g = room.game;
  const seats = [a, b, c].map((ph) => ({ ph, id: ph.last("joined").playerId }));
  for (const seat of seats.filter((x) => x.id !== g.judge.id)) playOne(host, room, seat);
  assert.equal(g.phase, "judging");
  const judge = seats.find((x) => x.id === g.judge.id);
  host.handle(judge.ph.conn, { type: "pick", index: 0 });
  assert.equal(g.phase, "roundEnd");
  const round = g.round;
  mock.timers.tick(3_900);
  assert.equal(g.phase, "roundEnd", "la pausa non è ancora finita");
  mock.timers.tick(200);
  assert.ok(g.phase !== "roundEnd" || g.round !== round, "dopo la pausa parte il round successivo");
});

test("l'app online ha tolto il limite per rispondere", () => {
  const src = (f) => readFileSync(new URL(f, root), "utf8");
  assert.match(src("tools/app.js"), /createRoomHost\(\{ cards: withOverrides\(CARDS\), turnSeconds: 60, answerSeconds: 0,/, "l'ospite crea la stanza senza limite per rispondere");
});

test("riconnettersi non fa ripartire il conto alla rovescia", (t) => {
  mock.timers.enable({ apis: ["setTimeout"] });
  t.after(() => mock.timers.reset());
  const { host, room, players } = startRoom();
  mock.timers.tick(40_000);
  host.leave(players[0].ph.conn);
  const again = players[0].ph.conn;
  host.handle(again, { type: "resume", code: "TIME", token: players[0].token });
  mock.timers.tick(21_000);                         // t = 61 s dall'inizio del turno
  assert.equal(room.game.phase, "judging", "il riaggancio non allunga il turno");
});

// Il Re bot si prende il suo tempo: un solo passo (sfogliare, confrontare, scegliere) ogni BOT_JUDGE_VIEW_MS.
test("il Re bot online aspetta il suo tempo a ogni passo", (t) => {
  mock.timers.enable({ apis: ["setTimeout"] });
  t.after(() => mock.timers.reset());
  let found = null;
  for (let i = 0; i < 40 && !found; i++) {
    const host = __createRoomHost({ cards, turnSeconds: 0 });
    const a = phone(host, "a");
    const letters = "ABCDEFGHJKMNPQRSTUVWXYZ";
    const code = `BJ${letters[i % letters.length]}${letters[Math.floor(i / letters.length)]}`;   // solo caratteri validi per un codice stanza
    host.handle(a.conn, { type: "create", name: "Alice", code });
    host.handle(a.conn, { type: "addBot", name: "Tana" });
    host.handle(a.conn, { type: "addBot", name: "Tega" });
    host.handle(a.conn, { type: "start", winScore: 5 });
    const room = host.rooms.get(code);
    if (room.game.judge.isBot) found = { host, room, a };
  }
  assert.ok(found, "prima o poi il Re è un bot");
  const { host, room, a } = found;
  const aId = a.last("joined").playerId;
  mock.timers.tick(BOT_PLAY_MAX_MS);                // i bot rispondono (ognuno entro il suo tempo)
  const me = room.game.players.find((p) => p.id === aId);
  host.handle(a.conn, { type: "play", cards: me.hand.slice(0, room.game.currentBlack.blanks) });
  const g = room.game;
  assert.equal(g.phase, "judging", "risposte di tutti: tocca al Re bot");
  const n = g.revealOrder.length;
  assert.equal(g.peek, 0);
  // Ogni passo avviene solo dopo il tempo pieno.
  const STEP = BOT_JUDGE_VIEW_MS;
  for (let step = 1; step < n; step++) {
    mock.timers.tick(STEP - 1);
    assert.equal(g.peek, step - 1, "prima del tempo pieno la carta resta quella");
    mock.timers.tick(1);
    assert.equal(g.peek, step, "dopo il tempo pieno passa alla successiva");
  }
  mock.timers.tick(STEP - 1);
  assert.equal(g.compare, false, "dopo l'ultima carta aspetta ancora");
  mock.timers.tick(1);
  assert.equal(g.compare, true);
  mock.timers.tick(STEP - 1);
  assert.equal(g.selected, null, "anche prima di scegliere");
  mock.timers.tick(1);
  assert.notEqual(g.selected, null);
  mock.timers.tick(STEP - 1);
  assert.equal(g.phase, "judging", "e prima di assegnare il punto");
  mock.timers.tick(1);
  assert.equal(g.phase, "roundEnd");
});

test("tempi dei bot: BOT_JUDGE_VIEW_MS è di almeno 5 secondi e lo usano locale e online", () => {
  const src = (f) => readFileSync(new URL(f, root), "utf8");
  assert.ok(BOT_JUDGE_VIEW_MS >= 5000, "il Re bot legge con calma");
  assert.match(src("tools/app.js"), /practice \? PRACTICE_JUDGE_MS : BOT_JUDGE_VIEW_MS\);/, "il Re bot locale usa la costante (il tutorial resta svelto)");
  assert.match(src("tools/room.js"), /\}, BOT_JUDGE_VIEW_MS\);/, "il Re bot online usa la costante");
});

test("tempi dei bot: rispondere richiede da 3,5 a 7 secondi, a caso per ogni bot", () => {
  assert.ok(BOT_PLAY_MIN_MS >= 3500 && BOT_PLAY_MAX_MS >= 7000);
  assert.equal(botPlayDelay(() => 0), BOT_PLAY_MIN_MS);
  assert.equal(botPlayDelay(() => 0.999999), BOT_PLAY_MAX_MS);
  const src = (f) => readFileSync(new URL(f, root), "utf8");
  assert.match(src("tools/app.js"), /practice \? 1200 \+ Math\.random\(\) \* 1300 : botPlayDelay\(\)/, "in locale ogni bot ha il suo tempo");
  assert.match(src("tools/room.js"), /\}, botPlayDelay\(\)\)\);/, "online ogni bot ha il suo tempo");
});

// Online i bot rispondono uno alla volta, ognuno col suo tempo: non prima del minimo, non dopo il massimo, e le azioni degli altri non li fanno ripartire.
test("i bot online non rispondono prima del minimo e non tutti insieme", (t) => {
  mock.timers.enable({ apis: ["setTimeout"] });
  t.after(() => mock.timers.reset());
  let found = null;
  for (let i = 0; i < 60 && !found; i++) {
    const host = __createRoomHost({ cards, turnSeconds: 0 });
    const a = phone(host, "a");
    const letters = "ABCDEFGHJKMNPQRSTUVWXYZ";
    const code = `BP${letters[i % letters.length]}${letters[Math.floor(i / letters.length)]}`;
    host.handle(a.conn, { type: "create", name: "Alice", code });
    for (const n of ["Tana", "Tega", "Tuga"]) host.handle(a.conn, { type: "addBot", name: n });
    host.handle(a.conn, { type: "start", winScore: 5 });
    const room = host.rooms.get(code);
    if (!room.game.judge.isBot) found = { host, room, a };   // il Re è Alice: tre bot devono rispondere
  }
  assert.ok(found, "prima o poi il Re è una persona");
  const { room } = found;
  const g = room.game;
  assert.equal(g.submissions.size, 0);
  mock.timers.tick(BOT_PLAY_MIN_MS - 1);
  assert.equal(g.submissions.size, 0, "prima del minimo nessun bot ha risposto");
  mock.timers.tick(BOT_PLAY_MAX_MS - BOT_PLAY_MIN_MS + 1);
  assert.equal(g.phase, "judging", "entro il massimo hanno risposto tutti");
});
