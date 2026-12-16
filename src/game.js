import { blankAccepts, isQuoteSlot, familyOf, hasLexicon } from "./agreement.js";
import { affinity, cardHumor, cleanHum, guessHumor, HUMOR_CODES, BOT_HAND_BIAS, BOT_PLAY_NOISE, BOT_JUDGE_NOISE, BOT_OPP_WEIGHT, scriptScore } from "./humor.js";
// Motore delle regole di Cards Against Humanity (versione italiana).
// Nessuna dipendenza esterna: gira identico nel server Node e nel client.
// Ogni mutazione restituisce una lista di eventi, utile per animare la UI.

// Jolly: una carta bianca speciale, vinta dal Re con il Memory se lo finisce in tempo.
// Il giocatore la scrive a mano sulla carta nera. Finché la tiene, nessun altro può vincerla.
export const JOLLY = "JOLLY";
export const JOLLY_MAX = 80;

// I bot non devono essere più svelti di una persona. Il Re bot si prende 5 secondi a ogni passo (sfoglia ogni combinazione, confronta, sceglie,
// assegna il punto); un bot che risponde ci mette tra 3,5 e 7 secondi, ognuno col suo tempo. Vale in locale e online.
export const BOT_JUDGE_VIEW_MS = 5000;
export const BOT_PLAY_MIN_MS = 3500;
export const BOT_PLAY_MAX_MS = 7000;
// Chi guarda può tenere fermo il Re bot sulla combinazione che sta ascoltando o segnalando: al massimo HOLD_MAX_MS per volta e HOLD_TURN_MS in tutto per turno.
export const HOLD_MAX_MS = 15000;
export const HOLD_TURN_MS = 90000;
/** Quanto aspetta un bot prima di rispondere: un tempo a caso tra il minimo e il massimo. @param {() => number} [rnd] */
export function botPlayDelay(rnd = Math.random) {
  return Math.round(BOT_PLAY_MIN_MS + rnd() * (BOT_PLAY_MAX_MS - BOT_PLAY_MIN_MS));
}

export const DEFAULTS = {
  handSize: 10,
  winScore: 8, // le regole non fissano una fine: è un'opzione della stanza
  jolly: true, // la regola del jolly (il Re vince il jolly con il Memory): si sceglie a inizio partita
  reshuffles: 3, // quante volte a testa si può cambiare tutta la mano (0 = mai, 99 = a ogni turno): si sceglie a inizio partita
  firstJudge: null, // posizione (0, 1, 2...) di chi è il primo Re; null = a caso. Serve alla partita di prova del tutorial
  twists: 0, // round speciali: 0 mai, 1 ogni tanto, 2 spesso. Con 0 il motore non tira nessun dado in più, quindi le partite di prova restano uguali
  twistKinds: null, // quali round speciali sono accesi (nomi di TWISTS); null o assente = tutti
};

// Round speciale Lampo: il primo giocatore che risponde, se la sua combinazione vince, prende FAST_BONUS punti in più (quindi 2 invece di 1).
// Chi vince senza essere stato il primo prende il punto di sempre; il primo che non vince non prende nulla.
export const FAST_BONUS = 1;

// Round speciali: ogni tanto un turno cambia regola. Si decide a inizio turno e si vede (publicState.twist) in un banner.
//  double: chi vince prende 2 punti · fast (Lampo): chi risponde per primo, se poi vince, prende 2 punti · steal: chi vince ruba anche 1 punto a chi è più avanti
//  blind: la carta nera resta coperta finché tutti non hanno risposto (lo nasconde la UI; per le regole non cambia nulla)
export const TWISTS = ["double", "fast", "steal", "blind"];
const TWIST_CHANCE = [0, 0.4, 0.7];   // probabilità per turno, per "mai / ogni tanto / spesso"
const TWIST_DRY_BONUS = 0.15;         // più turni normali di fila ci sono stati, più è probabile che il prossimo sia speciale (mai oltre TWIST_CHANCE_MAX)
const TWIST_CHANCE_MAX = 0.95;

/** I round speciali accesi, sempre nell'ordine di TWISTS. Se non è un elenco (o manca) sono tutti; i nomi che non esistono si scartano.
 *  @param {unknown} kinds @returns {string[]} */
export function normalizeTwistKinds(kinds) {
  if (!Array.isArray(kinds)) return [...TWISTS];
  // «Vince la peggiore» non esiste più: chi l'aveva acceso trova al suo posto il Lampo.
  const list = kinds.map((k) => (k === "worst" ? "fast" : k));
  return TWISTS.filter((t) => list.includes(t));
}


// Generatore pseudo-casuale deterministico (mulberry32) per test ripetibili.
export function seededRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle(items, rng = Math.random) {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Divide il testo di una carta nera in segmenti, per disegnare gli spazi.
/** @param {string} text @returns {import("../types/cah.js").Segment[]} */
export function segments(text) {
  return text.split("____").flatMap((part, i, arr) => {
    /** @type {import("../types/cah.js").Segment[]} */
    const out = [{ type: "text", value: part }];
    if (i < arr.length - 1) out.push({ type: "blank", index: i });
    return out;
  });
}

export class Game {
  /**
   * @param {import("../types/cah.js").PlayerInput[]} players
   * @param {import("../types/cah.js").CardSet} cards
   * @param {import("../types/cah.js").GameOptions} options
   */
  constructor(players, cards, options = {}) {
    if (players.length < 3) throw new Error("Servono almeno 3 giocatori");
    const ids = new Set(players.map((p) => p.id));
    if (ids.size !== players.length) throw new Error("ID giocatori duplicati");

    this.opts = { ...DEFAULTS, ...options };
    this.rng = this.opts.rng ?? Math.random;
    this.cardText = new Map([...cards.white, ...cards.black].map((c) => [c.id, c.text]));
    this.catById = new Map([...cards.white, ...cards.black].map((c) => [c.id, c.cat ?? "Originali"]));
    this.whiteById = new Map(cards.white.map((c) => [c.id, c]));
    this.humById = new Map(cards.white.map((c) => [c.id, cardHumor(c)]));   // il tipo di umorismo di ogni carta bianca (vedi humor.js)
    this.blackById = new Map(cards.black.map((c) => [c.id, c]));

    /** @type {{id:string, name:string, isBot:boolean, humor:string|null, hand:string[], score:number, reshuffledRound:number|null, reshufflesLeft:number}[]} */
    this.players = players.map((p) => ({
      id: p.id,
      name: p.name,
      isBot: !!p.isBot,
      humor: p.isBot && Object.hasOwn(HUMOR_CODES, p.humor ?? "") ? /** @type {string} */ (p.humor) : null,   // il tipo di umorismo di un bot: guida mano, giocate e scelte del Re
      hand: [],
      score: 0,
      reshuffledRound: null,   // ultimo turno in cui ha rimescolato la mano
      reshufflesLeft: Math.max(0, Math.min(99, Math.floor(Number(this.opts.reshuffles) || 0))),   // cambi mano ancora a disposizione
    }));
    // Registro delle carte già uscite nella stanza: sopravvive alle partite, si azzera solo quando i mazzi sono finiti.
    /** @type {import("../types/cah.js").CardPool} */
    this.pool = this.opts.pool ?? { white: new Set(), black: new Set() };
    this.allWhite = cards.white.map((c) => c.id);
    this.allBlack = cards.black.map((c) => c.id);
    /** @type {string[]} */ this.discard = [];
    /** @type {string[]} */ this.blackDiscard = [];
    /** @type {string[]} */ this.deck = [];
    /** @type {string[]} */ this.blackDeck = [];
    this.refillWhite();
    this.refillBlack();

    this.phase = "lobby"; // lobby | playing | judging | roundEnd | over
    this.round = 0;
    this.judgeIndex = -1;
    /** @type {import("../types/cah.js").BlackCard|null} */
    this.currentBlack = null;
    /** @type {Map<string, string[]>} */
    this.submissions = new Map(); // playerId -> cardIds
    /** @type {string[]} */
    this.revealOrder = []; // playerIds in ordine mischiato per il giudice
    /** @type {string|null} */
    this.lastWinner = null;
    /** @type {string[]|null} */
    this.lastWinCards = null;
    this.peek = -1;        // quante combinazioni il Re ha già sfogliato: le altre le vedono in fila
    this.compare = false;  // il Re ha premuto "Vedi tutte": tutti vedono le combinazioni affiancate
    /** @type {number|null} */
    this.selected = null;  // la combinazione che il Re sta guardando, vista da tutti
    /** @type {number|null} */
    this.pickedIndex = null;
    /** @type {string|null} */
    this.winner = null;
    this.winnerSeed = null;   // numero a caso (0..1) estratto una volta a fine partita: sceglie la frase della schermata di vittoria, uguale per tutti
    /** @type {string|null} */
    this.twist = null;         // il round speciale del turno in corso (vedi TWISTS), o null
    this.twistDry = 0;         // quanti turni normali di fila dopo il primo: alzano la probabilità del round speciale, così non passano partite senza
    /** @type {{fromId: string, toId: string}|null} */
    this.lastSteal = null;     // "steal": a chi è stato rubato il punto e da chi (null se non c'era nulla da rubare)
    /** @type {string|null} */
    this.fastId = null;        // Lampo: chi ha risposto per primo in questo turno (null finché nessuno ha risposto, o senza Lampo)
    /** @type {{id: string, won: boolean}|null} */
    this.lastFast = null;      // Lampo: il più veloce dell'ultimo turno e se ha vinto (quindi preso il bonus)
    /** @type {string|null} */
    this.jollyHolder = null;   // id del giocatore che tiene il jolly (o null)
    /** @type {Map<string, string>} */
    this.jollyTexts = new Map(); // playerId -> testo scritto a mano per il jolly giocato in questo turno
    /** @type {Set<string>} */
    this.leaving = new Set();    // espulsi a turno concluso: escono all'inizio del turno dopo (vedi removePlayer)
  }

  /** Testo di una carta per un giocatore: il jolly ha il testo scritto da chi l'ha giocato. */
  cardTextFor(playerId, cardId) {
    if (cardId === JOLLY) return this.jollyTexts.get(playerId) ?? "";
    return this.text(cardId) ?? "";
  }

  // ---------------------------------------------------------------- mazzi

  // Ogni carta esce una volta prima che il mazzo ricominci: a mazzo esaurito si ricomincia dalle carte non ancora uscite.
  draw() {
    if (!this.deck.length) this.refillWhite();
    const id = this.deck.pop() ?? null;
    if (id !== null) this.pool.white.add(id);
    return id;
  }

  /**
   * L'ordine in cui si danno le carte: prima le persone, poi i bot. Le persone ricevono una mano come se i bot non ci fossero;
   * i bot scelgono, tra quello che resta, le carte del loro umorismo. Così ciò che non prendi tu lo prendono i bot, e mai il contrario.
   */
  dealOrder() {
    return [...this.players.filter((p) => !p.isBot), ...this.players.filter((p) => p.isBot)];
  }

  /** Una carta piace a un bot se è del suo tipo di umorismo (principale o secondario). */
  likes(player, cardId) {
    return !!player.humor && affinity(player.humor, this.humById.get(cardId) ?? "") > 0;
  }

  /** Pesca per un giocatore: un bot, spesso, prende dal mazzo una carta del suo tipo di umorismo (se ce n'è). */
  drawFor(player) {
    if (player.humor && this.rng() < BOT_HAND_BIAS) {
      if (!this.deck.length) this.refillWhite();
      for (let i = this.deck.length - 1; i >= 0; i--) {
        if (!this.likes(player, this.deck[i])) continue;
        const [id] = this.deck.splice(i, 1);
        this.pool.white.add(id);
        return id;
      }
    }
    return this.draw();
  }

  drawBlack() {
    if (!this.blackDeck.length) this.refillBlack();
    const id = this.blackDeck.pop() ?? null;
    if (id !== null) this.pool.black.add(id);
    return id;
  }

  // Nuovo mazzo bianco: prima le carte che non sono uscite nella stanza, poi tutte quelle non in gioco.
  refillWhite() {
    const inUse = new Set([...this.discard, ...this.players.flatMap((p) => p.hand)]);
    const fresh = this.allWhite.filter((id) => !inUse.has(id));
    const notRecent = fresh.filter((id) => !this.pool.white.has(id));
    if (!notRecent.length) this.pool.white.clear();
    this.deck = shuffle(notRecent.length ? notRecent : fresh.length ? fresh : this.allWhite, this.rng);
  }

  refillBlack() {
    const inUse = new Set([...this.blackDiscard, this.currentBlack?.id].filter(Boolean));
    const fresh = this.allBlack.filter((id) => !inUse.has(id));
    const notRecent = fresh.filter((id) => !this.pool.black.has(id));
    if (!notRecent.length) this.pool.black.clear();
    this.blackDeck = shuffle(notRecent.length ? notRecent : fresh.length ? fresh : this.allBlack, this.rng);
  }

  /** @param {string} cardId @returns {string|undefined} */
  text(cardId) {
    return this.cardText.get(cardId);
  }

  get judge() {
    return this.judgeIndex >= 0 ? this.players[this.judgeIndex] : null;
  }

  /** Il Re del turno in corso. Errore chiaro se manca (partita non iniziata). */
  activeJudge() {
    const j = this.judge;
    if (!j) throw new Error("Nessun Re in questo turno");
    return j;
  }

  /** La carta nera in gioco. Errore chiaro se manca. */
  activeBlack() {
    if (!this.currentBlack) throw new Error("Nessuna carta nera in gioco");
    return this.currentBlack;
  }

  /** Le carte giocate da un giocatore in questo turno. */
  submitted(playerId) {
    const ids = this.submissions.get(playerId);
    if (!ids) throw new Error(`Nessuna risposta da ${playerId}`);
    return ids;
  }

  player(id) {
    const p = this.players.find((x) => x.id === id);
    if (!p) throw new Error(`Giocatore sconosciuto: ${id}`);
    return p;
  }

  // ---------------------------------------------------------------- partita

  start() {
    if (this.phase !== "lobby") throw new Error("La partita è già iniziata");
    const events = [];
    this.dealOpening(events);
    for (const p of this.dealOrder()) {
      this.fill(p, events);
    }
    const first = this.opts.firstJudge;
    this.judgeIndex = typeof first === "number" && Number.isInteger(first) && first >= 0 && first < this.players.length ? first : Math.floor(this.rng() * this.players.length);
    this.beginRound(events);
    return events;
  }

  // Pescata iniziale: per ogni giocatore almeno 4 Soggetti e 4 Azioni,
  // le altre carte a caso in categorie diverse. Nessuna carta è data a due giocatori.
  dealOpening(events) {
    const cat = (id) => this.catById.get(id);
    const pool = this.deck.slice();
    // Un bot con un suo umorismo, spesso (BOT_HAND_BIAS), prende prima le carte del suo tipo che rispettano la regola.
    const takeOne = (pred, p) => {
      let i = p?.humor && this.rng() < BOT_HAND_BIAS ? pool.findIndex((x) => pred(x) && this.likes(p, x)) : -1;
      if (i < 0) i = pool.findIndex(pred);
      return i < 0 ? null : pool.splice(i, 1)[0];
    };
    for (const p of this.dealOrder()) {
      const picks = [];
      for (let k = 0; k < 4; k++) {
        const id = takeOne((x) => cat(x) === "Soggetti", p);
        if (id !== null) picks.push(id);
      }
      for (let k = 0; k < 4; k++) {
        const id = takeOne((x) => cat(x) === "Azioni", p);
        if (id !== null) picks.push(id);
      }
      const usedCats = new Set();
      const others = Math.max(0, this.opts.handSize - picks.length);
      for (let k = 0; k < others; k++) {
        const id = takeOne((x) => !usedCats.has(cat(x)) && cat(x) !== "Soggetti" && cat(x) !== "Azioni", p)
          ?? takeOne(() => true, p);
        if (id === null) break;
        usedCats.add(cat(id));
        picks.push(id);
      }
      for (const id of picks) {
        p.hand.push(id);
        this.pool.white.add(id);
        events.push({ type: "draw", playerId: p.id, cardId: id });
      }
    }
    this.deck = pool;
  }

  fill(player, events) {
    // Il jolly è un'undicesima carta: non riduce la pesca normale.
    const target = this.opts.handSize + (player.hand.includes(JOLLY) ? 1 : 0);
    while (player.hand.length < target) {
      const id = this.drawFor(player);
      if (id === null) break;
      player.hand.push(id);
      events.push({ type: "draw", playerId: player.id, cardId: id });
    }
  }

  beginRound(events) {
    if (this.currentBlack) this.blackDiscard.push(this.currentBlack.id);
    const blackId = this.drawBlack();
    const black = blackId === null ? undefined : this.blackById.get(blackId);
    // Mazzo senza carte nere (per esempio un mazzo personale di sole bianche): errore chiaro invece di un crash dopo.
    if (!black) throw new Error("Nessuna carta nera disponibile nei mazzi scelti");
    this.currentBlack = black;
    this.round += 1;
    this.ensureFit();
    this.submissions = new Map();
    this.jollyTexts = new Map();
    this.revealOrder = [];
    this.lastSteal = null;
    this.fastId = null;
    this.lastFast = null;
    this.twist = this.pickTwist();
    this.phase = "playing";
    events.push({ type: "round", round: this.round, judgeId: this.activeJudge().id, blackId: black.id, twist: this.twist });
  }

  /** Il round speciale di questo turno (o null), tra quelli accesi (opts.twistKinds). Mai al primo turno, mai lo stesso due volte di fila; "steal" solo se qualcuno ha punti da rubare, "fast" solo se tra chi risponde c'è una persona. */
  pickTwist() {
    const level = Math.max(0, Math.min(2, Math.floor(Number(this.opts.twists) || 0)));
    if (!level || this.round < 2) return null;
    const chance = Math.min(TWIST_CHANCE_MAX, TWIST_CHANCE[level] + TWIST_DRY_BONUS * this.twistDry);
    if (this.rng() >= chance) { this.twistDry += 1; return null; }
    const anyPoints = this.players.some((p) => p.score > 0);
    // Lampo ha senso solo se c'è una persona in gara: se il Re è l'unico umano, a rispondere sono solo i bot.
    const judgeId = this.activeJudge().id;
    const racer = this.players.some((p) => !p.isBot && p.id !== judgeId);
    const allowed = normalizeTwistKinds(this.opts.twistKinds).filter((t) => (t !== "steal" || anyPoints) && (t !== "fast" || racer));
    // Mai lo stesso due volte di fila, a meno che non ce ne sia altro da estrarre (una sola variante accesa).
    const others = allowed.filter((t) => t !== this.twist);
    const kinds = others.length ? others : allowed;
    const twist = kinds[Math.floor(this.rng() * kinds.length)] ?? null;
    this.twistDry = twist ? 0 : this.twistDry + 1;
    return twist;
  }

  // Ogni giocatore che deve rispondere ha in mano almeno due carte che entrano in ogni spazio della nera:
  // se non le ha, ne prende dal mazzo al posto di quelle che non entrano. Così le frasi reggono più spesso.
  ensureFit() {
    const black = this.currentBlack;
    if (!black || !black.blanks) return;
    const accepts = blankAccepts(black.text);
    const fitsSlot = (acc) => (id) => { const w = this.whiteById.get(id); return !!w && acc.includes(w.family); };
    for (const p of this.dealOrder()) {
      if (this.judge && p.id === this.activeJudge().id) continue;
      accepts.forEach((acc, slot) => {
        const fits = fitsSlot(acc);
        // Almeno due carte che entrano; nelle citazioni almeno una è una vera "Frase" (esclamazione, meme), non solo un infinito.
        const quote = isQuoteSlot(black.text.split("____")[slot] ?? "");
        const isFrase = (id) => this.whiteById.get(id)?.family === "CITAZIONE";
        const wants = quote ? [{ ok: fits, min: 2 }, { ok: isFrase, min: 1 }] : [{ ok: fits, min: 2 }];
        for (const { ok, min } of wants) {
          while (p.hand.filter(ok).length < min) {
            // Un bot, tra le carte che ci stanno, preferisce quelle del suo umorismo, e cede per prime quelle che non gli piacciono.
            const liked = p.humor ? this.deck.findIndex((id) => ok(id) && this.likes(p, id)) : -1;
            const idx = liked >= 0 ? liked : this.deck.findIndex(ok);
            if (idx < 0) break;
            let victim = p.humor ? p.hand.findIndex((id) => id !== JOLLY && !fits(id) && !this.likes(p, id)) : -1;
            if (victim < 0) victim = p.hand.findIndex((id) => id !== JOLLY && !fits(id));
            if (victim < 0) break;
            const [incoming] = this.deck.splice(idx, 1);
            const [out] = p.hand.splice(victim, 1, incoming);
            this.deck.push(out);
            this.pool.white.add(incoming);
          }
        }
      });
    }
  }

  /**
   * Il Re ha finito il Memory prima che tutti abbiano risposto: vince il jolly.
   * Se qualcuno lo tiene già, o il turno non è più in corso, non succede nulla.
   */
  awardJolly(playerId) {
    if (!this.opts.jolly || this.phase !== "playing" || this.jollyHolder !== null) return [];
    if (!this.judge || this.activeJudge().id !== playerId) return [];
    if (this.submissions.size >= this.players.length - 1) return [];
    const p = this.player(playerId);
    this.jollyHolder = playerId;
    p.hand.unshift(JOLLY);   // è la prima carta della mano: chi la riceve la vede subito
    return [{ type: "jolly", playerId }];
  }

  /**
   * Il giocatore invia le carte bianche per completare la nera. Il jolly richiede il testo scritto a mano.
   * `late`: la giocata la fa il motore perché il tempo è scaduto (non vale come "più veloce" del Lampo).
   */
  play(playerId, cardIds, jollyText, { late = false } = {}) {
    if (this.phase !== "playing") throw new Error("Non è il momento di giocare");
    const p = this.player(playerId);
    if (p.id === this.activeJudge().id) throw new Error("Il Re delle Carte non gioca carte bianche");
    if (this.submissions.has(playerId)) throw new Error("Hai già giocato");
    const need = this.activeBlack().blanks;
    if (cardIds.length !== need) throw new Error(`Servono ${need} carte`);
    if (new Set(cardIds).size !== cardIds.length) throw new Error("Carte duplicate");
    for (const id of cardIds) {
      if (!p.hand.includes(id)) throw new Error("Carta non in mano");
    }
    const usesJolly = cardIds.includes(JOLLY);
    let text = "";
    if (usesJolly) {
      if (this.jollyHolder !== playerId) throw new Error("Il jolly non è tuo");
      text = typeof jollyText === "string" ? jollyText.replace(/\s+/g, " ").trim() : "";
      if (!text) throw new Error("Scrivi il testo del jolly");
      if (text.length > JOLLY_MAX) throw new Error(`Il jolly ammette al massimo ${JOLLY_MAX} caratteri`);
    }

    const events = [];
    for (const id of cardIds) {
      p.hand.splice(p.hand.indexOf(id), 1);
      // Il jolly non va negli scarti: torna in gioco e può essere rivinto.
      if (id !== JOLLY) this.discard.push(id);
    }
    if (usesJolly) {
      this.jollyHolder = null;
      this.jollyTexts.set(playerId, text);
      events.push({ type: "jollyUsed", playerId });
    }
    // Lampo: il primo che risponde (a tempo scaduto non vale: nessuno è stato veloce)
    if (this.twist === "fast" && !late && this.submissions.size === 0) this.fastId = playerId;
    this.submissions.set(playerId, cardIds.slice());
    events.push({ type: "played", playerId, cardIds: cardIds.slice() });

    this.startJudgingIfComplete(events);
    return events;
  }

  /** Quando hanno risposto tutti (tranne il Re) si passa al giudizio. */
  startJudgingIfComplete(events) {
    const expected = this.players.length - 1;
    if (this.phase === "playing" && expected > 0 && this.submissions.size === expected) {
      this.phase = "judging";
      this.revealOrder = shuffle([...this.submissions.keys()], this.rng);
      this.pickedIndex = null;
      this.compare = false;
      this.selected = null;
      // Tutti partono dalla prima combinazione: il Re bot le sfoglia come quello umano.
      this.peek = 0;
      events.push({ type: "judging", count: this.revealOrder.length });
    }
  }

  /** Versione per il giudice: le risposte senza nome. */
  reveal() {
    if (this.phase !== "judging") return [];
    return this.revealOrder.map((playerId, index) => ({
      index,
      cards: this.submitted(playerId).map((id) => ({ id, text: this.cardTextFor(playerId, id) })),
    }));
  }

  /** Durante il giudizio chi non è il Re riceve il testo solo delle combinazioni già sfogliate. */
  revealFor(forPlayerId) {
    const all = this.reveal();
    if (this.phase !== "judging" || forPlayerId === this.judge?.id || this.compare) return all;
    return all.map((r) => (r.index <= this.peek ? r : { index: r.index, cards: null }));
  }

  /** Il Re ha sfogliato fino a questa combinazione: gli altri la vedono comparire. */
  peekTo(judgeId, index) {
    if (this.phase !== "judging" || judgeId !== this.activeJudge().id) return;
    if (!Number.isInteger(index) || index < 0 || index >= this.revealOrder.length) return;
    this.peek = Math.max(this.peek, index);
  }

  /** Il Re ha premuto "Vedi tutte": tutti vedono le combinazioni affiancate. */
  compareAll(judgeId) {
    if (this.phase !== "judging" || judgeId !== this.activeJudge().id) return;
    this.compare = true;
    this.peek = this.revealOrder.length - 1;
  }

  /** La combinazione che il Re sta guardando (o null): la vedono anche gli altri. */
  selectTo(judgeId, index) {
    if (this.phase !== "judging" || judgeId !== this.activeJudge().id) return;
    this.selected = Number.isInteger(index) && index >= 0 && index < this.revealOrder.length ? index : null;
  }

  /** Il Re sceglie la risposta preferita. */
  pick(judgeId, index) {
    if (this.phase !== "judging") throw new Error("Non ci sono risposte da giudicare");
    if (judgeId !== this.activeJudge().id) throw new Error("Solo il Re può scegliere");
    if (!Number.isInteger(index) || index < 0 || index >= this.revealOrder.length) {
      throw new Error("Scelta non valida");
    }
    const winnerId = this.revealOrder[index];
    const winner = this.player(winnerId);
    // Lampo: se vince proprio chi ha risposto per primo, il punto vale doppio; se il più veloce non vince, resta a mani vuote.
    const fastWon = this.twist === "fast" && this.fastId === winnerId;
    winner.score += (this.twist === "double" ? 2 : 1) + (fastWon ? FAST_BONUS : 0);
    this.lastFast = this.twist === "fast" && this.fastId ? { id: this.fastId, won: fastWon } : null;
    // Ruba punto: oltre al suo, il vincitore prende 1 punto a chi, tra gli altri, ne ha di più (a pari punti, a sorte). Se nessuno ne ha, niente.
    this.lastSteal = null;
    if (this.twist === "steal") {
      const rivals = this.players.filter((p) => p.id !== winnerId && p.score > 0);
      const top = Math.max(0, ...rivals.map((p) => p.score));
      const tied = rivals.filter((p) => p.score === top);
      const victim = tied[Math.floor(this.rng() * tied.length)];
      if (victim) { victim.score -= 1; winner.score += 1; this.lastSteal = { fromId: victim.id, toId: winnerId }; }
    }
    this.lastWinner = winnerId;
    this.pickedIndex = index;
    this.lastWinCards = this.submitted(winnerId).map((id) => this.cardTextFor(winnerId, id));
    this.phase = "roundEnd";

    /** @type {import("../types/cah.js").GameEvent[]} */
    const events = [{ type: "picked", winnerId, index, blackId: this.activeBlack().id, twist: this.twist, steal: this.lastSteal, fast: this.lastFast }];
    const turnEnd = this.checkWinner();
    if (turnEnd) events.push(turnEnd);
    return events;
  }

  checkWinner() {
    if (this.opts.winScore == null) return null;
    const top = this.players.reduce((a, b) => (b.score > a.score ? b : a));
    if (top.score >= this.opts.winScore) {
      this.winner = top.id;
      this.winnerSeed = this.rng();
      this.phase = "over";
      return { type: "gameOver", winnerId: top.id, score: top.score };
    }
    return null;
  }

  /** Dopo la scelta: rimette in mano le carte, passa il Re, apre la nuova nera. */
  /** Una volta per turno il giocatore rimescola la mano: le carte in mano vanno via e ne pesca altrettante nuove. */
  canReshuffle(playerId) {
    const p = this.players.find((x) => x.id === playerId);
    if (!p || this.phase !== "playing") return false;
    if (this.judge && this.activeJudge().id === playerId) return false;
    if (this.submissions.has(playerId)) return false;
    return p.reshuffledRound !== this.round && p.reshufflesLeft > 0;
  }

  reshuffleHand(playerId) {
    if (!this.canReshuffle(playerId)) throw new Error("Non puoi rimescolare la mano adesso");
    const p = this.player(playerId);
    p.reshuffledRound = this.round;
    p.reshufflesLeft -= 1;
    // Il jolly resta in mano: non si rimescola.
    const keep = p.hand.filter((id) => id === JOLLY);
    this.discard.push(...p.hand.splice(0).filter((id) => id !== JOLLY));
    p.hand.push(...keep);
    const events = [];
    this.fill(p, events);
    return events;
  }

  nextRound() {
    if (this.phase !== "roundEnd") throw new Error("Il round non è ancora concluso");
    const events = [];
    this.applyLeaving(events);
    this.judgeIndex = (this.judgeIndex + 1) % this.players.length;
    for (const p of this.dealOrder()) this.fill(p, events);
    this.beginRound(events);
    return events;
  }

  // ------------------------------------------------ uscite dalla partita (espulsione)

  /**
   * Un giocatore esce dalla partita (l'ospite lo espelle). Le sue carte vanno negli scarti, il jolly resta libero.
   * - turno in corso (si risponde o si sceglie): esce subito; se era il Re il turno salta (le risposte restano scartate) e ne comincia uno nuovo con il Re dopo di lui;
   *   se gli altri avevano già risposto tutti, si passa al giudizio;
   * - turno appena concluso: esce all'inizio del turno dopo, per non togliere il vincitore dalla schermata che tutti stanno guardando.
   * Con meno di 3 giocatori la partita non può continuare: errore, lo decide chi chiama (la stanza la interrompe).
   * @param {string} playerId
   */
  removePlayer(playerId) {
    if (this.phase === "lobby" || this.phase === "over") throw new Error("Nessun turno in corso");
    const p = this.player(playerId);
    const remaining = this.players.length - this.leaving.size - (this.leaving.has(playerId) ? 0 : 1);
    if (remaining < 3) throw new Error("Servono almeno 3 giocatori");
    if (this.phase === "roundEnd") {
      this.leaving.add(playerId);
      return [{ type: "leaving", playerId }];
    }
    /** @type {import("../types/cah.js").GameEvent[]} */
    const events = [{ type: "left", playerId }];
    const idx = this.players.indexOf(p);
    const wasJudge = idx === this.judgeIndex;
    this.discardPlayer(p);
    if (idx < this.judgeIndex) this.judgeIndex -= 1;
    if (wasJudge) {
      // Senza il Re il turno non si può chiudere: le risposte restano scartate e si riparte con il Re dopo di lui (ora nella stessa posizione).
      this.judgeIndex %= this.players.length;
      for (const q of this.dealOrder()) this.fill(q, events);
      this.beginRound(events);
      return events;
    }
    if (this.phase === "judging") {
      // La sua combinazione sparisce dal giudizio: la vista del Re si riallinea.
      this.revealOrder = this.revealOrder.filter((id) => id !== playerId);
      this.selected = null;
      this.peek = this.compare ? this.revealOrder.length - 1 : Math.min(this.peek, this.revealOrder.length - 1);
    } else {
      this.startJudgingIfComplete(events);
    }
    return events;
  }

  /** Toglie dal tavolo chi era stato espulso a turno concluso (all'inizio del turno dopo). */
  applyLeaving(events) {
    if (!this.leaving.size) return;
    const prev = this.judgeIndex;
    // Il prossimo Re è il primo, dopo quello di adesso, che resta.
    let next = null;
    for (let k = 1; k <= this.players.length && !next; k++) {
      const q = this.players[(prev + k) % this.players.length];
      if (!this.leaving.has(q.id)) next = q;
    }
    for (const id of this.leaving) {
      const p = this.players.find((x) => x.id === id);
      if (p) { this.discardPlayer(p); events.push({ type: "left", playerId: id }); }
    }
    this.leaving.clear();
    const at = next ? this.players.indexOf(next) : 0;
    this.judgeIndex = (at - 1 + this.players.length) % this.players.length;   // nextRound avanza di uno
  }

  /** Le carte di chi esce tornano negli scarti; il jolly, la risposta e il Lampo di quel giocatore non contano più. */
  discardPlayer(p) {
    this.discard.push(...p.hand.filter((id) => id !== JOLLY));
    if (this.jollyHolder === p.id) this.jollyHolder = null;
    this.submissions.delete(p.id);
    this.jollyTexts.delete(p.id);
    if (this.fastId === p.id) this.fastId = null;
    this.leaving.delete(p.id);
    this.players = this.players.filter((x) => x !== p);
  }

  // ------------------------------------------------ fallback per timeout / bot

  /** Quanto una carta bianca (o il testo del jolly) si oppone allo script della nera in gioco, da 0 a 1 (vedi humor.js). */
  scriptOf(/** @type {string} */ id, /** @type {string|null} */ humor, /** @type {string|undefined} */ jollyText = undefined) {
    const black = this.activeBlack();
    if (id === JOLLY) return scriptScore(black, { text: jollyText ?? "" }, humor);
    const white = this.whiteById.get(id);
    return white ? scriptScore(black, white, humor) : 0;
  }

  /** Gioca per conto di un giocatore: carte casuali, nell'ordine di pesca. */
  autoPlay(playerId, late = false) {
    const p = this.player(playerId);
    const n = this.activeBlack().blanks;
    // Per ogni spazio una carta che ci sta (la sua famiglia è accettata); se non c'è, una qualsiasi: così i bot non giocano "BATMAN!!!" dopo "è vietato".
    // Un bot con un suo umorismo gioca la carta che gli somiglia di più e che meglio si oppone allo script della nera (con un po' di caso); gli altri, a caso.
    const own = p.hand.filter((id) => id !== JOLLY);
    const pool = p.humor && p.isBot
      ? own.map((id) => /** @type {[number, string]} */ ([affinity(p.humor, this.humById.get(id) ?? "") + BOT_OPP_WEIGHT * this.scriptOf(id, p.humor) + this.rng() * BOT_PLAY_NOISE, id])).sort((a, b) => b[0] - a[0]).map((x) => x[1])
      : shuffle(own, this.rng);
    const accepts = blankAccepts(this.activeBlack().text);
    /** @type {string[]} */
    const picks = [];
    for (let slot = 0; slot < n; slot++) {
      const acc = accepts[slot] ?? [];
      const i = pool.findIndex((id) => acc.includes(this.whiteById.get(id)?.family ?? ""));
      picks.push(...pool.splice(i >= 0 ? i : 0, 1));
    }
    return this.play(playerId, picks, undefined, { late });
  }

  /** Il giudice non sceglie in tempo: viene scelta una risposta a caso. */
  autoPick() {
    const index = Math.floor(this.rng() * this.revealOrder.length);
    return this.pick(this.activeJudge().id, index);
  }

  /** Gioca per tutti i bot che devono ancora rispondere. */
  playBots() {
    const events = [];
    if (this.phase !== "playing") return events;
    for (const p of this.players) {
      if (!p.isBot || p.id === this.activeJudge().id || this.submissions.has(p.id)) continue;
      events.push(...this.autoPlay(p.id));
      if (this.phase !== "playing") break;
    }
    return events;
  }

  /** La risposta che il Re bot premia: quella che piace di più al suo umorismo e che più si oppone allo script della nera (con un po' di caso). Senza umorismo, a caso. */
  botChoice() {
    const judge = this.activeJudge();
    if (!judge.humor) return Math.floor(this.rng() * this.revealOrder.length);
    let best = 0, bestScore = -Infinity;
    this.revealOrder.forEach((pid, i) => {
      const ids = this.submissions.get(pid) ?? [];
      const hum = (id) => (id === JOLLY ? guessHumor(this.jollyTexts.get(pid)) : this.humById.get(id) ?? "");
      const taste = ids.reduce((sum, id) => sum + affinity(judge.humor, hum(id)), 0) / Math.max(1, ids.length);
      const clash = ids.reduce((sum, id) => sum + this.scriptOf(id, judge.humor, id === JOLLY ? this.jollyTexts.get(pid) : undefined), 0) / Math.max(1, ids.length);
      const score = taste + BOT_OPP_WEIGHT * clash + this.rng() * BOT_JUDGE_NOISE;
      if (score > bestScore) { bestScore = score; best = i; }
    });
    return best;
  }

  /** Il Re bot procede a passi: sfoglia le combinazioni, le affianca, sceglie e assegna il punto. Un passo ogni BOT_JUDGE_STEP_MS. */
  advanceBotJudge() {
    if (this.phase !== "judging" || !this.activeJudge().isBot) return;
    const last = this.revealOrder.length - 1;
    if (this.peek < last) return this.peekTo(this.activeJudge().id, this.peek + 1);
    if (!this.compare) return this.compareAll(this.activeJudge().id);
    if (this.selected === null) return this.selectTo(this.activeJudge().id, this.botChoice());
    return this.pick(this.activeJudge().id, this.selected);
  }

  /**
   * Fotografia della partita: solo dati semplici (id, numeri, elenchi), così si può salvare e riprendere dopo che l'app di chi ospita
   * è stata chiusa. I testi delle carte non ci sono: li ridà il mazzo (vedi restore).
   */
  snapshot() {
    const { rng: _rng, pool: _pool, ...opts } = this.opts;
    return {
      v: 1,
      opts,
      players: this.players.map((p) => ({ ...p, hand: [...p.hand] })),
      pool: { white: [...this.pool.white], black: [...this.pool.black] },
      deck: [...this.deck], blackDeck: [...this.blackDeck], discard: [...this.discard], blackDiscard: [...this.blackDiscard],
      phase: this.phase, round: this.round, judgeIndex: this.judgeIndex,
      currentBlack: this.currentBlack?.id ?? null,
      submissions: [...this.submissions].map(([id, cards]) => [id, [...cards]]),
      revealOrder: [...this.revealOrder],
      lastWinner: this.lastWinner, lastWinCards: this.lastWinCards ? [...this.lastWinCards] : null,
      peek: this.peek, compare: this.compare, selected: this.selected, pickedIndex: this.pickedIndex, winner: this.winner, winnerSeed: this.winnerSeed,
      twist: this.twist, twistDry: this.twistDry, lastSteal: this.lastSteal ? { ...this.lastSteal } : null,
      fastId: this.fastId, lastFast: this.lastFast ? { ...this.lastFast } : null,
      jollyHolder: this.jollyHolder, jollyTexts: [...this.jollyTexts], leaving: [...this.leaving],
    };
  }

  /**
   * Rimette in piedi una partita da una fotografia. Il mazzo (cards) deve essere lo stesso di prima: se una carta non si trova,
   * l'errore dice che la partita non si può riprendere (per esempio l'app è stata aggiornata nel frattempo).
   * @param {any} snap @param {import("../types/cah.js").CardSet} cards @param {() => number} [rng]
   */
  static restore(snap, cards, rng) {
    if (!snap || snap.v !== 1 || !Array.isArray(snap.players)) throw new Error("Partita non valida");
    const g = new Game(snap.players.map((/** @type {any} */ p) => ({ id: p.id, name: p.name, isBot: !!p.isBot, humor: p.humor ?? undefined })), cards,
      { ...snap.opts, pool: { white: new Set(), black: new Set() }, ...(rng ? { rng } : {}) });
    const whiteKnown = (/** @type {string} */ id) => id === JOLLY || g.whiteById.has(id);
    const blackKnown = (/** @type {string} */ id) => g.blackById.has(id);
    const all = (/** @type {string[]} */ ids, /** @type {(id: string) => boolean} */ ok) => ids.every((id) => typeof id === "string" && ok(id));
    const hands = snap.players.flatMap((/** @type {any} */ p) => p.hand);
    if (!all(hands, whiteKnown) || !all(snap.deck, whiteKnown) || !all(snap.discard, whiteKnown) || !all(snap.pool.white, whiteKnown)
      || !all(snap.blackDeck, blackKnown) || !all(snap.blackDiscard, blackKnown) || !all(snap.pool.black, blackKnown)
      || (snap.currentBlack !== null && !blackKnown(snap.currentBlack))) throw new Error("Il mazzo è cambiato: la partita non si può riprendere");
    g.players = snap.players.map((/** @type {any} */ p) => ({
      id: p.id, name: p.name, isBot: !!p.isBot, humor: p.humor ?? null, hand: [...p.hand], score: p.score | 0,
      reshuffledRound: p.reshuffledRound ?? null, reshufflesLeft: p.reshufflesLeft | 0,
    }));
    g.pool = { white: new Set(snap.pool.white), black: new Set(snap.pool.black) };
    g.deck = [...snap.deck]; g.blackDeck = [...snap.blackDeck]; g.discard = [...snap.discard]; g.blackDiscard = [...snap.blackDiscard];
    g.phase = snap.phase; g.round = snap.round | 0; g.judgeIndex = snap.judgeIndex | 0;
    g.currentBlack = snap.currentBlack === null ? null : g.blackById.get(snap.currentBlack) ?? null;
    g.submissions = new Map(snap.submissions);
    g.revealOrder = [...snap.revealOrder];
    g.lastWinner = snap.lastWinner ?? null; g.lastWinCards = snap.lastWinCards ?? null;
    g.peek = snap.peek; g.compare = !!snap.compare; g.selected = snap.selected ?? null; g.pickedIndex = snap.pickedIndex ?? null; g.winner = snap.winner ?? null; g.winnerSeed = typeof snap.winnerSeed === "number" ? snap.winnerSeed : null;
    g.twist = TWISTS.includes(snap.twist) ? snap.twist : null; g.twistDry = snap.twistDry ?? 0; g.lastSteal = snap.lastSteal ?? null;
    g.fastId = snap.fastId ?? null; g.lastFast = snap.lastFast ?? null;
    g.jollyHolder = snap.jollyHolder ?? null; g.jollyTexts = new Map(snap.jollyTexts); g.leaving = new Set(Array.isArray(snap.leaving) ? snap.leaving : []);
    return g;
  }

  /** Stato pubblico: nessuna carta coperta visibile a nessun altro giocatore. */
  publicState(forPlayerId) {
    return {
      jolly: this.opts.jolly !== false,
      phase: this.phase,
      round: this.round,
      canReshuffle: forPlayerId ? this.canReshuffle(forPlayerId) : false,
      reshuffleRule: Math.max(0, Math.min(99, Math.floor(Number(this.opts.reshuffles) || 0))),   // 0 = non c'è, 99 = a ogni turno
      reshufflesLeft: forPlayerId ? this.players.find((p) => p.id === forPlayerId)?.reshufflesLeft ?? 0 : 0,
      reshuffledNow: forPlayerId ? this.players.find((p) => p.id === forPlayerId)?.reshuffledRound === this.round : false,
      judgeId: this.judge?.id ?? null,
      twist: this.twist,
      // Ruba punto: chi ha perso un punto e chi lo ha preso, finché il turno è concluso
      steal: this.phase === "roundEnd" || this.phase === "over" ? this.lastSteal : null,
      // Lampo: la regola è accesa? Chi era il più veloce si sa solo a turno concluso (al Re non si dice, per non influenzarlo); chi lo è stato lo sa subito.
      fast: this.twist === "fast",
      fastResult: this.twist === "fast" && (this.phase === "roundEnd" || this.phase === "over") ? this.lastFast : null,
      fastMine: this.twist === "fast" && !!forPlayerId && this.fastId === forPlayerId && (this.phase === "playing" || this.phase === "judging"),
      black: this.currentBlack ? { id: this.currentBlack.id, text: this.currentBlack.text, blanks: this.currentBlack.blanks } : null,
      players: this.players.map((p) => ({
        id: p.id,
        name: p.name,
        score: p.score,
        isBot: p.isBot,
        humor: p.humor,
        handSize: p.hand.length,
        hasPlayed: this.submissions.has(p.id),
        hand: p.id === forPlayerId ? p.hand.map((id) => (id === JOLLY ? { id, text: "", cat: "Jolly", jolly: true } : { id, text: this.text(id), cat: this.catById.get(id) })) : undefined,
      })),
      reveal: this.revealFor(forPlayerId),
      peek: this.phase === "judging" ? this.peek : null,
      pickedIndex: this.phase === "roundEnd" ? this.pickedIndex : null,
      compare: this.phase === "judging" ? this.compare : false,
      selected: this.phase === "judging" ? this.selected : null,
      // Anche a partita finita: l'ultimo turno passa direttamente da "roundEnd" a "over", e la combinazione che ha chiuso la partita si può condividere.
      winnerCards: this.phase === "roundEnd" || this.phase === "over" ? this.lastWinCards ?? [] : [],
      // La mia risposta, compilata: la vedo sulla carta nera anche mentre il Re sfoglia.
      mine: forPlayerId ? this.submissions.get(forPlayerId)?.map((id) => this.cardTextFor(forPlayerId, id)) ?? null : null,
      jollyHolder: this.jollyHolder,
      winner: this.winner,
      winnerSeed: this.winner ? this.winnerSeed : null,
    };
  }
}

// ------------------------------------------------------------ carte personali

const BLANK = "____";

/** Pulisce le carte personali: testo corto, nere con 1–3 spazi, id nuovi e sicuri. */
// Tetti per le carte personali di una stanza: 2000 in tutto, 1500 bianche e 500 nere (le altre restano fuori dalla partita).
export const CUSTOM_MAX_WHITE = 1500;
export const CUSTOM_MAX_BLACK = 500;

export function sanitizeCustom(c) {
  const clean = (x) => String(x?.text ?? "").replace(/\s+/g, " ").trim().slice(0, 200);
  const catOf = (x) => String(x?.cat ?? "").replace(/\s+/g, " ").trim().slice(0, 20) || "Altro";
  // Una "bianca" con lo spazio da riempire (due o più trattini bassi) è una nera: passa tra le nere.
  const hasBlank = (x) => /_{2,}/.test(clean(x));
  const whiteIn = Array.isArray(c?.white) ? c.white : [];
  const white = whiteIn.filter((x) => !hasBlank(x)).slice(0, CUSTOM_MAX_WHITE)
    // L'umorismo (etichetta "hum") è facoltativo: senza, lo si indovina dalle parole; con, vale quello scelto (anche "" = nessuno).
    .map((x) => ({ text: clean(x), cat: catOf(x), ...(typeof x?.hum === "string" ? { hum: cleanHum(x.hum) } : {}) })).filter((x) => x.text)
    // La categoria "Frasi" è una famiglia a sé: queste carte entrano solo negli spazi di citazione. Le altre prendono la famiglia
    // dalla forma del testo (come le carte del mazzo base): senza, i bot non saprebbero in quali spazi giocarle.
    .map((x, i) => ({ id: `u${i}`, ...x, ...(x.cat === "Frasi" ? { family: "CITAZIONE" } : hasLexicon() ? { family: familyOf(x.text) } : {}) }));
  const blackIn = [...(Array.isArray(c?.black) ? c.black : []), ...whiteIn.filter(hasBlank)];
  const black = blackIn.slice(0, CUSTOM_MAX_BLACK)
    .map((x) => {
      let text = clean(x).replace(/_{2,}/g, BLANK);
      if (!text) return null;
      if (!text.includes(BLANK)) text += ` ${BLANK}`;
      const blanks = text.split(BLANK).length - 1;
      return blanks <= 3 ? { text, blanks, cat: catOf(x) } : null;
    })
    .filter(Boolean)
    .map((x, i) => ({ id: `ub${i}`, ...x }));
  return { white, black };
}

/** Mazzo completo: carte originali più quelle personali. */
export function mergeCustom(cards, custom) {
  const extra = sanitizeCustom(custom);
  return { white: [...cards.white, ...extra.white], black: [...cards.black, ...extra.black] };
}

/** Carte personali attive: solo le categorie abilitate (default: tutte). */
export function enabledCustom(custom) {
  const enabled = custom?.enabled ?? {};
  const on = (c) => enabled[c.cat] !== false;
  return { white: (custom?.white ?? []).filter(on), black: (custom?.black ?? []).filter(on) };
}
