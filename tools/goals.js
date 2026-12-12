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
  kx: 0,   // persone espulse da una stanza che ospiti
  ke: 0,   // volte che sei stato espulso
  sh: 0,   // combinazioni condivise come immagine
};

// Premi: titoli, cornici e sfondi. L'id vuoto è quello di partenza (sempre disponibile). Le cornici e gli sfondi sono disegnati in design-v2.css
// (attributi data-fr=<id> e data-bg=<id>, nello stile dell'app: carta nera/bianca, inchiostro, arancio): qui c'è solo il nome. Gli id non cambiano mai (sono salvati nel profilo).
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
  { id: "dipendente", name: "Dipendenza cronica" },
  { id: "rullo", name: "Schiacciasassi" },
  { id: "toga", name: "Toga e martello" },
  { id: "velocista", name: "Velocista del nulla" },
  { id: "ingordo", name: "Ingordigia" },
  { id: "eremita", name: "Eremita online" },
  { id: "intoccabile", name: "Intoccabile" },
  { id: "vittima", name: "Vittima designata" },
  { id: "avvelenata", name: "Penna avvelenata" },
  { id: "buttafuori", name: "Buttafuori" },
  { id: "sgradito", name: "Persona non gradita" },
  { id: "esibito", name: "Esibizionista" },
];
const LOOK_FRAMES = [
  { id: "", name: "Nessuna" },
  { id: "bronzo", name: "Bronzo" },
  { id: "argento", name: "Argento" },
  { id: "oro", name: "Oro" },
  { id: "fulmine", name: "Lampo" },
  { id: "rete", name: "Tagliando" },
  { id: "diamante", name: "Carta bianca" },
  { id: "rovi", name: "Nastro" },
  { id: "neon", name: "Insegna" },
  { id: "ghiaccio", name: "Angoli" },
];
const LOOK_BGS = [
  { id: "", name: "In tinta" },
  { id: "brace", name: "Brace" },
  { id: "notte", name: "Carta nera" },
  { id: "aurora", name: "Quaderno" },
  { id: "fuoco", name: "Pericolo" },
  { id: "tramonto", name: "Fotocopia" },
  { id: "ciliegia", name: "Sugo" },
  { id: "abisso", name: "Catrame" },
  { id: "giungla", name: "Muffa" },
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
  { id: "partite100", icon: "hourglass", name: "Fai sul serio?", text: "Gioca 100 partite", stat: "tg", need: 100, reward: { kind: "title", id: "dipendente" } },
  { id: "vittorie100", icon: "gem", name: "Nessuno ti ferma", text: "Vinci 100 partite", stat: "tw", need: 100, reward: { kind: "frame", id: "diamante" } },
  { id: "round250", icon: "roller", name: "Rullo compressore", text: "Vinci 250 round", stat: "tr", need: 250, reward: { kind: "title", id: "rullo" } },
  { id: "re100", icon: "scales", name: "Giudice, giuria e boia", text: "Scegli la risposta migliore da Re 100 volte", stat: "jd", need: 100, reward: { kind: "title", id: "toga" } },
  { id: "lampo10", icon: "siren", name: "Ti rincorre la polizia", text: "Vinci 10 round con il bonus Lampo", stat: "fw", need: 10, reward: { kind: "title", id: "velocista" } },
  { id: "doppio10", icon: "fork", name: "Ingordo", text: "Vinci 10 round a punti doppi", stat: "dw", need: 10, reward: { kind: "title", id: "ingordo" } },
  { id: "ladro10", icon: "mask", name: "Cleptomane", text: "Rubi 10 punti con il round «Ruba punto»", stat: "sw", need: 10, reward: { kind: "frame", id: "rovi" } },
  { id: "online25", icon: "house", name: "Non esci mai di casa", text: "Gioca 25 partite online", stat: "og", need: 25, reward: { kind: "title", id: "eremita" } },
  { id: "online10w", icon: "fish", name: "Squalo di Internet", text: "Vinci 10 partite online", stat: "ow", need: 10, reward: { kind: "bg", id: "tramonto" } },
  { id: "serie5", icon: "skull", name: "Si salvi chi può", text: "Vinci 5 partite di fila", stat: "bs", need: 5, reward: { kind: "frame", id: "neon" } },
  { id: "serie10", icon: "devil", name: "Patto col diavolo", text: "Vinci 10 partite di fila", stat: "bs", need: 10, reward: { kind: "title", id: "intoccabile" } },
  { id: "penna10", icon: "note", name: "Graforrea", text: "Gioca il jolly 10 volte", stat: "jp", need: 10, reward: { kind: "bg", id: "ciliegia" } },
  { id: "perse10", icon: "thumbdown", name: "Perdere fa bene", text: "Perdi 10 partite", stat: "tl", need: 10, reward: { kind: "title", id: "vittima" } },
  { id: "perse50", icon: "bandage", name: "Ti piace soffrire", text: "Perdi 50 partite", stat: "tl", need: 50, reward: { kind: "bg", id: "abisso" } },
  { id: "mazzi5", icon: "factory", name: "Fabbrica di mazzi", text: "Crea o importa 5 mazzi tuoi", stat: "dc", need: 5, reward: { kind: "frame", id: "ghiaccio" } },
  { id: "mazzi6", icon: "compass", name: "Mai due volte lo stesso", text: "Gioca con 6 mazzi diversi", stat: "dp", need: 6, reward: { kind: "bg", id: "giungla" } },
  { id: "carte20", icon: "clock", name: "Hai troppo tempo libero", text: "Scrivi o importa 20 carte tue", stat: "cc", need: 20, reward: { kind: "title", id: "avvelenata" } },
  { id: "espelli1", icon: "ban", name: "Fuori dalle palle", text: "Espelli una persona dalla tua stanza", stat: "kx", need: 1, reward: { kind: "title", id: "buttafuori" } },
  { id: "espulso1", icon: "door", name: "Persona non gradita", text: "Fatti espellere da una stanza", stat: "ke", need: 1, reward: { kind: "title", id: "sgradito" } },
  { id: "condividi3", icon: "share", name: "Esibizionista", text: "Condividi 3 combinazioni come immagine", stat: "sh", need: 3, reward: { kind: "title", id: "esibito" } },
];

const _int = (/** @type {any} */ v) => (Number.isFinite(Number(v)) ? Math.max(0, Math.floor(Number(v))) : 0);

/**
 * Il numero che un obiettivo conta, dal profilo `p` (e da `extra`: {dc: mazzi miei, dp: mazzi diversi giocati, cc: carte mie}, che non stanno nel profilo).
 * tg/tw/tr sono i totali (partite locali + online), tl le partite perse.
 */
function goalValue(/** @type {string} */ stat, /** @type {any} */ p, /** @type {any} */ extra = {}) {
  switch (stat) {
    case "tg": return _int(p?.games) + _int(p?.og);
    case "tw": return _int(p?.wins) + _int(p?.ow);
    case "tr": return _int(p?.rounds) + _int(p?.or);
    case "dc": return _int(extra?.dc);
    case "dp": return _int(extra?.dp);
    case "cc": return _int(extra?.cc);
    case "tl": return Math.max(0, _int(p?.games) + _int(p?.og) - _int(p?.wins) - _int(p?.ow));   // partite perse = giocate - vinte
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
