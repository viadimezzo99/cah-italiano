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
  vm.runInContext(code + "\nglobalThis.__R = { reportsLoad, reportKey, reportLine, reportHas, reportAdd, reportsText, reportsCount, reportsClear, REPORTS_MAX };", sandbox);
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
