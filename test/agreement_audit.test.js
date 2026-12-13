// Regressioni dell'audit sul mazzo base: difetti trovati leggendo le frasi finite e con le scansioni su tutte le combinazioni (1 spazio × bianche ammesse).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import "../tools/load_lexicon.mjs";
const { sentencePlain, blankAccepts, acceptsAt, familyOf } = await import("../src/agreement.js");

const cards = JSON.parse(readFileSync(new URL("../data/cards.json", import.meta.url), "utf8"));
const text = (id) => (cards.white.find((w) => w.id === id) ?? cards.black.find((b) => b.id === id)).text;

test("domanda con preposizione: la risposta che la segue è in mezzo alla frase, non all'inizio («Di essere…», non «Di Essere…»)", () => {
  const b = "Di cosa odorano le persone anziane? ____";
  assert.equal(sentencePlain(b, ["Essere uno stronzo con i bambini."]), "Di cosa odorano le persone anziane? Di essere uno stronzo con i bambini.");
  assert.equal(sentencePlain(b, ["Stupro e Saccheggio."]), "Di cosa odorano le persone anziane? Dello stupro e saccheggio.");
  // nomi propri e sigle restano com'erano
  assert.equal(sentencePlain(b, ["Benny Benassi."]), "Di cosa odorano le persone anziane? Di Benny Benassi.");
  assert.equal(sentencePlain(b, ["Il KKK."]), "Di cosa odorano le persone anziane? Del KKK.");
});

test("domanda con preposizione: possessivi, dimostrativi, numeri e negazione non prendono l'articolo, il partitivo cede alla preposizione", () => {
  const b = "Di cosa odorano le persone anziane? ____";
  assert.equal(sentencePlain(b, ["Sua altezza reale, regina Elisabetta II."]), "Di cosa odorano le persone anziane? Di sua altezza reale, regina Elisabetta II.");
  assert.equal(sentencePlain(b, ["Quella cosa che dà la scossa agli addominali."]), "Di cosa odorano le persone anziane? Di quella cosa che dà la scossa agli addominali.");
  assert.equal(sentencePlain(b, ["72 vergini."]), "Di cosa odorano le persone anziane? Di 72 vergini.");
  assert.equal(sentencePlain(b, ["Non fregarsene un cazzo del Terzo Mondo."]), "Di cosa odorano le persone anziane? Di non fregarsene un cazzo del Terzo Mondo.");
  const a = "A cosa rinuncio per la quaresima? ____";
  assert.equal(sentencePlain(a, ["Delle scuse scritte nelle note del telefono."]), "A cosa rinuncio per la quaresima? Alle scuse scritte nelle note del telefono.");
  assert.equal(sentencePlain(a, ["72 vergini."]), "A cosa rinuncio per la quaresima? A 72 vergini.");
});

test("«ad» solo davanti alla stessa vocale: «ad avere», «a oche», «alle emozioni»", () => {
  const a = "A cosa rinuncio per la quaresima? ____";
  assert.equal(sentencePlain(a, ["Avere l'approvazione di Lapo Elkan."]), "A cosa rinuncio per la quaresima? Ad avere l'approvazione di Lapo Elkan.");
  assert.equal(sentencePlain(a, ["Essere uno stronzo con i bambini."]), "A cosa rinuncio per la quaresima? A essere uno stronzo con i bambini.");
  const b = "È un peccato che i ragazzini partecipino a ____";
  assert.equal(sentencePlain(b, ["Emozioni."]), "È un peccato che i ragazzini partecipino alle emozioni.");
  assert.equal(sentencePlain(b, ["Oche."]), "È un peccato che i ragazzini partecipino alle oche.");
  assert.equal(sentencePlain("Hai mai pensato a ____?", ["Avere paura di se stesso."]), "Hai mai pensato ad avere paura di se stesso?");
});

test("nome proprio dopo l'articolo resta maiuscolo anche quando l'articolo si fonde con la preposizione: «al Grinch», «ai Rhapsody of Fire»", () => {
  const b = "La vita cambiò per sempre quando li introdussero a ____";
  assert.equal(sentencePlain(b, ["Il Grinch a Monza."]), "La vita cambiò per sempre quando li introdussero al Grinch a Monza.");
  assert.equal(sentencePlain("Partecipo a ____.", ["I Rhapsody of Fire."]), "Partecipo ai Rhapsody of Fire.");
  // un nome comune del lessico torna minuscolo come sempre
  assert.equal(sentencePlain("Partecipo a ____.", ["Il Papa."]), "Partecipo al papa.");
  // senza fusione la carta resta com'è
  assert.equal(sentencePlain("Fra mille anni ____ sarà l'unica moneta.", ["Il Grinch a Monza."]), "Fra mille anni il Grinch a Monza sarà l'unica moneta.");
});

test("cartello «Vietato ____»: il participio concorda con la risposta e la risposta ha il determinativo", () => {
  const b = "Cartello sulla porta del bagno di un locale: «Vietato ____»";
  assert.equal(sentencePlain(b, ["Nudità completa."]), "Cartello sulla porta del bagno di un locale: «Vietata la nudità completa»");
  assert.equal(sentencePlain(b, ["Caccole."]), "Cartello sulla porta del bagno di un locale: «Vietate le caccole»");
  assert.equal(sentencePlain(b, ["I privilegi dei bianchi."]), "Cartello sulla porta del bagno di un locale: «Vietati i privilegi dei bianchi»");
  assert.equal(sentencePlain(b, ["Sexting."]), "Cartello sulla porta del bagno di un locale: «Vietato il sexting»");
  assert.equal(sentencePlain(b, ["La cronologia di ChatGPT alle 3 di notte."]), "Cartello sulla porta del bagno di un locale: «Vietata la cronologia di ChatGPT alle 3 di notte»");
  assert.equal(sentencePlain(b, ["Essere uno stronzo con i bambini."]), "Cartello sulla porta del bagno di un locale: «Vietato essere uno stronzo con i bambini»");
});

test("verbi che vogliono l'oggetto (bevuto, votato, promesso, prevede) non accettano un infinito", () => {
  for (const before of ["Ho bevuto ", "Alla riunione hanno votato ", "Il sindaco ha promesso ", "Il menù prevede "]) {
    assert.ok(!acceptsAt(before).includes("INFINITO"), before);
    assert.ok(acceptsAt(before).includes("NOME_NUDO"), before);
  }
  // dopo la copula l'infinito resta ammesso
  assert.ok(acceptsAt("Il mio hobby preferito è ").includes("INFINITO"));
  assert.ok(acceptsAt("Vorrei ").includes("INFINITO"));
  // e il mazzo base: nessuna combinazione «Ho bevuto <infinito>»
  const acc = blankAccepts(cards.black.find((b) => b.id === "b114").text)[0];
  assert.ok(!acc.includes("INFINITO"));
});

test("un infinito è INFINITO anche se lungo o con i pronomi attaccati: non entra dove si aspetta una frase (dopo «che»)", () => {
  assert.equal(familyOf("Essere uno stronzo con i bambini."), "INFINITO");
  assert.equal(familyOf("Farsi una sega in una piscina di lacrime di bambini."), "INFINITO");
  assert.equal(familyOf("Far cadere un lampadario sopra ai tuoi nemici e farsi sollevare dalla corda che lo sosteneva."), "INFINITO");
  assert.equal(familyOf("Tirarlo fuori."), "INFINITO");
  assert.equal(familyOf("Farsela addosso."), "INFINITO");
  assert.equal(familyOf("Aver paura di se stesso."), "INFINITO");
  // una frase con soggetto resta FRASE
  assert.equal(familyOf("Il mio ex che mi scrive alle tre di notte."), "FRASE");
  assert.equal(familyOf("Il mio ex."), "NOME_DETERMINATO");
  assert.equal(familyOf("Bruno Vespa che si impiglia con lo scroto in un gancio per le tende."), "FRASE");
  assert.deepEqual(blankAccepts("Spero che ____."), [["FRASE"]]);
  // nel mazzo base nessun infinito sta tra le frasi, e la famiglia salvata coincide con quella calcolata (tranne le citazioni, scelte a mano)
  for (const w of cards.white) {
    if (w.cat === "Frasi") { assert.equal(w.family, "CITAZIONE", w.id); continue; }
    assert.equal(w.family, familyOf(w.text), `${w.id} ${w.text}`);
  }
});

test("elenco di passi: dopo «Passo N:» il nome di massa o plurale sta senza articolo, con la punteggiatura tra un passo e l'altro", () => {
  const b = text("b014");
  assert.equal(b, "Passo 1: ____. Passo 2: ____. Passo 3: Guadagno!");
  assert.equal(sentencePlain(b, ["Selezione naturale.", "Spassarsela."]), "Passo 1: selezione naturale. Passo 2: spassarsela. Passo 3: Guadagno!");
  assert.equal(sentencePlain(b, ["Caccole.", "Nudità completa."]), "Passo 1: caccole. Passo 2: nudità completa. Passo 3: Guadagno!");
});

test("nomi di massa e parole nuove nel lessico: «del ketchup», «il parmesan», «dei tronisti»", () => {
  assert.equal(sentencePlain("Cosa piace ai neri? ____", ["Ketchup sulla pasta."]), "Cosa piace ai neri? Il ketchup sulla pasta.");
  assert.equal(sentencePlain("Per dimagrire, il medico dice: ____.", ["Parmesan in polvere."]), "Per dimagrire, il medico dice: del parmesan in polvere.");
  assert.equal(sentencePlain("Ho incontrato ____ ieri.", ["Tronisti."]), "Ho incontrato dei tronisti ieri.");
});

test("«e» e «o» tra due risposte prendono la «d» davanti alla stessa vocale: «ed essere», «ed Euphoria», «od ordinare»", () => {
  assert.equal(sentencePlain("Alla fiera: ____ e ____.", ["Lunchables.", "Essere fantastici."]), "Alla fiera: Lunchables ed essere fantastici.");
  assert.equal(sentencePlain("Alla fiera: ____ e ____.", ["Lunchables.", "Euphoria di Calvin Klein."]), "Alla fiera: Lunchables ed Euphoria di Calvin Klein.");
  assert.equal(sentencePlain("Scegli: ____ o ____.", ["Lunchables.", "Ordinare una pizza."]), "Scegli: Lunchables od ordinare una pizza.");
  // davanti a un'altra vocale resta «e»
  assert.equal(sentencePlain("Alla fiera: ____ e ____.", ["Lunchables.", "Avere paura di se stesso."]), "Alla fiera: Lunchables e avere paura di se stesso.");
});

test("parentela o titolo + nome proprio («Zia Franca») è un nome proprio: nessun articolo, solo la preposizione", () => {
  assert.equal(sentencePlain("Ieri sera ho litigato con ____.", ["Zia Franca."]), "Ieri sera ho litigato con zia Franca.");
  assert.equal(sentencePlain("Il mio sogno nel cassetto è ____.", ["Zia Franca."]), "Il mio sogno nel cassetto è zia Franca.");
  assert.equal(sentencePlain("Ho dedicato la canzone a ____.", ["Zia Franca."]), "Ho dedicato la canzone a zia Franca.");
  assert.equal(sentencePlain("Parliamo spesso di ____.", ["Nonna Pina."]), "Parliamo spesso di nonna Pina.");
  assert.equal(sentencePlain("A cosa serve il bonus cultura? ____", ["Zia Franca."]), "A cosa serve il bonus cultura? A zia Franca.");
  assert.equal(sentencePlain("Di cosa odorano le persone anziane? ____", ["Zia Franca."]), "Di cosa odorano le persone anziane? Di zia Franca.");
  assert.equal(sentencePlain("____ mi ha rovinato la serata.", ["Zia Franca."]), "Zia Franca mi ha rovinato la serata.");
  // il nome dopo il titolo non si accorda: «dottor Rossi», non «dottor Rosso»
  assert.equal(sentencePlain("Ieri sera ho litigato con ____.", ["Dottor Rossi."]), "Ieri sera ho litigato con dottor Rossi.");
  // il verbo che segue concorda col genere del titolo
  assert.equal(sentencePlain("____ è stato arrestato.", ["Zia Franca."]), "Zia Franca è stata arrestata.");
  // un nome comune di parentela senza nome proprio, o con l'articolo scritto sulla carta, resta com'era
  assert.equal(sentencePlain("Ieri sera ho litigato con ____.", ["Una zia ubriaca."]), "Ieri sera ho litigato con una zia ubriaca.");
  assert.equal(sentencePlain("Ho dedicato la canzone a ____.", ["La zia Franca."]), "Ho dedicato la canzone alla zia Franca.");
});

test("«Uno» è un articolo, non un numero; il partitivo singolare in apertura è un determinante", () => {
  assert.equal(familyOf("Uno sciopero dei treni."), "NOME_DETERMINATO");
  assert.equal(familyOf("Del sugo di nonna."), "NOME_DETERMINATO");
  assert.equal(familyOf("Della pioggia in agosto."), "NOME_DETERMINATO");
  assert.equal(familyOf("Dell'olio di palma."), "NOME_DETERMINATO");
  // i numeri veri restano numeri
  assert.equal(familyOf("Tre cugini a Pasqua."), "NUMERO_NOME");
  assert.equal(familyOf("72 vergini."), "NUMERO_NOME");
});
