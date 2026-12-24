// Censimento dei ruoli: per ogni carta nera del mazzo, che cosa chiede ogni spazio (soggetto, oggetto, azione, situazione, luogo, frase).
//
//   node tools/ruoli_scan.mjs                       quante carte e quanti spazi per ruolo, e quanto concorda con le etichette a mano (`fit`)
//   node tools/ruoli_scan.mjs --lista O             le carte nere il cui primo spazio chiede soprattutto oggetti (P, O, A, S, L, F)
//   node tools/ruoli_scan.mjs --tutte O             le carte nere dove un oggetto sta bene in almeno uno spazio
//   node tools/ruoli_scan.mjs --confronto           le carte dove la lettura del motore e l'etichetta a mano non si incontrano
//   node tools/ruoli_scan.mjs --deboli              le carte senza un indizio netto (il motore ripiega su «ci sta quasi tutto»)
//   node tools/ruoli_scan.mjs --nera b211           una carta sola, spazio per spazio, con il motivo
//   node tools/ruoli_scan.mjs --md ruoli.md         il rapporto completo in Markdown (tabella, elenchi per ruolo, carte senza indizio netto)
//   node tools/ruoli_scan.mjs --json                tutto in JSON (id, testo, ruoli per spazio, etichetta a mano)
//   node tools/ruoli_scan.mjs --testo "Cosa ho portato dal Messico? ____"   una carta scritta qui, anche non presente nel mazzo
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import "./load_lexicon.mjs";
import { blackRoles, RUOLI } from "../src/ruoli.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : def; };
const cards = JSON.parse(readFileSync(join(root, "data", "cards.json"), "utf8"));
const names = Object.entries(RUOLI).map(([k, v]) => `${k} ${v}`).join(", ");
const short = (t, n = 100) => { const s = t.replace(/\s+/g, " "); return s.length > n ? s.slice(0, n - 1) + "…" : s; };
const pad = (v, n) => String(v).padStart(n);
const rows = cards.black.map((b) => ({ b, r: blackRoles(b.text) }));

function show(b, r) {
  console.log(`${b.id ? b.id + "  " : ""}${short(b.text, 160)}${b.fit ? `   [a mano: ${b.fit}]` : ""}`);
  for (const s of r.slots) console.log(`   spazio ${s.i + 1}: ${s.roles.padEnd(5)} ${s.sure ? "netto  " : "debole "} ${s.why}`);
}

if (opt("--testo", null)) {
  const t = /** @type {string} */ (opt("--testo", ""));
  show({ text: t }, blackRoles(t));
  await new Promise((r) => process.stdout.write("", r)); process.exit(0);
}
if (opt("--nera", null)) {
  const row = rows.find((x) => x.b.id === opt("--nera", ""));
  if (!row) { console.error("Carta non trovata."); process.exit(2); }
  show(row.b, row.r);
  await new Promise((r) => process.stdout.write("", r)); process.exit(0);
}
if (args.includes("--json")) {
  console.log(JSON.stringify(rows.map(({ b, r }) => ({ id: b.id, text: b.text, aMano: b.fit, primo: r.primary, tutti: r.all, spazi: r.slots.map((s) => ({ ruoli: s.roles, netto: s.sure, perche: s.why })) })), null, 1));
  await new Promise((r) => process.stdout.write("", r)); process.exit(0);
}
// Concordanza con le etichette a mano: il primo ruolo del motore è tra quelli a mano, e il primo a mano è tra quelli del motore.
const hand = rows.filter(({ b }) => b.fit);
const sameSet = (a, b) => [...a].every((c) => b.includes(c));
const engineInHand = hand.filter(({ b, r }) => b.fit.includes(r.primary));
const handInEngine = hand.filter(({ b, r }) => r.all.includes(b.fit[0]));
const bothOk = hand.filter(({ b, r }) => b.fit.includes(r.primary) && r.all.includes(b.fit[0]));
const bad = hand.filter(({ b, r }) => !b.fit.includes(r.primary) && !r.all.includes(b.fit[0]));
const total = (f) => rows.reduce((n, x) => n + f(x), 0);

const slotsN = total((x) => x.r.slots.length);
const sure = total((x) => x.r.slots.filter((s) => s.sure).length);
const multi = rows.filter(({ r }) => r.slots.length > 1).length;
const mdFile = opt("--md", null);
if (mdFile) {
  const { writeFileSync } = await import("node:fs");
  const L = [];
  const pc = (n, t) => `${n} (${Math.round((100 * n) / t)}%)`;
  L.push("# Che cosa chiede ogni carta nera", "");
  L.push(`Lettura automatica del motore dei ruoli (\`src/ruoli.js\`) su ${rows.length} carte nere e ${slotsN} spazi. Ogni spazio ha un ordine di ruoli: il primo è il più tipico. Un indizio **netto** vuol dire che c'è una parola o una costruzione che lo dice (una domanda, le virgolette, «pensare a», «ho bevuto», il nome «hobby»…); **debole** vuol dire che il motore ripiega su «ci sta quasi tutto».`, "");
  L.push("| Ruolo | Carte che lo chiedono per primo | di cui con indizio netto | Carte dove sta bene in almeno uno spazio |", "|---|---|---|---|");
  for (const k of Object.keys(RUOLI)) {
    const first = rows.filter(({ r }) => r.primary === k);
    L.push(`| ${k} · ${RUOLI[k]} | ${pc(first.length, rows.length)} | ${first.filter(({ r }) => r.slots[0].sure).length} | ${pc(rows.filter(({ r }) => r.all.includes(k)).length, rows.length)} |`);
  }
  L.push("", `Spazi con indizio netto: ${pc(sure, slotsN)}. Carte con più di uno spazio: ${multi}; di queste ${rows.filter(({ r }) => new Set(r.slots.map((s) => s.primary)).size > 1).length} chiedono ruoli diversi nei vari spazi.`);
  L.push(`Confronto con le etichette fatte a mano: il primo ruolo del motore è tra quelli a mano per ${pc(engineInHand.length, hand.length)} carte; il primo a mano è tra quelli del motore per ${pc(handInEngine.length, hand.length)}.`, "");
  for (const k of Object.keys(RUOLI)) {
    const first = rows.filter(({ r }) => r.primary === k);
    L.push(`## ${k} · ${RUOLI[k]} — ${first.length} carte (primo spazio)`, "");
    if (!first.length) L.push("Nessuna carta nera chiede soprattutto questo ruolo.", "");
    const sureOnes = first.filter(({ r }) => r.slots[0].sure), weak = first.filter(({ r }) => !r.slots[0].sure);
    const line = ({ b, r }) => `- \`${b.id}\` ${r.slots.map((x) => x.roles + (x.sure ? "" : "?")).join(" · ")} — ${b.text.replace(/\s+/g, " ")}`;
    if (sureOnes.length) L.push(`Con indizio netto (${sureOnes.length}):`, "", ...sureOnes.map(line), "");
    if (weak.length) L.push(`Senza indizio netto (${weak.length}): il motore ripiega sul primo ruolo più tipico.`, "", ...weak.map(line), "");
  }
  const mixed = rows.filter(({ r }) => new Set(r.slots.map((s) => s.primary)).size > 1);
  L.push(`## Carte con spazi che chiedono cose diverse — ${mixed.length}`, "", ...mixed.map(({ b, r }) => `- \`${b.id}\` ${r.slots.map((x) => x.primary).join(" → ")} — ${b.text.replace(/\s+/g, " ")}`), "");
  writeFileSync(mdFile, L.join("\n"));
  console.log(`Rapporto scritto in ${mdFile}`);
  await new Promise((r) => process.stdout.write("", r)); process.exit(0);
}
const listPrimary = opt("--lista", null);
const listAny = opt("--tutte", null);
if (listPrimary || listAny) {
  const k = (listPrimary || listAny).toUpperCase();
  if (!RUOLI[k]) { console.error(`Ruolo sconosciuto: ${k} (${names})`); process.exit(2); }
  const pick = rows.filter(({ r }) => (listPrimary ? r.primary === k : r.all.includes(k)));
  console.log(`${listPrimary ? "Primo spazio che chiede" : "Almeno uno spazio dove sta bene"}: ${RUOLI[k]} — ${pick.length} carte nere su ${rows.length}\n`);
  for (const { b, r } of pick) console.log(`${b.id}  ${r.slots.map((s) => s.roles).join(" · ").padEnd(14)} ${short(b.text)}`);
  await new Promise((r) => process.stdout.write("", r)); process.exit(0);
}
if (args.includes("--deboli")) {
  const pick = rows.filter(({ r }) => r.slots.some((s) => !s.sure));
  console.log(`Carte con almeno uno spazio senza indizio netto: ${pick.length} su ${rows.length}\n`);
  for (const { b, r } of pick) console.log(`${b.id}  ${r.slots.map((s) => s.roles + (s.sure ? "" : "?")).join(" · ").padEnd(16)} ${short(b.text)}`);
  await new Promise((r) => process.stdout.write("", r)); process.exit(0);
}

if (args.includes("--confronto")) {
  console.log(`Carte dove motore e etichetta a mano non si incontrano: ${bad.length} su ${hand.length}\n`);
  for (const { b, r } of bad) console.log(`${b.id}  a mano ${b.fit.padEnd(5)} motore ${r.slots.map((s) => s.roles).join(" · ").padEnd(12)} ${short(b.text, 90)}`);
  await new Promise((r) => process.stdout.write("", r)); process.exit(0);
}

console.log(`Carte nere: ${rows.length}   spazi: ${slotsN}   (${names})\n`);
console.log("Che cosa chiede ogni carta, per ruolo (conto le carte dal loro primo spazio)");
console.log("  ruolo            chiede soprattutto   di cui con indizio netto   sta bene in almeno uno spazio   spazi (tutti) con questo primo ruolo");
for (const k of Object.keys(RUOLI)) {
  const first = rows.filter(({ r }) => r.primary === k);
  const firstSure = first.filter(({ r }) => r.slots[0].sure).length;
  const any = rows.filter(({ r }) => r.all.includes(k)).length;
  const sl = total((x) => x.r.slots.filter((s) => s.primary === k).length);
  console.log(`  ${k} ${RUOLI[k].padEnd(12)} ${pad(first.length, 8)} (${pad(Math.round((100 * first.length) / rows.length), 2)}%)${pad(firstSure, 16)}${pad(any, 22)} (${pad(Math.round((100 * any) / rows.length), 2)}%)${pad(sl, 24)}`);
}
const single = rows.filter(({ r }) => r.slots.every((s) => s.roles.length === 1)).length;
console.log(`\nSpazi con un indizio netto: ${sure} su ${slotsN} (${Math.round((100 * sure) / slotsN)}%)   carte con un solo ruolo per spazio: ${single}`);
console.log(`Carte con più spazi: ${multi}; con spazi che chiedono ruoli diversi: ${rows.filter(({ r }) => new Set(r.slots.map((s) => s.primary)).size > 1).length}`);
console.log(`\nConfronto con le etichette a mano (${hand.length} carte, etichette sparse e a più lettere: è un controllo, non una verità)`);
console.log(`  il primo ruolo del motore è tra quelli a mano:      ${engineInHand.length} (${Math.round((100 * engineInHand.length) / hand.length)}%)`);
console.log(`  il primo ruolo a mano è tra quelli del motore:      ${handInEngine.length} (${Math.round((100 * handInEngine.length) / hand.length)}%)`);
console.log(`  tutte e due:                                        ${bothOk.length} (${Math.round((100 * bothOk.length) / hand.length)}%)`);
console.log(`  nessuna delle due (da guardare con --confronto):    ${bad.length}`);
