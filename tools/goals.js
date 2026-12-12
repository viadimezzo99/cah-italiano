// Obiettivi sbloccabili e premi di personalizzazione della scheda allenatore. Logica pura (nessun accesso alla pagina), provata in test/goals.test.js.
// Ogni obiettivo conta un numero del profilo (partite, vittorie, round, Memory...) e, raggiunta la soglia, regala una cosa da mettere sulla propria scheda:
// un titolo (la riga sotto il nome), una cornice (il bordo della scheda) o uno sfondo. Sono solo estetici: non cambiano nulla nel gioco.

/** I contatori del profilo oltre ai quattro storici (games, wins, rounds, jolly, che restano quelli delle partite locali). */
const PROFILE_COUNTERS = {
  og: 0,   // partite online giocate
  ow: 0,   // partite online vinte
  or: 0,   // round online vinti
  fw: 0,   // round vinti con il bonus Lampo
  dw: 0,   // round a punti doppi vinti
  sw: 0,   // punti rubati
  jp: 0,   // jolly giocati
  jd: 0,   // round giudicati da Re
  ws: 0,   // vittorie di fila in questo momento
  bs: 0,   // la serie di vittorie più lunga
};

// Premi: titoli, cornici e sfondi. L'id vuoto è quello di partenza (sempre disponibile). Le cornici e gli sfondi sono disegnati in design-v2.css
// (classi fr-<id> e bg-<id>): qui c'è solo il nome.
const LOOK_TITLES = [
  { id: "", name: "Nessun titolo" },
  { id: "esordiente", name: "Ancora innocente" },
  { id: "veterano", name: "Senza vita sociale" },
  { id: "vincitore", name: "Pura fortuna" },
  { id: "redeiround", name: "Leccapiedi" },
  { id: "giudice", name: "Potere assoluto" },
  { id: "penna", name: "Mente sporca" },
  { id: "doppio", name: "Doppio senso" },
  { id: "ladro", name: "Mani lunghe" },
  { id: "collez", name: "Accumulo seriale" },
  { id: "autore", name: "Talento sprecato" },
];
const LOOK_FRAMES = [
  { id: "", name: "Nessuna" },
  { id: "bronzo", name: "Bronzo" },
  { id: "argento", name: "Argento" },
  { id: "oro", name: "Oro" },
  { id: "fulmine", name: "Fulmine" },
  { id: "rete", name: "Rete" },
];
const LOOK_BGS = [
  { id: "", name: "Del personaggio" },
  { id: "brace", name: "Brace" },
  { id: "notte", name: "Notte" },
  { id: "aurora", name: "Aurora" },
  { id: "fuoco", name: "Fuoco" },
];
const LOOK_KINDS = { title: LOOK_TITLES, frame: LOOK_FRAMES, bg: LOOK_BGS };
const LOOK_KIND_LABEL = { title: "Titolo", frame: "Cornice", bg: "Sfondo" };

/**
 * Gli obiettivi. `icon`: il nome del disegno (lo disegna app.js), `stat`: il numero che si conta (vedi goalValue), `need`: la soglia, `reward`: cosa si sblocca.
 * @type {{id: string, icon: string, name: string, text: string, stat: string, need: number, reward: {kind: "title"|"frame"|"bg", id: string}}[]}
 */
const GOALS = [
  { id: "esordio", icon: "flag", name: "La prima volta", text: "Gioca la tua prima partita", stat: "tg", need: 1, reward: { kind: "title", id: "esordiente" } },
  { id: "habitue", icon: "play", name: "Ormai è un vizio", text: "Gioca 10 partite", stat: "tg", need: 10, reward: { kind: "frame", id: "bronzo" } },
  { id: "veterano", icon: "shield", name: "Hai altro da fare?", text: "Gioca 50 partite", stat: "tg", need: 50, reward: { kind: "title", id: "veterano" } },
  { id: "vittoria1", icon: "trophy", name: "Fortuna del principiante", text: "Vinci una partita", stat: "tw", need: 1, reward: { kind: "title", id: "vincitore" } },
  { id: "vittoria10", icon: "podium", name: "Non è più fortuna", text: "Vinci 10 partite", stat: "tw", need: 10, reward: { kind: "frame", id: "argento" } },
  { id: "vittoria50", icon: "crown", name: "Insopportabile", text: "Vinci 50 partite", stat: "tw", need: 50, reward: { kind: "frame", id: "oro" } },
  { id: "round25", icon: "check", name: "Il Re ti ama", text: "Vinci 25 round", stat: "tr", need: 25, reward: { kind: "bg", id: "brace" } },
  { id: "round100", icon: "star", name: "Bacia pure la pantofola", text: "Vinci 100 round", stat: "tr", need: 100, reward: { kind: "title", id: "redeiround" } },
  { id: "re20", icon: "gavel", name: "Il potere dà alla testa", text: "Scegli la risposta migliore da Re 20 volte", stat: "jd", need: 20, reward: { kind: "title", id: "giudice" } },
  { id: "memory3", icon: "grid", name: "Non dimentichi un torto", text: "Vinci il jolly con il Memory 3 volte", stat: "jolly", need: 3, reward: { kind: "bg", id: "notte" } },
  { id: "penna3", icon: "pen", name: "Scrivi quel che ti pare", text: "Gioca il jolly 3 volte", stat: "jp", need: 3, reward: { kind: "title", id: "penna" } },
  { id: "lampo3", icon: "bolt", name: "Più veloce della decenza", text: "Vinci 3 round con il bonus Lampo", stat: "fw", need: 3, reward: { kind: "frame", id: "fulmine" } },
  { id: "doppio3", icon: "layers", name: "Due al prezzo di uno", text: "Vinci 3 round a punti doppi", stat: "dw", need: 3, reward: { kind: "title", id: "doppio" } },
  { id: "ladro3", icon: "hat", name: "Chi trova ruba", text: "Rubi 3 punti con il round «Ruba punto»", stat: "sw", need: 3, reward: { kind: "title", id: "ladro" } },
  { id: "online5", icon: "globe", name: "Amici di Internet", text: "Gioca 5 partite online", stat: "og", need: 5, reward: { kind: "frame", id: "rete" } },
  { id: "online3w", icon: "people", name: "Spennapolli", text: "Vinci 3 partite online", stat: "ow", need: 3, reward: { kind: "bg", id: "aurora" } },
  { id: "serie3", icon: "flame", name: "Che noia, ancora tu", text: "Vinci 3 partite di fila", stat: "bs", need: 3, reward: { kind: "bg", id: "fuoco" } },
  { id: "mazzi3", icon: "books", name: "Non butti niente", text: "Gioca con 3 mazzi diversi", stat: "dp", need: 3, reward: { kind: "title", id: "collez" } },
  { id: "autore1", icon: "plus", name: "Il tuo mazzo, le tue colpe", text: "Crea o importa un mazzo tuo", stat: "dc", need: 1, reward: { kind: "title", id: "autore" } },
];

const _int = (/** @type {any} */ v) => (Number.isFinite(Number(v)) ? Math.max(0, Math.floor(Number(v))) : 0);

/**
 * Il numero che un obiettivo conta, dal profilo `p` (e da `extra`: {dc: mazzi miei, dp: mazzi diversi giocati}, che non stanno nel profilo).
 * tg/tw/tr sono i totali (partite locali + online).
 */
function goalValue(/** @type {string} */ stat, /** @type {any} */ p, /** @type {any} */ extra = {}) {
  switch (stat) {
    case "tg": return _int(p?.games) + _int(p?.og);
    case "tw": return _int(p?.wins) + _int(p?.ow);
    case "tr": return _int(p?.rounds) + _int(p?.or);
    case "dc": return _int(extra?.dc);
    case "dp": return _int(extra?.dp);
    default: return _int(p?.[stat]);
  }
}

/** Per ogni obiettivo: quanto manca e se è già sbloccato (`at` = quando, se lo è). */
function goalStates(/** @type {any} */ p, /** @type {any} */ extra = {}) {
  const got = p?.goals && typeof p.goals === "object" ? p.goals : {};
  return GOALS.map((g) => {
    const value = goalValue(g.stat, p, extra);
    const at = Number(got[g.id]) || 0;
    return { goal: g, value: Math.min(value, g.need), need: g.need, reached: value >= g.need, unlocked: at > 0, at };
  });
}

/** Gli obiettivi raggiunti ma non ancora registrati nel profilo: sono quelli da festeggiare adesso. */
function newGoals(/** @type {any} */ p, /** @type {any} */ extra = {}) {
  return goalStates(p, extra).filter((s) => s.reached && !s.unlocked).map((s) => s.goal);
}

/** I premi che il profilo ha sbloccato (registrati in `goals`), per tipo: gli id di partenza ci sono sempre. */
function unlockedRewards(/** @type {any} */ p) {
  const got = p?.goals && typeof p.goals === "object" ? p.goals : {};
  /** @type {Record<string, Set<string>>} */
  const out = { title: new Set([""]), frame: new Set([""]), bg: new Set([""]) };
  for (const g of GOALS) if (Number(got[g.id]) > 0) out[g.reward.kind].add(g.reward.id);
  return out;
}

/** L'id è uno dei premi conosciuti di quel tipo? */
function knownReward(/** @type {string} */ kind, /** @type {any} */ id) {
  return typeof id === "string" && (LOOK_KINDS[kind] ?? []).some((r) => r.id === id);
}

/** Il nome di un premio ("Veterano", "Oro"…). */
function rewardName(/** @type {string} */ kind, /** @type {string} */ id) {
  return (LOOK_KINDS[kind] ?? []).find((r) => r.id === id)?.name ?? "";
}

/**
 * Come si presenta una scheda: titolo, cornice e sfondo. Con `p` dato conta solo ciò che il profilo ha davvero sbloccato (la scelta salvata);
 * senza `p` (la scheda di un altro, arrivata dalla rete) basta che l'id sia conosciuto: è solo estetica.
 * @param {any} raw @param {any} [p]
 * @returns {{ti: string, fr: string, bg: string}}
 */
function cleanLook(raw, p) {
  const r = raw && typeof raw === "object" ? raw : {};
  const open = p ? unlockedRewards(p) : null;
  const pick = (/** @type {string} */ kind, /** @type {any} */ v) => (knownReward(kind, v) && (!open || open[kind].has(v)) ? v : "");
  return { ti: pick("title", r.ti), fr: pick("frame", r.fr), bg: pick("bg", r.bg) };
}

/** La scheda di questo profilo, con i premi che ha davvero (una scelta non più valida torna a quella di partenza). */
function lookOf(/** @type {any} */ p) { return cleanLook(p?.look, p); }

/** Come viaggia in rete: solo le voci diverse da quella di partenza (niente se è tutto di partenza). */
function lookRecord(/** @type {any} */ p) {
  const l = lookOf(p);
  /** @type {Record<string, string>} */
  const out = {};
  if (l.ti) out.ti = l.ti;
  if (l.fr) out.fr = l.fr;
  if (l.bg) out.bg = l.bg;
  return Object.keys(out).length ? out : undefined;
}

/** Quanti obiettivi ha sbloccato il profilo. */
function goalsDone(/** @type {any} */ p) {
  const got = p?.goals && typeof p.goals === "object" ? p.goals : {};
  return GOALS.filter((g) => Number(got[g.id]) > 0).length;
}

/**
 * Il profilo dopo una partita: serie di vittorie. Una vittoria allunga la serie (e la migliore), una sconfitta la azzera.
 * @param {any} p @param {boolean} won
 */
function afterGame(p, won) {
  const ws = won ? _int(p.ws) + 1 : 0;
  return { ...p, ws, bs: Math.max(_int(p.bs), ws) };
}

/** Il testo di un premio, per dire cosa si guadagna ("Titolo «Veterano»"). */
function rewardText(/** @type {{kind: string, id: string}} */ r) {
  const nm = rewardName(r.kind, r.id);
  return r.kind === "title" ? `Titolo «${nm}»` : r.kind === "frame" ? `Cornice ${nm}` : `Sfondo ${nm}`;
}
