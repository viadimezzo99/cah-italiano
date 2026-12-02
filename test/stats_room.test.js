// Statistiche dei giocatori nella stanza online: le manda il telefono di chi entra, le vedono tutti sulla scheda del giocatore.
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
vm.runInThisContext(code + "\nglobalThis.__createRoomHostStats = createRoomHost;");

function phone(host, name) {
  const inbox = [];
  const conn = host.connection(name, (raw) => inbox.push(JSON.parse(raw)));
  return { conn, inbox, last: (type) => [...inbox].reverse().find((m) => !type || m.type === type) };
}
function room(code, stats) {
  const host = __createRoomHostStats({ cards, turnSeconds: 0 });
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
