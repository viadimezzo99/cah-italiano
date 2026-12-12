// Stanze pubbliche e private: password (solo l'impronta viaggia), ingresso solo prima della partita, espulsione, riga dell'elenco.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash, webcrypto } from "node:crypto";
import vm from "node:vm";

if (!globalThis.crypto) globalThis.crypto = webcrypto;
const root = new URL("../", import.meta.url);
const code = ["src/agreement.js", "src/humor.js", "src/game.js", "tools/room.js"]
  .map((f) => readFileSync(new URL(f, root), "utf8").replace(/^export /gm, "").replace(/^import .*$/gm, ""))
  .join("\n");
const cards = JSON.parse(readFileSync(new URL("data/cards.json", root), "utf8"));
vm.runInThisContext(code + "\nglobalThis.__roomHostV = createRoomHost;\nglobalThis.__sha = sha256Hex;\nglobalThis.__pw = roomPwHash;");

// Le partite avviate lasciano timer dei bot in giro: a fine prove si fermano, altrimenti il processo non si chiude.
const hosts = [];
after(() => { for (const h of hosts) for (const r of h.rooms.values()) { clearTimeout(r.timer); clearTimeout(r.botTimer); clearTimeout(r.cleanup); for (const p of r.players) clearTimeout(p.graceTimer); } });
function phone(host, id) {
  const inbox = [];
  const conn = host.connection(id, (raw) => inbox.push(JSON.parse(raw)));
  return { conn, inbox, last: (type) => [...inbox].reverse().find((m) => !type || m.type === type) };
}
const pwOf = (c, p) => __pw(c, p);
function lobby(extra = {}, code = "VISA") {
  const host = __roomHostV({ cards, turnSeconds: 0 }); hosts.push(host);
  const a = phone(host, "net-a");
  host.handle(a.conn, { type: "create", name: "Alice", code, ...extra });
  return { host, a, code };
}

test("SHA-256 sincrono uguale a quello di Node, e l'impronta cambia con il codice della stanza", () => {
  for (const t of ["", "abc", "àè😀 password", "x".repeat(55), "x".repeat(56), "x".repeat(64), "x".repeat(300)]) {
    assert.equal(__sha(t), createHash("sha256").update(t).digest("hex"));
  }
  assert.notEqual(pwOf("ABCD", "segreta"), pwOf("ABCE", "segreta"));
  assert.equal(pwOf("abcd", "segreta"), pwOf("ABCD", "segreta"), "il codice si legge senza badare alle maiuscole");
});

test("per default la stanza è pubblica: entra chiunque e la riga dell'elenco non chiede password", () => {
  const { host, a, code } = lobby();
  assert.equal(a.last("state").visibility, "public");
  assert.deepEqual(host.info(code), { title: "Stanza di Alice", host: "Alice", avatar: host.info(code).avatar, players: 1, max: 10, started: false, locked: false, time: 0, fast: false, win: 5 });
  const b = phone(host, "net-b");
  host.handle(b.conn, { type: "join", code, name: "Bruno" });
  assert.equal(b.last("joined").type, "joined");
  assert.equal(host.info(code).players, 2);
});

test("privata: senza password la stanza non nasce; con la password entra solo chi la conosce", () => {
  const host = __roomHostV({ cards, turnSeconds: 0 }); hosts.push(host);
  const a = phone(host, "net-a");
  host.handle(a.conn, { type: "create", name: "Alice", code: "VISB", visibility: "private" });
  assert.match(a.last("error").message, /password/i);
  assert.equal(host.rooms.has("VISB"), false, "niente stanza a metà");

  const pw = pwOf("VISB", "gatto");
  host.handle(a.conn, { type: "create", name: "Alice", code: "VISB", visibility: "private", pw });
  assert.equal(host.info("VISB").locked, true);
  const b = phone(host, "net-b");
  host.handle(b.conn, { type: "join", code: "VISB", name: "Bruno" });
  assert.equal(b.last("error").message, "Password sbagliata");
  host.handle(b.conn, { type: "join", code: "VISB", name: "Bruno", pw: pwOf("VISB", "cane") });
  assert.equal(b.last("error").message, "Password sbagliata");
  assert.equal(host.rooms.get("VISB").players.length, 1);
  host.handle(b.conn, { type: "join", code: "VISB", name: "Bruno", pw });
  assert.equal(b.last("joined").type, "joined");
  assert.equal(host.rooms.get("VISB").players.length, 2);
});

test("la password non esce mai dalla stanza: né nello stato né nella riga dell'elenco", () => {
  const { host, a, code } = lobby({ visibility: "private", pw: pwOf("VISC", "gatto") }, "VISC");
  const everything = JSON.stringify([a.inbox, host.info(code)]);
  assert.ok(!everything.includes(pwOf("VISC", "gatto")));
  assert.ok(!everything.includes("gatto"));
});

test("l'ospite cambia visibilità e password: vale per chi entra dopo; solo l'ospite può farlo", () => {
  const { host, a, code } = lobby({}, "VISD");
  const b = phone(host, "net-b");
  host.handle(b.conn, { type: "join", code, name: "Bruno" });
  host.handle(b.conn, { type: "setVisibility", visibility: "private", pw: pwOf(code, "x1x1") });
  assert.match(b.last("error").message, /Solo chi ha creato/);
  assert.equal(host.info(code).locked, false);

  host.handle(a.conn, { type: "setVisibility", visibility: "private" });          // senza password
  assert.match(a.last("error").message, /password/i);
  assert.equal(host.info(code).locked, false);

  host.handle(a.conn, { type: "setVisibility", visibility: "private", pw: pwOf(code, "uno") });
  assert.equal(b.last("state").visibility, "private", "lo vedono tutti");
  const c = phone(host, "net-c");
  host.handle(c.conn, { type: "join", code, name: "Carla", pw: pwOf(code, "due") });
  assert.equal(c.last("error").message, "Password sbagliata");

  host.handle(a.conn, { type: "setVisibility", pw: pwOf(code, "due") });          // solo la password
  host.handle(c.conn, { type: "join", code, name: "Carla", pw: pwOf(code, "due") });
  assert.equal(c.last("joined").type, "joined");

  host.handle(a.conn, { type: "setVisibility", visibility: "public" });
  assert.equal(host.info(code).locked, false);
  const d = phone(host, "net-d");
  host.handle(d.conn, { type: "join", code, name: "Dino" });
  assert.equal(d.last("joined").type, "joined", "tornata pubblica: la vecchia password non serve più");
});

test("il nome della stanza: ripulito, corto, e se vuoto torna 'Stanza di <ospite>'", () => {
  const { host, a, code } = lobby({ title: "  La   banda   del   buco  " }, "VISE");
  assert.equal(host.info(code).title, "La banda del buco");
  host.handle(a.conn, { type: "setVisibility", title: "x".repeat(80) });
  assert.equal(host.info(code).title.length, 24);
  host.handle(a.conn, { type: "setVisibility", title: "   " });
  assert.equal(host.info(code).title, "Stanza di Alice");
});

test("a partita iniziata non si entra, e la riga dell'elenco lo dice; interrotta, si può rientrare", () => {
  const { host, a, code } = lobby({}, "VISF");
  const b = phone(host, "net-b"), c = phone(host, "net-c");
  host.handle(b.conn, { type: "join", code, name: "Bruno" });
  host.handle(c.conn, { type: "join", code, name: "Carla" });
  host.handle(a.conn, { type: "start", winScore: 3 });
  assert.equal(host.info(code).started, true);
  const d = phone(host, "net-d");
  host.handle(d.conn, { type: "join", code, name: "Dino" });
  assert.match(d.last("error").message, /già iniziata/);
  host.handle(a.conn, { type: "stop" });
  assert.equal(host.info(code).started, false);
  host.handle(d.conn, { type: "join", code, name: "Dino" });
  assert.equal(d.last("joined").type, "joined");
});

test("espulsione: solo l'ospite, solo in sala d'attesa; chi è espulso lo sa, perde il posto e non rientra", () => {
  const { host, a, code } = lobby({}, "VISG");
  const b = phone(host, "net-b"), c = phone(host, "net-c");
  host.handle(b.conn, { type: "join", code, name: "Bruno" });
  host.handle(c.conn, { type: "join", code, name: "Carla" });
  const idB = b.last("joined").playerId, idC = c.last("joined").playerId, idA = a.last("joined").playerId;

  host.handle(b.conn, { type: "kick", id: idC });
  assert.match(b.last("error").message, /Solo chi ha creato/);
  host.handle(a.conn, { type: "kick", id: idA });
  assert.match(a.last("error").message, /te stesso/);
  host.handle(a.conn, { type: "kick", id: "nessuno" });
  assert.match(a.last("error").message, /non trovato/);
  assert.equal(host.rooms.get(code).players.length, 3);

  host.handle(a.conn, { type: "kick", id: idB });
  assert.equal(b.last().type, "kicked");
  assert.deepEqual(host.rooms.get(code).players.map((p) => p.name), ["Alice", "Carla"]);
  assert.equal(c.last("state").players.length, 2, "gli altri vedono la stanza aggiornata");
  assert.equal(c.last("state").notices.at(-1).kind, "kicked");
  assert.equal(c.last("state").notices.at(-1).name, "Bruno");
  host.handle(b.conn, { type: "join", code, name: "Bruno" });
  assert.match(b.last("error").message, /escluso/);
  host.handle(b.conn, { type: "resume", code, token: b.inbox.find((m) => m.type === "joined").token });
  assert.match(b.last("error").message, /Sessione non valida/);
  // un altro telefono entra senza problemi
  const d = phone(host, "net-d");
  host.handle(d.conn, { type: "join", code, name: "Dino" });
  assert.equal(d.last("joined").type, "joined");
});

test("in sala d'attesa i bot non si espellono (si tolgono); in partita sì, e con 3 giocatori la partita si interrompe", () => {
  const { host, a, code } = lobby({}, "VISH");
  const b = phone(host, "net-b");
  host.handle(b.conn, { type: "join", code, name: "Bruno" });
  host.handle(a.conn, { type: "addBot", avatar: 3 });
  const bot = a.last("state").players.find((p) => p.isBot);
  host.handle(a.conn, { type: "kick", id: bot.id });
  assert.match(a.last("error").message, /non trovato/);
  host.handle(a.conn, { type: "start", winScore: 3 });
  host.handle(a.conn, { type: "kick", id: b.last("joined").playerId });
  assert.equal(b.last("kicked")?.type, "kicked");
  assert.equal(host.rooms.get(code).players.length, 2, "Bruno è fuori");
  assert.equal(host.rooms.get(code).game, null, "restano in 2: la partita si interrompe (vedi room_kick.test.js)");
});

test("la fotografia (JSON) conserva privata, password, nome e chi è stato escluso", () => {
  const { host, a, code } = lobby({ visibility: "private", pw: pwOf("VISI", "gatto"), title: "Notte da leoni" }, "VISI");
  const b = phone(host, "net-b");
  host.handle(b.conn, { type: "join", code, name: "Bruno", pw: pwOf(code, "gatto") });
  host.handle(a.conn, { type: "kick", id: b.last("joined").playerId });

  const snap = JSON.parse(JSON.stringify(host.snapshot(code)));
  const host2 = __roomHostV({ cards, turnSeconds: 0 }); hosts.push(host2);
  const a2 = phone(host2, "net-a");
  host2.restore(snap, (net) => (net === "net-a" ? a2.conn : null));
  assert.deepEqual(host2.info(code), { ...host.info(code) });
  assert.equal(host2.info(code).locked, true);
  assert.equal(host2.info(code).title, "Notte da leoni");
  const b2 = phone(host2, "net-b");
  host2.handle(b2.conn, { type: "join", code, name: "Bruno", pw: pwOf(code, "gatto") });
  assert.match(b2.last("error").message, /escluso/, "l'esclusione sopravvive al riavvio");
  const c2 = phone(host2, "net-c");
  host2.handle(c2.conn, { type: "join", code, name: "Carla", pw: pwOf(code, "sbagliata") });
  assert.equal(c2.last("error").message, "Password sbagliata");
  host2.handle(c2.conn, { type: "join", code, name: "Carla", pw: pwOf(code, "gatto") });
  assert.equal(c2.last("joined").type, "joined");
});

test("una vecchia fotografia (senza visibilità) riparte come stanza pubblica", () => {
  const { host, code } = lobby({}, "VISJ");
  const snap = JSON.parse(JSON.stringify(host.snapshot(code)));
  for (const k of ["visibility", "pw", "title", "banned"]) delete snap[k];
  const host2 = __roomHostV({ cards, turnSeconds: 0 }); hosts.push(host2);
  host2.restore(snap, () => null);
  assert.equal(host2.info(code).locked, false);
});
