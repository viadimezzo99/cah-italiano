// Carte che cominciano con un numero («72 vergini.», «Otto abbonamenti allo streaming.», «141.078 anni di carcere.»): il numero è il loro
// determinante, quindi negli spazi stanno senza articolo e senza partitivo («con 72 vergini», non «con le 72 vergini»).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import "../tools/load_lexicon.mjs";
const { sentencePlain, blankAccepts, acceptsAt, familyOf, isCounted, whiteAgreement } = await import("../src/agreement.js");

const cards = JSON.parse(readFileSync(new URL("../data/cards.json", import.meta.url), "utf8"));
const NUMS = ["72 vergini.", "Otto abbonamenti allo streaming.", "141.078 anni di carcere."];

test("isCounted: numero in cifre o in lettere seguito dal nome; «sei» solo se è il numero", () => {
  for (const t of NUMS) assert.ok(isCounted(t), t);
  assert.ok(isCounted("Tre cugini a Pasqua."));
  assert.ok(isCounted("Sei cugini."));
  assert.ok(isCounted("Tutti gli ex."));
  assert.ok(!isCounted("72."), "un numero da solo non è un nome con la quantità");
  assert.ok(!isCounted("Sei un genio."), "«sei» è il verbo");
  assert.ok(!isCounted("Sei stupido."), "«sei» è il verbo");
  assert.ok(!isCounted("Il mio ex."));
});

test("le frasi con «sei» verbo sono frasi, non nomi con il numero", () => {
  assert.equal(familyOf("Sei un genio."), "FRASE");
  assert.equal(familyOf("Sei cugini."), "NUMERO_NOME");
});

test("genere e numero di una risposta con cifre: plurale da 2 in su, singolare con 1", () => {
  assert.deepEqual(whiteAgreement("72 vergini."), { g: "f", n: "p" });
  assert.deepEqual(whiteAgreement("141.078 anni di carcere."), { g: "m", n: "p" });
  assert.equal(whiteAgreement("1 cane.").n, "s");
});

test("le carte con il numero entrano negli spazi dei nomi, non dopo «che»", () => {
  assert.ok(acceptsAt("Ho paura di ").includes("NUMERO_NOME"));
  assert.ok(acceptsAt("Il mio hobby preferito è ").includes("NUMERO_NOME"));
  assert.ok(acceptsAt("Ho bevuto ").includes("NUMERO_NOME"));
  assert.ok(acceptsAt("Mi hanno regalato un ").includes("NUMERO_NOME"));
  assert.ok(!acceptsAt("Sono sicuro che ").includes("NUMERO_NOME"));
  assert.ok(!acceptsAt("Lo ha detto: «").includes("NUMERO_NOME"), "dentro le virgolette entrano solo le Frasi");
  assert.ok(blankAccepts("Ho svegliato il vicino con ____.")[0].includes("NUMERO_NOME"));
});

test("nessun articolo davanti al numero, e la preposizione resta semplice", () => {
  assert.equal(sentencePlain("Ho svegliato il vicino con ____.", ["141.078 anni di carcere."]), "Ho svegliato il vicino con 141.078 anni di carcere.");
  assert.equal(sentencePlain("Ho paura di ____.", ["72 vergini."]), "Ho paura di 72 vergini.");
  assert.equal(sentencePlain("Sono dipendente da ____.", ["Otto abbonamenti allo streaming."]), "Sono dipendente da otto abbonamenti allo streaming.");
  assert.equal(sentencePlain("La gita è stata rovinata da ____.", ["72 vergini."]), "La gita è stata rovinata da 72 vergini.");
  assert.equal(sentencePlain("Ho pensato a ____.", ["72 vergini."]), "Ho pensato a 72 vergini.");
  assert.equal(sentencePlain("Dopo ____ non sono più lo stesso.", ["72 vergini."]), "Dopo 72 vergini non sono più lo stesso.");
});

test("articolo e preposizione articolata che il nero ha già davanti allo spazio cadono", () => {
  assert.equal(sentencePlain("Ho giocato con il ____.", ["72 vergini."]), "Ho giocato con 72 vergini.");
  assert.equal(sentencePlain("Il segreto del ____.", ["72 vergini."]), "Il segreto di 72 vergini.");
  assert.equal(sentencePlain("Il tuo medico dice che hai bisogno dei ____.", ["72 vergini."]), "Il tuo medico dice che hai bisogno di 72 vergini.");
});

test("domanda con la preposizione: «A otto abbonamenti», non «Agli otto abbonamenti»", () => {
  assert.equal(sentencePlain("A cosa rinuncio per la quaresima? ____", ["Otto abbonamenti allo streaming."]), "A cosa rinuncio per la quaresima? A otto abbonamenti allo streaming.");
  assert.equal(sentencePlain("Di cosa odorano le persone anziane? ____", ["Otto abbonamenti allo streaming."]), "Di cosa odorano le persone anziane? Di otto abbonamenti allo streaming.");
  assert.equal(sentencePlain("A cosa rinuncio per la quaresima? ____", ["72 vergini."]), "A cosa rinuncio per la quaresima? A 72 vergini.");
});

test("il verbo concorda: plurale con la risposta numerica, anche in cifre", () => {
  assert.equal(sentencePlain("La mia unica richiesta è ____.", ["72 vergini."]), "La mia unica richiesta sono 72 vergini.");
  assert.equal(sentencePlain("____ sono vietate sugli aerei.", ["72 vergini."]), "72 vergini sono vietate sugli aerei.");
  assert.equal(sentencePlain("Ad aspettarmi c'era ____.", ["141.078 anni di carcere."]), "Ad aspettarmi c'erano 141.078 anni di carcere.");
  assert.equal(sentencePlain("Ad aspettarmi c'era ____.", ["Otto abbonamenti allo streaming."]), "Ad aspettarmi c'erano otto abbonamenti allo streaming.");
});

test("a inizio frase e dopo una domanda la risposta resta com'è, con la maiuscola solo se comincia con una lettera", () => {
  assert.equal(sentencePlain("Cosa migliora con l'età? ____", ["72 vergini."]), "Cosa migliora con l'età? 72 vergini.");
  assert.equal(sentencePlain("Qual è il mio potere segreto? ____", ["Otto abbonamenti allo streaming."]), "Qual è il mio potere segreto? Otto abbonamenti allo streaming.");
  assert.equal(sentencePlain("Cosa hai nel carrello? ____", ["Otto abbonamenti allo streaming."]), "Cosa hai nel carrello? Otto abbonamenti allo streaming.");
});

test("tutto il mazzo: mai un articolo o una preposizione articolata davanti al numero, in nessun nero con uno spazio dove entrano", () => {
  const pre = "(?:il|lo|la|l'|i|gli|le|un|uno|una|un'|del|dello|della|dei|degli|delle|al|allo|alla|ai|agli|alle|dal|dallo|dalla|dai|dagli|dalle|nel|nello|nella|nei|negli|nelle|sul|sullo|sulla|sui|sugli|sulle)";
  let tested = 0;
  for (const b of cards.black) {
    const n = b.text.split("____").length - 1;
    if (n !== 1 || !blankAccepts(b.text)[0].includes("NUMERO_NOME")) continue;
    for (const w of NUMS) {
      const out = sentencePlain(b.text, [w]);
      const head = w.replace(/[.!?]+$/, "").split(/\s+/).slice(0, 2).join(" ").toLowerCase();
      const bad = new RegExp(`(?:^|[\\s«“(])${pre}\\s+${head.replace(/[.]/g, "\\.")}`, "i");
      assert.ok(!bad.test(out), `${b.id}: ${out}`);
      assert.ok(out.toLowerCase().includes(head), `${b.id}: la risposta manca in «${out}»`);
      tested++;
    }
  }
  assert.ok(tested > 400, `provate ${tested} combinazioni`);
});

test("le tre carte di nome riclassificate stanno negli spazi dei nomi e si leggono bene", () => {
  assert.equal(familyOf("Troppo gel per capelli."), "NOME_NUDO");
  assert.equal(familyOf("Super Quark."), "NOME_NUDO");
  assert.equal(familyOf("Addominali spettacolari."), "NOME_NUDO");
  assert.equal(sentencePlain("Ho svegliato il vicino con ____.", ["Troppo gel per capelli."]), "Ho svegliato il vicino con troppo gel per capelli.");
  assert.equal(sentencePlain("Ho svegliato il vicino con ____.", ["Super Quark."]), "Ho svegliato il vicino con Super Quark.");
  assert.equal(sentencePlain("Ho svegliato il vicino con ____.", ["Addominali spettacolari."]), "Ho svegliato il vicino con gli addominali spettacolari.");
});

test("nel mazzo base non resta nessuna carta bianca che non entra in nessuno spazio", () => {
  const accepted = new Set();
  for (const b of cards.black) for (const fams of blankAccepts(b.text)) fams.forEach((f) => accepted.add(f));
  accepted.add("CITAZIONE");
  const dead = cards.white.filter((w) => !accepted.has(w.family));
  assert.deepEqual(dead.map((w) => `${w.id} ${w.text} (${w.family})`), []);
});
