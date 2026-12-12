// Statistiche dei giocatori nella stanza online: le manda il telefono di chi entra, le vedono tutti sulla scheda del giocatore.
import { test, after } from "node:test";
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
vm.runInThisContext(code + "\nglobalThis.__createRoomHostStats = createRoomHost;");

// I timer delle stanze (attesa di chi si scollega, bot) si fermano a fine prove, altrimenti il processo resta aperto.
const hosts = [];
after(() => { for (const h of hosts) for (const r of h.rooms.values()) { clearTimeout(r.timer); clearTimeout(r.botTimer); clearTimeout(r.cleanup); for (const p of r.players) clearTimeout(p.graceTimer); } });

function phone(host, name) {
  const inbox = [];
  const conn = host.connection(name, (raw) => inbox.push(JSON.parse(raw)));
  return { conn, inbox, last: (type) => [...inbox].reverse().find((m) => !type || m.type === type) };
}
function room(code, stats) {
  const host = __createRoomHostStats({ cards, turnSeconds: 0 }); hosts.push(host);
  const phones = stats.map((_, i) => phone(host, `p${i}`));
  host.handle(phones[0].conn, { type: "create", name: "A", code, stats: stats[0] });
  for (let i = 1; i < phones.length; i++) host.handle(phones[i].conn, { type: "join", code, name: `P${i}`, stats: stats[i] });
  return { host, phones, st: (i = 0) => phones[i].last("state") };
}

test("le statistiche di chi entra arrivano a tutti, in sala d'attesa", () => {
  const r = room("STAA", [{ games: 12, wins: 5, rounds: 40, jolly: 3 }, { games: 1, wins: 0, rounds: 2, jolly: 0 }, undefined]);
  for (const i of [0, 1, 2]) {
    const ps = r.st(i).players;
    assert.deepEqual(ps[0].stats, { games: 12, wins: 5, rounds: 40, jolly: 3 });
    assert.deepEqual(ps[1].stats, { games: 1, wins: 0, rounds: 2, jolly: 0 });
    assert.equal(ps[2].stats, null, "chi non le manda (versione vecchia) non ha statistiche");
  }
});

test("valori strani diventano numeri interi ragionevoli", () => {
  const r = room("STBB", [{ games: -5, wins: 3.9, rounds: "x", jolly: 1e12 }, { games: 1, wins: 1, rounds: 1, jolly: 1 }, "boom"]);
  const ps = r.st().players;
  assert.deepEqual(ps[0].stats, { games: 0, wins: 3, rounds: 0, jolly: 99999 });
  assert.equal(ps[2].stats, null);
});

test("durante la partita i giocatori portano statistiche, avatar e se sono bot", () => {
  const r = room("STCC", [{ games: 7, wins: 2, rounds: 9, jolly: 1 }, { games: 3, wins: 1, rounds: 4, jolly: 0 }, { games: 0, wins: 0, rounds: 0, jolly: 0 }]);
  r.host.handle(r.phones[0].conn, { type: "addBot", name: "Botto" });
  r.host.handle(r.phones[0].conn, { type: "start", winScore: 3, custom: { white: [], black: [] } });
  const g = r.st(1).game;
  assert.ok(g, "partita avviata");
  const by = Object.fromEntries(g.players.map((p) => [p.name, p]));
  assert.deepEqual(by.A.stats, { games: 7, wins: 2, rounds: 9, jolly: 1 });
  assert.deepEqual(by.P1.stats, { games: 3, wins: 1, rounds: 4, jolly: 0 });
  assert.equal(by.Botto.stats, null, "i bot non hanno statistiche");
  assert.equal(by.Botto.isBot, true);
  assert.equal(by.A.isBot, false);
  assert.ok(g.players.every((p) => Number.isInteger(p.avatar)));
});

test("online: le carte personali portano l'umorismo scelto fino alla partita", () => {
  const r = room("STDD", [{ games: 1, wins: 0, rounds: 0, jolly: 0 }, undefined, undefined]);
  r.host.handle(r.phones[0].conn, { type: "addBot", name: "" });
  const custom = { white: [{ text: "Una cosa maliziosa.", cat: "Situazioni", hum: "sz" }, { text: "Una cosa neutra.", cat: "Situazioni", hum: "" }, { text: "Una cosa a caso.", cat: "Situazioni" }], black: [] };
  r.host.handle(r.phones[0].conn, { type: "start", winScore: 3, custom });
  const g = r.host.rooms.get("STDD").game;
  const by = (t) => [...g.whiteById.values()].find((c) => c.text === t);
  assert.equal(by("Una cosa maliziosa.").hum, "s", "etichetta pulita: solo lettere valide");
  assert.equal(by("Una cosa neutra.").hum, "", "nessun umorismo, di proposito");
  assert.equal(by("Una cosa a caso.").hum, undefined, "non scelto: lo si indovina");
  const bot = g.players.find((p) => p.isBot);
  assert.ok(bot.humor, "il bot ha l'umorismo del suo personaggio");
});

// --- L'ID pubblico (quello degli amici): lo manda chi entra, serve agli altri per aggiungerlo dalla sua scheda. ---
function roomUid(code, uids) {
  const host = __createRoomHostStats({ cards, turnSeconds: 0 }); hosts.push(host);
  const phones = uids.map((_, i) => phone(host, `u${i}`));
  host.handle(phones[0].conn, { type: "create", name: "A", code, uid: uids[0] });
  for (let i = 1; i < phones.length; i++) host.handle(phones[i].conn, { type: "join", code, name: `P${i}`, uid: uids[i] });
  return { host, phones, st: (i = 0) => phones[i].last("state") };
}

test("l'ID degli amici di chi entra arriva a tutti, in sala d'attesa e in partita", () => {
  const r = roomUid("UIAA", ["ABC22K", "xyz-345".replace("-", "").slice(0, 6), undefined]);
  for (const i of [0, 1, 2]) {
    const ps = r.st(i).players;
    assert.equal(ps[0].uid, "ABC22K");
    assert.equal(ps[1].uid, "XYZ345", "si accetta anche in minuscolo");
    assert.equal(ps[2].uid, null, "chi non lo manda (versione vecchia) non ce l'ha");
  }
  r.host.handle(r.phones[0].conn, { type: "addBot", name: "Botto" });
  r.host.handle(r.phones[0].conn, { type: "start", winScore: 3, custom: { white: [], black: [] } });
  const g = r.st(1).game;
  const by = Object.fromEntries(g.players.map((p) => [p.name, p]));
  assert.equal(by.A.uid, "ABC22K");
  assert.equal(by.P1.uid, "XYZ345");
  assert.equal(by.Botto.uid, null, "i bot non hanno un ID");
});

test("un ID con la forma sbagliata non entra nello stato della stanza", () => {
  const bad = ["ABC1OK", "AB", "ABC22KK", "ABC·22K", "<img onerror=x>", 123456, {}, ["ABC22K"]];
  const r = roomUid("UIBB", ["ABC22K", ...bad.slice(0, 4)]);
  const ps = r.st().players;
  assert.equal(ps[0].uid, "ABC22K");
  for (const p of ps.slice(1)) assert.equal(p.uid, null, p.name);
  for (const v of bad.slice(4)) {
    const host = __createRoomHostStats({ cards, turnSeconds: 0 }); hosts.push(host);
    const a = phone(host, "a"), b = phone(host, "b");
    host.handle(a.conn, { type: "create", name: "A", code: "UICX" });
    const code = a.last("joined").code;
    host.handle(b.conn, { type: "join", code, name: "B", uid: v });
    assert.equal(a.last("state").players[1].uid, null, String(v));
  }
});

test("l'ID dei giocatori resta nella fotografia della stanza e al ripristino", () => {
  const r = roomUid("UIDD", ["ABC22K", "XYZ345", "MNP789"]);
  const snap = JSON.parse(JSON.stringify(r.host.snapshot("UIDD")));
  assert.deepEqual(snap.players.map((p) => p.uid), ["ABC22K", "XYZ345", "MNP789"]);
  const other = __createRoomHostStats({ cards, turnSeconds: 0 }); hosts.push(other);
  other.restore(snap, () => null);
  assert.deepEqual(other.rooms.get("UIDD").players.map((p) => p.uid), ["ABC22K", "XYZ345", "MNP789"]);
});

test("nomi in stanza: al massimo 12 caratteri (persone e bot), con spazi ripuliti", () => {
  const host = __createRoomHostStats({ cards, turnSeconds: 0 }); hosts.push(host);
  const a = phone(host, "a"), b = phone(host, "b");
  host.handle(a.conn, { type: "create", name: "  Massimiliano   Rossi  ", code: "NAME" });
  host.handle(b.conn, { type: "join", code: "NAME", name: "WWWWWWWWWWWWWWWWWWWW" });
  const names = a.last("state").players.map((p) => p.name);
  assert.deepEqual(names, ["Massimiliano", "WWWWWWWWWWWW"]);
  host.handle(a.conn, { type: "addBot", name: "Un nome da bot molto lungo", avatar: 0 });
  const bots = a.last("state").players.filter((p) => p.isBot).map((p) => p.name);
  assert.ok(bots.every((n) => Array.from(n).length <= 12), "il nome del bot: " + bots.join(","));
});

test("la scheda estesa (online, Lampo, serie, obiettivi, titolo/cornice/sfondo) viaggia solo se c'è e solo con id sensati", () => {
  const r = room("STDD", [
    { games: 10, wins: 5, rounds: 20, jolly: 1, og: 6, ow: 3, fw: 2, bs: 4, ng: 7, look: { ti: "veterano", fr: "oro", bg: "" } },
    { games: 1, wins: 0, rounds: 2, jolly: 0, og: -1, look: { ti: "<script>", fr: "x".repeat(30), bg: 4 } },
    { games: 2, wins: 1, rounds: 3, jolly: 0 },
  ]);
  const ps = r.st(2).players;
  assert.deepEqual(ps[0].stats, { games: 10, wins: 5, rounds: 20, jolly: 1, og: 6, ow: 3, fw: 2, bs: 4, ng: 7, look: { ti: "veterano", fr: "oro", bg: "" } });
  assert.deepEqual(ps[1].stats, { games: 1, wins: 0, rounds: 2, jolly: 0 }, "valori e id non validi non passano");
  assert.deepEqual(ps[2].stats, { games: 2, wins: 1, rounds: 3, jolly: 0 }, "chi non le manda non ne ha di inventate");
});
