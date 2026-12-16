// Script e opposizione (SSTH): ogni carta porta il suo script, la coppia nera + bianca ha un punteggio di opposizione e i bot lo usano
// per giocare e per scegliere da Re, accanto al gusto del loro tipo di umorismo (vedi src/humor.js).
import "../tools/load_lexicon.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Game, seededRng, JOLLY } from "../src/game.js";
import { DOMS, DOM_MARKED, DOM_GROUPS, cleanDom, domFromHum, cardDom, opposition, fitFactor, scriptScore } from "../src/humor.js";

const cards = JSON.parse(readFileSync(new URL("../data/cards.json", import.meta.url), "utf8"));
const W = (id) => cards.white.find((c) => c.id === id);
const B = (id) => cards.black.find((c) => c.id === id);

test("ogni carta del mazzo base ha il suo script, e le nere anche le categorie di risposta che ci stanno bene", () => {
  for (const c of [...cards.white, ...cards.black]) assert.ok(Object.hasOwn(DOMS, c.dom), `${c.id}: script «${c.dom}»`);
  for (const c of cards.black) assert.match(c.fit, /^[SPOAFL]{1,6}$/, `${c.id}: fit «${c.fit}»`);
  // Le nere con la citazione («____») accettano solo frasi e azioni.
  for (const c of cards.black.filter((x) => /[«“]\s*____/.test(x.text))) assert.match(c.fit, /^F?A?$|^[FA]{1,2}$/, `${c.id}: citazione`);
  const marked = cards.white.filter((c) => DOM_MARKED.includes(c.dom)).length / cards.white.length;
  assert.ok(marked > 0.3 && marked < 0.6, `bianche con script marcato: ${(marked * 100).toFixed(0)}%`);
  const gen = cards.white.filter((c) => c.dom === "gen").length / cards.white.length;
  assert.ok(gen < 0.15, `bianche senza script: ${(gen * 100).toFixed(0)}%`);
  const doms = new Set(cards.white.map((c) => c.dom));
  assert.ok(doms.size >= 20, `script usati dalle bianche: ${doms.size}`);
  // I mondi ordinari hanno un gruppo, quelli marcati no; «gen» sta a parte.
  for (const d of Object.keys(DOMS)) assert.equal(Object.hasOwn(DOM_GROUPS, d), !DOM_MARKED.includes(d) && d !== "gen", d);
});

test("carte senza script scritto (quelle dei giocatori): si deduce dall'etichetta, altrimenti «gen»", () => {
  assert.equal(cleanDom("ses"), "ses");
  assert.equal(cleanDom("boh"), "gen");
  assert.equal(cleanDom(undefined), "gen");
  assert.equal(domFromHum("s"), "ses");
  assert.equal(domFromHum("cs"), "mor", "conta la lettera principale");
  assert.equal(domFromHum("x"), "tab");
  assert.equal(domFromHum("a"), "irr");
  assert.equal(domFromHum("i"), "gen", "«ignorante» non dice quale mondo");
  assert.equal(domFromHum(""), "gen");
  assert.equal(cardDom({ text: "Una serata di sesso sfrenato." }), "ses", "indovinato dalle parole");
  assert.equal(cardDom({ text: "Un cappello.", hum: "" }), "gen");
  assert.equal(cardDom({ text: "Il sesso.", dom: "cib" }), "cib", "lo script scritto vince");
  assert.equal(cardDom({ text: "Il sesso.", dom: "inventato" }), "ses", "uno script non valido si ignora");
});

test("opposizione: stesso mondo poco, marcato in una nera ordinaria tutto, sesso / non sesso anche al contrario", () => {
  assert.equal(opposition("fam", "fam"), 0.1);
  assert.equal(opposition("fam", "gen"), 0.2);
  assert.equal(opposition("fam", "ses"), 1);
  assert.equal(opposition("fam", "mor"), 1);
  assert.equal(opposition("fam", "irr"), 1);
  assert.ok(opposition("sal", "lav") < opposition("sal", "tvs"), "due mondi vicini si oppongono meno di due lontani");
  assert.ok(opposition("sal", "tvs") < opposition("sal", "ses"));
  assert.equal(opposition("ses", "ses"), 0.1, "una nera già sessuale non si oppone a una risposta sessuale");
  assert.ok(opposition("ses", "cib") > opposition("ses", "mor"), "ma una risposta ordinaria sì (sesso / non sesso)");
  assert.ok(opposition("mor", "fes") > opposition("mor", "ses"));
  assert.equal(opposition("gen", "ses"), 1);
  for (const b of Object.keys(DOMS)) for (const w of Object.keys(DOMS)) { const o = opposition(b, w); assert.ok(o >= 0 && o <= 1, `${b}/${w}: ${o}`); }
});

test("i tabù e gli stereotipi sono forti solo per il bot scorretto", () => {
  assert.equal(opposition("fam", "tab", "scorretto"), 1);
  assert.equal(opposition("fam", "tab", "cupo"), 0.6);
  assert.equal(opposition("fam", "tab"), 0.6);
  assert.equal(opposition("fam", "ses", "cupo"), 1, "gli altri script marcati non cambiano");
});

test("coppie vere: la risposta che irrompe vale più di quella che resta nel mondo della nera", () => {
  const sesso = B("b056");   // «Durante il sesso mi piace pensare a ____» (script: sesso)
  const medico = B("b112");  // «Secondo il mio medico, ____ è sconsigliato.» (script: salute)
  assert.equal(sesso.dom, "ses");
  assert.equal(medico.dom, "sal");
  const cappuccino = W("w586"), pompino = W("w407"), herpes = W("w157"), sesso1 = W("w413");
  assert.ok(scriptScore(sesso, cappuccino) > scriptScore(sesso, sesso1) + 0.5, "sesso / non sesso: il cappuccino dopo una diavola batte la vita sessuale");
  assert.ok(scriptScore(medico, pompino) > scriptScore(medico, herpes) + 0.5, "dal medico, una cosa che non c'entra vale più dell'herpes");
  // Una nera senza script (carta di un giocatore) non rompe niente.
  assert.equal(scriptScore({ text: "Il mio ____" }, pompino), 1);
  assert.equal(scriptScore({ text: "Il mio ____" }, { text: "Un cappello." }), 0.2);
});

test("le categorie di risposta che non ci stanno bene pesano meno", () => {
  const black = { fit: "O" };
  assert.equal(fitFactor(black, { cat: "Oggetti" }), 1);
  assert.equal(fitFactor(black, { cat: "Soggetti" }), 0.6);
  assert.equal(fitFactor({}, { cat: "Soggetti" }), 1, "senza indicazioni non si penalizza");
  assert.equal(fitFactor(black, {}), 1, "una carta senza categoria non si penalizza");
  assert.ok(scriptScore({ dom: "fam", fit: "O" }, { dom: "ses", cat: "Soggetti" }) < scriptScore({ dom: "fam", fit: "O" }, { dom: "ses", cat: "Oggetti" }));
});

// Una partita con un bot per tipo, come in test/humor.test.js.
const TYPES = ["ignorante", "forbito", "sessuale", "cupo", "assurdo", "scorretto", "satirico", "nerd"];
const mkPlayers = () => [...TYPES.map((t) => ({ id: t, name: t, isBot: true, humor: t })), { id: "h", name: "Umano" }];

test("i bot giocano carte che si oppongono alla nera più di una mano a caso, e il Re bot premia la coppia più forte", () => {
  const bot = [], human = [], chosen = [], options = [];
  const doms = {};
  let best = 0, total = 0;
  for (let seed = 1; seed <= 80; seed++) {
    const g = new Game(mkPlayers(), cards, { rng: seededRng(100 + seed), winScore: 99 });
    g.start();
    for (let round = 0; round < 12; round++) {
      const re = g.judge, black = g.currentBlack;
      if (re.id !== "h") g.autoPlay("h");
      g.playBots();
      for (const p of g.players) {
        if (p.id === re.id) continue;
        for (const id of g.submissions.get(p.id)) {
          (p.isBot ? bot : human).push(scriptScore(black, g.whiteById.get(id), p.humor));
          if (p.isBot) doms[g.whiteById.get(id).dom] = (doms[g.whiteById.get(id).dom] ?? 0) + 1;
        }
      }
      if (re.isBot) {
        const sc = g.revealOrder.map((pid) => { const ids = g.submissions.get(pid); return ids.reduce((s, id) => s + scriptScore(black, g.whiteById.get(id), re.humor), 0) / ids.length; });
        const idx = g.botChoice();
        chosen.push(sc[idx]); options.push(sc.reduce((a, b) => a + b, 0) / sc.length);
        total++; if (sc[idx] >= Math.max(...sc) - 1e-9) best++;
        g.pick(re.id, idx);
      } else g.pick(re.id, 0);
      if (g.phase === "over") break;
      g.nextRound();
    }
  }
  const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  assert.ok(avg(bot) > avg(human) + 0.07, `bot ${avg(bot).toFixed(3)} contro una mano a caso ${avg(human).toFixed(3)}`);
  assert.ok(avg(chosen) > avg(options) + 0.08, `Re bot: scelta ${avg(chosen).toFixed(3)} contro media in gara ${avg(options).toFixed(3)}`);
  assert.ok(total > 400 && best / total > 0.4, `il Re bot sceglie la migliore ${best}/${total}`);
  // Il caso resta: i bot non giocano sempre lo stesso mondo.
  const n = Object.values(doms).reduce((a, b) => a + b, 0);
  assert.ok(Object.keys(doms).length >= 18, `script giocati dai bot: ${Object.keys(doms).length}`);
  assert.ok(Math.max(...Object.values(doms)) / n < 0.25, `lo script più giocato pesa ${(100 * Math.max(...Object.values(doms)) / n).toFixed(0)}%`);
});

test("scriptOf: carta del mazzo, jolly e carte sconosciute", () => {
  const g = new Game(mkPlayers(), cards, { rng: seededRng(3), winScore: 99 });
  g.start();
  const id = g.players[0].hand.find((x) => x !== JOLLY);
  const s = g.scriptOf(id, "assurdo");
  assert.ok(s >= 0 && s <= 1);
  assert.equal(s, scriptScore(g.activeBlack(), g.whiteById.get(id), "assurdo"));
  assert.equal(g.scriptOf("w-che-non-esiste", "assurdo"), 0);
  const j = g.scriptOf(JOLLY, "cupo", "Una serata di sesso sfrenato.");
  assert.ok(j > 0, "il testo del jolly si legge come una carta qualsiasi");
  assert.ok(Number.isFinite(g.scriptOf(JOLLY, "cupo")), "jolly ancora senza testo");
});
