// Carta jolly: la casella di testo è vera, visibile e fissata in cima; il testo compare anche sulla carta nera.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const app = readFileSync(new URL("tools/app.js", root), "utf8");
const css = readFileSync(new URL("tools/design-v2.css", root), "utf8");

test("jolly: la casella di testo è visibile (non più un campo nascosto di un pixel)", () => {
  assert.ok(!/\.jolly-keys/.test(app) && !/jolly-keys/.test(css), "il vecchio campo nascosto non c'è più");
  assert.match(app, /k\.className = "jolly-input"/, "il campo del jolly");
  assert.match(app, /class: "jolly-bar", role: "group"/, "la barra con il campo, il conteggio e Fatto");
  assert.match(app, /class: "jb-done"/, "il pulsante Fatto chiude la tastiera");
  assert.match(app, /k\.placeholder = /, "il campo dice cosa scrivere");
  const bar = css.match(/\.jolly-bar \{[^}]*\}/)?.[0] ?? "";
  assert.match(bar, /position: fixed/);
  assert.match(bar, /top: 0/, "sta in cima, dove la tastiera non arriva");
  const input = css.match(/\.jolly-input \{[^}]*\}/)?.[0] ?? "";
  assert.ok(input && !/opacity: 0|pointer-events: none|width: 1px/.test(input), "il campo si vede e si tocca");
  assert.match(input, /font-size: 16px/, "16 px: la pagina non fa zoom toccandolo");
});

test("jolly: la casella sta fuori da #app, sparisce quando il jolly non serve più e il testo compare sulla carta", () => {
  assert.match(app, /document\.body\.append\(jollyBar\)/, "fuori da #app: ridisegnare la partita non la toglie");
  // Si toglie: deselezionando il jolly, nel giudizio / Memory / fine partita, uscendo dalla partita.
  assert.match(app, /if \(!selected\.includes\(JOLLY\)\) \{ jollyDraft = ""; closeJollyKeyboard\(\); \}/);
  assert.match(app, /\} else if \(jollyBar \|\| jollyDraft\) \{ jollyDraft = ""; closeJollyKeyboard\(\); \}/);
  assert.match(app, /function dropGameOverlays\(fade = false\) \{[^}]*closeJollyKeyboard\(\)/);
  // La carta nera mostra il posto del testo anche vuoto.
  assert.match(css, /\.jolly-typed\.empty \{[^}]*border: 2px dashed/);
  assert.match(css, /\.jolly-typed\.empty::after \{ content: "scrivi qui"/);
  // Ogni tasto aggiorna la carta e il conteggio.
  assert.match(app, /k\.addEventListener\("input", \(\) => \{ jollyDraft = k\.value;[\s\S]*?updateJollyPreview\(\)/);
});
