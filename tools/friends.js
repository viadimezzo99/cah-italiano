// Amici: ID utente, richieste e lista amici. Qui c'è solo la logica, senza pagina né rete: l'app (tools/app.js) la usa e fa i collegamenti con Firebase.
//
// Come funziona, in breve:
//  - Ogni telefono ha un ID pubblico di 6 caratteri (USER_ID_CHARS) e un segreto che resta sul telefono. L'ID si trova in rooms/_users/<ID>
//    insieme a nome, avatar e statistiche (il profilo pubblico), e al `k` = impronta del segreto, che dice a chi appartiene quell'ID.
//  - Le richieste viaggiano come "lettere" in rooms/_box/<ID destinatario>/<chiave>: restano lì finché il destinatario apre l'app, che le legge e le toglie.
//  - La lista amici sta sul telefono. Ogni lettera cambia lo stato con `applyMail`, che non tocca né rete né memoria: restituisce il nuovo stato
//    e le lettere da spedire in risposta (ad esempio "accettata").

const USER_ID_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";   // niente I, L, O, 0, 1: non si confondono a voce o a occhio
const USER_ID_LEN = 6;
const FRIENDS_MAX = 60;           // amici al massimo
const INCOMING_MAX = 40;          // richieste in attesa al massimo (le altre si scartano: chiunque può scrivere nella posta)
const MAIL_TTL_MS = 30 * 24 * 60 * 60 * 1000;   // una lettera più vecchia di un mese non conta più
const INVITE_TTL_MS = 10 * 60 * 1000;           // un invito in stanza vale pochi minuti

/** Un ID nuovo, a caso. */
function newUserId() {
  const b = new Uint32Array(USER_ID_LEN);
  crypto.getRandomValues(b);
  let id = "";
  for (let i = 0; i < USER_ID_LEN; i++) id += USER_ID_CHARS[b[i] % USER_ID_CHARS.length];
  return id;
}
/** Il segreto che resta sul telefono (mai in rete: in rete va solo la sua impronta). */
function newUserSecret() {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}
/** L'impronta del segreto: sta accanto all'ID nel database e dice di chi è. */
function userKey(secret) { return sha256Hex(`cah-user:${String(secret)}`); }

/** Quello che si scrive o si incolla ("abc-12k", "ABC 12K") diventa un ID valido, oppure "". */
function cleanUserId(raw) {
  const s = String(raw ?? "").toUpperCase().replace(/[\s\-·._]/g, "");
  return s.length === USER_ID_LEN && [...s].every((c) => USER_ID_CHARS.includes(c)) ? s : "";
}
/** Per mostrarlo: ABC·12K (due gruppi da tre, più facile da dire e da leggere). */
function formatUserId(id) {
  const s = String(id ?? "");
  return s.length === USER_ID_LEN ? `${s.slice(0, 3)}·${s.slice(3)}` : s;
}

const clampInt = (v, lo, hi, d = 0) => (Number.isFinite(Number(v)) ? Math.min(hi, Math.max(lo, Math.floor(Number(v)))) : d);
// I nomi si accorciano con clipName (tools/room.js, caricato prima): lo stesso limite del profilo e della stanza.
const cleanText = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** La scheda di un profilo (titolo, cornice, sfondo) ripulita: solo id corti di lettere minuscole. Quali id esistono lo dice tools/goals.js (cleanLook). */
function cleanLookIds(raw) {
  const r = raw && typeof raw === "object" ? /** @type {any} */ (raw) : {};
  const id = (/** @type {any} */ v) => (typeof v === "string" && /^[a-z]{1,12}$/.test(v) ? v : "");
  return { ti: id(r.ti), fr: id(r.fr), bg: id(r.bg) };
}

/** Il profilo pubblico di un ID, ripulito (lo scrive chiunque nel database: si fida solo di numeri e testi corti). */
function cleanPublicProfile(raw) {
  if (!raw || typeof raw !== "object") return null;
  const r = /** @type {any} */ (raw);
  return {
    name: clipName(r.n),
    avatar: clampInt(r.a, 0, 99),
    games: clampInt(r.g, 0, 99999), wins: clampInt(r.w, 0, 99999), rounds: clampInt(r.r, 0, 99999), jolly: clampInt(r.j, 0, 99999),
    // Di più sulla scheda (le versioni vecchie non li mandano: restano a zero): partite e vittorie online, round Lampo, serie migliore, obiettivi, scheda.
    og: clampInt(r.og, 0, 99999), ow: clampInt(r.ow, 0, 99999), fw: clampInt(r.fw, 0, 99999), bs: clampInt(r.bs, 0, 99999), ng: clampInt(r.ng, 0, 99),
    look: cleanLookIds(r.lk),
    on: r.on === true,                                   // sta usando l'app adesso
    seen: Number.isFinite(Number(r.t)) ? Number(r.t) : 0,   // l'ultima volta che si è visto (ora del server)
  };
}
/**
 * Il profilo di questo telefono come va scritto nel database (nomi corti: ogni lettera si paga in dati).
 * Partite, vittorie e round sono i totali (locali + online); le voci in più (og, ow, fw, bs, ng, lk) ci sono solo se hanno un valore.
 * `p.ng` (obiettivi sbloccati) e `p.look` (la scheda scelta) li prepara l'app.
 */
function publicProfileRecord(p) {
  const sum = (/** @type {any} */ a, /** @type {any} */ b) => clampInt(clampInt(a, 0, 99999) + clampInt(b, 0, 99999), 0, 99999);
  const out = /** @type {Record<string, any>} */ ({ n: clipName(p.name), a: clampInt(p.avatar, 0, 99), g: sum(p.games, p.og), w: sum(p.wins, p.ow), r: sum(p.rounds, p.or), j: clampInt(p.jolly, 0, 99999) });
  for (const [k, v] of [["og", p.og], ["ow", p.ow], ["fw", p.fw], ["bs", p.bs]]) { const n = clampInt(v, 0, 99999); if (n) out[k] = n; }
  const ng = clampInt(p.ng, 0, 99);
  if (ng) out.ng = ng;
  const lk = cleanLookIds(p.look);
  const picked = Object.fromEntries(Object.entries(lk).filter(([, v]) => v));
  if (Object.keys(picked).length) out.lk = picked;
  return out;
}

const MAIL_TYPES = ["req", "acc", "dec", "rm", "inv"];
/** Una lettera della posta, ripulita; null se non è valida o è troppo vecchia. `now` = ora del server. */
function cleanMail(raw, now) {
  if (!raw || typeof raw !== "object") return null;
  const r = /** @type {any} */ (raw);
  const type = String(r.type ?? "");
  const from = cleanUserId(r.from);
  if (!MAIL_TYPES.includes(type) || !from) return null;
  const t = Number(r.t);
  if (Number.isFinite(t) && t > 0 && now - t > (type === "inv" ? INVITE_TTL_MS : MAIL_TTL_MS)) return null;
  const mail = { type, from, name: clipName(r.n), avatar: clampInt(r.a, 0, 99), t: Number.isFinite(t) ? t : 0 };
  if (type === "inv") {
    const code = String(r.code ?? "").toUpperCase();
    if (!/^[A-Z2-9]{4}$/.test(code)) return null;
    return { ...mail, code, title: cleanText(r.title, 24), locked: !!Number(r.locked) };
  }
  return mail;
}

/** Lo stato vuoto: amici, richieste ricevute (incoming) e inviate (outgoing), ognuna per ID con nome e avatar visti l'ultima volta. */
const emptyFriends = () => ({ friends: {}, incoming: {}, outgoing: {} });
/** Il testo salvato sul telefono, ripulito; uno stato illeggibile diventa vuoto. */
function loadFriendsState(raw) {
  const st = emptyFriends();
  let o = raw;
  if (typeof raw === "string") { try { o = JSON.parse(raw); } catch { o = null; } }
  if (!o || typeof o !== "object") return st;
  for (const key of ["friends", "incoming", "outgoing"]) {
    for (const [id, v] of Object.entries(o[key] && typeof o[key] === "object" ? o[key] : {})) {
      const cid = cleanUserId(id);
      if (!cid) continue;
      const e = /** @type {any} */ (v || {});
      st[key][cid] = { name: clipName(e.name), avatar: clampInt(e.avatar, 0, 99), t: Number.isFinite(Number(e.t)) ? Number(e.t) : 0 };
    }
  }
  return st;
}

const withEntry = (map, id, who, t) => ({ ...map, [id]: { name: who.name ?? map[id]?.name ?? "", avatar: who.avatar ?? map[id]?.avatar ?? 0, t } });
const without = (map, id) => { const m = { ...map }; delete m[id]; return m; };

/**
 * Cosa succede quando arriva una lettera. Restituisce { state, send: [{ to, type }], invite }:
 * il nuovo stato, le lettere da spedire in risposta e, per un invito valido, i dati dell'invito da mostrare.
 * @param {{friends: any, incoming: any, outgoing: any}} st
 * @param {string} me il mio ID
 * @param {{type: string, from: string, name: string, avatar: number, t: number}} mail
 */
function applyMail(st, me, mail, now = Date.now()) {
  const id = mail.from;
  const out = { state: st, send: /** @type {{to: string, type: string}[]} */ ([]), invite: /** @type {any} */ (null) };
  if (id === me) return out;
  const who = { name: mail.name, avatar: mail.avatar };
  switch (mail.type) {
    case "req": {
      if (st.friends[id]) {                                   // siamo già amici (uno dei due aveva perso la lista): si conferma
        out.send.push({ to: id, type: "acc" });
        out.state = { ...st, friends: withEntry(st.friends, id, who, st.friends[id].t || now) };
      } else if (st.outgoing[id]) {                           // ci siamo chiesti insieme: amici subito
        out.state = { friends: withEntry(st.friends, id, who, now), incoming: without(st.incoming, id), outgoing: without(st.outgoing, id) };
        out.send.push({ to: id, type: "acc" });
      } else if (st.incoming[id] || Object.keys(st.incoming).length < INCOMING_MAX) {
        out.state = { ...st, incoming: withEntry(st.incoming, id, who, now) };
      }
      return out;
    }
    case "acc": {
      if (!st.outgoing[id]) return out;                       // nessuno l'ha chiesto: ignorata
      if (Object.keys(st.friends).length >= FRIENDS_MAX && !st.friends[id]) return out;
      out.state = { friends: withEntry(st.friends, id, who, now), incoming: without(st.incoming, id), outgoing: without(st.outgoing, id) };
      return out;
    }
    case "dec":
      out.state = { ...st, outgoing: without(st.outgoing, id) };
      return out;
    case "rm":
      out.state = { friends: without(st.friends, id), incoming: without(st.incoming, id), outgoing: without(st.outgoing, id) };
      return out;
    case "inv":
      if (st.friends[id] && mail.t && now - mail.t <= INVITE_TTL_MS) out.invite = { from: id, name: st.friends[id].name || mail.name, ...mail };
      return out;
    default:
      return out;
  }
}

/** Gesti di chi usa la lista. Ognuno dà { state, send } come applyMail (o { error } se non si può). */
const friendActions = {
  /** Chiedo l'amicizia a `id` (con nome e avatar come li ho visti cercandolo). */
  request(st, me, id, who, now = Date.now()) {
    if (!id || id === me) return { error: "Questo è il tuo ID." };
    if (st.friends[id]) return { error: "È già tra i tuoi amici." };
    if (Object.keys(st.friends).length >= FRIENDS_MAX) return { error: `Hai già ${FRIENDS_MAX} amici: toglierne uno per aggiungerne altri.` };
    if (st.incoming[id]) return friendActions.accept(st, me, id, now);   // mi aveva già scritto lui: conta come accettare
    return { state: { ...st, outgoing: withEntry(st.outgoing, id, who, now) }, send: [{ to: id, type: "req" }] };
  },
  /** Accetto la richiesta di `id`. */
  accept(st, me, id, now = Date.now()) {
    const e = st.incoming[id];
    if (!e) return { error: "Richiesta non trovata." };
    return { state: { friends: withEntry(st.friends, id, e, now), incoming: without(st.incoming, id), outgoing: without(st.outgoing, id) }, send: [{ to: id, type: "acc" }] };
  },
  /** Rifiuto la richiesta di `id`. */
  decline(st, me, id) {
    if (!st.incoming[id]) return { error: "Richiesta non trovata." };
    return { state: { ...st, incoming: without(st.incoming, id) }, send: [{ to: id, type: "dec" }] };
  },
  /** Ritiro la richiesta che avevo mandato a `id`. */
  cancel(st, me, id) {
    if (!st.outgoing[id]) return { error: "Richiesta non trovata." };
    return { state: { ...st, outgoing: without(st.outgoing, id) }, send: [{ to: id, type: "rm" }] };
  },
  /** Tolgo `id` dagli amici (lui lo viene a sapere e mi toglie a sua volta). */
  remove(st, me, id) {
    if (!st.friends[id]) return { error: "Non è tra i tuoi amici." };
    return { state: { ...st, friends: without(st.friends, id) }, send: [{ to: id, type: "rm" }] };
  },
};

/** Amici ordinati: prima chi è in linea, poi per nome. `live`: profili pubblici letti dal database, per ID. */
function sortedFriends(st, live) {
  return Object.entries(st.friends).map(([id, e]) => ({ id, ...e, live: live?.[id] ?? null }))
    .sort((a, b) => Number(!!b.live?.on) - Number(!!a.live?.on) || (a.live?.name || a.name).localeCompare(b.live?.name || b.name, "it", { sensitivity: "base" }));
}

/** Com'è il rapporto con `id`: "friend" (amici), "incoming" (mi ha scritto lui), "outgoing" (ho scritto io), "none". */
function relationOf(st, id) {
  return st.friends[id] ? "friend" : st.incoming[id] ? "incoming" : st.outgoing[id] ? "outgoing" : "none";
}

/** Quando si è visto l'ultima volta, a parole: "In linea", "Visto 5 min fa", "Visto ieri"… `seen` e `now` sono ore del server. */
function lastSeenText(on, seen, now) {
  if (on) return "In linea";
  const t = Number(seen);
  if (!Number.isFinite(t) || t <= 0) return "Non in linea";
  const min = Math.floor(Math.max(0, now - t) / 60000);
  if (min < 1) return "Visto adesso";
  if (min < 60) return `Visto ${min} min fa`;
  const h = Math.floor(min / 60);
  if (h < 24) return `Visto ${h} ${h === 1 ? "ora" : "ore"} fa`;
  const d = Math.floor(h / 24);
  if (d === 1) return "Visto ieri";
  if (d < 30) return `Visto ${d} giorni fa`;
  return "Visto più di un mese fa";
}

const MESI = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
/** "Amici da oggi", "Amici dal 3 maggio 2026": da quando (ora del telefono o del server) siete amici. "" se non si sa. */
function friendSinceText(t, now) {
  const x = Number(t);
  if (!Number.isFinite(x) || x <= 0) return "";
  const d = new Date(x), n = new Date(now);
  if (d.toDateString() === n.toDateString()) return "Amici da oggi";
  return `Amici dal ${d.getDate()} ${MESI[d.getMonth()]}${d.getFullYear() === n.getFullYear() ? "" : ` ${d.getFullYear()}`}`;
}

/** Quante partite su cento ha vinto (intero), o null se non ha ancora giocato. */
function winRate(p) {
  const g = Number(p?.games), w = Number(p?.wins);
  return g > 0 ? Math.min(100, Math.round((Math.max(0, w) / g) * 100)) : null;
}

/** Un elenco di amici in due gruppi: chi è in linea adesso e gli altri (già ordinati da sortedFriends). */
function splitOnline(list) {
  return { online: list.filter((f) => f.live?.on), offline: list.filter((f) => !f.live?.on) };
}
