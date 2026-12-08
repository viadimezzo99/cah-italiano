// Amici: ID, lettere (richiesta, accettata, rifiutata, tolto, invito) e lista sul telefono. Logica pura di tools/friends.js.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { webcrypto, createHash } from "node:crypto";
import vm from "node:vm";

if (!globalThis.crypto) globalThis.crypto = webcrypto;
const root = new URL("../", import.meta.url);
const code = ["tools/room.js", "tools/friends.js"].map((f) => readFileSync(new URL(f, root), "utf8").replace(/^export /gm, "").replace(/^import .*$/gm, "")).join("\n");
vm.runInThisContext(code + `
globalThis.__F = { newUserId, newUserSecret, userKey, cleanUserId, formatUserId, cleanPublicProfile, publicProfileRecord, cleanMail, emptyFriends, loadFriendsState,
  applyMail, friendActions, sortedFriends, USER_ID_CHARS, USER_ID_LEN, FRIENDS_MAX, INCOMING_MAX, MAIL_TTL_MS, INVITE_TTL_MS };`);
const F = /** @type {any} */ (globalThis).__F;

const ME = "AAAAAA", ANNA = "BBBBBB", BRUNO = "CCCCCC";
const mail = (type, from, extra = {}) => ({ type, from, name: "X", avatar: 1, t: 1000, ...extra });
const who = (name, avatar = 2) => ({ name, avatar });

test("gli ID: 6 caratteri dell'alfabeto senza ambigui, quasi mai uguali", () => {
  const seen = new Set();
  for (let i = 0; i < 2000; i++) {
    const id = F.newUserId();
    assert.equal(id.length, 6);
    assert.ok([...id].every((c) => F.USER_ID_CHARS.includes(c)), id);
    seen.add(id);
  }
  assert.ok(!/[ILO01]/.test(F.USER_ID_CHARS), "niente I, L, O, 0, 1");
  assert.ok(seen.size > 1990, `ID tutti diversi o quasi: ${seen.size}`);
});

test("cleanUserId accetta come si scrive o si incolla; formatUserId lo rende leggibile", () => {
  assert.equal(F.cleanUserId("abc22k"), "ABC22K");
  assert.equal(F.cleanUserId(" abc-22k "), "ABC22K");
  assert.equal(F.cleanUserId("ABC·22K"), "ABC22K");
  assert.equal(F.cleanUserId("ABC 22K"), "ABC22K");
  for (const bad of ["", "ABC22", "ABC22KK", "ABC1OK", "ABC1IK", "ABC10K", "ABC1LK", "ab!c12k", null, undefined, 123456]) assert.equal(F.cleanUserId(bad), "", String(bad));
  assert.equal(F.formatUserId("ABC22K"), "ABC·22K");
});

test("l'impronta del segreto è SHA-256 e non svela il segreto", () => {
  const s = F.newUserSecret();
  assert.match(s, /^[0-9a-f]{32}$/);
  const k = F.userKey(s);
  assert.equal(k, createHash("sha256").update(`cah-user:${s}`).digest("hex"));
  assert.ok(!k.includes(s));
  assert.notEqual(F.userKey(s), F.userKey(s + "0"));
});

test("il profilo pubblico si ripulisce: testi corti, numeri nei limiti, 'in linea' solo se è vero", () => {
  const p = F.cleanPublicProfile({ n: "  Giulia   Rossi  Bianchi  Verdi ", a: 99999, g: -5, w: "x", r: 7.9, j: 1e12, on: "true", t: 5 });
  assert.equal(p.name, "Giulia Rossi Bia");
  assert.equal(p.avatar, 99);
  assert.deepEqual([p.games, p.wins, p.rounds, p.jolly], [0, 0, 7, 99999]);
  assert.equal(p.on, false, "solo true vero conta");
  assert.equal(F.cleanPublicProfile(null), null);
  assert.equal(F.cleanPublicProfile("ciao"), null);
  const rec = F.publicProfileRecord({ name: " Anna ", avatar: 3, games: 4, wins: 2, rounds: 9, jolly: 1, segreto: "no" });
  assert.deepEqual(rec, { n: "Anna", a: 3, g: 4, w: 2, r: 9, j: 1 });
});

test("la posta: lettere valide passano, le altre no; gli inviti scadono prima delle richieste", () => {
  const now = 10 * F.MAIL_TTL_MS;
  const ok = F.cleanMail({ type: "req", from: "abc22k", n: "Anna", a: 2, t: now - 1000 }, now);
  assert.deepEqual([ok.type, ok.from, ok.name, ok.avatar], ["req", "ABC22K", "Anna", 2]);
  assert.equal(F.cleanMail({ type: "boh", from: "ABC22K" }, now), null);
  assert.equal(F.cleanMail({ type: "req", from: "xx" }, now), null);
  assert.equal(F.cleanMail("testo", now), null);
  assert.equal(F.cleanMail({ type: "req", from: "ABC22K", t: now - F.MAIL_TTL_MS - 1 }, now), null, "più vecchia di un mese");
  assert.ok(F.cleanMail({ type: "req", from: "ABC22K", t: now - F.INVITE_TTL_MS - 1 }, now), "una richiesta resiste a lungo");
  assert.equal(F.cleanMail({ type: "inv", from: "ABC22K", code: "ZZ", t: now }, now), null, "invito senza codice valido");
  assert.equal(F.cleanMail({ type: "inv", from: "ABC22K", code: "XK29", t: now - F.INVITE_TTL_MS - 1 }, now), null, "invito scaduto");
  const inv = F.cleanMail({ type: "inv", from: "ABC22K", code: "xk29", title: "<b>Notte</b>".repeat(10), locked: 1, t: now }, now);
  assert.equal(inv.code, "XK29");
  assert.equal(inv.title.length, 24);
  assert.equal(inv.locked, true);
});

test("richiesta → accettata: da una parte e dall'altra si finisce amici, senza residui", () => {
  // Io chiedo ad Anna.
  let mine = F.friendActions.request(F.emptyFriends(), ME, ANNA, who("Anna"));
  assert.deepEqual(mine.send, [{ to: ANNA, type: "req" }]);
  assert.ok(mine.state.outgoing[ANNA]);
  // Anna riceve la lettera: richiesta in arrivo.
  let hers = F.applyMail(F.emptyFriends(), ANNA, mail("req", ME, { name: "Io", avatar: 4 }));
  assert.ok(hers.state.incoming[ME]);
  assert.deepEqual(hers.send, []);
  // Anna accetta: amici da lei, e parte "acc".
  const acc = F.friendActions.accept(hers.state, ANNA, ME);
  assert.deepEqual(acc.send, [{ to: ME, type: "acc" }]);
  assert.ok(acc.state.friends[ME] && !acc.state.incoming[ME]);
  assert.equal(acc.state.friends[ME].name, "Io");
  // Io ricevo "acc": amici anche da me.
  const done = F.applyMail(mine.state, ME, mail("acc", ANNA, { name: "Anna", avatar: 2 }));
  assert.ok(done.state.friends[ANNA] && !done.state.outgoing[ANNA]);
  assert.deepEqual(done.send, []);
});

test("rifiuto: chi aveva chiesto torna libero; una 'accettata' che nessuno ha chiesto si ignora", () => {
  const mine = F.friendActions.request(F.emptyFriends(), ME, ANNA, who("Anna")).state;
  const hers = F.applyMail(F.emptyFriends(), ANNA, mail("req", ME)).state;
  const dec = F.friendActions.decline(hers, ANNA, ME);
  assert.deepEqual(dec.send, [{ to: ME, type: "dec" }]);
  assert.deepEqual(dec.state.incoming, {});
  const after = F.applyMail(mine, ME, mail("dec", ANNA));
  assert.deepEqual(after.state.outgoing, {});
  assert.deepEqual(after.state.friends, {});
  // Lettera "acc" di un estraneo: niente.
  const fake = F.applyMail(F.emptyFriends(), ME, mail("acc", BRUNO));
  assert.deepEqual(fake.state.friends, {});
});

test("ci si chiede insieme: amici subito, con un solo 'acc' di risposta", () => {
  const mine = F.friendActions.request(F.emptyFriends(), ME, ANNA, who("Anna")).state;
  const r = F.applyMail(mine, ME, mail("req", ANNA, { name: "Anna" }));
  assert.ok(r.state.friends[ANNA] && !r.state.outgoing[ANNA]);
  assert.deepEqual(r.send, [{ to: ANNA, type: "acc" }]);
  // Anche se prima mi aveva già scritto lui: "chiedere" equivale ad accettare.
  const withIncoming = F.applyMail(F.emptyFriends(), ME, mail("req", BRUNO)).state;
  const asked = F.friendActions.request(withIncoming, ME, BRUNO, who("Bruno"));
  assert.ok(asked.state.friends[BRUNO]);
  assert.deepEqual(asked.send, [{ to: BRUNO, type: "acc" }]);
});

test("togliere un amico: sparisce da me e (con la lettera) da lui; richiedere due volte non duplica", () => {
  const friends = F.applyMail(F.friendActions.request(F.emptyFriends(), ME, ANNA, who("Anna")).state, ME, mail("acc", ANNA)).state;
  assert.ok(friends.friends[ANNA]);
  const rm = F.friendActions.remove(friends, ME, ANNA);
  assert.deepEqual(rm.send, [{ to: ANNA, type: "rm" }]);
  assert.deepEqual(rm.state.friends, {});
  const hersFriends = { friends: { [ME]: { name: "Io", avatar: 1, t: 1 } }, incoming: {}, outgoing: {} };
  assert.deepEqual(F.applyMail(hersFriends, ANNA, mail("rm", ME)).state.friends, {}, "e lui mi toglie a sua volta");
  assert.equal(F.friendActions.remove(rm.state, ME, ANNA).error, "Non è tra i tuoi amici.");
  assert.match(F.friendActions.request(friends, ME, ANNA, who("Anna")).error, /già tra i tuoi amici/);
  const once = F.friendActions.request(F.emptyFriends(), ME, BRUNO, who("Bruno")).state;
  const twice = F.friendActions.request(once, ME, BRUNO, who("Bruno"));
  assert.deepEqual(Object.keys(twice.state.outgoing), [BRUNO]);
});

test("ritirare una richiesta avvisa l'altro, che la toglie dalle sue in arrivo", () => {
  const mine = F.friendActions.request(F.emptyFriends(), ME, ANNA, who("Anna")).state;
  const hers = F.applyMail(F.emptyFriends(), ANNA, mail("req", ME)).state;
  const c = F.friendActions.cancel(mine, ME, ANNA);
  assert.deepEqual(c.send, [{ to: ANNA, type: "rm" }]);
  assert.deepEqual(c.state.outgoing, {});
  assert.deepEqual(F.applyMail(hers, ANNA, mail("rm", ME)).state.incoming, {});
});

test("non ci si può chiedere da soli; il proprio ID nelle lettere non conta", () => {
  assert.match(F.friendActions.request(F.emptyFriends(), ME, ME, who("Io")).error, /tuo ID/);
  const r = F.applyMail(F.emptyFriends(), ME, mail("req", ME));
  assert.deepEqual(r.state, F.emptyFriends());
});

test("già amici e arriva una nuova richiesta (lista persa dall'altra parte): si conferma e basta", () => {
  const st = F.applyMail(F.friendActions.request(F.emptyFriends(), ME, ANNA, who("Anna")).state, ME, mail("acc", ANNA)).state;
  const r = F.applyMail(st, ME, mail("req", ANNA, { name: "Anna" }));
  assert.deepEqual(r.send, [{ to: ANNA, type: "acc" }]);
  assert.deepEqual(Object.keys(r.state.friends), [ANNA]);
  assert.deepEqual(r.state.incoming, {});
});

test("inviti: solo dagli amici e freschi; da chi non lo è, niente", () => {
  const friends = F.applyMail(F.friendActions.request(F.emptyFriends(), ME, ANNA, who("Anna")).state, ME, mail("acc", ANNA, { name: "Anna" })).state;
  const now = 5_000_000;
  const inv = { type: "inv", from: ANNA, name: "Anna", avatar: 2, t: now - 1000, code: "XK29", title: "Notte", locked: false };
  assert.equal(F.applyMail(friends, ME, inv, now).invite.code, "XK29");
  assert.equal(F.applyMail(friends, ME, { ...inv, from: BRUNO }, now).invite, null, "uno sconosciuto non invita");
  assert.equal(F.applyMail(friends, ME, { ...inv, t: now - F.INVITE_TTL_MS - 5 }, now).invite, null, "scaduto");
  assert.deepEqual(F.applyMail(friends, ME, inv, now).state, friends, "un invito non cambia la lista");
});

test("troppe richieste in arrivo: oltre il tetto si scartano (la posta la può riempire chiunque)", () => {
  let st = F.emptyFriends();
  const ids = [];
  for (let i = 0; i < F.INCOMING_MAX + 10; i++) ids.push(F.newUserId());
  for (const id of ids) st = F.applyMail(st, ME, mail("req", id)).state;
  assert.ok(Object.keys(st.incoming).length <= F.INCOMING_MAX);
  // Chi c'è già si può ancora aggiornare.
  const first = Object.keys(st.incoming)[0];
  assert.ok(F.applyMail(st, ME, mail("req", first, { name: "Nuovo" })).state.incoming[first]);
});

test("la lista sul telefono: testo rovinato o strano diventa vuoto o si ripulisce", () => {
  assert.deepEqual(F.loadFriendsState("{rotto"), F.emptyFriends());
  assert.deepEqual(F.loadFriendsState(null), F.emptyFriends());
  assert.deepEqual(F.loadFriendsState("[]"), F.emptyFriends());
  const st = F.loadFriendsState(JSON.stringify({ friends: { ABC22K: { name: "  Anna  ", avatar: 5, t: 9 }, "xx": { name: "no" }, DEF34M: null }, incoming: "boh", outgoing: { GHJ56N: { name: "Gigi" } } }));
  assert.deepEqual(Object.keys(st.friends).sort(), ["ABC22K", "DEF34M"]);
  assert.equal(st.friends.ABC22K.name, "Anna");
  assert.deepEqual(st.incoming, {});
  assert.equal(st.outgoing.GHJ56N.name, "Gigi");
});

test("ordine degli amici: prima chi è in linea, poi per nome", () => {
  const st = { friends: { AAAAAB: { name: "Zeno", avatar: 0, t: 1 }, AAAAAC: { name: "anna", avatar: 0, t: 1 }, AAAAAD: { name: "Bea", avatar: 0, t: 1 } }, incoming: {}, outgoing: {} };
  const live = { AAAAAB: { name: "Zeno", on: true } };
  assert.deepEqual(F.sortedFriends(st, live).map((f) => f.name), ["Zeno", "anna", "Bea"]);
  assert.deepEqual(F.sortedFriends(st, {}).map((f) => f.name), ["anna", "Bea", "Zeno"]);
});
