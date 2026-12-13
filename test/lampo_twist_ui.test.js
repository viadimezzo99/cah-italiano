// Lampo come round speciale e fine di «Vince la peggiore»: l'interfaccia non ha più né la scelta della stanza né il round «peggiore».
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");

test("l'app ha il Lampo tra i round speciali e non ha più «Vince la peggiore» né la scelta Lampo della stanza", () => {
  const app = src("tools/app.js");
  assert.match(app, /fast: \{ name: "Lampo", phrase: "lampo"/);
  assert.ok(!app.includes("worst") && !app.includes("Vince la peggiore") && !app.includes("DOWN_SVG"), "niente più «peggiore»");
  for (const gone of ["setFast", "FAST_RULE", "fastHint", "fastChoice", 'key: "fast"', "⚡ Lampo", "rule-note"]) assert.ok(!app.includes(gone), `non c'è più ${gone}`);
  for (const f of ["tools/room.js", "types/cah.d.ts", "tools/tutorial.js"]) {
    const t = src(f);
    assert.ok(!/setFast|fastChoice|fast\?: boolean/.test(t), `${f}: niente più opzione Lampo della stanza`);
    assert.ok(!/vince la peggiore/i.test(t), `${f}: niente più «vince la peggiore»`);
  }
  assert.ok(/Lampo/.test(src("tools/tutorial.js")), "il tutorial parla del Lampo tra i round speciali");
});

test("in locale il Lampo c'è solo con una persona: più persone si passano il telefono e nessuno è più veloce", () => {
  const app = src("tools/app.js");
  assert.match(app, /const localTwistsOffered = \(\/\*\* @type \{number\} \*\/ humans\) => \(humans > 1 \? TWISTS\.filter\(\(k\) => k !== "fast"\) : \[\.\.\.TWISTS\]\)/);
  assert.match(app, /twistKinds: localTwistKinds\(c\.twistKinds, c\.names\.length\)/, "la partita parte con le varianti che valgono per quante persone giocano");
  assert.match(app, /twistKindsRow\(localTwistKinds\(cfg\.twistKinds\), [^\n]*localTwistsOffered\(cfg\.names\.length\)\)/, "e la scelta non offre il Lampo");
});

test("il Lampo vale anche in locale: avviso a fine turno e conteggio dei round Lampo vinti", () => {
  const app = src("tools/app.js");
  assert.match(app, /if \(!s\.fast \|\| !f\) return;/, "l'avviso non dipende più dall'online");
  assert.match(app, /s\.fast && s\.fastResult\?\.won && s\.fastResult\.id === \(online \? me : last\.id\)/);
});
