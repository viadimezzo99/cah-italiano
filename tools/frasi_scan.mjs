// Scansione delle frasi: passa in rassegna il mazzo con il controllore di src/check.js e riassume i difetti per regola.
//
//   node tools/frasi_scan.mjs                       tutte le combinazioni a uno spazio (solo bianche compatibili) + campione a 2 e 3 spazi
//   node tools/frasi_scan.mjs --examples 8          quanti esempi per regola (predefinito 5)
//   node tools/frasi_scan.mjs --level controlla     anche i «controlla» (predefinito: solo gli errori)
//   node tools/frasi_scan.mjs --black b211          una carta nera sola
//   node tools/frasi_scan.mjs --white w113          una carta bianca sola, con tutte le nere
//   node tools/frasi_scan.mjs --all                 anche le bianche che il gioco non metterebbe in quello spazio
//   node tools/frasi_scan.mjs --sample 80           quante coppie a caso per le carte con più spazi (predefinito 40)
//
// Esce con codice 1 se trova errori, così si può usare come controllo prima di pubblicare.
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import "./load_lexicon.mjs";
import { checkSentence, CHECK_RULES, CHECK_LEVELS } from "../src/check.js";
import { blankAccepts, familyOf } from "../src/agreement.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : def; };
const examples = Number(opt("--examples", 5));
const level = opt("--level", "errore");
const onlyBlack = opt("--black", null);
const onlyWhite = opt("--white", null);
const everything = args.includes("--all");
const sample = Number(opt("--sample", 40));
const maxLevel = CHECK_LEVELS.indexOf(level);

const cards = JSON.parse(readFileSync(join(root, "data", "cards.json"), "utf8"));
const blacks = cards.black.filter((b) => !onlyBlack || b.id === onlyBlack);
const whites = cards.white.filter((w) => !onlyWhite || w.id === onlyWhite);

let seed = 20240607;
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);

/** @type {Map<string, {n: number, ex: string[]}>} */
const byRule = new Map();
let combos = 0;
const bad = new Set();
const note = (rule, line, key) => {
  const e = byRule.get(rule) ?? { n: 0, ex: [] };
  e.n++;
  if (e.ex.length < examples) e.ex.push(line);
  byRule.set(rule, e);
  bad.add(key);
};

for (const b of blacks) {
  const k = b.text.split("____").length - 1;
  const acc = blankAccepts(b.text);
  const tries = [];
  if (k === 1) for (const w of whites) tries.push([w]);
  else for (let r = 0; r < sample; r++) tries.push(Array.from({ length: k }, () => whites[Math.floor(rnd() * whites.length)]));
  for (const ws of tries) {
    // Solo coppie che il gioco potrebbe davvero formare.
    if (!everything && ws.some((w, i) => acc[i] && !acc[i].includes(w.family ?? familyOf(w.text)))) continue;
    combos++;
    const found = checkSentence(b.text, ws.map((w) => w.text), ws.map((w) => w.family)).filter((f) => CHECK_LEVELS.indexOf(f.level) <= maxLevel);
    for (const f of found) note(f.rule, `${b.id} + ${ws.map((w) => w.id).join("+")}  [${f.msg}]  ${b.text.replace(/____/g, "…").slice(0, 70)}  ←  ${ws.map((w) => w.text).join(" | ").slice(0, 80)}`, `${b.id}|${ws.map((w) => w.id)}`);
  }
}

console.log(`Frasi controllate: ${combos}. Con almeno un problema (grado ${level} o più grave): ${bad.size}.\n`);
for (const [rule, e] of [...byRule.entries()].sort((a, b) => CHECK_LEVELS.indexOf(CHECK_RULES[a[0]].level) - CHECK_LEVELS.indexOf(CHECK_RULES[b[0]].level) || b[1].n - a[1].n)) {
  console.log(`[${CHECK_RULES[rule].level}] ${rule} — ${CHECK_RULES[rule].title}: ${e.n}`);
  for (const x of e.ex) console.log(`    ${x}`);
}
if (!byRule.size) console.log("Nessun problema trovato.");
process.exit([...byRule.keys()].some((r) => CHECK_RULES[r].level === "errore") ? 1 : 0);
