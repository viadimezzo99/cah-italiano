// Classifica le carte bianche per forma grammaticale e scrive il campo "family" in data/cards.json.
// Serve solo al motore e allo sviluppo: il giocatore non vede la famiglia.
//
//   node tools/classify_cards.mjs [lexicon_dir] [cards.json]
//
// lexicon_dir: cartella con solo lex.json (facoltativa; di default il lessico completo dell'app). Senza lessico il comando si ferma.
// Le famiglie sono in ordine di priorità: la prima regola che combacia vince.
// Una carta che nessuna regola riconosce resta "SCONOSCIUTA" e va rivista a mano.

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const lexDir = process.argv[2] || join(HERE, "..", "data", "lexicon_it");
const cardsPath = process.argv[3] || join(HERE, "..", "data", "cards.json");

// Senza cartella indicata si usa lo stesso lessico dell'app (Morph-it, nomi aggiunti a mano e nomi di Universal Dependencies, come tools/load_lexicon.mjs):
// con il solo lex.json alcune carte («Mutilati.», «Flato vaginale.») prenderebbero una famiglia diversa da quella che l'app calcola.
if (process.argv[2]) {
  const lexFile = join(lexDir, "lex.json");
  if (!existsSync(lexFile)) {
    console.error(`Lessico non trovato: ${lexFile}. Passa la cartella come primo argomento.`);
    process.exit(1);
  }
  globalThis.LEX = JSON.parse(readFileSync(lexFile, "utf8"));
} else {
  await import("./load_lexicon.mjs");
}

// La regola vive in src/agreement.js (la usa anche l'app per le carte scritte dai giocatori): qui si carica il lessico e la si chiama.
const { familyOf } = await import("../src/agreement.js");

const cards = JSON.parse(readFileSync(cardsPath, "utf8"));
const counts = {};
for (const c of cards.white) {
  // La categoria "Frasi" (esclamazioni, meme, battute famose) è una famiglia a sé: entra solo negli spazi tra virgolette.
  c.family = c.cat === "Frasi" ? "CITAZIONE" : familyOf(c.text);
  counts[c.family] = (counts[c.family] || 0) + 1;
}
writeFileSync(cardsPath, JSON.stringify(cards, null, 1) + "\n", "utf8");
console.log(`carte bianche: ${cards.white.length}`);
for (const [k, v] of Object.entries(counts).sort((a, b) => b[1] - a[1])) console.log(`  ${k}: ${v}`);
