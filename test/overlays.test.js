// Le schermate che stanno sopra la partita (passaggio del telefono, intermezzo tra i round, apertura) devono restare fuori dal disegno
// della partita e non lasciare tocchi liberi. Sono regole di costruzione che si rompono senza che nessuno se ne accorga: qui le fissiamo.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const SRC = readFileSync(new URL("../tools/app.js", import.meta.url), "utf8");

/** Testo della funzione `nome` (dalla sua riga fino alla `}` a inizio riga). */
function funzione(nome) {
  const i = SRC.search(new RegExp(`^function ${nome}\\(`, "m"));
  assert.ok(i >= 0, `manca la funzione ${nome}`);
  const fine = SRC.indexOf("\n}\n", i);
  return SRC.slice(i, fine + 3);
}

test("passaggio del telefono: sta nel body, fuori dal disegno della partita", () => {
  // Ogni volta che un bot risponde la partita si ridisegna: se la schermata ne facesse parte ricomincerebbe da capo e un tocco andrebbe perso.
  assert.equal(SRC.split('class: "curtain"').length - 1, 1, "la schermata va costruita in un posto solo");
  assert.match(funzione("syncCurtain"), /class: "curtain"/);
  assert.match(funzione("syncCurtain"), /document\.body\.append\(curtainEl\)/);
  assert.match(funzione("syncCurtain"), /curtainFor === id\) return/, "se è già sullo schermo per lo stesso giocatore non si ricostruisce");
  assert.doesNotMatch(funzione("render"), /class: "curtain"/);
});

test("uscendo dalla partita le schermate sopra la partita si tolgono", () => {
  for (const f of ["setup", "cardsScreen", "renderWinner"]) assert.match(funzione(f), /dropGameOverlays\(\)/, `${f} deve togliere le schermate`);
  assert.match(funzione("render"), /dropGameOverlays\(\)/);
  assert.match(funzione("dropGameOverlays"), /dropCurtain\(\)[\s\S]*dropRoundIntro\(\)/);
});

test("apertura: nessun tocco passa finché dura, e si sblocca sempre", () => {
  const f = funzione("playIntro");
  assert.match(f, /intro-shield/);
  assert.match(f, /setAttribute\("inert", ""\)/);
  assert.match(f, /removeAttribute\("inert"\)/);
  assert.match(f, /setTimeout\(release, holdMs\)/, "anche se l'animazione non finisce lo schermo non resta bloccato");
  // Le carte della home non partono finché il marchio non è salito sopra la prima: prima gli passerebbe sopra.
  assert.match(SRC, /INTRO_DEAL_AT = (\d+)/);
  const [, fly] = SRC.match(/INTRO_FLY_AT = (\d+)/);
  const [, deal] = SRC.match(/INTRO_DEAL_AT = (\d+)/);
  assert.ok(Number(deal) >= Number(fly) + 250, "le carte devono iniziare dopo che il marchio è partito");
});

test("intermezzo tra i round: parte a ogni nuovo round, non al primo della partita", () => {
  assert.match(funzione("nextRound"), /roundIntroPending = true/);
  // Online: solo se c'era già uno stato precedente (il primo round e i rientri non hanno l'intermezzo).
  assert.match(SRC, /roundIntroPending = !!prev;/);
  assert.doesNotMatch(funzione("start"), /roundIntroPending = true/);
  // Non copre il passaggio del telefono, né la partita di prova del tutorial, né chi ha tolto i movimenti.
  assert.match(funzione("render"), /const rt = roundIntroPending && s\.phase === "playing" && !curtain && !practice && motionOn\(\);/);
  // Non blocca i tocchi.
  const css = readFileSync(new URL("../tools/web_template.html", import.meta.url), "utf8");
  assert.match(css, /\.rt \{[^}]*pointer-events: none/);
});
