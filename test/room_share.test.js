// Condivisione dei mazzi in stanza: l'ospite sceglie (spento di default) di far salvare agli altri i suoi mazzi personali.
// In stanza viaggiano solo nome, codice e numero di carte; il codice si usa come "Ricevi mazzo".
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
vm.runInThisContext(code + "\nglobalThis.__roomHostSh = createRoomHost;");

const hosts = [];
after(() => { for (const h of hosts) for (const r of h.rooms.values()) { clearTimeout(r.timer); clearTimeout(r.botTimer); clearTimeout(r.cleanup); for (const p of r.players) clearTimeout(p.graceTimer); } });
function phone(host, id) {
  const inbox = [];
  const conn = host.connection(id, (raw) => inbox.push(JSON.parse(raw)));
  return { conn, inbox, last: (type) => [...inbox].reverse().find((m) => !type || m.type === type) };
}
function room(code = "SHRA") {
  const host = __roomHostSh({ cards, turnSeconds: 0 }); hosts.push(host);
  const a = phone(host, "net-a"), b = phone(host, "net-b");
  host.handle(a.conn, { type: "create", name: "Alice", code });
  host.handle(b.conn, { type: "join", code, name: "Bruno" });
  return { host, a, b, code };
}
const deck = (name, code, w = 10, b = 3) => ({ name, code, w, b });

test("per default l'ospite non condivide nulla", () => {
  const { a, b } = room();
  assert.equal(a.last("state").share, null);
  assert.equal(b.last("state").share, null);
});

test("l'ospite condivide: tutti vedono nome, codice e numero di carte; poi smette", () => {
  const { host, a, b, code } = room("SHRB");
  host.handle(a.conn, { type: "setShare", on: true, decks: [deck("Politica", "K7M2QX", 40, 8), deck("Calcio", "abcd23", 12, 2)] });
  for (const p of [a, b]) {
    assert.deepEqual(p.last("state").share, { decks: [{ name: "Politica", code: "K7M2QX", w: 40, b: 8 }, { name: "Calcio", code: "ABCD23", w: 12, b: 2 }] });
  }
  // Acceso ma senza mazzi personali da dare: la lista è vuota, ma "acceso".
  host.handle(a.conn, { type: "setShare", on: true, decks: [] });
  assert.deepEqual(b.last("state").share, { decks: [] });
  host.handle(a.conn, { type: "setShare", on: false });
  assert.equal(a.last("state").share, null);
  assert.equal(b.last("state").share, null);
  assert.ok(host.rooms.has(code));
});

test("solo l'ospite può condividere, e non a partita in corso", () => {
  const { host, a, b } = room("SHRC");
  host.handle(b.conn, { type: "setShare", on: true, decks: [deck("Mio", "K7M2QX")] });
  assert.match(b.last("error").message, /Solo chi ha creato la stanza/);
  assert.equal(a.last("state").share, null);
  host.handle(a.conn, { type: "addBot" });
  host.handle(a.conn, { type: "start", winScore: 3, custom: { white: [], black: [] } });
  assert.ok(a.last("state").game, "partita avviata");
  host.handle(a.conn, { type: "setShare", on: true, decks: [deck("Tardi", "K7M2QX")] });
  assert.equal(a.last("state").share, null, "a partita iniziata non cambia");
});

test("la lista si ripulisce: codici sbagliati e doppi, nomi vuoti o lunghi, al massimo 8 mazzi, numeri nei limiti", () => {
  const { host, a } = room("SHRD");
  const many = Array.from({ length: 12 }, (_, i) => deck(`Mazzo ${i}`, `K7M2Q${"ABCDEFGHJKMN"[i]}`));
  host.handle(a.conn, { type: "setShare", on: true, decks: [
    deck("Buono", "k7m2qx", 5, 1), deck("Doppio", "K7M2QX"), deck("Corto", "ABC"), deck("Con zero", "K7M2O0"), deck("Con I", "K7M2QI"),
    { name: "   ", code: "ABCDEF" }, { name: "x".repeat(80), code: "BCDEFG", w: -4, b: 1e12 }, null, "boh", { code: 5 }, ...many] });
  const share = a.last("state").share.decks;
  assert.equal(share.length, 8);
  assert.deepEqual(share[0], { name: "Buono", code: "K7M2QX", w: 5, b: 1 });
  assert.deepEqual(share[1], { name: "x".repeat(30), code: "BCDEFG", w: 0, b: 9999 });
  assert.ok(share.every((d) => /^[A-Z2-9]{6}$/.test(d.code) && !/[ILO01]/.test(d.code)));
  assert.equal(new Set(share.map((d) => d.code)).size, share.length);
  host.handle(a.conn, { type: "setShare", on: true, decks: "non è una lista" });
  assert.deepEqual(a.last("state").share, { decks: [] });
});

test("la condivisione resta nella fotografia della stanza e al ripristino", () => {
  const { host, a, code } = room("SHRE");
  host.handle(a.conn, { type: "setShare", on: true, decks: [deck("Politica", "K7M2QX", 40, 8)] });
  const snap = JSON.parse(JSON.stringify(host.snapshot(code)));
  assert.deepEqual(snap.shareInfo, { decks: [{ name: "Politica", code: "K7M2QX", w: 40, b: 8 }] });
  const host2 = __roomHostSh({ cards, turnSeconds: 0 }); hosts.push(host2);
  host2.restore(snap, () => null);
  const a2 = phone(host2, "net-a");
  host2.handle(a2.conn, { type: "resume", code, token: snap.players[0].token });
  assert.deepEqual(a2.last("state").share, { decks: [{ name: "Politica", code: "K7M2QX", w: 40, b: 8 }] });
  // Una fotografia vecchia, senza condivisione, riparte spenta.
  const old = JSON.parse(JSON.stringify(snap)); delete old.shareInfo;
  const host3 = __roomHostSh({ cards, turnSeconds: 0 }); hosts.push(host3);
  host3.restore(old, () => null);
  const a3 = phone(host3, "net-a");
  host3.handle(a3.conn, { type: "resume", code, token: snap.players[0].token });
  assert.equal(a3.last("state").share, null);
});
