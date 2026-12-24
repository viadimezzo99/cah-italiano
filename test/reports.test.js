// «Segnala frase strana» (tools/reports.js): salvataggio nel telefono senza doppioni, riga da copiare, tutte insieme, svuotare.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const code = readFileSync(new URL("../tools/reports.js", import.meta.url), "utf8");

function world(storage = {}) {
  const store = new Map(Object.entries(storage));
  const sandbox = { localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) }, JSON, Math, String, Array, Date };
  vm.createContext(sandbox);
  vm.runInContext(code + "\nglobalThis.__R = { reportsLoad, reportKey, reportLine, reportHas, reportAdd, reportsText, reportsCount, reportsClear, reportSave, reportRemove, reportReadable, reportsReadable, REPORTS_MAX };", sandbox);
  return { R: sandbox.__R, store };
}
const D1 = new Date("2026-03-01T10:00:00Z"), D2 = new Date("2026-03-02T11:30:00Z");
const rep = { blackId: "b014", whiteIds: ["w001", "w115"], renderedText: "Passo 1: una maledizione. Passo 2: piloti kamikaze." };

test("una segnalazione salva carta nera, bianche in ordine, frase e data; restituisce la riga da copiare", () => {
  const { R, store } = world();
  const r = R.reportAdd(rep, D1);
  assert.equal(r.added, true);
  assert.equal(r.total, 1);
  assert.deepEqual(JSON.parse(r.line), { blackId: "b014", whiteIds: ["w001", "w115"], renderedText: rep.renderedText, date: "2026-03-01T10:00:00.000Z" });
  assert.equal(r.line.includes("\n"), false, "una riga sola");
  assert.deepEqual(JSON.parse(store.get("cah-reports")), [JSON.parse(r.line)]);
  assert.equal(R.reportHas(rep), true);
  assert.equal(R.reportHas({ blackId: "b014", whiteIds: ["w001"] }), false);
});

test("la stessa combinazione non si salva due volte (e la riga da copiare è quella già salvata)", () => {
  const { R } = world();
  const a = R.reportAdd(rep, D1);
  const b = R.reportAdd({ ...rep, renderedText: "Altra scrittura" }, D2);
  assert.equal(b.added, false);
  assert.equal(b.total, 1);
  assert.equal(b.line, a.line, "la riga è quella originale, con la sua data");
  assert.equal(R.reportsCount(), 1);
});

test("stessa carta nera con bianche diverse, o le stesse bianche in altro ordine, sono combinazioni diverse", () => {
  const { R } = world();
  R.reportAdd(rep, D1);
  assert.equal(R.reportAdd({ ...rep, whiteIds: ["w115", "w001"] }, D2).added, true);
  assert.equal(R.reportAdd({ ...rep, whiteIds: ["w001", "w999"] }, D2).added, true);
  assert.equal(R.reportAdd({ ...rep, blackId: "b015" }, D2).added, true);
  assert.equal(R.reportsCount(), 4);
});

test("tutte insieme: una riga di JSON per segnalazione, nell'ordine in cui sono state fatte; svuotare toglie tutto", () => {
  const { R } = world();
  assert.equal(R.reportsText(), "");
  R.reportAdd(rep, D1);
  R.reportAdd({ blackId: "b001", whiteIds: ["w002"], renderedText: "Una frase con «virgolette» e\ndue righe." }, D2);
  const lines = R.reportsText().split("\n");
  assert.equal(lines.length, 2, "gli a capo dentro la frase non spezzano la riga");
  assert.deepEqual(lines.map((l) => JSON.parse(l).blackId), ["b014", "b001"]);
  assert.equal(JSON.parse(lines[1]).renderedText, "Una frase con «virgolette» e\ndue righe.");
  R.reportsClear();
  assert.equal(R.reportsCount(), 0);
  assert.equal(R.reportsText(), "");
  assert.equal(R.reportHas(rep), false);
});

test("il jolly: l'id scritto a mano si salva com'è, e conta come combinazione a sé", () => {
  const { R } = world();
  assert.equal(R.reportAdd({ blackId: "b001", whiteIds: ["jolly:Una cosa mia"], renderedText: "x" }, D1).added, true);
  assert.equal(R.reportAdd({ blackId: "b001", whiteIds: ["jolly:Un'altra cosa"], renderedText: "y" }, D1).added, true);
  assert.equal(R.reportAdd({ blackId: "b001", whiteIds: ["jolly:Una cosa mia"], renderedText: "x" }, D1).added, false);
});

test("memoria rovinata o piena: nessun errore, le voci illeggibili si scartano", () => {
  assert.equal(world({ "cah-reports": "{rotto" }).R.reportsCount(), 0);
  const w = world({ "cah-reports": JSON.stringify([{ blackId: "b1", whiteIds: ["w1"], renderedText: "ok", date: "d" }, { blackId: 5 }, null, "x", { blackId: "b2", whiteIds: "no", renderedText: "no" }]) });
  assert.equal(w.R.reportsCount(), 1);
  assert.equal(w.R.reportAdd(rep, D1).added, true);
  assert.equal(w.R.reportsCount(), 2);
});

test("al massimo 500 segnalazioni: oltre, si perdono le più vecchie", () => {
  const { R } = world();
  for (let i = 0; i < R.REPORTS_MAX + 20; i++) R.reportAdd({ blackId: "b" + i, whiteIds: ["w1"], renderedText: "f" + i }, D1);
  assert.equal(R.reportsCount(), R.REPORTS_MAX);
  assert.equal(R.reportsLoad()[0].blackId, "b20");
  assert.equal(R.reportsLoad().at(-1).blackId, "b" + (R.REPORTS_MAX + 19));
});

// --- Dalla «Prova frasi»: testi veri, controlli, nota, modifica, elenco leggibile ---------------------------------------------------------
const prova = {
  blackId: "testo:Ho parlato con ____.", whiteIds: ["testo:Barbara Palombelli"], renderedText: "Ho parlato con una barbara Palombelli.",
  black: "Ho parlato con ____.", whites: ["Barbara Palombelli"], checks: ["Errore · Articolo davanti a un nome proprio: «una» davanti a «Barbara Palombelli»"], source: "Prova frasi",
};

test("dalla Prova frasi si salvano anche i testi veri, i controlli, la nota e da dove viene", () => {
  const { R } = world();
  const r = R.reportSave({ ...prova, note: "  ci vuole il nome senza articolo  " }, D1);
  assert.equal(r.added, true);
  const rec = JSON.parse(r.line);
  assert.equal(rec.black, "Ho parlato con ____.");
  assert.deepEqual(rec.whites, ["Barbara Palombelli"]);
  assert.equal(rec.note, "ci vuole il nome senza articolo", "la nota si ripulisce dagli spazi");
  assert.deepEqual(rec.checks, prova.checks);
  assert.equal(rec.source, "Prova frasi");
  assert.equal(r.line.includes("\n"), false, "una riga sola anche con i campi in più");
  assert.deepEqual(Object.keys(JSON.parse(R.reportAdd(rep, D2).line)), ["blackId", "whiteIds", "renderedText", "date"], "senza campi in più le segnalazioni di partita restano come prima");
});

test("salvare di nuovo la stessa combinazione aggiorna nota e controlli e tiene la data; una nota vuota la toglie", () => {
  const { R } = world();
  R.reportSave({ ...prova, note: "prima" }, D1);
  const b = R.reportSave({ ...prova, note: "dopo", checks: [] }, D2);
  assert.equal(b.added, false);
  assert.equal(b.total, 1);
  const rec = R.reportsLoad()[0];
  assert.equal(rec.note, "dopo");
  assert.equal(rec.checks, undefined, "i controlli nuovi (nessuno) sostituiscono i vecchi");
  assert.equal(rec.date, D1.toISOString(), "la data resta quella della prima volta");
  R.reportSave({ ...prova, note: "   " }, D2);
  assert.equal(R.reportsLoad()[0].note, undefined);
});

test("togliere una segnalazione toglie solo quella", () => {
  const { R } = world();
  R.reportAdd(rep, D1);
  R.reportSave(prova, D2);
  R.reportRemove(prova);
  assert.equal(R.reportsCount(), 1);
  assert.equal(R.reportHas(rep), true);
  assert.equal(R.reportHas(prova), false);
  R.reportRemove(prova);   // già tolta: niente da fare, niente errori
  assert.equal(R.reportsCount(), 1);
});

test("i campi in più sono ripuliti: tipi sbagliati si scartano, controlli e nota hanno un tetto", () => {
  const { R } = world();
  const r = R.reportSave({ blackId: "b1", whiteIds: ["w1"], renderedText: "x", black: 5, whites: "no", note: 7, checks: Array.from({ length: 20 }, () => "c".repeat(500)), source: 3 }, D1);
  const rec = JSON.parse(r.line);
  assert.equal(rec.black, undefined);
  assert.equal(rec.whites, undefined);
  assert.equal(rec.note, undefined);
  assert.equal(rec.source, undefined);
  assert.equal(rec.checks.length, 8);
  assert.equal(rec.checks[0].length, 300);
});

test("l'elenco leggibile mette frase, carte con il loro id, controlli, nota e data; le carte scritte a mano senza id", () => {
  const { R } = world();
  R.reportAdd(rep, D1);
  R.reportSave({ ...prova, note: "ci vuole il nome senza articolo" }, D2);
  R.reportSave({ blackId: "b002", whiteIds: ["w178", "w9"], renderedText: "Una frase.", black: "Penso a ____ e ____.", whites: ["Un Liquidator", "Il Papa"], source: "Rassegna" }, D2);
  const t = R.reportsReadable();
  assert.match(t, /^Frasi strane · Cards Against Humanity \(3\)\n\n1\. Passo 1: una maledizione/);
  assert.match(t, /Nera: b014\n/, "una segnalazione di partita: solo l'id, che è tutto quello che c'è");
  assert.match(t, /Bianca 1: w001\n   Bianca 2: w115/);
  assert.match(t, /2\. Ho parlato con una barbara Palombelli\.\n   Nera: Ho parlato con ____\.\n   Bianca: Barbara Palombelli\n/, "carta scritta a mano: solo il testo");
  assert.match(t, /Controlli: Errore · Articolo davanti a un nome proprio/);
  assert.match(t, /Nota: ci vuole il nome senza articolo/);
  assert.match(t, /Da: Prova frasi · 2026-03-02/);
  assert.match(t, /Nera: Penso a ____ e ____\. \[b002\]\n   Bianca 1: Un Liquidator \[w178\]\n   Bianca 2: Il Papa \[w9\]/, "carta del mazzo: testo e id");
});
