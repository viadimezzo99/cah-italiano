// Round speciali online: l'ospite sceglie quanto spesso e quali, nella lobby; la partita parte con quella scelta.
import { test } from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import vm from "node:vm";

if (!globalThis.crypto) globalThis.crypto = webcrypto;
const root = new URL("../", import.meta.url);
const code = ["src/agreement.js", "src/humor.js", "src/game.js", "tools/room.js"]
  .map((f) => readFileSync(new URL(f, root), "utf8").replace(/^export /gm, "").replace(/^import .*$/gm, ""))
  .join("\n");
const cards = JSON.parse(readFileSync(new URL("data/cards.json", root), "utf8"));
vm.runInThisContext(code + "\nglobalThis.__createRoomHostTwists = createRoomHost;");

function phone(host, name) {
  const inbox = [];
  const conn = host.connection(name, (raw) => inbox.push(JSON.parse(raw)));
  return { conn, inbox, last: (type) => [...inbox].reverse().find((m) => !type || m.type === type) };
}
function lobby(codeName) {
  const host = __createRoomHostTwists({ cards, turnSeconds: 0 });
  const a = phone(host, "a"), b = phone(host, "b"), c = phone(host, "c");
  host.handle(a.conn, { type: "create", name: "A", code: codeName });
  host.handle(b.conn, { type: "join", code: codeName, name: "B" });
  host.handle(c.conn, { type: "join", code: codeName, name: "C" });
  return { host, a, b, room: host.rooms.get(codeName) };
}
const ALL = ["double", "worst", "steal", "blind"];

test("online: di default round speciali ogni tanto e tutte le varianti accese", () => {
  const { b } = lobby("TWAA");
  assert.equal(b.last("state").twists, 1);
  assert.deepEqual(b.last("state").twistKinds, ALL);
});

test("online: l'ospite sceglie quanto spesso e quali; tutti lo vedono; un valore strano torna al predefinito", () => {
  const { host, a, b } = lobby("TWBB");
  host.handle(a.conn, { type: "setTwists", twists: 2 });
  assert.equal(b.last("state").twists, 2);
  host.handle(a.conn, { type: "setTwists", twists: 9 });
  assert.equal(b.last("state").twists, 1);
  host.handle(a.conn, { type: "setTwistKinds", kinds: ["blind", "double", "pippo"] });
  assert.deepEqual(b.last("state").twistKinds, ["double", "blind"], "ordine fisso, nomi sconosciuti scartati");
  host.handle(a.conn, { type: "setTwistKinds", kinds: [] });
  assert.match(a.last("error")?.message ?? "", /almeno un round speciale/);
  assert.deepEqual(b.last("state").twistKinds, ["double", "blind"], "con l'elenco vuoto resta la scelta di prima");
});

test("online: solo l'ospite sceglie le varianti, e non a partita iniziata", () => {
  const { host, a, b, room } = lobby("TWCC");
  host.handle(b.conn, { type: "setTwistKinds", kinds: ["double"] });
  assert.match(b.last("error")?.message ?? "", /Solo chi ha creato/);
  assert.equal(room.twistKinds, undefined);
  host.handle(a.conn, { type: "setTwists", twists: 2 });
  host.handle(a.conn, { type: "setTwistKinds", kinds: ["steal", "blind"] });
  host.handle(a.conn, { type: "start", winScore: 3, custom: { white: [], black: [] } });
  assert.equal(room.game.opts.twists, 2, "la partita parte con la frequenza scelta");
  assert.deepEqual(room.game.opts.twistKinds, ["steal", "blind"], "e con le varianti scelte");
  host.handle(a.conn, { type: "setTwistKinds", kinds: ["double"] });
  assert.match(a.last("error")?.message ?? "", /già in corso/);
});
