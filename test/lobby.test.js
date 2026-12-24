// La sala d'attesa come carta nera da completare: la frase (tools/lobby.js, logica pura) e le regole di disegno che la tengono coerente con la schermata di gioco.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const root = new URL("../", import.meta.url);
const src = (f) => readFileSync(new URL(f, root), "utf8");
const load = (files) => files.map((f) => src(f).replace(/^export /gm, "").replace(/^import .*$/gm, "")).join("\n");
vm.runInThisContext(load(["tools/room.js", "tools/lobby.js"]) + `
globalThis.__L = { ROOM_WINS, TIME_CHOICES, timeShort, LOBBY_KEYS, LOBBY_NAMES, lobbyKeys, lobbyTimeWords, lobbyTimeLong, lobbyReshuffleWords, lobbyKindsWords, lobbyParts, lobbyText, lobbyStep,
  ROOM_WIN_SCORES, ROOM_ANSWER_TIMES };`);
const L = /** @type {any} */ (globalThis).__L;

const stanza = (o = {}) => ({ win: 5, turnSeconds: 0, jolly: true, reshuffles: 3, twists: 1, visibility: "public", decks: { n: 2, w: 100, b: 40 }, ...o });
const blanks = (parts) => parts.filter((p) => p.t === "blank");

test("le scelte della sala coincidono con quelle che la stanza accetta davvero", () => {
  assert.deepEqual(L.ROOM_WINS, L.ROOM_WIN_SCORES);
  assert.deepEqual(L.TIME_CHOICES.map(([, s]) => s), L.ROOM_ANSWER_TIMES);
  for (const [lab, s] of L.TIME_CHOICES) assert.equal(typeof lab, "string");
  assert.equal(L.timeShort(0), "Nessuno");
  assert.equal(L.timeShort(30), "30 s");
  assert.equal(L.timeShort(120), "2 min");
});

test("la frase di base si legge come una carta nera con gli spazi riempiti", () => {
  const t = L.lobbyText(L.lobbyParts(stanza(), { kindsText: "tutti e 4" }));
  assert.equal(t, "Vince chi arriva a 5 punti. Si risponde senza limite di tempo, con il jolly e con 3 cambi mano a testa. Ogni tanto un turno cambia regola: tutti e 4. Si pesca da 2 mazzi. La stanza è pubblica.");
});

test("ogni parola è uno spazio con la sua chiave e le chiavi sono quelle dell'elenco, nell'ordine", () => {
  const p = L.lobbyParts(stanza(), { kindsText: "solo lampo" });
  assert.deepEqual(blanks(p).map((b) => b.key), L.lobbyKeys(stanza()));
  for (const k of L.LOBBY_KEYS) assert.ok(L.LOBBY_NAMES[k], `nome per ${k}`);
  for (const b of blanks(p)) assert.ok(b.v.length > 0, `parola vuota per ${b.key}`);
  // Il testo fisso sta fra le parole e non finisce con uno spazio che andrebbe a capo da solo.
  assert.equal(p[0].t, "text");
  assert.match(L.lobbyText(p), /\.$/);
  assert.ok(!/ {2,}/.test(L.lobbyText(p)), "niente spazi doppi");
});

test("con i round speciali spenti sparisce «Quali round» sia dall'elenco sia dalla frase", () => {
  const st = stanza({ twists: 0 });
  assert.ok(!L.lobbyKeys(st).includes("kinds"));
  const p = L.lobbyParts(st, { kindsText: "x" });
  assert.ok(!blanks(p).some((b) => b.key === "kinds"));
  assert.equal(blanks(p).find((b) => b.key === "twists").v, "Mai");
  assert.match(L.lobbyText(p), /Mai un turno cambia regola\. Si pesca/);
  assert.equal(L.lobbyKeys(stanza({ twists: 2 })).length, L.LOBBY_KEYS.length);
  assert.equal(blanks(L.lobbyParts(stanza({ twists: 2 }), { kindsText: "x" })).find((b) => b.key === "twists").v, "Spesso");
});

test("tempo, cambi mano e round: le parole usate nella frase", () => {
  assert.equal(L.lobbyTimeWords(0), "senza limite di tempo");
  assert.equal(L.lobbyTimeWords(30), "in 30 secondi");
  assert.equal(L.lobbyTimeWords(90), "in 90 secondi");
  assert.equal(L.lobbyTimeWords(120), "in 2 minuti");
  assert.equal(L.lobbyTimeLong(0), "Nessun limite");
  assert.equal(L.lobbyTimeLong(60), "60 secondi");
  assert.equal(L.lobbyTimeLong(120), "2 minuti");
  assert.equal(L.lobbyReshuffleWords(0), "senza cambi mano");
  assert.equal(L.lobbyReshuffleWords(1), "con 1 cambio mano a testa");
  assert.equal(L.lobbyReshuffleWords(3), "con 3 cambi mano a testa");
  assert.equal(L.lobbyReshuffleWords(99), "con un cambio mano a ogni turno");
  assert.equal(L.lobbyKindsWords([], 4), "nessuno");
  assert.equal(L.lobbyKindsWords(["a", "b", "c", "d"], 4), "tutti e 4");
  assert.equal(L.lobbyKindsWords(["lampo"], 4), "solo lampo");
  assert.equal(L.lobbyKindsWords(["punto doppio", "lampo"], 4), "punto doppio o lampo");
  assert.equal(L.lobbyKindsWords(["punto doppio", "lampo", "ruba punto"], 4), "punto doppio, lampo o ruba punto");
});

test("jolly, stanza privata, un solo mazzo e valori strani", () => {
  const v = (st, key, extra) => blanks(L.lobbyParts(st, extra ?? { kindsText: "k" })).find((b) => b.key === key).v;
  assert.equal(v(stanza({ jolly: false }), "jolly"), "senza jolly");
  assert.equal(v(stanza({ jolly: undefined }), "jolly"), "con il jolly", "il jolly è acceso se non si sa");
  assert.equal(v(stanza({ visibility: "private" }), "room"), "privata");
  assert.equal(v(stanza({ decks: { n: 1 } }), "decks"), "da 1 mazzo");
  assert.equal(v(stanza({ win: 7 }), "win"), "5 punti", "una vittoria che la stanza non offre torna a 5");
  assert.equal(v(stanza({ win: 8 }), "win"), "8 punti");
});

test("l'ospite che non sa i mazzi legge «dai mazzi dell'ospite»; l'ospite stesso passa il numero che sa", () => {
  const v = (st, extra) => blanks(L.lobbyParts(st, extra)).find((b) => b.key === "decks").v;
  assert.equal(v(stanza({ decks: undefined }), { kindsText: "k" }), "dai mazzi dell'ospite");
  assert.equal(v(stanza({ decks: undefined }), { kindsText: "k", decks: null }), "dai mazzi dell'ospite");
  assert.equal(v(stanza({ decks: undefined }), { kindsText: "k", decks: 3 }), "da 3 mazzi");
  assert.equal(v(stanza({ decks: { n: 5 } }), { kindsText: "k", decks: 1 }), "da 1 mazzo", "vale il numero passato");
});

test("lobbyStep gira in tondo e ritrova la strada se la parola non c'è più", () => {
  const keys = ["a", "b", "c"];
  assert.equal(L.lobbyStep(keys, "a", 1), "b");
  assert.equal(L.lobbyStep(keys, "c", 1), "a");
  assert.equal(L.lobbyStep(keys, "a", -1), "c");
  assert.equal(L.lobbyStep(keys, "b", -1), "a");
  assert.equal(L.lobbyStep(keys, "kinds", 1), "a", "una parola sparita (round speciali spenti) riporta alla prima");
  const sette = L.lobbyKeys(stanza({ twists: 0 }));
  let k = sette[0];
  for (let i = 0; i < sette.length; i++) k = L.lobbyStep(sette, k, 1);
  assert.equal(k, sette[0], "un giro completo torna al punto di partenza");
});

// --- Il disegno: la sala usa i pezzi della partita e non ricade nelle schermate a tendine -----------------------------------------------------------------------
const app = src("tools/app.js");
const css = src("tools/design-v2.css");

test("nell'app non restano le vecchie tendine della sala e nessun nome di funzione è dichiarato due volte", () => {
  for (const gone of ["roomSettingsBox", "ruleTiles", "ruleSummary", "ruleGroup", "segRow", "lobbyPrivPending", "rule-note", "rule-tile", "rule-grid"]) assert.ok(!app.includes(gone), `non c'è più ${gone}`);
  // Gli script della pagina condividono lo stesso spazio dei nomi: una funzione con lo stesso nome ne copre un'altra senza avvisare (è già successo con la password della stanza).
  const all = ["tools/spell.js", "tools/room.js", "tools/friends.js", "tools/goals.js", "tools/lobby.js", "tools/tutorial.js", "tools/share.js", "tools/speech.js", "tools/reports.js", "tools/tester.js", "tools/app.js", "tools/audio.js"].map(src).join("\n");
  const seen = new Map();
  for (const m of all.matchAll(/^(?:async\s+)?function\s+([A-Za-z0-9_$]+)|^(?:const|let|var)\s+([A-Za-z0-9_$]+)/gm)) {
    const name = m[1] ?? m[2];
    seen.set(name, (seen.get(name) ?? 0) + 1);
  }
  const dup = [...seen].filter(([, n]) => n > 1).map(([k]) => k);
  assert.deepEqual(dup, [], `nomi dichiarati più volte nella pagina: ${dup.join(", ")}`);
  assert.match(app, /function askHostPassword\(/, "la password scelta dall'ospite ha un nome suo");
  assert.match(app, /function askRoomPassword\(\/\*\* @type \{string\} \*\/ code/, "e quella di chi entra in una stanza privata resta quella di prima");
});

test("la sala è la schermata di gioco: fila giocatori, carta nera, mano di carte bianche e pulsante in basso", () => {
  const fn = app.slice(app.indexOf("function renderLobby()"), app.indexOf("function boot()"));
  assert.ok(fn.length > 3000, "renderLobby trovata");
  for (const piece of ['class: "game lobby-game"', "header", "hud", "main", "stage", "footer", "dock", '"black-wrap"', '"black lb-black"', "seat", '"rail lb-rail"', '"rail-tools lb-nav"', "lb-step", "startBtn"])
    assert.ok(fn.includes(piece), `usa ${piece}`);
  assert.ok(!/<select|createElement\("select"|el\("select"/.test(fn), "niente tendine a discesa");
  assert.ok(!/class: "(?:panel|rule-[a-z]+|rg)\b/.test(fn), "niente pannelli o riquadri delle regole");
  // «Avvia partita» conserva la logica di prima: motivo sul pulsante se non si può partire, messaggio start con i mazzi.
  assert.match(fn, /nudge\(startBtn, why\)/);
  assert.match(fn, /netSend\(\{ type: "start", winScore: ROOM_WINS\.includes\(st\.win\) \? st\.win : 5, custom: customPayload\(\), base: !!loadCustom\(\)\.baseUse \}\)/);
  // L'ospite cambia le regole con gli stessi messaggi di prima; gli altri non ne mandano.
  const opts = app.slice(app.indexOf("function lobbyOptions("), app.indexOf("function lobbySeat("));
  for (const t of ["setWin", "setTime", "setJolly", "setReshuffles", "setTwists", "setTwistKinds", "setVisibility"]) assert.ok(opts.includes(`"${t}"`), `lobbyOptions manda ${t}`);
  assert.ok(opts.includes("setShare(!st.share)"), "e la condivisione dei mazzi passa da setShare (che manda il messaggio e poi i mazzi)");
  assert.match(fn, /if \(!isHost\) \{ toast\(lobbyHint\(p\.key, st, false\), "info"\); return; \}/, "l'ospite legge la regola e non la cambia");
});

test("CSS della sala: stesse misure della partita, parole arancioni sulla carta nera, rail coi tondi e niente rimasugli", () => {
  const sala = css.slice(css.indexOf("Sala d'attesa"));
  assert.ok(sala.length > 2000, "sezione della sala trovata");
  for (const s of [".game.lobby-game", ".lb-top", "button.lb-code", ".seat.lb-seat.add", ".black .text .rb", ".rb.on", ".rb.ro", ".rb.fresh", ".lb-nav", ".lb-now", ".lb-hint", ".dock .rail.lb-rail", ".lb-rail .card.sel", ".lb-actions", "orientation: landscape"])
    assert.ok(sala.includes(s), `regola per ${s}`);
  assert.match(css, /button\.reshuffle,\s*button\.lb-step/, "i tondi della sala sono quelli del cambia mano");
  assert.match(sala, /\.black \.text \.rb[^{]*\{[^}]*var\(--accent\)/, "le parole sono arancioni");
  assert.ok(!/(?:\.|#)(?:rule-grid|rule-tile|rg-|plist|panel \.code)\b/.test(css), "via le vecchie regole della sala a tendine");
  assert.ok(!css.includes("`") && !css.includes("${"), "il CSS finisce dentro un template: niente backtick né ${");
});

test("tools/lobby.js è nella pagina e nel controllo dei tipi", () => {
  assert.match(src("tools/build_web.py"), /lobby\.js/);
  assert.match(src("tsconfig.web.json"), /tools\/lobby\.js/);
  assert.ok(src("web/index.html").includes("function lobbyParts("), "la pagina costruita contiene lobby.js");
});
