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
  for (const f of ["setup", "cardsScreen", "renderWinner"]) assert.match(funzione(f), /dropGameOverlays\((true)?\)/, `${f} deve togliere le schermate`);
  assert.match(funzione("render"), /dropGameOverlays\(\)/);
  assert.match(funzione("dropGameOverlays"), /dropCurtain\(\)[\s\S]*dropRoundIntro\(/);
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
  assert.match(funzione("nextRound"), /roundIntroPending = !!veil/);
  // Online: solo se c'era già uno stato precedente (il primo round e i rientri non hanno l'intermezzo).
  assert.match(SRC, /roundIntroPending = !!prev;/);
  assert.doesNotMatch(funzione("start"), /roundIntroPending = (true|!!veil)/);
  // Non copre il passaggio del telefono, né la partita di prova del tutorial, né chi ha tolto i movimenti, e serve un velo già chiuso.
  assert.match(funzione("render"), /const rt = roundIntroPending && s\.phase === "playing" && !curtain && !practice && motionOn\(\) && !!veil;/);
  // Non blocca i tocchi.
  const css = readFileSync(new URL("../tools/web_template.html", import.meta.url), "utf8");
  assert.match(css, /\.rt \{[^}]*pointer-events: none/);
});

test("intermezzo tra i round: il velo si chiude prima del cambio, il cambio non si vede", () => {
  // Il nuovo round si disegna solo a velo chiuso: render e nextRound aspettano.
  assert.match(funzione("render"), /if \(veil && !veil\.full\)[^;]*veil\.waiting\.push\(render\)/);
  assert.match(funzione("nextRound"), /veilWhenClosed\(go\)/);
  assert.match(funzione("veilWhenClosed"), /veil\.waiting\.push\(fn\)/);
  // La chiusura parte prima della fine della pausa (non resta fermo), in locale e online.
  const programmi = SRC.match(/scheduleRoundVeil\(s\.round \+ 1, (LOCAL_ROUND_PAUSE_MS|roundPause)\)/g) || [];
  assert.equal(programmi.length, 2, "il velo va programmato in locale e online");
  // Un disegno in più mentre il velo si apre (un bot risponde, arriva uno stato online) non lo interrompe a metà.
  assert.match(funzione("render"), /veil && !rt && !veil\.opening\) dropRoundIntro\(true\)/);
  assert.match(funzione("openRoundVeil"), /v\.opening = true/);
  // Il velo c'è online e in locale con una persona sola (e i bot); con più persone sullo stesso telefono no: c'è già il passaggio del telefono.
  assert.match(SRC, /const veilAllowed = \(\) => motionOn\(\) && !practice && \(!!online \|\| humanIds\(\)\.length <= 1\);/);
  assert.match(funzione("closeRoundVeil"), /!veilAllowed\(\)/);
  assert.match(funzione("scheduleRoundVeil"), /!veilAllowed\(\)/);
  // Sul finale resta chiuso un secondo in più, e in quel tempo i tocchi non passano (le carte non sono ancora entrate).
  const [, hold] = SRC.match(/VEIL_HOLD_MS = (\d+)/);
  assert.ok(Number(hold) >= 1000);
  assert.match(SRC, /VEIL_REVEAL_MS = 620 \+ VEIL_HOLD_MS/);
  assert.match(SRC, /VEIL_LIFT_AT = 560 \+ VEIL_HOLD_MS/);
  assert.match(funzione("openRoundVeil"), /pointerEvents = "auto"/);
  // Se qualcosa si inceppa il velo si toglie da solo.
  assert.match(funzione("closeRoundVeil"), /VEIL_FAIL_MS/);
  // La scritta sparisce prima che la carta nera entri (la carta parte dopo VEIL_REVEAL_MS).
  const f = funzione("openRoundVeil");
  assert.match(f, /delay: VEIL_REVEAL_MS - 180/);
  const css = readFileSync(new URL("../tools/web_template.html", import.meta.url), "utf8");
  assert.match(css, /\.black\.slam \{[^}]*animation-delay: var\(--rt, 0ms\)/);
});
