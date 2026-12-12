// Profilo semplificato: niente obiettivi né personalizzazione della scheda, un solo foglio a tondi per scegliere il personaggio (anche per i bot),
// scheda con il personaggio al centro, e in rete viaggiano solo i quattro numeri di sempre.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const root = new URL("../", import.meta.url);
const read = (f) => readFileSync(new URL(f, root), "utf8");
const app = read("tools/app.js");
const css = read("tools/design-v2.css");

/** Il corpo di una funzione di tools/app.js, dalla sua riga fino alla graffa di chiusura che sta a inizio riga. */
const fn = (name) => {
  const i = app.indexOf(`function ${name}(`);
  assert.ok(i >= 0, `manca ${name}`);
  return app.slice(i, app.indexOf("\n}\n", i) + 3);
};

test("gli obiettivi non ci sono più: né file, né pezzi di interfaccia, né stile, né contatori", () => {
  assert.throws(() => read("tools/goals.js"), /ENOENT/);
  assert.ok(!/goals\.js/.test(read("tools/build_web.py")) && !/goals\.js/.test(read("tsconfig.web.json")));
  for (const word of ["openGoals", "checkGoals", "announceGoals", "GOAL_ICONS", "goalIcon", "prizeSwatch", "applyLook", "lookTitle", "moreNums", "cleanLook", "lookRecord", "goalsDone", "PROFILE_COUNTERS"])
    assert.ok(!app.includes(word), `${word} è rimasto in app.js`);
  assert.ok(!/bumpStat\("(kx|ke|sh|jp)"\)/.test(app + read("tools/share.js")), "contatori degli obiettivi rimasti");
  assert.ok(!/\.goal\b|\.goals|\.look-|\.prize-sw|data-fr|data-bg|\.pcs-title|\.pcs-more|\.prof-av|\.prof-bio/.test(css), "stili degli obiettivi o della personalizzazione rimasti");
});

test("il profilo ha solo nome, amici, ID, la scheda e il pulsante per cambiare personaggio", () => {
  const f = fn("openProfile");
  for (const label of ["Nome", "Amici", "Il tuo ID per gli amici", "La tua scheda"]) assert.ok(f.includes(`"${label}"`), label);
  assert.ok(f.includes("Cambia personaggio") && f.includes("Azzera statistiche"));
  for (const gone of ["Obiettivi", "Statistiche\"", "statRows", "look-box", "stepper", "paintLook", "Avatar precedente"]) assert.ok(!f.includes(gone), `rimasto: ${gone}`);
  assert.ok(f.includes("avatarSheet("), "il personaggio si sceglie dal foglio a tondi");
});

test("il foglio a tondi è uno solo: lo usano i bot e il profilo", () => {
  const sheet = fn("avatarSheet");
  assert.ok(/class: "botpick"/.test(sheet) && /bot-grid/.test(sheet) && /aria-pressed/.test(sheet), "tondi, griglia e personaggio scelto");
  assert.ok(/const pickBot = .*avatarSheet\(/.test(app), "pickBot passa dallo stesso foglio");
  assert.ok(/taken/.test(sheet) && /current/.test(sheet));
  // i fogli: dei bot spegne chi c'è già; del profilo segna quello in uso e non spegne nessuno.
  assert.ok(/pickBot = \(taken, onPick\) => avatarSheet\(\{ title: "Aggiungi un bot"[^]*taken/.test(app));
  assert.ok(/avatarSheet\(\{ title: "Il tuo personaggio"[^]*current: loadProfile\(\)\.avatar/.test(app));
});

test("la scheda del profilo ha il personaggio al centro, il nome centrato e i quattro numeri", () => {
  const f = fn("openProfile");
  assert.ok(/class: "pcs pcs-me"/.test(f) && /class: "pcs-face"/.test(f) && /mainNums\(stats\)/.test(f));
  assert.ok(/\.pcs-me \{[^}]*align-items: center[^}]*text-align: center/.test(css), "scheda centrata");
  assert.ok(/\.pcs-me \.pcs-face img \{[^}]*margin: 0 auto/.test(css), "personaggio centrato");
  assert.ok(/button\.botpick\.on \.bp-face/.test(css), "il personaggio in uso ha il suo segno nel selettore");
});

test("in rete viaggiano solo partite, vittorie, round e Memory: il profilo e la stanza ignorano il resto", () => {
  const ctx = {};
  vm.createContext(ctx);
  const load = (f) => read(f).replace(/^export /gm, "").replace(/^import .*$/gm, "");
  vm.runInContext(load("tools/room.js") + "\n" + load("tools/friends.js") + "\nthis.__F = { cleanPublicProfile, publicProfileRecord };", ctx);
  const plain = (v) => JSON.parse(JSON.stringify(v));   // l'oggetto nasce in un altro contesto: si confronta per valori
  const cleanPublicProfile = (r) => plain(ctx.__F.cleanPublicProfile(r)), publicProfileRecord = (p) => plain(ctx.__F.publicProfileRecord(p));
  const rec = publicProfileRecord({ name: "Anna", avatar: 3, games: 4, wins: 2, rounds: 10, jolly: 1, og: 6, ow: 3, or: 20, fw: 2, bs: 4, ng: 7, look: { ti: "veterano", fr: "oro", bg: "" } });
  assert.deepEqual(rec, { n: "Anna", a: 3, g: 10, w: 5, r: 30, j: 1 }, "i totali sommano locale e online; nient'altro");
  const back = cleanPublicProfile({ n: "Anna", a: 3, g: 10, w: 5, r: 30, j: 1, og: 6, ow: 3, fw: 2, bs: 4, ng: 7, lk: { ti: "veterano" }, on: true, t: 5 });
  assert.deepEqual(Object.keys(back).sort(), ["avatar", "games", "jolly", "name", "on", "rounds", "seen", "wins"]);
});
