// Nomi propri in una carta bianca: una parola sola che il lessico non conosce («Totti») e titolo religioso + nome («Papa Francesco»).
// Niente articolo davanti, niente plurale, la maiuscola resta, il nome dopo il titolo non si accorda («Pio» non è l'aggettivo).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import "../tools/load_lexicon.mjs";
const { sentencePlain, familyOf } = await import("../src/agreement.js");

const cards = JSON.parse(readFileSync(new URL("../data/cards.json", import.meta.url), "utf8"));

const CONTESTI = [
  ["Ho scritto a ____.", "Ho scritto a "],
  ["Il mio idolo è ____.", "Il mio idolo è "],
  ["Parlo con ____.", "Parlo con "],
  ["Non dirlo a ____.", "Non dirlo a "],
  ["Ieri ho parlato di ____.", "Ieri ho parlato di "],
  ["Il mio sogno è baciare ____.", "Il mio sogno è baciare "],
];

test("nome di una parola che il lessico non conosce: maiuscola, nessun articolo, nessun plurale", () => {
  for (const nome of ["Totti", "Berlusconi", "Mattarella", "Gabibbo", "Maradona", "Ronaldo", "Vasco", "Fiorello", "Mario", "Luigi", "Giuseppe", "Maria", "Gesù", "Craxi", "Mourinho"]) {
    for (const [nera, prima] of CONTESTI) {
      assert.equal(sentencePlain(nera, [nome + "."]), `${prima}${nome}.`, `${nome} in «${nera}»`);
    }
  }
});

test("nome all'inizio della frase e dopo una domanda", () => {
  assert.equal(sentencePlain("____ ha vinto il Festival.", ["Totti."]), "Totti ha vinto il Festival.");
  assert.equal(sentencePlain("A cosa serve il bonus cultura? ____", ["Berlusconi."]), "A cosa serve il bonus cultura? A Berlusconi.");
  assert.equal(sentencePlain("Mia nonna adora ____ e ____.", ["Totti.", "Berlusconi."]), "Mia nonna adora Totti e Berlusconi.");
});

test("titolo religioso + nome: «a Papa Francesco», «è Madre Teresa», senza articolo e con la maiuscola", () => {
  for (const nome of ["Papa Francesco", "Madre Teresa", "Padre Pio", "Don Matteo", "San Francesco", "Santa Lucia", "Suor Angela", "Madre Natura", "Papa Giovanni Paolo II"]) {
    for (const [nera, prima] of CONTESTI) {
      assert.equal(sentencePlain(nera, [nome + "."]), `${prima}${nome}.`, `${nome} in «${nera}»`);
    }
  }
  assert.equal(sentencePlain("A cosa serve il bonus cultura? ____", ["Padre Pio."]), "A cosa serve il bonus cultura? A Padre Pio.");
  assert.equal(sentencePlain("Mia nonna adora ____ e ____.", ["Papa Francesco.", "Madre Teresa."]), "Mia nonna adora Papa Francesco e Madre Teresa.");
});

test("«Pio» dopo «Padre» non diventa aggettivo minuscolo (ma «Pio» da solo resta una parola del lessico)", () => {
  assert.equal(sentencePlain("Il mio idolo è ____.", ["Padre Pio."]), "Il mio idolo è Padre Pio.");
  assert.equal(sentencePlain("____ è uscito.", ["Padre Pio."]).startsWith("Padre Pio"), true);
});

test("i nomi comuni non cambiano: «Papa» da solo, «Zucchero», «Vespa», «Gatto Silvestro»", () => {
  assert.equal(sentencePlain("Ho scritto a ____.", ["Papa."]), "Ho scritto al papa.");
  assert.equal(sentencePlain("Ho scritto a ____.", ["Madre."]), "Ho scritto alla madre.");
  assert.equal(sentencePlain("Ho scritto a ____.", ["Padre."]), "Ho scritto al padre.");
  assert.equal(sentencePlain("Ho scritto a ____.", ["Zucchero."]), "Ho scritto allo zucchero.");
  assert.equal(sentencePlain("Ho scritto a ____.", ["Vespa."]), "Ho scritto alla vespa.");
  assert.equal(sentencePlain("Ho scritto a ____.", ["Gatto Silvestro."]), "Ho scritto al gatto Silvestro.");
  assert.equal(sentencePlain("Il mio idolo è ____.", ["Gatto Silvestro."]), "Il mio idolo è un gatto Silvestro.");
});

test("con l'articolo scritto nella carta resta com'è: «Il Gabibbo», «La Ferragni»", () => {
  assert.equal(sentencePlain("Ho scritto a ____.", ["Il Gabibbo."]), "Ho scritto al Gabibbo.");
  assert.equal(sentencePlain("Ho scritto a ____.", ["La Ferragni."]), "Ho scritto alla Ferragni.");
});

test("le parole del lessico e gli infiniti con la maiuscola iniziale non diventano nomi propri", () => {
  assert.equal(sentencePlain("Ho scritto a ____.", ["Ubriaco."]), "Ho scritto all'ubriaco.");
  assert.equal(sentencePlain("Il mio idolo è ____.", ["Ubriaco."]), "Il mio idolo è un ubriaco.");
  assert.equal(sentencePlain("Mi piace ____.", ["Sballarsi."]), "Mi piace sballarsi.");
  assert.equal(sentencePlain("Il mio idolo è ____.", ["Un tostapane."]), "Il mio idolo è un tostapane.");
});

test("nel mazzo: i nomi di una parola sola restano nomi propri, i plurali comuni non diventano nomi", () => {
  const bianche = new Set((Array.isArray(cards.white) ? cards.white : Object.values(cards.white)).map((c) => c.text.trim()));
  for (const nome of ["Gandhi", "Skeletor", "Nickelback", "Hitler", "Maometto", "Rufis", "Psyco", "Auschwitz", "Mac"]) {
    assert.ok(bianche.has(nome + "."), `${nome} è nel mazzo`);
    assert.equal(sentencePlain("Il mio idolo è ____.", [nome + "."]), `Il mio idolo è ${nome}.`);
    assert.equal(sentencePlain("Parlo con ____.", [nome + "."]), `Parlo con ${nome}.`);
  }
  // Popoli e parole inventate al plurale: restano nomi comuni, come prima.
  assert.equal(sentencePlain("Il mio idolo è ____.", ["Amish."]), "Il mio idolo sono degli amish.");
  assert.equal(sentencePlain("Il mio idolo è ____.", ["Skibidiboppi."]), "Il mio idolo sono skibidiboppi.");
});
