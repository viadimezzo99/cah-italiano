// Avatar dei giocatori nella stanza online: ognuno ha il suo, diverso dagli altri finché ce ne sono, e lo vedono tutti.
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
vm.runInThisContext(code + "\nglobalThis.__createRoomHostAvatars = createRoomHost;");

function phone(host, name) {
  const inbox = [];
  const conn = host.connection(name, (raw) => inbox.push(JSON.parse(raw)));
  return { conn, inbox, last: (type) => [...inbox].reverse().find((m) => !type || m.type === type) };
}
function room(code, avatars) {
  const host = __createRoomHostAvatars({ cards, turnSeconds: 0 });
  const phones = avatars.map((_, i) => phone(host, `p${i}`));
  host.handle(phones[0].conn, { type: "create", name: "A", code, avatar: avatars[0] });
  for (let i = 1; i < phones.length; i++) host.handle(phones[i].conn, { type: "join", code, name: `P${i}`, avatar: avatars[i] });
  return { host, phones, st: () => phones[0].last("state") };
}

test("ognuno ha l'avatar del proprio profilo, se è libero", () => {
  const r = room("AVAA", [5, 2, 7]);
  assert.deepEqual(r.st().players.map((p) => p.avatar), [5, 2, 7]);
});

test("due telefoni con lo stesso avatar: al secondo ne tocca uno libero", () => {
  const r = room("AVBB", [3, 3, 3]);
  const av = r.st().players.map((p) => p.avatar);
  assert.equal(av[0], 3);
  assert.equal(new Set(av).size, 3, `avatar tutti diversi: ${av}`);
});

test("valori strani diventano un avatar libero valido", () => {
  const r = room("AVCC", [99, -4, "x"]);
  const av = r.st().players.map((p) => p.avatar);
  assert.ok(av.every((a) => Number.isInteger(a) && a >= 0 && a < 8), `${av}`);
  assert.equal(new Set(av).size, 3);
});

test("i bot prendono avatar liberi, diversi dai giocatori", () => {
  const r = room("AVDD", [0, 1, 2]);
  for (let i = 0; i < 3; i++) r.host.handle(r.phones[0].conn, { type: "addBot", name: `Bot${i}` });
  const av = r.st().players.map((p) => p.avatar);
  assert.equal(av.length, 6);
  assert.equal(new Set(av).size, 6, `tutti diversi: ${av}`);
});

test("con più giocatori che avatar (10 su 8) non si rompe niente", () => {
  const r = room("AVEE", [0, 1, 2, 3, 4, 5, 6, 7]);
  for (let i = 0; i < 2; i++) r.host.handle(r.phones[0].conn, { type: "addBot", name: `B${i}` });
  const av = r.st().players.map((p) => p.avatar);
  assert.equal(av.length, 10);
  assert.ok(av.every((a) => a >= 0 && a < 8));
  assert.equal(new Set(av.slice(0, 8)).size, 8);
});

test("in partita i giocatori portano l'avatar (per le schede in alto)", () => {
  const r = room("AVFF", [4, 1, 6]);
  r.host.handle(r.phones[0].conn, { type: "start", winScore: 3, custom: { white: [], black: [] } });
  const g = r.phones[1].last("state").game;
  assert.deepEqual(g.players.map((p) => p.avatar), [4, 1, 6]);
});
