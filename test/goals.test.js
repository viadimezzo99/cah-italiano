// Obiettivi e premi della scheda allenatore. Logica pura di tools/goals.js (+ il tratto di rete di friends.js e room.js che porta la scheda agli altri).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { webcrypto } from "node:crypto";
import vm from "node:vm";

if (!globalThis.crypto) globalThis.crypto = webcrypto;
const root = new URL("../", import.meta.url);
const load = (files) => files.map((f) => readFileSync(new URL(f, root), "utf8").replace(/^export /gm, "").replace(/^import .*$/gm, "")).join("\n");
vm.runInThisContext(load(["tools/room.js", "tools/friends.js", "tools/goals.js"]) + `
globalThis.__G = { PROFILE_COUNTERS, LOOK_TITLES, LOOK_FRAMES, LOOK_BGS, LOOK_KINDS, GOALS, goalValue, goalCount, goalStates, goalUpdate, goalsTotal, newGoals, unlockedRewards, knownReward, rewardName,
  cleanLook, lookOf, lookRecord, goalsDone, afterGame, rewardText, cleanPublicProfile, publicProfileRecord };`);
const G = /** @type {any} */ (globalThis).__G;

const base = () => ({ name: "A", avatar: 0, games: 0, wins: 0, rounds: 0, jolly: 0, ...G.PROFILE_COUNTERS, goals: {}, look: { ti: "", fr: "", bg: "" } });

test("ogni obiettivo ha un premio che esiste, gli id sono unici e ogni premio si sblocca da un solo obiettivo", () => {
  const ids = new Set(), prizes = new Set();
  for (const g of G.GOALS) {
    assert.ok(!ids.has(g.id), `id doppio ${g.id}`);
    ids.add(g.id);
    assert.ok(g.need > 0 && g.name && g.text, g.id);
    assert.ok(G.knownReward(g.reward.kind, g.reward.id) && g.reward.id !== "", `premio sconosciuto per ${g.id}`);
    const key = `${g.reward.kind}:${g.reward.id}`;
    assert.ok(!prizes.has(key), `premio dato due volte: ${key}`);
    prizes.add(key);
  }
  for (const kind of Object.keys(G.LOOK_KINDS)) assert.equal(G.LOOK_KINDS[kind][0].id, "", "il primo è quello di partenza, sempre disponibile");
  // Tutti i premi (tranne quelli di partenza) hanno un obiettivo che li regala.
  for (const kind of Object.keys(G.LOOK_KINDS)) for (const r of G.LOOK_KINDS[kind]) if (r.id) assert.ok(prizes.has(`${kind}:${r.id}`), `nessun obiettivo regala ${kind}:${r.id}`);
});

test("goalValue: partite, vittorie e round sommano locale e online; i mazzi vengono da fuori", () => {
  const p = { ...base(), games: 4, og: 3, wins: 2, ow: 1, rounds: 10, or: 5, jolly: 2, fw: 7 };
  assert.equal(G.goalValue("tg", p), 7);
  assert.equal(G.goalValue("tw", p), 3);
  assert.equal(G.goalValue("tr", p), 15);
  assert.equal(G.goalValue("jolly", p), 2);
  assert.equal(G.goalValue("fw", p), 7);
  assert.equal(G.goalValue("dc", p, { dc: 2, dp: 9 }), 2);
  assert.equal(G.goalValue("dp", p, { dc: 2, dp: 9 }), 9);
  assert.equal(G.goalValue("dp", p), 0, "senza dati dei mazzi vale zero");
  assert.equal(G.goalValue("tg", { games: "x", og: -4 }), 0, "numeri strani valgono zero");
  assert.equal(G.goalValue("tg", null), 0);
});

test("newGoals: dice solo quelli raggiunti e non ancora registrati; sono sbloccati anche in blocco (retroattivi)", () => {
  assert.deepEqual(G.newGoals(base()), []);
  const first = { ...base(), games: 1 };
  assert.deepEqual(G.newGoals(first).map((g) => g.id), ["esordio"]);
  // Un profilo vecchio con tante partite sblocca tutto ciò che ha già raggiunto in una volta sola.
  const old = { ...base(), games: 12, wins: 3, rounds: 30 };
  assert.deepEqual(G.newGoals(old).map((g) => g.id).sort(), ["esordio", "habitue", "round25", "vittoria1"].sort());
  // Una volta registrati non si festeggiano più.
  const done = { ...old, goals: Object.fromEntries(G.newGoals(old).map((g) => [g.id, 123])) };
  assert.deepEqual(G.newGoals(done), []);
  assert.equal(G.goalsDone(done), 4);
  // Il mazzo mio e quelli giocati vengono dai dati dei mazzi.
  assert.deepEqual(G.newGoals(base(), { dc: 1 }).map((g) => g.id), ["autore1"]);
  assert.deepEqual(G.newGoals(base(), { dp: 3 }).map((g) => g.id), ["mazzi3"]);
});

test("goalStates: avanzamento limitato alla soglia, 'unlocked' solo se registrato", () => {
  const st = G.goalStates({ ...base(), games: 4, goals: { esordio: 5 } });
  const by = Object.fromEntries(st.map((s) => [s.goal.id, s]));
  assert.deepEqual([by.esordio.value, by.esordio.reached, by.esordio.unlocked], [1, true, true]);
  assert.deepEqual([by.habitue.value, by.habitue.need, by.habitue.reached, by.habitue.unlocked], [4, 10, false, false]);
  assert.equal(by.veterano.value, 4);
  const huge = G.goalStates({ ...base(), games: 5000 });
  assert.equal(huge.find((s) => s.goal.id === "esordio").value, 1, "un obiettivo che non si rifà non supera la soglia");
  assert.equal(huge.find((s) => s.goal.id === "esordio").times, 1);
  assert.deepEqual([huge.find((s) => s.goal.id === "veterano").times, huge.find((s) => s.goal.id === "veterano").value], [100, 0], "uno che si rifà conta le volte e riparte da zero");
});

test("unlockedRewards e cleanLook: si può scegliere solo ciò che si è sbloccato", () => {
  const p = { ...base(), goals: { esordio: 1, habitue: 1, round25: 1 }, look: { ti: "esordiente", fr: "bronzo", bg: "brace" } };
  const open = G.unlockedRewards(p);
  assert.ok(open.title.has("") && open.title.has("esordiente") && !open.title.has("veterano"));
  assert.ok(open.frame.has("bronzo") && !open.frame.has("oro"));
  assert.ok(open.bg.has("brace"));
  assert.deepEqual(G.lookOf(p), { ti: "esordiente", fr: "bronzo", bg: "brace" });
  // Una scelta non sbloccata (o inventata) torna a quella di partenza.
  assert.deepEqual(G.lookOf({ ...p, look: { ti: "veterano", fr: "oro", bg: "boh" } }), { ti: "", fr: "", bg: "" });
  assert.deepEqual(G.lookOf({ ...base(), look: null }), { ti: "", fr: "", bg: "" });
  assert.deepEqual(G.lookOf({}), { ti: "", fr: "", bg: "" });
  // La scheda di un altro (senza profilo) basta che usi id conosciuti.
  assert.deepEqual(G.cleanLook({ ti: "veterano", fr: "oro", bg: "fuoco" }), { ti: "veterano", fr: "oro", bg: "fuoco" });
  assert.deepEqual(G.cleanLook({ ti: "<b>", fr: 5, bg: "inesistente" }), { ti: "", fr: "", bg: "" });
  assert.deepEqual(G.cleanLook(null), { ti: "", fr: "", bg: "" });
  // Un titolo non può finire in cornice.
  assert.deepEqual(G.cleanLook({ fr: "veterano" }), { ti: "", fr: "", bg: "" });
});

test("lookRecord: solo le voci scelte; niente se è tutto di partenza", () => {
  assert.equal(G.lookRecord(base()), undefined);
  const p = { ...base(), goals: { esordio: 1, vittoria50: 1 }, look: { ti: "esordiente", fr: "oro", bg: "" } };
  assert.deepEqual(G.lookRecord(p), { ti: "esordiente", fr: "oro" });
  assert.equal(G.lookRecord({ ...p, goals: {} }), undefined, "senza gli obiettivi la scelta non vale");
});

test("afterGame: la serie di vittorie cresce, la sconfitta la azzera, la migliore resta", () => {
  let p = base();
  p = G.afterGame(p, true); p = G.afterGame(p, true);
  assert.deepEqual([p.ws, p.bs], [2, 2]);
  p = G.afterGame(p, true);
  assert.deepEqual([p.ws, p.bs], [3, 3]);
  p = G.afterGame(p, false);
  assert.deepEqual([p.ws, p.bs], [0, 3]);
  p = G.afterGame(p, true);
  assert.deepEqual([p.ws, p.bs], [1, 3]);
  assert.deepEqual(G.newGoals({ ...base(), bs: 3 }).map((g) => g.id), ["serie3"]);
  assert.equal(G.afterGame({ ws: "x" }, true).ws, 1, "un contatore guasto riparte da zero");
});

test("rewardText dice cosa si guadagna", () => {
  assert.equal(G.rewardText({ kind: "title", id: "veterano" }), "Titolo «Senza vita sociale»");
  assert.equal(G.rewardText({ kind: "frame", id: "oro" }), "Cornice Oro");
  assert.equal(G.rewardText({ kind: "bg", id: "notte" }), "Sfondo Carta nera");
});

test("in rete: i totali sommano locale e online; le voci in più viaggiano solo se ci sono", () => {
  // Un profilo senza nulla di nuovo scrive lo stesso record di sempre.
  assert.deepEqual(G.publicProfileRecord({ name: "Anna", avatar: 3, games: 4, wins: 2, rounds: 9, jolly: 1 }), { n: "Anna", a: 3, g: 4, w: 2, r: 9, j: 1 });
  const p = { ...base(), name: "Anna", avatar: 3, games: 4, og: 6, wins: 2, ow: 3, rounds: 9, or: 11, jolly: 1, fw: 2, bs: 3, ng: 5, look: { ti: "veterano", fr: "", bg: "notte" } };
  const rec = G.publicProfileRecord(p);
  assert.deepEqual(rec, { n: "Anna", a: 3, g: 10, w: 5, r: 20, j: 1, og: 6, ow: 3, fw: 2, bs: 3, ng: 5, lk: { ti: "veterano", bg: "notte" } });
  // Chi legge (anche un profilo scritto da altri) riceve numeri e id ripuliti.
  const back = G.cleanPublicProfile(rec);
  assert.deepEqual([back.games, back.wins, back.rounds, back.og, back.ow, back.fw, back.bs, back.ng], [10, 5, 20, 6, 3, 2, 3, 5]);
  assert.deepEqual(back.look, { ti: "veterano", fr: "", bg: "notte" });
  const evil = G.cleanPublicProfile({ n: "X", a: 1, lk: { ti: "<img onerror=1>", fr: "x".repeat(40), bg: 7 }, og: -3, ng: 1e9 });
  assert.deepEqual(evil.look, { ti: "", fr: "", bg: "" });
  assert.deepEqual([evil.og, evil.ng], [0, 99]);
  assert.deepEqual(G.cleanPublicProfile({ n: "Vecchio", a: 1, g: 3 }).look, { ti: "", fr: "", bg: "" }, "una versione vecchia non manda la scheda");
});

test("ogni obiettivo ha un disegno, diverso dagli altri, e app.js lo sa disegnare", () => {
  const app = readFileSync(new URL("tools/app.js", root), "utf8");
  const block = app.slice(app.indexOf("const GOAL_ICONS = {"), app.indexOf("/** Il disegno di un obiettivo come nodo SVG."));
  const drawn = new Set([...block.matchAll(/^\s{2}([a-z]+): '/gm)].map((m) => m[1]));
  const keys = G.GOALS.map((g) => g.icon);
  assert.ok(keys.every((k) => typeof k === "string" && /^[a-z]{2,12}$/.test(k)), "ogni obiettivo ha il nome di un disegno");
  assert.equal(new Set(keys).size, keys.length, "nessun disegno si ripete");
  for (const k of keys) assert.ok(drawn.has(k), `app.js disegna «${k}»`);
});

test("i titoli sono brevi (stanno nella scheda) e uguali per tutti i generi; ogni obiettivo ha un nome e una cosa da fare", () => {
  for (const t of G.LOOK_TITLES) assert.ok(t.name.length <= 20, `«${t.name}» sta nella scheda`);
  const names = G.GOALS.map((g) => g.name);
  assert.equal(new Set(names).size, names.length, "nomi degli obiettivi tutti diversi");
  const titles = G.LOOK_TITLES.map((t) => t.name);
  assert.equal(new Set(titles).size, titles.length, "titoli tutti diversi");
  for (const g of G.GOALS) assert.ok(g.name.length >= 5 && g.name.length <= 30 && g.text.length >= 8, `«${g.name}» ha nome e istruzioni`);
});

test("partite perse e carte mie: valori derivati", () => {
  const p = { ...base(), games: 7, wins: 2, og: 5, ow: 1 };
  assert.equal(G.goalValue("tl", p), 9, "perse = giocate (7+5) meno vinte (2+1)");
  assert.equal(G.goalValue("tl", { ...base(), games: 1, wins: 5 }), 0, "mai sotto zero");
  assert.equal(G.goalValue("cc", p, { cc: 23 }), 23);
  assert.equal(G.goalValue("cc", p), 0);
  assert.equal(G.goalValue("kx", { ...base(), kx: 2 }), 2, "espulsioni fatte");
  assert.equal(G.goalValue("ke", { ...base(), ke: 1 }), 1, "espulsioni subite");
  assert.equal(G.goalValue("sh", { ...base(), sh: 3 }), 3, "combinazioni condivise");
});

test("ogni premio (tranne quelli di partenza) lo dà un obiettivo, uno solo; ogni cornice e sfondo ha il suo disegno nel CSS", () => {
  const css = readFileSync(new URL("tools/design-v2.css", root), "utf8");
  const given = G.GOALS.map((g) => `${g.reward.kind}:${g.reward.id}`);
  assert.equal(new Set(given).size, given.length, "nessun premio dato da due obiettivi");
  for (const kind of ["title", "frame", "bg"]) {
    const ids = G.LOOK_KINDS[kind].map((r) => r.id).filter(Boolean);
    for (const id of ids) {
      assert.ok(given.includes(`${kind}:${id}`), `il premio ${kind}:${id} si può ottenere`);
      assert.match(id, /^[a-z]{1,12}$/, `l'id ${id} passa il controllo di rete`);
    }
  }
  for (const f of G.LOOK_FRAMES.filter((x) => x.id)) {
    assert.ok(css.includes(`[data-fr="${f.id}"]`), `cornice ${f.id} nel CSS`);
  }
  for (const b of G.LOOK_BGS.filter((x) => x.id)) {
    assert.ok(css.includes(`.pcs[data-bg="${b.id}"]`), `sfondo ${b.id} nel CSS`);
  }
});

test("ogni obiettivo: id unico, soglia positiva, statistica nota", () => {
  const ids = G.GOALS.map((g) => g.id);
  assert.equal(new Set(ids).size, ids.length, "id unici");
  const known = new Set([...Object.keys(G.PROFILE_COUNTERS), "tg", "tw", "tr", "tl", "dc", "dp", "cc", "games", "wins", "rounds", "jolly", "rest"]);
  for (const g of G.GOALS) {
    assert.ok(g.need > 0 && Number.isInteger(g.need), `${g.id}: soglia`);
    assert.ok(known.has(g.stat), `${g.id}: statistica ${g.stat}`);
    if (g.streak) assert.ok(g.streak in G.PROFILE_COUNTERS && g.stat === "ws", `${g.id}: contatore delle serie`);
  }
  assert.equal(G.GOALS.length, 40);
  // L'ultimo si sblocca completando tutti gli altri: la soglia è il loro numero.
  const last = G.GOALS[G.GOALS.length - 1];
  assert.deepEqual([last.id, last.stat, last.once, last.need], ["completo", "rest", true, G.GOALS.length - 1]);
});

test("obiettivi cumulabili: si rifanno e il contatore sale, tranne quelli che si fanno una volta sola", () => {
  const p = { ...base(), games: 25, wins: 3 };
  const by = Object.fromEntries(G.goalStates(p).map((s) => [s.goal.id, s]));
  assert.deepEqual([by.habitue.times, by.habitue.value, by.habitue.need], [2, 5, 10], "25 partite: due volte «Gioca 10 partite» e 5 su 10 alla prossima");
  assert.deepEqual([by.veterano.times, by.veterano.value], [0, 25], "50 partite non ancora raggiunte: avanzamento normale");
  assert.deepEqual([by.esordio.times, by.vittoria1.times], [1, 1], "«la prima volta» si prende una volta sola");
  assert.equal(G.GOALS.find((g) => g.id === "esordio").once, true);
  // Quelli che contano ciò che si possiede (mazzi, carte) non si rifanno: sarebbero solo un altro modo di dire quanti ne hai.
  for (const id of ["esordio", "vittoria1", "autore1", "mazzi3", "mazzi5", "mazzi6", "carte20", "completo"]) assert.equal(G.GOALS.find((g) => g.id === id).once, true, id);
  assert.equal(G.goalStates(base(), { dc: 12 }).find((s) => s.goal.id === "autore1").times, 1);
  assert.equal(G.goalsTotal(p), by.esordio.times + by.habitue.times + by.vittoria1.times + G.goalStates(p).filter((s) => !["esordio", "habitue", "vittoria1"].includes(s.goal.id)).reduce((n, s) => n + s.times, 0));
  assert.equal(G.goalsTotal(base()), 0);
});

test("goalUpdate: festeggia una volta chi si sblocca, segnala chi si rifà e la prima volta non festeggia i conteggi", () => {
  // Profilo di una versione vecchia: nessun conteggio registrato. Si registra tutto senza dire «rifatto».
  const old = { ...base(), games: 25, wins: 3, goals: { esordio: 5, habitue: 5, vittoria1: 5 } };
  const first = G.goalUpdate(old);
  assert.deepEqual(first.again, [], "dopo un aggiornamento non si festeggia il passato");
  assert.ok(first.changed);
  assert.deepEqual(Object.fromEntries(Object.entries(first.gt).filter(([k]) => ["esordio", "habitue", "vittoria1"].includes(k))), { esordio: 1, habitue: 2, vittoria1: 1 });
  // Registrati i conteggi, 5 partite in più: «Gioca 10 partite» sale a ×3, e arriva «Gioca 50»? No: serve ancora.
  const next = { ...old, games: 30, gt: first.gt, goals: { ...old.goals, ...Object.fromEntries(first.fresh.map((g) => [g.id, 6])) } };
  const up = G.goalUpdate(next);
  assert.deepEqual(up.again.map((x) => [x.goal.id, x.times]), [["habitue", 3]]);
  assert.deepEqual(up.fresh, []);
  assert.equal(up.gt.habitue, 3);
  // Senza cambiamenti non c'è niente da scrivere.
  const same = G.goalUpdate({ ...next, gt: up.gt });
  assert.deepEqual([same.fresh, same.again, same.changed], [[], [], false]);
  // Un obiettivo che si sblocca ora è «nuovo», non «rifatto», anche se i numeri lo contano già più volte.
  const jump = G.goalUpdate({ ...base(), gt: {}, games: 30 });
  assert.deepEqual(jump.fresh.map((g) => g.id).sort(), ["esordio", "habitue", "perse10"].sort());
  assert.deepEqual(jump.again, []);
  assert.equal(jump.gt.habitue, 3);
  // Quelli che si fanno una volta sola non risultano mai «rifatti».
  const onceAgain = G.goalUpdate({ ...base(), gt: { esordio: 1 }, goals: { esordio: 1 }, games: 9 });
  assert.deepEqual(onceAgain.again, []);
});

test("i completamenti restano anche se si azzerano le statistiche", () => {
  const reset = { ...base(), ...G.PROFILE_COUNTERS, games: 0, wins: 0, rounds: 0, jolly: 0, gt: { habitue: 3, esordio: 1 }, goals: { habitue: 5, esordio: 5 } };
  const by = Object.fromEntries(G.goalStates(reset).map((s) => [s.goal.id, s]));
  assert.deepEqual([by.habitue.times, by.esordio.times], [3, 1]);
  assert.equal(by.habitue.value, 0);
  assert.equal(G.goalUpdate(reset).changed, false, "azzerare non cancella i completamenti registrati");
});

test("obiettivi «di fila»: contano quante volte la serie ha toccato la soglia e mostrano la serie in corso", () => {
  let p = base();
  for (const won of [true, true, true]) p = G.afterGame(p, won);
  assert.deepEqual([p.ws, p.s3, p.s5, p.s10], [3, 1, 0, 0]);
  p = G.afterGame(p, true); p = G.afterGame(p, true);
  assert.deepEqual([p.ws, p.s3, p.s5], [5, 1, 1], "la serie che continua non rifà il 3");
  p = G.afterGame(p, false);
  for (const won of [true, true, true]) p = G.afterGame(p, won);
  assert.deepEqual([p.ws, p.s3, p.s5, p.bs], [3, 2, 1, 5], "una nuova serie di 3 vale un'altra volta");
  const by = Object.fromEntries(G.goalStates(p).map((s) => [s.goal.id, s]));
  assert.deepEqual([by.serie3.times, by.serie3.value, by.serie3.need], [2, 3, 3]);
  assert.deepEqual([by.serie5.times, by.serie5.value], [1, 3]);
  assert.equal(by.serie10.times, 0);
  // Chi aveva già una serie lunga ma nessun contatore vale come una volta.
  const oldP = { ...base(), bs: 6 };
  assert.deepEqual([G.goalCount(G.GOALS.find((g) => g.id === "serie3"), oldP), G.goalCount(G.GOALS.find((g) => g.id === "serie5"), oldP), G.goalCount(G.GOALS.find((g) => g.id === "serie10"), oldP)], [1, 1, 0]);
});

test("«Hai finito il gioco»: si sblocca con tutti gli altri completati almeno una volta (anche nello stesso controllo)", () => {
  const others = G.GOALS.filter((g) => g.id !== "completo");
  const allButOne = Object.fromEntries(others.slice(1).map((g) => [g.id, 1]));
  const p = { ...base(), goals: allButOne };
  let by = Object.fromEntries(G.goalStates(p).map((s) => [s.goal.id, s]));
  assert.deepEqual([by.completo.reached, by.completo.value, by.completo.need], [false, others.length - 1, others.length]);
  assert.ok(!G.newGoals(p).some((g) => g.id === "completo"));
  // Manca l'ultimo ma i numeri lo raggiungono adesso: sbloccati insieme.
  const first = others[0];
  const reaching = { ...p, ...(first.stat === "tg" ? { games: first.need } : {}) };
  assert.equal(first.id, "esordio");
  assert.deepEqual(G.newGoals(reaching).map((g) => g.id).sort(), ["completo", "esordio"].sort());
  // Tutti sbloccati: il completo è raggiunto, poi registrato non si ripete.
  const all = { ...base(), goals: Object.fromEntries(others.map((g) => [g.id, 1])) };
  assert.deepEqual(G.newGoals(all).map((g) => g.id), ["completo"]);
  assert.equal(G.goalsDone({ ...all, goals: { ...all.goals, completo: 9 } }), G.GOALS.length);
  assert.deepEqual(G.newGoals({ ...all, goals: { ...all.goals, completo: 9 } }), []);
  assert.equal(G.rewardText(G.GOALS.at(-1).reward), "Titolo «Maniaco del 100%»");
});

test("i contatori nuovi sono collegati: espulsioni fatte e subite, combinazioni condivise", () => {
  const app = readFileSync(new URL("tools/app.js", root), "utf8");
  const share = readFileSync(new URL("tools/share.js", root), "utf8");
  assert.equal((app.match(/bumpStat\("kx"\)/g) ?? []).length, 2, "chi espelle (dalla sala d'attesa e dalla partita)");
  assert.match(app, /if \(m\.type === "kicked"\) \{\s*bumpStat\("ke"\);/, "chi viene espulso");
  assert.match(app, /if \(!p\.isBot\) bumpStat\("kx"\)/, "togliere un bot non è un'espulsione");
  assert.match(share, /if \(how !== "cancel"\) bumpStat\("sh"\)/, "condividere (non annullare) l'immagine");
  assert.match(app, /cc: c\.white\.length \+ c\.black\.length/, "le carte mie");
});

test("sfondi e cornici dei premi stanno nello stile dell'app: solo toni caldi o neutri (inchiostro, carta, arancio), niente blu, verdi freddi o rosa", () => {
  const css = readFileSync(new URL("tools/design-v2.css", root), "utf8");
  const a = css.indexOf("/* Sfondi e cornici dei premi"), b = css.indexOf("/* Profilo: la scheda con il personaggio");
  assert.ok(a > 0 && b > a, "blocco trovato");
  const block = css.slice(a, b);
  const colors = [];
  for (const m of block.matchAll(/#([0-9a-f]{6}|[0-9a-f]{3})\b/gi)) {
    const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join("") : m[1];
    colors.push([parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), m[0]]);
  }
  for (const m of block.matchAll(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/g)) colors.push([+m[1], +m[2], +m[3], m[0]]);
  assert.ok(colors.length > 30, "colori trovati: " + colors.length);
  for (const [r, g, bl, label] of colors) {
    const mx = Math.max(r, g, bl), mn = Math.min(r, g, bl), d = mx - mn;
    if (d < 24) continue;   // neutri (nero, grigio, carta)
    let h = mx === r ? ((g - bl) / d) % 6 : mx === g ? (bl - r) / d + 2 : (r - g) / d + 4;
    h = (h * 60 + 360) % 360;
    assert.ok(h <= 75 || h >= 350, `${label} (tinta ${Math.round(h)}°) fuori dalla famiglia dell'app`);
  }
});

test("i nomi dei premi estetici sono unici e in tono (niente nomi da videogioco)", () => {
  const names = [...G.LOOK_FRAMES, ...G.LOOK_BGS].filter((x) => x.id).map((x) => x.name);
  assert.equal(new Set(names).size, names.length, "nomi unici");
  for (const bad of ["Neon", "Aurora", "Diamante", "Ghiaccio", "Abisso", "Giungla", "Rovi", "Rete", "Fulmine", "Notte", "Tramonto", "Ciliegia", "Fuoco"]) assert.ok(!names.includes(bad), bad);
});
