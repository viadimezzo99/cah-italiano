// La sala d'attesa come carta nera: le regole della stanza sono una frase con degli spazi da riempire (vittoria, tempo, jolly, cambi mano, round speciali,
// mazzi, stanza). Qui c'è solo la logica pura (nessun accesso alla pagina), provata in test/lobby.test.js; il disegno sta in app.js e design-v2.css.

/** Punti per vincere che l'ospite può scegliere (come ROOM_WIN_SCORES in room.js). */
const ROOM_WINS = [3, 5, 8];
/** Tempo per rispondere, in secondi (come ROOM_ANSWER_TIMES in room.js): etichetta breve e valore. */
const TIME_CHOICES = /** @type {[string, number][]} */ ([["Nessun limite", 0], ["30 s", 30], ["60 s", 60], ["90 s", 90], ["2 min", 120]]);
const timeShort = (/** @type {number} */ s) => (s === 0 ? "Nessuno" : s >= 120 ? "2 min" : `${s} s`);

/** Le parole della frase, nell'ordine in cui si leggono. «kinds» (quali round speciali) c'è solo se i round speciali non sono spenti. */
const LOBBY_KEYS = ["win", "time", "jolly", "reshuffle", "twists", "kinds", "decks", "room"];
/** Il nome di ogni parola, com'è scritto sulla carta bianca che la cambia. */
const LOBBY_NAMES = { win: "Vittoria", time: "Tempo", jolly: "Jolly", reshuffle: "Cambia mano", twists: "Round speciali", kinds: "Quali round", decks: "Mazzi", room: "Stanza" };

/** Le parole che si possono cambiare ora (quali round speciali, solo se ce ne sono). */
function lobbyKeys(/** @type {any} */ st) {
  const tw = Number(st?.twists ?? 1);
  return LOBBY_KEYS.filter((k) => k !== "kinds" || tw > 0);
}

/** Il tempo come si dice nella frase: «senza limite di tempo», «in 30 secondi», «in 2 minuti». */
function lobbyTimeWords(/** @type {number} */ s) {
  return s <= 0 ? "senza limite di tempo" : s >= 120 ? `in ${Math.round(s / 60)} minuti` : `in ${s} secondi`;
}
/** Il tempo come sta sulla carta bianca: «Nessun limite», «30 secondi», «2 minuti». */
function lobbyTimeLong(/** @type {number} */ s) {
  return s <= 0 ? "Nessun limite" : s >= 120 ? `${Math.round(s / 60)} minuti` : `${s} secondi`;
}
/** I cambi mano come si dicono nella frase. */
function lobbyReshuffleWords(/** @type {number} */ rs) {
  return rs <= 0 ? "senza cambi mano" : rs >= 99 ? "con un cambio mano a ogni turno" : `con ${rs} ${rs === 1 ? "cambio" : "cambi"} mano a testa`;
}
/** I round speciali accesi, in una riga: «tutti e 4», «solo punto doppio», «punto doppio o lampo», «punto doppio, lampo o ruba punto». */
function lobbyKindsWords(/** @type {string[]} */ phrases, /** @type {number} */ total) {
  if (!phrases.length) return "nessuno";
  if (phrases.length >= total) return `tutti e ${total}`;
  if (phrases.length === 1) return `solo ${phrases[0]}`;
  return `${phrases.slice(0, -1).join(", ")} o ${phrases[phrases.length - 1]}`;
}

/**
 * La frase della sala, a pezzi: testo fisso e parole da riempire.
 * @param {any} st lo stato della stanza
 * @param {{kindsText?: string, decks?: number|null}} [extra] kindsText: i round speciali accesi già scritti; decks: quanti mazzi (null = non si sa, sono dell'ospite)
 * @returns {({t: "text", v: string} | {t: "blank", key: string, v: string})[]}
 */
function lobbyParts(st, extra = {}) {
  const win = ROOM_WINS.includes(st?.win) ? st.win : 5;
  const t = Number(st?.turnSeconds) || 0;
  const jolly = st?.jolly !== false;
  const rs = st?.reshuffles ?? 3, tw = Number(st?.twists ?? 1);
  const priv = st?.visibility === "private";
  const d = extra.decks !== undefined ? extra.decks : (st?.decks && Number.isFinite(st.decks.n) ? st.decks.n : null);
  /** @type {({t: "text", v: string} | {t: "blank", key: string, v: string})[]} */
  const out = [];
  const text = (/** @type {string} */ v) => out.push({ t: "text", v });
  const blank = (/** @type {string} */ key, /** @type {string} */ v) => out.push({ t: "blank", key, v });
  text("Vince chi arriva a "); blank("win", `${win} punti`);
  text(". Si risponde "); blank("time", lobbyTimeWords(t));
  text(", "); blank("jolly", jolly ? "con il jolly" : "senza jolly");
  text(" e "); blank("reshuffle", lobbyReshuffleWords(rs));
  text(". "); blank("twists", tw >= 2 ? "Spesso" : tw === 1 ? "Ogni tanto" : "Mai");
  text(" un turno cambia regola");
  if (tw > 0) { text(": "); blank("kinds", extra.kindsText ?? ""); }
  text(". Si pesca "); blank("decks", d === null ? "dai mazzi dell'ospite" : `da ${d} ${d === 1 ? "mazzo" : "mazzi"}`);
  text(". La stanza è "); blank("room", priv ? "privata" : "pubblica");
  text(".");
  return out;
}

/** La frase intera, senza segni: per chi la legge ad alta voce e per le prove. */
function lobbyText(/** @type {ReturnType<typeof lobbyParts>} */ parts) {
  return parts.map((p) => p.v).join("");
}

/** Dalla parola attiva alla successiva (o alla precedente), tornando all'inizio in fondo; una parola che non c'è più riporta alla prima. */
function lobbyStep(/** @type {string[]} */ keys, /** @type {string} */ cur, /** @type {number} */ by) {
  const i = keys.indexOf(cur);
  if (i < 0) return keys[0];
  return keys[(i + by + keys.length) % keys.length];
}
