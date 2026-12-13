// «Segnala frase strana»: le combinazioni che suonano male, raccolte nel telefono (localStorage) durante le partite.
// Ogni segnalazione è { blackId, whiteIds, renderedText, date }: la carta nera, le bianche in ordine, la frase come il motore l'ha scritta e quando.
// Si copiano una per una (una riga di JSON) o tutte insieme (una riga per segnalazione). Logica provata in test/reports.test.js.

const REPORTS_KEY = "cah-reports";
const REPORTS_MAX = 500;   // oltre, le più vecchie si perdono: non riempie la memoria del telefono

/** @typedef {{blackId: string, whiteIds: string[], renderedText: string, date: string}} SentenceReport */

/** @returns {SentenceReport[]} */
function reportsLoad() {
  try {
    const a = JSON.parse(localStorage.getItem(REPORTS_KEY) || "[]");
    return Array.isArray(a) ? a.filter((r) => r && typeof r.blackId === "string" && Array.isArray(r.whiteIds) && typeof r.renderedText === "string") : [];
  } catch { return []; }
}
/** @param {SentenceReport[]} list */
function reportsSave(list) { try { localStorage.setItem(REPORTS_KEY, JSON.stringify(list.slice(-REPORTS_MAX))); } catch { /* memoria piena o non disponibile */ } }

/** Una combinazione è la stessa se ha la stessa carta nera e le stesse bianche nello stesso ordine. @param {{blackId: string, whiteIds: string[]}} r */
const reportKey = (r) => `${r.blackId}|${r.whiteIds.join(",")}`;

/** Una riga sola per segnalazione, da incollare dove serve (una riga di JSON per volta). @param {SentenceReport} r */
const reportLine = (r) => JSON.stringify({ blackId: r.blackId, whiteIds: r.whiteIds, renderedText: r.renderedText, date: r.date });

/** La combinazione è già segnalata? @param {{blackId: string, whiteIds: string[]}} r */
function reportHas(r) { const k = reportKey(r); return reportsLoad().some((x) => reportKey(x) === k); }

/**
 * Salva la segnalazione se non c'è già. In ogni caso restituisce la riga da copiare.
 * @param {{blackId: string, whiteIds: string[], renderedText: string}} r @param {Date} [now]
 * @returns {{added: boolean, line: string, total: number}}
 */
function reportAdd(r, now = new Date()) {
  const list = reportsLoad();
  const k = reportKey(r);
  const old = list.find((x) => reportKey(x) === k);
  if (old) return { added: false, line: reportLine(old), total: list.length };
  /** @type {SentenceReport} */
  const rec = { blackId: String(r.blackId), whiteIds: r.whiteIds.map(String), renderedText: String(r.renderedText), date: now.toISOString() };
  list.push(rec);
  reportsSave(list);
  return { added: true, line: reportLine(rec), total: Math.min(list.length, REPORTS_MAX) };
}

/** Tutte le segnalazioni, una riga ciascuna (il JSONL si apre ovunque). */
const reportsText = () => reportsLoad().map(reportLine).join("\n");
const reportsCount = () => reportsLoad().length;
function reportsClear() { try { localStorage.removeItem(REPORTS_KEY); } catch { /* niente da togliere */ } }
