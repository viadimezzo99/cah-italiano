// Regressioni emerse aggiungendo la seconda serie di carte (Spotify/social/AI, cronaca assurda, cibo, trash TV, Milano).
import { test } from "node:test";
import assert from "node:assert/strict";
import "../tools/load_lexicon.mjs";
const { sentencePlain, acceptsAt, blankAccepts, familyOf } = await import("../src/agreement.js");

test("«il vocale» (messaggio) resta maschile, anche se «la vocale» è una lettera", () => {
  assert.equal(sentencePlain("Su ____.", ["Il vocale di nonna."]), "Sul vocale di nonna.");
  assert.equal(sentencePlain("Ho ascoltato ____.", ["Un vocale di 7 minuti."]), "Ho ascoltato un vocale di 7 minuti.");
  assert.equal(sentencePlain("Ho ascoltato ____.", ["La vocale e."]), "Ho ascoltato la vocale e.");
});

test("l'articolo della carta decide tra i due generi di «francese»", () => {
  assert.equal(sentencePlain("Ho visto ____.", ["Un francese arrabbiato per il caro vita."]), "Ho visto un francese arrabbiato per il caro vita.");
});

test("la preposizione che apre una citazione si unisce all'articolo e resta maiuscola: «Dal …»", () => {
  assert.equal(sentencePlain("Ristorante: «Da ____».", ["Il miracolo della nascita."]), "Ristorante: «Dal miracolo della nascita».");
  assert.equal(sentencePlain("Ristorante: «Da ____».", ["Un cane."]), "Ristorante: «Dal cane».");
  assert.equal(sentencePlain("Ristorante: «Da ____».", ["La panna nella carbonara."]), "Ristorante: «Dalla panna nella carbonara».");
});

test("un «ci sono» di una frase precedente non rende plurale la risposta della seconda frase", () => {
  const b = "A dicembre ci sono 21 gradi e io monto l'albero con ____.";
  assert.equal(sentencePlain(b, ["Un cane."]), "A dicembre ci sono 21 gradi e io monto l'albero con un cane.");
  assert.equal(sentencePlain(b, ["Un cappuccino dopo una diavola."]), "A dicembre ci sono 21 gradi e io monto l'albero con un cappuccino dopo una diavola.");
  // dove il «ci sono» regge davvero lo spazio, il plurale resta
  assert.equal(sentencePlain("Ci sono ____ ovunque.", ["Un cane."]).includes("cani"), true);
});

test("al plurale «dopo», «senza», «contro» non si flettono come aggettivi", () => {
  assert.equal(sentencePlain("Ci sono ____ ovunque.", ["Un cappuccino dopo una diavola."]), "Ci sono dei cappuccini dopo una diavola ovunque.");
  assert.equal(sentencePlain("Ci sono ____ ovunque.", ["Un cane senza coda."]), "Ci sono dei cani senza coda ovunque.");
});

test("dopo «davanti a», «scorta di», «crede a» entrano solo i nomi, non gli infiniti", () => {
  for (const before of ["urla un nonno davanti a ", "hanno fatto scorta di ", "adesso crede a ", "Si sta lontano da "]) {
    const a = acceptsAt(before);
    assert.ok(!a.includes("INFINITO") && !a.includes("FRASE"), before + " " + a);
  }
  // un infinito resta possibile dopo "di" / "a" in generale
  assert.ok(acceptsAt("Ho voglia di ").includes("INFINITO"));
  assert.ok(acceptsAt("Sono pronto a ").includes("INFINITO"));
  assert.deepEqual(blankAccepts("Ho fatto in tempo a ____."), [["NOME_NUDO", "NOME_DETERMINATO", "NUMERO_NOME", "INFINITO", "FRASE"]]);
});

test("un nome di massa dopo «Come si fa» prende l'articolo, non il partitivo", () => {
  assert.equal(sentencePlain("Come si fa ____?", ["Tetano."]), "Come si fa il tetano?");
});

test("gli infiniti riflessivi sono infiniti", () => {
  for (const t of ["Cagarsi addosso in tangenziale.", "Sballarsi.", "Togliersi la maglietta.", "Vestirsi male."]) assert.equal(familyOf(t, "Azioni"), "INFINITO", t);
});

test("le carte bianche del mazzo base hanno la famiglia che il motore calcola dal testo", async () => {
  const { readFileSync } = await import("node:fs");
  const cards = JSON.parse(readFileSync(new URL("../data/cards.json", import.meta.url), "utf8"));
  const storte = cards.white.filter((c) => c.cat !== "Frasi" && c.family !== familyOf(c.text)).map((c) => `${c.id} «${c.text}» ${c.family} ≠ ${familyOf(c.text)}`);
  assert.deepEqual(storte, []);
  for (const id of ["w029", "w030", "w061", "w066", "w180", "w211", "w272", "w355", "w403"]) assert.equal(cards.white.find((c) => c.id === id)?.family, "INFINITO", id);
  // «Mutilati.» sono persone (nome plurale, «i mutilati»): non è un aggettivo, e può stare negli spazi dei nomi.
  assert.equal(cards.white.find((c) => c.id === "w348")?.family, "NOME_NUDO");
  // «Montanti.» sono gli elementi verticali di un infisso: un nome plurale, non un aggettivo (che non entrerebbe in nessuno spazio).
  assert.equal(cards.white.find((c) => c.id === "w077")?.family, "NOME_NUDO");
  assert.equal(sentencePlain("Ho comprato ____.", ["Montanti."]), "Ho comprato dei montanti.");
  assert.equal(sentencePlain("Da oggi, sugli aerei, ____ sono vietati.", ["Montanti."]), "Da oggi, sugli aerei, i montanti sono vietati.");
});
