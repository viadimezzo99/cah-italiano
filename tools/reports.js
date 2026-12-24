// «Segnala frase strana»: le combinazioni che suonano male, raccolte nel telefono (localStorage) durante le partite.
// Ogni segnalazione è { blackId, whiteIds, renderedText, date }: la carta nera, le bianche in ordine, la frase come il motore l'ha scritta e quando.
// Si copiano una per una (una riga di JSON) o tutte insieme (una riga per segnalazione). Logica provata in test/reports.test.js.

const REPORTS_KEY = "cah-reports";
const REPORTS_MAX = 500;   // oltre, le più vecchie si perdono: non riempie la memoria del telefono

/**
 * Una segnalazione. I campi dopo `date` ci sono solo se chi segnala li dà (dalla «Prova frasi»): i testi veri di nera e bianche (servono quando la carta
 * è scritta a mano o è tua), i controlli automatici, una nota, e da dove viene.
 * @typedef {{blackId: string, whiteIds: string[], renderedText: string, date: string, black?: string, whites?: string[], note?: string, checks?: string[], source?: string}} SentenceReport
 */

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
const reportLine = (r) => JSON.stringify({ blackId: r.blackId, whiteIds: r.whiteIds, renderedText: r.renderedText, date: r.date, ...reportExtras(r) });

/** I campi facoltativi, ripuliti: solo quelli presenti e del tipo giusto. @param {any} r @returns {Partial<SentenceReport>} */
function reportExtras(r) {
  /** @type {Partial<SentenceReport>} */
  const e = {};
  if (typeof r.black === "string") e.black = r.black;
  if (Array.isArray(r.whites)) e.whites = r.whites.map(String);
  if (typeof r.note === "string" && r.note.trim()) e.note = r.note.trim().slice(0, 400);
  if (Array.isArray(r.checks) && r.checks.length) e.checks = r.checks.slice(0, 8).map((x) => String(x).slice(0, 300));
  if (typeof r.source === "string" && r.source) e.source = r.source;
  return e;
}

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
  const rec = { blackId: String(r.blackId), whiteIds: r.whiteIds.map(String), renderedText: String(r.renderedText), date: now.toISOString(), ...reportExtras(r) };
  list.push(rec);
  reportsSave(list);
  return { added: true, line: reportLine(rec), total: Math.min(list.length, REPORTS_MAX) };
}

/**
 * Salva la segnalazione; se la combinazione c'era già ne aggiorna nota, controlli e testi (la data resta quella di prima).
 * @param {{blackId: string, whiteIds: string[], renderedText: string, black?: string, whites?: string[], note?: string, checks?: string[], source?: string}} r @param {Date} [now]
 * @returns {{added: boolean, line: string, total: number}}
 */
function reportSave(r, now = new Date()) {
  const list = reportsLoad();
  const old = list.find((x) => reportKey(x) === reportKey(r));
  if (!old) return reportAdd(r, now);
  Object.assign(old, { renderedText: String(r.renderedText) }, reportExtras(r));
  if (!(typeof r.note === "string" && r.note.trim())) delete old.note;   // la nota si può anche togliere
  if (!(Array.isArray(r.checks) && r.checks.length)) delete old.checks;   // i controlli sono quelli di adesso, non quelli di prima
  reportsSave(list);
  return { added: false, line: reportLine(old), total: list.length };
}

/** Toglie una segnalazione. @param {{blackId: string, whiteIds: string[]}} r */
function reportRemove(r) { const k = reportKey(r); reportsSave(reportsLoad().filter((x) => reportKey(x) !== k)); }

/** Come si scrive una carta: il testo con l'id tra parentesi quadre (se il testo non c'è, l'id da solo; gli id scritti a mano non servono). @param {string|undefined} text @param {string} id */
function reportCard(text, id) {
  const hand = /^(testo|jolly):/.test(id);
  if (typeof text !== "string") return hand ? id.replace(/^(testo|jolly):/, "") : id;
  return hand ? text : `${text} [${id}]`;
}

/**
 * Una segnalazione in parole, da leggere (e da incollare a chi deve correggerla): frase, carte con i loro id, controlli, nota.
 * @param {SentenceReport} r @param {number} n il numero d'ordine
 */
function reportReadable(r, n) {
  const righe = [`${n}. ${r.renderedText}`, `   Nera: ${reportCard(r.black, r.blackId)}`];
  const una = r.whiteIds.length === 1;
  r.whiteIds.forEach((id, i) => righe.push(`   Bianca${una ? "" : " " + (i + 1)}: ${reportCard(Array.isArray(r.whites) ? r.whites[i] : undefined, id)}`));
  if (Array.isArray(r.checks) && r.checks.length) righe.push(`   Controlli: ${r.checks.join(" | ")}`);
  if (r.note) righe.push(`   Nota: ${r.note}`);
  const coda = [r.source ? `Da: ${r.source}` : "", r.date ? r.date.slice(0, 10) : ""].filter(Boolean).join(" · ");
  if (coda) righe.push(`   ${coda}`);
  return righe.join("\n");
}
/** Tutte le segnalazioni in parole, con un'intestazione. */
function reportsReadable() {
  const list = reportsLoad();
  return `Frasi strane · Cards Against Humanity (${list.length})\n\n` + list.map((r, i) => reportReadable(r, i + 1)).join("\n\n");
}

/** Tutte le segnalazioni, una riga ciascuna (il JSONL si apre ovunque). */
const reportsText = () => reportsLoad().map(reportLine).join("\n");
const reportsCount = () => reportsLoad().length;
function reportsClear() { try { localStorage.removeItem(REPORTS_KEY); } catch { /* niente da togliere */ } }
