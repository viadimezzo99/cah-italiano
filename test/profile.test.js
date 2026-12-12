// Profilo: scheda con il personaggio al centro, un solo foglio a tondi per scegliere il personaggio (anche per i bot), e i premi degli obiettivi
// in una finestra di modifica che mostra solo ciò che è sbloccato (niente pulsantini nel profilo).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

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

test("il profilo ha nome, amici, ID, la scheda, due pulsanti e la riga Obiettivi: niente pulsantini dei premi", () => {
  const f = fn("openProfile");
  for (const label of ["Nome", "Amici", "Il tuo ID per gli amici", "La tua scheda"]) assert.ok(f.includes(`"${label}"`), label);
  for (const want of ["Cambia personaggio", "Personalizza la scheda", "Obiettivi", "Azzera statistiche", "goals-btn"]) assert.ok(f.includes(want), `manca: ${want}`);
  for (const gone of ["look-chips", "chip", "LOOK_KIND_LABEL", "statRows", "slist", "stepper", "Avatar precedente", "🔒"]) assert.ok(!f.includes(gone), `rimasto nel profilo: ${gone}`);
  assert.ok(f.includes("avatarSheet(") && f.includes("openLookEditor("));
});

test("il foglio a tondi è uno solo: lo usano i bot e il profilo", () => {
  const sheet = fn("avatarSheet");
  assert.ok(/class: "botpick"/.test(sheet) && /bot-grid/.test(sheet) && /aria-pressed/.test(sheet), "tondi, griglia e personaggio scelto");
  assert.ok(/taken/.test(sheet) && /current/.test(sheet));
  assert.ok(/pickBot = \(taken, onPick\) => avatarSheet\(\{ title: "Aggiungi un bot"[^]*taken/.test(app), "pickBot passa dallo stesso foglio");
  assert.ok(/avatarSheet\(\{ title: "Il tuo personaggio"[^]*current: loadProfile\(\)\.avatar/.test(app));
});

test("la scheda del profilo ha il personaggio al centro, il nome centrato, i numeri e il titolo", () => {
  const f = fn("profileCard");
  assert.ok(/class: "pcs pcs-me/.test(f) && /class: "pcs-face"/.test(f) && /mainNums\(stats\)/.test(f) && /lookTitle\(look\)/.test(f) && /applyLook\(card, look\)/.test(f));
  assert.ok(/\.pcs-me \{[^}]*align-items: center[^}]*text-align: center/.test(css), "scheda centrata");
  assert.ok(/\.pcs-me \.pcs-face img \{[^}]*margin: 0 auto/.test(css), "personaggio centrato");
  assert.ok(/button\.botpick\.on \.bp-face/.test(css), "il personaggio in uso ha il suo segno nel selettore");
});

test("la finestra «Personalizza la scheda» mostra solo i premi sbloccati, disegnati come saranno", () => {
  const f = fn("openLookEditor");
  assert.ok(f.includes("unlockedRewards(q)") && /filter\(\(r\) => open\[kind\]\.has\(r\.id\)\)/.test(f), "solo ciò che è sbloccato");
  assert.ok(!/(^|[^n])locked|🔒|aria-disabled/.test(f), "nessuna voce bloccata nella finestra");
  for (const label of ["Sfondo", "Cornici ed effetti", "Titolo", "Vedi gli obiettivi", "Fatto"]) assert.ok(f.includes(`"${label}"`), label);
  assert.ok(/class: "pcs pcs-sw"/.test(f) && /profileCard\(true/.test(f), "riquadri come la scheda vera e anteprima viva");
  assert.ok(f.includes("leaveProfile()"), "passando agli obiettivi il profilo sotto si chiude (non se ne accumulano due)");
  // lo stile dei riquadri è quello della scheda vera: stessi data-bg / data-fr
  assert.ok(/\.pcs\[data-bg="brace"\]/.test(css) && /\[data-fr="neon"\]/.test(css) && /\.pcs\.pcs-sw/.test(css) && /\.look-tile/.test(css));
});

test("i tondi dei disegni degli obiettivi non hanno riempimento (il trofeo non si sposta)", () => {
  assert.ok(/\.goal-ic \{[^}]*padding: 0/.test(css), "il tondo non ha riempimento");
  assert.ok(!/goal-ic (mini|big)|\.goal-ic\.(mini|big)/.test(app + css), "i vecchi modificatori .mini/.big ereditavano il riempimento delle carte piccole");
  assert.ok(/\.goal-ic\.ic-s/.test(css) && /\.goal-ic\.ic-l/.test(css));
});
