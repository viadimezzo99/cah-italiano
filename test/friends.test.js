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
  applyMail, friendActions, sortedFriends, relationOf, lastSeenText, friendSinceText, winRate, splitOnline, clipName, PLAYER_NAME_MAX, USER_ID_CHARS, USER_ID_LEN, FRIENDS_MAX, INCOMING_MAX, MAIL_TTL_MS, INVITE_TTL_MS };`);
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
  assert.equal(p.name, "Giulia Rossi");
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

test("relationOf: che rapporto c'è con un ID", () => {
  const st = { friends: { AAAAAA: {} }, incoming: { BBBBBB: {} }, outgoing: { CCCCCC: {} } };
  assert.equal(F.relationOf(st, "AAAAAA"), "friend");
  assert.equal(F.relationOf(st, "BBBBBB"), "incoming");
  assert.equal(F.relationOf(st, "CCCCCC"), "outgoing");
  assert.equal(F.relationOf(st, "DDDDDD"), "none");
  assert.equal(F.relationOf(F.emptyFriends(), "AAAAAA"), "none");
});

test("lastSeenText: in linea o quando si è visto, a parole", () => {
  const now = Date.UTC(2026, 5, 10, 12, 0, 0);
  const ago = (ms) => F.lastSeenText(false, now - ms, now);
  assert.equal(F.lastSeenText(true, now - 99999999, now), "In linea", "se è in linea conta solo questo");
  assert.equal(F.lastSeenText(false, 0, now), "Non in linea", "mai visto: non si inventa un orario");
  assert.equal(F.lastSeenText(false, undefined, now), "Non in linea");
  assert.equal(F.lastSeenText(false, NaN, now), "Non in linea");
  assert.equal(ago(20 * 1000), "Visto adesso");
  assert.equal(ago(-5000), "Visto adesso", "un orologio avanti non dà numeri negativi");
  assert.equal(ago(5 * 60000), "Visto 5 min fa");
  assert.equal(ago(59 * 60000), "Visto 59 min fa");
  assert.equal(ago(60 * 60000), "Visto 1 ora fa");
  assert.equal(ago(3 * 3600000), "Visto 3 ore fa");
  assert.equal(ago(24 * 3600000), "Visto ieri");
  assert.equal(ago(47 * 3600000), "Visto ieri");
  assert.equal(ago(5 * 86400000), "Visto 5 giorni fa");
  assert.equal(ago(40 * 86400000), "Visto più di un mese fa");
});

test("friendSinceText: da quando siete amici", () => {
  const now = new Date(2026, 5, 10, 15, 0, 0).getTime();
  assert.equal(F.friendSinceText(0, now), "");
  assert.equal(F.friendSinceText(undefined, now), "");
  assert.equal(F.friendSinceText(new Date(2026, 5, 10, 8, 0, 0).getTime(), now), "Amici da oggi");
  assert.equal(F.friendSinceText(new Date(2026, 4, 3, 8, 0, 0).getTime(), now), "Amici dal 3 maggio", "stesso anno: senza l'anno");
  assert.equal(F.friendSinceText(new Date(2025, 11, 31, 8, 0, 0).getTime(), now), "Amici dal 31 dicembre 2025");
});

test("winRate: percentuale di partite vinte, o niente se non ha giocato", () => {
  assert.equal(F.winRate({ games: 0, wins: 0 }), null);
  assert.equal(F.winRate(null), null);
  assert.equal(F.winRate({ games: 12, wins: 5 }), 42);
  assert.equal(F.winRate({ games: 3, wins: 3 }), 100);
  assert.equal(F.winRate({ games: 3, wins: 9 }), 100, "dati incoerenti non superano il 100");
  assert.equal(F.winRate({ games: 4, wins: -2 }), 0);
});

test("splitOnline separa chi è in linea dagli altri, senza cambiare l'ordine", () => {
  const list = [{ id: "A", live: { on: true } }, { id: "B", live: { on: false } }, { id: "C", live: null }, { id: "D", live: { on: true } }];
  const s = F.splitOnline(list);
  assert.deepEqual(s.online.map((f) => f.id), ["A", "D"]);
  assert.deepEqual(s.offline.map((f) => f.id), ["B", "C"]);
});

test("l'app manda il proprio ID quando crea o entra in una stanza, e ogni riga di amico apre la scheda completa", () => {
  const app = readFileSync(new URL("tools/app.js", root), "utf8");
  assert.match(app, /type: "create", name, code, avatar: loadProfile\(\)\.avatar, stats: profileStats\(\), uid: myUser\(\)\.id/, "chi crea la stanza manda l'ID");
  assert.match(app, /type: "join", code, name, avatar: loadProfile\(\)\.avatar, stats: profileStats\(\), uid: myUser\(\)\.id/, "chi entra manda l'ID");
  // Una sola scheda per ogni profilo: amici, richieste, ricerca, picker degli inviti, sala d'attesa.
  assert.ok((app.match(/openUserCard\(/g) ?? []).length >= 5, "la scheda completa (definizione + elenco amici, inviti, scheda in partita, sala d'attesa)");
  assert.ok(!/function openFriendCard/.test(app), "la vecchia scheda (solo record) non c'è più");
  // Gli avvisi stanno in alto (sotto la barra di sistema) e lasciano passare i tocchi: non coprono i pulsanti in fondo né quelli del foglio aperto.
  const css = readFileSync(new URL("tools/design-v2.css", root), "utf8");
  assert.match(css, /\.notices \{ position: fixed;[^}]*top: calc\(env\(safe-area-inset-top, 0px\) \+ 10px\)[^}]*pointer-events: none;/);
  assert.ok(!/\.toast \{[^}]*bottom:/.test(css), "nessun avviso sta più in basso");
});

test("nomi: al massimo 12 caratteri ovunque, spazi ripuliti, emoji intere", () => {
  assert.equal(F.PLAYER_NAME_MAX, 12);
  assert.equal(F.clipName("  Anna   Maria  "), "Anna Maria", "spazi ridotti e tolti ai lati");
  assert.equal(F.clipName("Massimiliano"), "Massimiliano", "12 caratteri esatti restano interi");
  assert.equal(F.clipName("Massimiliano Rossi"), "Massimiliano");
  assert.equal(F.clipName("Anna Maria Teresa"), "Anna Maria T", "tagliato a 12 caratteri");
  assert.equal(F.clipName("Anna Maria Ro"), "Anna Maria R", "se il taglio cade su uno spazio, lo spazio non resta");
  assert.equal(F.clipName("WWWWWWWWWWWWWWWWWWWW").length, 12);
  assert.equal(F.clipName(null), "");
  assert.equal(F.clipName(undefined), "");
  assert.equal(F.clipName(42), "42");
  // Le emoji non si spezzano a metà (una emoji è 2 unità di testo: niente metà coppia).
  const e = F.clipName("😀".repeat(20));
  assert.equal(Array.from(e).length, 12);
  assert.ok(!/[\ud800-\udbff]$/.test(e) && !/^[\udc00-\udfff]/.test(e), "nessuna metà di emoji");
});

test("nomi lunghi che arrivano dalla rete o dalla memoria (versioni vecchie) si accorciano a 12", () => {
  const long = "Massimiliano Rossi";
  assert.equal(F.cleanPublicProfile({ n: long, a: 1 }).name, "Massimiliano");
  assert.equal(F.publicProfileRecord({ name: long, avatar: 1, games: 0, wins: 0, rounds: 0, jolly: 0 }).n, "Massimiliano");
  assert.equal(F.cleanMail({ type: "req", from: "ABC22K", n: long, a: 1, t: 5 }, 10).name, "Massimiliano");
  const st = F.loadFriendsState(JSON.stringify({ friends: { ABC22K: { name: long, avatar: 1, t: 1 } }, incoming: { DEF34M: { name: long } }, outgoing: {} }));
  assert.equal(st.friends.ABC22K.name, "Massimiliano");
  assert.equal(st.incoming.DEF34M.name, "Massimiliano");
});

test("l'app usa un solo limite per i nomi e la scheda in home non mostra più l'ID", () => {
  const app = readFileSync(new URL("tools/app.js", root), "utf8");
  const css = readFileSync(new URL("tools/design-v2.css", root), "utf8");
  // Nessun campo nome con un limite scritto a mano: tutti passano da PLAYER_NAME_MAX.
  const nameInputs = app.match(/el\("input",\s*\{[^}]*aria-label": "(?:Il tuo nome|Nome giocatore[^"]*)"|el\("input",\s*\{[^}]*"aria-label": `Nome giocatore[^`]*`/g) ?? [];
  assert.ok(nameInputs.length >= 3, "campi nome trovati: " + nameInputs.length);
  for (const i of nameInputs) assert.ok(/maxlength: String\(PLAYER_NAME_MAX\)/.test(i), "campo nome senza PLAYER_NAME_MAX: " + i.slice(0, 80));
  assert.ok(!/name\.slice\(0, 1[0-9]\)|\.slice\(0, 20\)\s*\|\| "Altro"/.test(app.replace(/slice\(0, 20\) \|\| "Altro"/g, "")), "niente tagli a mano dei nomi");
  assert.ok(!/hc-uid/.test(app) && !/hc-uid/.test(css), "l'ID non sta sulla scheda in home");
  // Il nome si adatta alla scheda: una riga, carattere che si riduce.
  assert.match(app, /function fitName\(/);
  assert.match(app, /fitNameLive\(el\("span", \{ class: "hc-title display" \}/, "il nome sulla scheda in home si adatta");
  assert.match(app, /fitNameLive\(el\("div", \{ class: "pcs-name display" \}/, "il nome sulla scheda giocatore si adatta");
});
