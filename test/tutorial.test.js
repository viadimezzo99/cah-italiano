// Il tutorial guidato (tools/tutorial.js): la struttura dei passi. Il giro vero, nel browser, lo provano le prove a mano; qui si controlla che ogni passo
// sia ben formato (si può avanzare, ha un testo, il bersaglio è di un tipo che il riflettore capisce) e che il giro tocchi tutte le schermate dell'app.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { webcrypto } from "node:crypto";
import vm from "node:vm";

if (!globalThis.crypto) globalThis.crypto = webcrypto;
// Il file ascolta il ridimensionamento della finestra: basta una finestra finta (ogni file di prova gira in un processo suo).
/** @type {any} */ (globalThis).window = { addEventListener() {}, innerWidth: 390, innerHeight: 844 };
const root = new URL("../", import.meta.url);
const load = (files) => files.map((f) => readFileSync(new URL(f, root), "utf8").replace(/^export /gm, "").replace(/^import .*$/gm, "")).join("\n");
vm.runInThisContext(load(["tools/room.js", "tools/friends.js", "tools/goals.js", "tools/tutorial.js"]) + `
globalThis.__T = { steps: tutorialSteps(), GOALS };`);
const { steps, GOALS } = /** @type {any} */ (globalThis).__T;
const titles = steps.map((/** @type {any} */ s) => s.title);

test("ogni passo ha titolo e testo, e si può andare avanti (Avanti oppure il gesto che lo completa)", () => {
  for (const s of steps) {
    assert.ok(typeof s.title === "string" && s.title.length > 0, "titolo");
    assert.ok(typeof s.text === "string" && s.text.length > 10, `testo di «${s.title}»`);
    assert.ok(s.ok || typeof s.until === "function", `«${s.title}» non ha né Avanti né un gesto che lo completa`);
    if (s.pass) assert.ok(s.hint && typeof s.until === "function" && !s.ok, `«${s.title}»: un passo "fai tu" ha il suggerimento e aspetta il gesto`);
  }
});

test("i testi stanno nella scheda anche su un telefono piccolo", () => {
  for (const s of steps) assert.ok(s.text.length <= 460, `«${s.title}» è lungo ${s.text.length} caratteri`);
});

test("il bersaglio è un selettore, una funzione, un elemento o una lista di queste cose", () => {
  for (const s of steps) {
    if (s.target === undefined) continue;
    const kinds = Array.isArray(s.target) ? s.target : [s.target];
    assert.ok(kinds.length > 0, `«${s.title}»: lista vuota`);
    for (const k of kinds) assert.ok(typeof k === "string" || typeof k === "function", `«${s.title}»: bersaglio di tipo ${typeof k}`);
  }
});

test("il giro: prima la partita di prova, poi le carte, l'online, il profilo con obiettivi e amici, le impostazioni, e finisce con il saluto", () => {
  assert.equal(steps.length, 60);
  assert.equal(titles[0], "Benvenuto!");
  assert.equal(titles.at(-1), "Tutto qui!");
  const at = (/** @type {string} */ t, from = 0) => { const i = titles.indexOf(t, from); assert.ok(i >= 0, `manca «${t}»`); return i; };
  const fine = at("Come si esce");
  const resto = at("Ora il resto dell'app");
  assert.equal(resto, fine + 2 - 1, "dopo la partita di prova parte il resto dell'app");
  const carte = at("I mazzi", resto), online = at("Crea una stanza", carte), profilo = at("Il tuo ID", online), ob = at("Gli obiettivi", profilo), am = at("Aggiungi un amico", ob),
    imp = at("Tema, font e dimensioni", am), tut = at("Il tutorial", imp);
  assert.ok(resto < carte && carte < online && online < profilo && profilo < ob && ob < am && am < imp && imp < tut && tut === titles.length - 2, "l'ordine delle schermate");
  for (const t of ["Nuovo mazzo e Ricevi mazzo", "Cerca e filtra", "Aggiungi una carta", "Opzioni del mazzo", "Stanze degli altri", "Con un codice", "La sala d'attesa",
    "Cambia personaggio", "Personalizza la scheda", "Sfondo, cornice e titolo", "Si possono rifare", "La lista degli amici", "Audio", "Animazioni e aggiornamenti", "Round speciali"]) at(t);
});

test("il tutorial dice quanti obiettivi ci sono e che si possono rifare", () => {
  const s = steps.find((/** @type {any} */ x) => x.title === "Gli obiettivi");
  assert.ok(s.text.includes(`Sono ${GOALS.length}`), "il numero viene dall'elenco vero");
  assert.match(steps.find((/** @type {any} */ x) => x.title === "Si possono rifare").text, /rifare/);
});
