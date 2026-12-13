// Stanza online gestita dal telefono di chi l'ha creata (l'ospite).
// Stessa logica del vecchio server: codici, giocatori, token di riconnessione, turni a tempo.
// I messaggi arrivano da "connessioni" (un telefono = una connessione) e le risposte tornano con conn.send.
// Usa Game e mergeCustom del motore già presente nella pagina.

const ROOM_MIN_PLAYERS = 3;
const ROOM_MAX_PLAYERS = 10;
// Gli avatar (volti nelle schede dei giocatori): ognuno ne ha uno, diverso dagli altri finché ce ne sono. Il numero è quello di AVATARS nella pagina.
const ROOM_AVATARS = 8;
const ROOM_WIN_SCORES = [3, 5, 8];
const ROOM_ANSWER_TIMES = [0, 30, 60, 90, 120];   // secondi per rispondere o scegliere, a scelta dell'ospite (0 = senza limite)
const ROOM_CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // niente I, L, O, 0, 1
const ROOM_PAUSE_MS = 4000;
// Lunghezza massima del nome di un giocatore (profilo, partita locale, stanza, amici): lo stesso limite ovunque, così entra sempre nelle schede.
const PLAYER_NAME_MAX = 12;
/** Un nome pulito: spazi ridotti, senza spazi ai lati, al massimo PLAYER_NAME_MAX caratteri (le emoji non si spezzano a metà). */
function clipName(name) {
  const t = String(name ?? "").replace(/\s+/g, " ").trim();
  return t.length <= PLAYER_NAME_MAX ? t : Array.from(t).slice(0, PLAYER_NAME_MAX).join("").trim();
}

function randomHex(bytes) {
  const b = new Uint8Array(bytes);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

// SHA-256 sincrono e senza dipendenze (funziona anche dove `crypto.subtle` non c'è). Serve a non mandare in rete la password di una stanza
// privata: viaggia solo la sua impronta, legata al codice della stanza (la stessa password in due stanze dà impronte diverse).
function sha256Hex(text) {
  const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];
  const bytes = Array.from(new TextEncoder().encode(String(text)));
  const bitLen = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  for (let i = 7; i >= 0; i--) bytes.push(i >= 4 ? 0 : (bitLen >>> (i * 8)) & 0xff);
  const h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const w = new Array(64);
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  for (let off = 0; off < bytes.length; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = (bytes[off + i * 4] << 24) | (bytes[off + i * 4 + 1] << 16) | (bytes[off + i * 4 + 2] << 8) | bytes[off + i * 4 + 3];
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = (hh + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    h[0] = (h[0] + a) | 0; h[1] = (h[1] + b) | 0; h[2] = (h[2] + c) | 0; h[3] = (h[3] + d) | 0;
    h[4] = (h[4] + e) | 0; h[5] = (h[5] + f) | 0; h[6] = (h[6] + g) | 0; h[7] = (h[7] + hh) | 0;
  }
  return h.map((x) => (x >>> 0).toString(16).padStart(8, "0")).join("");
}
/** L'impronta della password di una stanza privata (è ciò che viaggia in rete e che l'ospite confronta). */
function roomPwHash(code, password) {
  return sha256Hex(`cah:${String(code).toUpperCase()}:${String(password)}`);
}
const ROOM_PW_MIN = 3;
const ROOM_PW_MAX = 20;
const ROOM_TITLE_MAX = 24;

function randomCode() {
  let code = "";
  const b = new Uint32Array(4);
  crypto.getRandomValues(b);
  for (let i = 0; i < 4; i++) code += ROOM_CODE_CHARS[b[i] % ROOM_CODE_CHARS.length];
  return code;
}

// cards: il mazzo ufficiale. turnSeconds: 0 = nessun timer (nemmeno la pausa tra i round). answerSeconds: il tempo per rispondere o per scegliere
// (di solito uguale a turnSeconds); 0 = senza limite, resta solo la pausa tra un round e l'altro. reconnectMs: quanto resta la stanza senza nessuno.
// lobbyGraceMs: in sala d'attesa, per quanto resta il posto di chi perde la connessione (in partita il posto resta sempre).
// onChange: chiamata a ogni cambiamento della stanza (serve a salvarla, per riprenderla se l'app dell'ospite viene chiusa).
function createRoomHost({ cards, turnSeconds = 60, answerSeconds = turnSeconds, reconnectMs = 10 * 60 * 1000, lobbyGraceMs = 2 * 60 * 1000, onRoomGone, onChange }) {
  const rooms = new Map();
  const NOTICE_KEEP = 8;

  // Il tempo per rispondere o scegliere è una regola della stanza: lo sceglie l'ospite nella sala d'attesa (0 = senza limite).
  // Finché non sceglie vale quello con cui è nato l'ospite (answerSeconds).
  const answerOf = (/** @type {any} */ room) => room.answerChoice ?? answerSeconds;

  // Avvisi per tutti i giocatori ("X ha lasciato la stanza", "X è rientrato"): viaggiano nello stato, ognuno ha un numero crescente,
  // così chi li ha già visti non li rivede. Il testo lo compone il telefono: qui c'è solo il tipo e il nome.
  function notice(room, kind, player) {
    room.noticeSeq = (room.noticeSeq ?? 0) + 1;
    room.notices = [...(room.notices ?? []), { id: room.noticeSeq, kind, name: player.name, pid: player.id }].slice(-NOTICE_KEEP);
  }

  function cleanName(name) {
    const n = clipName(name);
    if (!n) throw new Error("Inserisci un nome");
    return n;
  }

  function send(conn, obj) {
    try { conn.send(JSON.stringify(obj)); } catch { /* connessione chiusa */ }
  }

  function stateFor(room, player) {
    const g = room.game;
    return {
      type: "state",
      code: room.code,
      you: player.id,
      hostId: room.hostId,
      turnSeconds: answerOf(room),   // 0 = nessun limite per rispondere (lo sceglie l'ospite)
      win: room.winChoice ?? room.winScore ?? 5,   // punti per vincere (scelta dell'ospite per la prossima partita)
      decks: room.decksInfo ?? null,    // i mazzi scelti dall'ospite, in numeri (quanti, bianche, nere): solo per il riepilogo di chi aspetta
      share: room.shareInfo ?? null,    // se l'ospite condivide i suoi mazzi: { decks: [{ name, code, w, b }] } (il codice si scrive in "Ricevi mazzo"); null = non li condivide
      jolly: room.jollyChoice !== false,   // scelta dell'ospite per la prossima partita: la vedono tutti
      reshuffles: room.reshufflesChoice ?? 3,   // idem per i cambi mano a testa (0 mai, 99 a ogni turno)
      twists: room.twistsChoice ?? 1,           // idem per i round speciali (0 mai, 1 ogni tanto, 2 spesso)
      twistKinds: room.twistKinds ?? [...TWISTS],   // e quali: l'elenco delle varianti accese
      visibility: room.visibility === "private" ? "private" : "public",   // pubblica (entra chiunque) o privata (serve la password: qui non c'è, solo se serve)
      title: room.title ?? null,                // il nome della stanza nell'elenco (null = "Stanza di <ospite>")
      players: room.players.map((p) => ({ id: p.id, name: p.name, isBot: !!p.isBot, connected: !!p.conn || !!p.isBot, ready: !!p.isBot || !!p.ready, avatar: p.avatar ?? 0, stats: p.stats ?? null, uid: p.uid ?? null })),
      notices: room.notices ?? [],
      game: g ? withAvatars(room, { ...g.publicState(player.id), winScore: g.opts.winScore, lastWinner: g.lastWinner }) : null,
    };
  }

  // I giocatori della partita (nome, punteggio...) portano anche il loro avatar e le statistiche del profilo, per le schede in alto
  // (toccando il volto di un giocatore si apre la sua scheda). I bot non hanno statistiche.
  function withAvatars(room, pub) {
    const by = new Map(room.players.map((p) => [p.id, p]));
    return { ...pub, players: pub.players.map((p) => ({ ...p, avatar: by.get(p.id)?.avatar ?? 0, stats: by.get(p.id)?.stats ?? null, uid: by.get(p.id)?.uid ?? null, isBot: !!by.get(p.id)?.isBot,
      connected: !!by.get(p.id)?.conn || !!by.get(p.id)?.isBot })) };
  }

  // Le statistiche del profilo arrivano dal telefono di chi entra: si accettano solo quattro numeri interi ragionevoli.
  function cleanStats(raw) {
    if (!raw || typeof raw !== "object") return null;
    const n = (v) => (Number.isFinite(v) ? Math.min(Math.max(0, Math.floor(v)), 99999) : 0);
    const out = { games: n(raw.games), wins: n(raw.wins), rounds: n(raw.rounds), jolly: n(raw.jolly) };
    // Di più sulla scheda (vedi tools/goals.js): partite e vittorie online, round Lampo, serie migliore, obiettivi sbloccati e la scheda scelta.
    // Ci sono solo se il telefono li ha mandati (chi ha una versione vecchia non li ha).
    for (const k of ["og", "ow", "fw", "bs", "ng"]) { const v = n(raw[k]); if (v) out[k] = v; }
    if (raw.look && typeof raw.look === "object") {
      const id = (v) => (typeof v === "string" && /^[a-z]{1,12}$/.test(v) ? v : "");
      const look = { ti: id(raw.look.ti), fr: id(raw.look.fr), bg: id(raw.look.bg) };
      if (look.ti || look.fr || look.bg) out.look = look;
    }
    return out;
  }

  // I mazzi condivisi dall'ospite, ripuliti: al massimo 8, nome corto, codice della forma giusta, conteggi sensati.
  function cleanShareDecks(raw) {
    const n = (v) => (Number.isFinite(v) ? Math.min(Math.max(0, Math.floor(v)), 9999) : 0);
    const out = [];
    for (const d of Array.isArray(raw) ? raw : []) {
      if (!d || typeof d !== "object") continue;
      const code = typeof d.code === "string" ? d.code.toUpperCase() : "";
      const name = String(d.name ?? "").replace(/\s+/g, " ").trim().slice(0, 30);
      if (!/^[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{6}$/.test(code) || !name || out.some((x) => x.code === code)) continue;
      out.push({ name, code, w: n(d.w), b: n(d.b) });
      if (out.length >= 8) break;
    }
    return out;
  }

  // L'ID pubblico di chi entra (quello degli amici): serve agli altri per aggiungerlo dalla sua scheda. Si accetta solo se ha la forma giusta.
  function cleanUid(raw) {
    if (typeof raw !== "string") return null;
    const s = raw.toUpperCase();
    return /^[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{6}$/.test(s) ? s : null;
  }

  function broadcast(room) {
    for (const p of room.players) if (p.conn) send(p.conn, stateFor(room, p));
    try { onChange?.(room.code); } catch { /* il salvataggio non deve fermare la stanza */ }
  }

  // Il tempo del turno è fissato all'inizio della fase (stessa partita, stesso round, stessa fase).
  // Ogni azione, riconnessione o passo dei bot richiama questa funzione: se il turno è lo stesso, il conto alla rovescia non riparte.
  function scheduleTurn(room) {
    const g = room.game;
    const f = room.timerFor;
    if (g && room.timer && f && f.game === g && f.phase === g.phase && f.round === g.round) return;
    clearTimeout(room.timer);
    room.timer = null;
    room.timerFor = null;
    if (!g || !turnSeconds) return;
    const secs = answerOf(room);
    const ms = { playing: secs * 1000, judging: secs * 1000, roundEnd: ROOM_PAUSE_MS }[g.phase];   // senza limite per rispondere (0) resta la pausa tra i round
    if (!ms) return;
    const { phase, round } = g;
    room.timerFor = { game: g, phase, round };
    room.timer = setTimeout(() => {
      room.timer = null;
      room.timerFor = null;
      if (room.game !== g || g.phase !== phase || g.round !== round) return;
      try {
        // Tempo scaduto: l'ospite gioca per chi non ha risposto, o sceglie per il Re.
        if (phase === "playing") {
          // Un giocatore senza carte sufficienti non blocca gli altri.
          for (const p of g.players) {
            if (p.id === g.judge.id || g.submissions.has(p.id)) continue;
            try { g.autoPlay(p.id, true); } catch { /* questo giocatore resta in attesa */ }
          }
        } else if (phase === "judging") {
          g.autoPick();
        } else if (phase === "roundEnd") {
          g.nextRound();
        }
      } catch { /* stato già cambiato */ }
      // Come dopo ogni azione: nuovo turno, stato a tutti e bot che devono muoversi.
      afterChange(room);
    }, ms);
  }

  // I bot girano sul telefono dell'ospite e non devono essere più svelti di una persona: ognuno risponde col suo tempo
  // (BOT_PLAY_MIN_MS..BOT_PLAY_MAX_MS, non tutti insieme), il Re bot si prende BOT_JUDGE_VIEW_MS a ogni passo.
  function driveBots(room) {
    const g = room.game;
    if (!g || g.phase === "over") return;
    const { phase, round } = g;
    if (phase === "playing") {
      // Il tempo di ogni bot si decide una volta sola per turno: le azioni degli altri non lo fanno ripartire.
      const plan = room.botPlays && room.botPlays.game === g && room.botPlays.round === round
        ? room.botPlays : (room.botPlays = { game: g, round, ids: new Set(), timers: [] });
      for (const p of g.players) {
        if (!p.isBot || p.id === g.judge.id || g.submissions.has(p.id) || plan.ids.has(p.id)) continue;
        plan.ids.add(p.id);
        plan.timers.push(setTimeout(() => {
          if (room.game !== g || g.phase !== "playing" || g.round !== round || g.submissions.has(p.id)) return;
          try { g.autoPlay(p.id); } catch { /* stato già cambiato */ }
          afterChange(room);
        }, botPlayDelay()));
      }
      return;
    }
    if (phase !== "judging" || !g.judge.isBot) return;
    armBotJudge(room, g, round, BOT_JUDGE_VIEW_MS);   // il Re bot sfoglia e sceglie a passi
  }

  /** Quanto manca alla fine della pausa chiesta da chi guarda (messaggio "hold"), in questo turno. */
  function holdLeft(room, g) {
    const h = room.hold;
    return h && h.game === g && h.round === g.round ? Math.max(0, h.until - Date.now()) : 0;
  }

  /** Il prossimo passo del Re bot tra `delay` ms; se nel frattempo qualcuno ha chiesto una pausa, aspetta che finisca. */
  function armBotJudge(room, g, round, delay, held = false) {
    clearTimeout(room.botTimer);
    if (!held) room.botNormalDue = Date.now() + delay;   // quando toccherebbe al Re senza pause: una pausa più corta non lo anticipa
    room.botTimer = setTimeout(() => {
      room.botTimer = null;
      if (room.game !== g || g.phase !== "judging" || g.round !== round) return;
      const wait = holdLeft(room, g);
      if (wait > 0) { armBotJudge(room, g, round, wait, true); return; }
      try { g.advanceBotJudge(); } catch { /* stato già cambiato */ }
      afterChange(room);
    }, delay);
  }

  /** Ferma i bot di questa stanza (stanza chiusa, partita finita o interrotta). */
  function stopBots(room) {
    clearTimeout(room.botTimer);
    room.botTimer = null;
    if (room.botPlays) { room.botPlays.timers.forEach((t) => clearTimeout(t)); room.botPlays = null; }
  }

  function afterChange(room) {
    scheduleTurn(room);
    broadcast(room);
    driveBots(room);
  }

  function attachPlayer(room, player, conn) {
    player.conn = conn;
    player.net = conn.id ?? null;   // il telefono di questo giocatore: serve a ritrovarlo se l'ospite riparte
    conn.room = room;
    conn.playerId = player.id;
    clearTimeout(player.graceTimer);
    player.graceTimer = null;
    clearTimeout(room.cleanup);
    room.cleanup = null;
  }

  // Chi ha perso la connessione e non è rientrato non entra nella partita che comincia: la sala d'attesa lo lascia andare.
  function dropAbsent(room) {
    for (const p of room.players.filter((x) => !x.isBot && !x.conn)) {
      clearTimeout(p.graceTimer);
      notice(room, "left", p);
      room.players = room.players.filter((x) => x !== p);
    }
    if (!room.players.some((p) => p.id === room.hostId)) room.hostId = room.players.find((p) => !p.isBot)?.id ?? null;
  }

  // Avvia una partita: la stessa per il primo giro (host) e per i giri successivi (tutti pronti).
  function startGame(room, winScore, custom, jolly = true, base = true) {
    if (room.players.filter((p) => p.isBot || p.conn).length < ROOM_MIN_PLAYERS) throw new Error(`Servono almeno ${ROOM_MIN_PLAYERS} giocatori collegati`);
    dropAbsent(room);
    // Il mazzo base può essere spento: con solo le carte personali servono comunque carte nere e bianche.
    const deck = mergeCustom(base ? cards : { white: [], black: [] }, custom);
    if (!deck.black.length || !deck.white.length) throw new Error("I mazzi scelti non hanno carte nere e bianche");
    room.winScore = winScore;
    room.winChoice = winScore;
    room.custom = custom;
    room.jolly = jolly;
    room.base = base;
    for (const p of room.players) p.ready = false;
    // Il registro delle carte uscite resta alla stanza: le partite successive non ripetono carte.
    room.pool ??= { white: new Set(), black: new Set() };
    room.game = new Game(
      // Un bot ha l'umorismo del suo personaggio (quello del suo avatar): vedi humor.js.
      room.players.map((p) => ({ id: p.id, name: p.name, isBot: !!p.isBot, humor: p.isBot ? personaFor(p.avatar).humor : undefined })),
      deck,
      { winScore, pool: room.pool, jolly, reshuffles: room.reshufflesChoice ?? 3, twists: room.twistsChoice ?? 1, twistKinds: room.twistKinds ?? null },
    );
    room.game.start();
    afterChange(room);
  }

  // Dopo la vittoria la stanza resta aperta: quando tutti i telefoni connessi sono pronti, si ricomincia.
  function maybeAutoStart(room) {
    if (room.game || !room.winScore) return;
    const seated = room.players.filter((p) => p.conn || p.isBot);
    if (seated.length >= ROOM_MIN_PLAYERS && seated.every((p) => p.isBot || p.ready)) startGame(room, room.winChoice ?? room.winScore, room.custom, room.jollyChoice !== false, room.base !== false);   // le regole cambiate nella lobby dopo la partita contano
  }

  // L'avatar scelto da chi entra (il suo profilo) se è libero, altrimenti il primo libero; finiti quelli liberi si riparte da capo.
  function pickAvatar(room, preferred) {
    const taken = new Set(room.players.map((p) => p.avatar));
    const want = Number.isInteger(preferred) && preferred >= 0 && preferred < ROOM_AVATARS ? preferred : -1;
    if (want >= 0 && !taken.has(want)) return want;
    for (let i = 0; i < ROOM_AVATARS; i++) if (!taken.has(i)) return i;
    return room.players.length % ROOM_AVATARS;
  }

  function addPlayer(room, conn, name, avatar, stats, uid) {
    const player = { id: randomHex(8), name, token: randomHex(16), conn: null, net: null, graceTimer: null, awayAt: null, left: false, ready: false, avatar: pickAvatar(room, avatar), stats: cleanStats(stats), uid: cleanUid(uid) };
    room.players.push(player);
    if (!room.hostId) room.hostId = player.id;
    attachPlayer(room, player, conn);
    send(conn, { type: "joined", code: room.code, playerId: player.id, token: player.token });
    return player;
  }

  function removeFromRoom(room, player) {
    clearTimeout(player.graceTimer);
    player.graceTimer = null;
    room.players = room.players.filter((p) => p !== player);
    if (room.hostId === player.id) room.hostId = room.players.find((p) => !p.isBot)?.id ?? null;
    if (!room.players.some((p) => !p.isBot)) {
      // Senza giocatori umani la stanza si chiude, anche se restano bot.
      clearTimeout(room.timer);
      stopBots(room);
      clearTimeout(room.cleanup);
      rooms.delete(room.code);
      onRoomGone?.(room.code);
      return;
    }
    broadcast(room);
  }

  // Un giocatore umano è uscito. explicit = l'ha voluto (tasto Esci); altrimenti la connessione è caduta (app chiusa, rete, schermo).
  // Il posto resta in entrambi i casi: in partita finché la stanza esiste, in sala d'attesa per un po' (lobbyGraceMs) se è una caduta,
  // subito liberato se l'uscita era voluta. Gli altri vengono avvisati.
  function leave(conn, explicit = false) {
    const room = conn.room;
    if (!room) return;
    const player = room.players.find((p) => p.id === conn.playerId);
    conn.room = null;
    if (!player || player.conn !== conn) return;
    player.conn = null;
    player.awayAt = Date.now();
    player.left = explicit;
    notice(room, explicit ? "left" : "away", player);
    settleAbsent(room, player);
  }

  // L'uscita voluta arriva dopo che la rete era già caduta: si dice com'è andata davvero e, in sala d'attesa, si libera il posto.
  function leaveLate(conn) {
    for (const room of rooms.values()) {
      const player = room.players.find((p) => !p.isBot && !p.conn && p.net && p.net === conn.id);
      if (!player || player.left) continue;
      player.left = true;
      notice(room, "left", player);
      settleAbsent(room, player);
    }
  }

  // Che ne è del posto di un giocatore non collegato.
  function settleAbsent(room, player) {
    if (!room.game) {
      if (player.left) { removeFromRoom(room, player); return; }
      startGrace(room, player);
      broadcast(room);
      return;
    }
    if (room.players.every((p) => !p.conn)) {
      room.cleanup = setTimeout(() => {
        clearTimeout(room.timer);
        rooms.delete(room.code);
        onRoomGone?.(room.code);
      }, reconnectMs);
    }
    broadcast(room);
  }

  // Sala d'attesa: chi è caduto ha qualche minuto per rientrare, poi il posto si libera.
  function startGrace(room, player) {
    clearTimeout(player.graceTimer);
    player.graceTimer = setTimeout(() => {
      player.graceTimer = null;
      if (player.conn || room.game || !room.players.includes(player)) return;
      notice(room, "left", player);
      removeFromRoom(room, player);
    }, lobbyGraceMs);
  }

  // Visibilità, password e nome della stanza (alla creazione e dopo, dall'ospite). La password non arriva mai in chiaro: solo la sua impronta.
  function applyVisibility(room, msg) {
    if (msg.visibility !== undefined) {
      if (msg.visibility === "private") {
        const pw = typeof msg.pw === "string" && /^[0-9a-f]{64}$/.test(msg.pw) ? msg.pw : room.pw;
        if (!pw) throw new Error(`Scegli una password (da ${ROOM_PW_MIN} a ${ROOM_PW_MAX} caratteri)`);
        room.visibility = "private";
        room.pw = pw;
      } else {
        room.visibility = "public";
        room.pw = null;
      }
    } else if (room.visibility === "private" && typeof msg.pw === "string" && /^[0-9a-f]{64}$/.test(msg.pw)) {
      room.pw = msg.pw;   // solo la password cambia
    }
    if (msg.title !== undefined) room.title = String(msg.title ?? "").replace(/\s+/g, " ").trim().slice(0, ROOM_TITLE_MAX) || null;
  }

  function requireRoom(conn) {
    if (!conn.room) throw new Error("Non sei in nessuna stanza");
    const player = conn.room.players.find((p) => p.id === conn.playerId);
    if (!player) throw new Error("Giocatore non trovato");
    return { room: conn.room, player };
  }

  // Gestisce un messaggio di una connessione. Gli errori tornano al mittente.
  function handle(conn, msg) {
    try {
      dispatch(conn, msg && typeof msg === "object" ? msg : {});
    } catch (err) {
      send(conn, { type: "error", message: err.message });
    }
  }

  // Espulsione durante la partita. Se restano meno di 3 giocatori la partita si interrompe e si torna alla sala d'attesa (le regole si cambiano lì);
  // altrimenti il motore toglie il giocatore e il turno prosegue.
  function kickInGame(room, g, target) {
    const left = g.players.length - g.leaving.size - (g.leaving.has(target.id) ? 0 : 1);
    if (left < ROOM_MIN_PLAYERS) {
      clearTimeout(room.timer);
      stopBots(room);
      room.timer = null;
      room.timerFor = null;
      room.game = null;
      room.players = room.players.filter((p) => p !== target);
      for (const p of room.players) p.ready = false;
      clearTimeout(target.graceTimer);
      notice(room, "short", target);
      for (const p of room.players) if (!p.isBot && !p.conn) startGrace(room, p);
      afterChange(room);
      return;
    }
    g.removePlayer(target.id);
    clearTimeout(target.graceTimer);
    room.players = room.players.filter((p) => p !== target);
    afterChange(room);
  }

  function dispatch(conn, msg) {
    switch (msg.type) {
      case "create": {
        if (conn.room) throw new Error("Sei già in una stanza");
        const name = cleanName(msg.name);
        // Il codice lo sceglie il telefono che crea la stanza (serve anche nel database).
        const proposed = String(msg.code ?? "").toUpperCase();
        let code = /^[A-Z2-9]{4}$/.test(proposed) ? proposed : randomCode();
        if (rooms.has(code)) throw new Error("Codice già usato, riprova");
        const room = { code, hostId: null, players: [], game: null, timer: null, botTimer: null, cleanup: null, jollyChoice: true, notices: [], noticeSeq: 0, visibility: "public", pw: null, title: null, banned: new Set() };
        applyVisibility(room, msg);   // prima di registrarla: se la password manca la stanza non nasce
        rooms.set(code, room);
        addPlayer(room, conn, name, msg.avatar, msg.stats, msg.uid);
        broadcast(room);
        return;
      }
      case "join": {
        if (conn.room) throw new Error("Sei già in una stanza");
        const code = String(msg.code ?? "").toUpperCase().replace(/\s+/g, "");
        const room = rooms.get(code);
        if (!room) throw new Error("Stanza non trovata");
        if (room.banned?.has(conn.id)) throw new Error("L'ospite ti ha escluso da questa stanza");
        if (room.game) throw new Error("La partita è già iniziata");
        if (room.visibility === "private" && room.pw && msg.pw !== room.pw) throw new Error("Password sbagliata");
        if (room.players.length >= ROOM_MAX_PLAYERS) throw new Error("Stanza piena (massimo 10 giocatori)");
        const joined = addPlayer(room, conn, cleanName(msg.name), msg.avatar, msg.stats, msg.uid);
        notice(room, "joined", joined);
        broadcast(room);
        return;
      }
      case "resume": {
        if (conn.room) throw new Error("Sei già in una stanza");
        const room = rooms.get(String(msg.code ?? "").toUpperCase());
        const player = room?.players.find((p) => p.token === msg.token);
        if (!room || !player) throw new Error("Sessione non valida");
        if (player.conn && player.conn !== conn) player.conn.onClose?.();
        const wasAway = !player.conn;
        attachPlayer(room, player, conn);
        player.awayAt = null;
        player.left = false;
        if (wasAway) notice(room, "back", player);
        send(conn, { type: "joined", code: room.code, playerId: player.id, token: player.token });
        afterChange(room);
        return;
      }
      case "start": {
        const { room, player } = requireRoom(conn);
        if (room.hostId !== player.id) throw new Error("Solo chi ha creato la stanza può avviare");
        if (room.game) throw new Error("La partita è già iniziata");
        if (room.players.length < ROOM_MIN_PLAYERS) throw new Error(`Servono almeno ${ROOM_MIN_PLAYERS} giocatori`);
        const winScore = ROOM_WIN_SCORES.includes(msg.winScore) ? msg.winScore : room.winChoice ?? 5;
        startGame(room, winScore, msg.custom, typeof msg.jolly === "boolean" ? msg.jolly : room.jollyChoice !== false, msg.base !== false);
        return;
      }
      case "play": {
        const { room, player } = requireRoom(conn);
        if (!room.game) throw new Error("La partita non è iniziata");
        if (!Array.isArray(msg.cards)) throw new Error("Carte non valide");
        room.game.play(player.id, msg.cards.map(String), typeof msg.jolly === "string" ? msg.jolly : undefined);
        afterChange(room);
        return;
      }
      case "memoryDone": {
        // Il Re ha finito il Memory: se è in tempo, vince il jolly (lo decide il motore).
        const { room, player } = requireRoom(conn);
        if (!room.game) throw new Error("La partita non è iniziata");
        room.game.awardJolly(player.id);
        afterChange(room);
        return;
      }
      case "pick": {
        const { room, player } = requireRoom(conn);
        if (!room.game) throw new Error("La partita non è iniziata");
        room.game.pick(player.id, msg.index);
        afterChange(room);
        return;
      }
      case "peek": {
        // Il Re sfoglia le combinazioni: si aggiorna solo la vista, senza far ripartire il tempo del turno.
        const { room, player } = requireRoom(conn);
        if (!room.game) throw new Error("La partita non è iniziata");
        room.game.peekTo(player.id, msg.index);
        broadcast(room);
        return;
      }
      case "compare": {
        const { room, player } = requireRoom(conn);
        if (!room.game) throw new Error("La partita non è iniziata");
        room.game.compareAll(player.id);
        broadcast(room);
        return;
      }
      case "select": {
        const { room, player } = requireRoom(conn);
        if (!room.game) throw new Error("La partita non è iniziata");
        room.game.selectTo(player.id, msg.index);
        broadcast(room);
        return;
      }
      case "reshuffle": {
        const { room, player } = requireRoom(conn);
        if (!room.game) throw new Error("La partita non è iniziata");
        room.game.reshuffleHand(player.id);
        afterChange(room);
        return;
      }
      case "next": {
        const { room } = requireRoom(conn);
        if (!room.game) throw new Error("La partita non è iniziata");
        room.game.nextRound();
        afterChange(room);
        return;
      }
      case "ready": {
        const { room, player } = requireRoom(conn);
        if (room.game) throw new Error("La partita è già in corso");
        player.ready = !player.ready;
        maybeAutoStart(room);
        if (!room.game) broadcast(room);
        return;
      }
      case "back": {
        // Dalla schermata di vittoria si torna alla stanza: la partita finisce, tutti devono confermare di nuovo.
        const { room } = requireRoom(conn);
        if (!room.game || room.game.phase !== "over") throw new Error("La partita non è finita");
        stopBots(room);
        room.game = null;
        for (const p of room.players) p.ready = false;
        afterChange(room);
        return;
      }
      case "stop": {
        // L'ospite interrompe la partita (da una schermata qualsiasi): si torna alla stanza, con le stesse persone e gli stessi bot,
        // per cambiare le regole, aggiungere bot o ricominciare. Il registro delle carte uscite resta.
        const { room, player } = requireRoom(conn);
        if (room.hostId !== player.id) throw new Error("Solo chi ha creato la stanza può interrompere la partita");
        if (!room.game) throw new Error("Nessuna partita in corso");
        clearTimeout(room.timer);
        stopBots(room);
        room.timer = null;
        room.timerFor = null;
        room.game = null;
        for (const p of room.players) p.ready = false;
        notice(room, "stopped", player);
        // Chi era caduto durante la partita ora è in sala d'attesa: ha lo stesso tempo di rientro degli altri.
        for (const p of room.players) if (!p.isBot && !p.conn) startGrace(room, p);
        afterChange(room);
        return;
      }
      case "setReshuffles": {
        // Come il jolly: nella lobby l'ospite sceglie quanti cambi mano a testa; li vedono tutti.
        const { room, player } = requireRoom(conn);
        if (room.hostId !== player.id) throw new Error("Solo chi ha creato la stanza può cambiare questa regola");
        if (room.game) throw new Error("La partita è già in corso");
        room.reshufflesChoice = [0, 3, 99].includes(msg.reshuffles) ? msg.reshuffles : 3;
        broadcast(room);
        return;
      }
      case "setTwists": {
        // Come i cambi mano: nella lobby l'ospite sceglie quanto spesso un turno cambia regola; lo vedono tutti.
        const { room, player } = requireRoom(conn);
        if (room.hostId !== player.id) throw new Error("Solo chi ha creato la stanza può cambiare questa regola");
        if (room.game) throw new Error("La partita è già in corso");
        room.twistsChoice = [0, 1, 2].includes(msg.twists) ? msg.twists : 1;
        broadcast(room);
        return;
      }
      case "setTwistKinds": {
        // Quali round speciali possono uscire: li sceglie l'ospite nella lobby, ne serve almeno uno (per non averne c'è "mai").
        const { room, player } = requireRoom(conn);
        if (room.hostId !== player.id) throw new Error("Solo chi ha creato la stanza può cambiare questa regola");
        if (room.game) throw new Error("La partita è già in corso");
        const kinds = normalizeTwistKinds(msg.kinds);
        if (!kinds.length) throw new Error("Serve almeno un round speciale");
        room.twistKinds = kinds;
        broadcast(room);
        return;
      }
      case "setWin": {
        // Quanti punti servono per vincere: lo sceglie l'ospite nella lobby (viaggia anche con l'avvio), lo vedono tutti.
        const { room, player } = requireRoom(conn);
        if (room.hostId !== player.id) throw new Error("Solo chi ha creato la stanza può cambiare i punti per vincere");
        if (room.game) throw new Error("La partita è già in corso");
        room.winChoice = ROOM_WIN_SCORES.includes(msg.winScore) ? msg.winScore : 5;
        broadcast(room);
        return;
      }
      case "setTime": {
        // Quanto tempo hanno i giocatori per rispondere (e il Re per scegliere): lo sceglie l'ospite nella lobby, lo vedono tutti. 0 = senza limite.
        const { room, player } = requireRoom(conn);
        if (room.hostId !== player.id) throw new Error("Solo chi ha creato la stanza può cambiare il tempo");
        if (room.game) throw new Error("La partita è già in corso");
        room.answerChoice = ROOM_ANSWER_TIMES.includes(msg.seconds) ? msg.seconds : 0;
        broadcast(room);
        return;
      }
      case "setDecks": {
        // L'ospite dice quanti mazzi e quante carte ha scelto (i mazzi veri viaggiano all'avvio): serve solo al riepilogo degli altri.
        const { room, player } = requireRoom(conn);
        if (room.hostId !== player.id) throw new Error("Solo chi ha creato la stanza può dirlo");
        if (room.game) return;
        const n = (v, hi) => (Number.isFinite(v) ? Math.min(Math.max(0, Math.floor(v)), hi) : 0);
        room.decksInfo = { n: n(msg.n, 99), w: n(msg.w, 99999), b: n(msg.b, 99999) };
        broadcast(room);
        return;
      }
      case "setShare": {
        // L'ospite sceglie di condividere i mazzi che usa: chi non li ha li salva sul proprio telefono. I mazzi stanno già online
        // (codice breve, come "Passa un mazzo"): qui viaggiano solo nome, codice e numero di carte. Spento di default.
        const { room, player } = requireRoom(conn);
        if (room.hostId !== player.id) throw new Error("Solo chi ha creato la stanza può condividere i mazzi");
        if (room.game) return;
        if (msg.on !== true) { room.shareInfo = null; broadcast(room); return; }
        room.shareInfo = { decks: cleanShareDecks(msg.decks) };
        broadcast(room);
        return;
      }
      case "hold": {
        // Chi guarda il Re bot sfogliare può chiedergli di restare un po' sulla combinazione (per ascoltarla o segnalarla):
        // la pausa finisce `ms` dopo l'ultima richiesta (0 = subito), al massimo HOLD_MAX_MS alla volta e HOLD_TURN_MS di pausa in tutto per turno,
        // così nessuno può bloccare la partita. Non c'è nulla da dire a nessuno: se non vale, non succede niente.
        const { room } = requireRoom(conn);
        const g = room.game;
        if (!g || g.phase !== "judging" || !g.judge.isBot) return;
        const h = room.hold && room.hold.game === g && room.hold.round === g.round ? room.hold : (room.hold = { game: g, round: g.round, until: 0, spent: 0 });
        const ms = Math.max(0, Math.min(HOLD_MAX_MS, Math.floor(Number(msg.ms) || 0)));
        const now = Date.now();
        const base = Math.max(h.until, now), want = now + ms;
        const ok = Math.min(Math.max(0, want - base), HOLD_TURN_MS - h.spent);   // si paga solo il tempo che si aggiunge davvero
        h.spent += ok;
        h.until = want > base ? base + ok : want;
        armBotJudge(room, g, g.round, Math.max(room.botNormalDue ?? now, h.until) - now, true);
        return;
      }
      case "setJolly": {
        // Nella lobby l'ospite sceglie se la prossima partita avrà la regola del jolly: lo vedono tutti.
        const { room, player } = requireRoom(conn);
        if (room.hostId !== player.id) throw new Error("Solo chi ha creato la stanza può cambiare il jolly");
        if (room.game) throw new Error("La partita è già in corso");
        room.jollyChoice = msg.jolly !== false;
        broadcast(room);
        return;
      }
      case "setVisibility": {
        // Pubblica o privata (con password) e nome della stanza: li cambia l'ospite, anche a stanza aperta (conta per chi entra dopo).
        const { room, player } = requireRoom(conn);
        if (room.hostId !== player.id) throw new Error("Solo chi ha creato la stanza può cambiarla");
        applyVisibility(room, msg);
        broadcast(room);
        return;
      }
      case "kick": {
        // L'ospite espelle una persona: il suo posto si libera e da quel telefono non si rientra più in questa stanza.
        // Anche in partita (con il motore: carte negli scarti, turno che prosegue); in partita si può togliere pure un bot.
        const { room, player } = requireRoom(conn);
        if (room.hostId !== player.id) throw new Error("Solo chi ha creato la stanza può espellere");
        const g = room.game;
        if (g && g.phase === "over") throw new Error("La partita è finita: espelli dalla sala d'attesa");
        const target = room.players.find((p) => p.id === msg.id && (g ? true : !p.isBot));
        if (!target) throw new Error("Giocatore non trovato");
        if (target.id === player.id) throw new Error("Non puoi espellere te stesso");
        if (target.net) (room.banned ??= new Set()).add(target.net);
        const tc = target.conn;
        target.conn = null;
        if (tc) { send(tc, { type: "kicked" }); tc.room = null; tc.playerId = null; }
        notice(room, "kicked", target);
        if (!g) { removeFromRoom(room, target); return; }
        kickInGame(room, g, target);
        return;
      }
      case "addBot": {
        const { room, player } = requireRoom(conn);
        if (room.hostId !== player.id) throw new Error("Solo chi ha creato la stanza può aggiungere bot");
        if (room.game) throw new Error("La partita è già in corso");
        if (room.players.length >= ROOM_MAX_PLAYERS) throw new Error("Stanza piena (massimo 10 giocatori)");
        // L'ospite sceglie il personaggio (l'avatar): il bot ha il suo nome e il suo umorismo. Se l'avatar manca o è già in stanza, ne tocca il primo libero.
        // (Una versione vecchia dell'app può ancora mandare un nome: vale se non è quello di un personaggio.)
        const chosen = clipName(msg.name);
        const avatar = pickAvatar(room, Number.isInteger(msg.avatar) ? msg.avatar : null);
        const name = uniqueName(chosen && !isPersonaName(chosen) ? chosen : personaFor(avatar).breve, new Set(room.players.map((p) => p.name)));
        room.players.push({ id: `bot-${randomHex(4)}`, name, token: null, conn: null, ready: true, isBot: true, avatar });
        broadcast(room);
        return;
      }
      case "removeBot": {
        const { room, player } = requireRoom(conn);
        if (room.hostId !== player.id) throw new Error("Solo chi ha creato la stanza può togliere bot");
        if (room.game) throw new Error("La partita è già in corso");
        // Con un `id` si toglie quel bot; senza, l'ultimo aggiunto (come prima).
        const bot = msg.id != null ? room.players.find((p) => p.isBot && p.id === msg.id) : [...room.players].reverse().find((p) => p.isBot);
        if (!bot) throw new Error("Nessun bot da togliere");
        room.players = room.players.filter((p) => p !== bot);
        broadcast(room);
        return;
      }
      case "leave":
        if (conn.room) leave(conn, true); else leaveLate(conn);
        return;
      default:
        throw new Error("Messaggio sconosciuto");
    }
  }

  // Fotografia della stanza (giocatori, regole, partita in corso) fatta solo di dati semplici: l'app dell'ospite la salva e,
  // se viene chiusa per sbaglio, la stanza riparte da qui (vedi restore).
  function snapshot(code) {
    const room = rooms.get(code);
    if (!room) return null;
    return {
      v: 1,
      code: room.code,
      hostId: room.hostId,
      players: room.players.map((p) => ({ id: p.id, name: p.name, token: p.token ?? null, net: p.net ?? null, ready: !!p.ready, isBot: !!p.isBot,
        avatar: p.avatar ?? 0, stats: p.stats ?? null, uid: p.uid ?? null, awayAt: p.awayAt ?? null, left: !!p.left })),
      jollyChoice: room.jollyChoice !== false, reshufflesChoice: room.reshufflesChoice ?? null, twistsChoice: room.twistsChoice ?? null, twistKinds: room.twistKinds ?? null,
      answerChoice: room.answerChoice ?? null, winChoice: room.winChoice ?? null, decksInfo: room.decksInfo ?? null, shareInfo: room.shareInfo ?? null,
      winScore: room.winScore ?? null, custom: room.custom ?? null, jolly: room.jolly !== false, base: room.base !== false,
      pool: room.game ? null : { white: [...(room.pool?.white ?? [])], black: [...(room.pool?.black ?? [])] },
      game: room.game ? room.game.snapshot() : null,
      notices: room.notices ?? [], noticeSeq: room.noticeSeq ?? 0,
      visibility: room.visibility === "private" ? "private" : "public", pw: room.pw ?? null, title: room.title ?? null, banned: [...(room.banned ?? [])],
    };
  }

  // Rimette in piedi una stanza da una fotografia. connFor(netId) dà la connessione di quel telefono se è ancora collegato (altrimenti null):
  // chi c'è viene riagganciato subito, gli altri restano "non collegati" finché non si rifanno vivi con il loro token.
  function restore(snap, connFor) {
    if (!snap || snap.v !== 1 || !Array.isArray(snap.players) || !snap.code) throw new Error("Stanza non valida");
    if (rooms.has(snap.code)) throw new Error("Stanza già attiva");
    const room = {
      code: snap.code, hostId: snap.hostId ?? null, game: null, timer: null, botTimer: null, cleanup: null,
      players: snap.players.map((p) => ({ ...p, conn: null, graceTimer: null })),
      jollyChoice: snap.jollyChoice !== false, notices: snap.notices ?? [], noticeSeq: snap.noticeSeq ?? 0,
      visibility: snap.visibility === "private" && snap.pw ? "private" : "public", pw: snap.visibility === "private" ? snap.pw ?? null : null,
      title: snap.title ?? null, banned: new Set(Array.isArray(snap.banned) ? snap.banned : []),
    };
    if (snap.reshufflesChoice != null) room.reshufflesChoice = snap.reshufflesChoice;
    if (snap.twistsChoice != null) room.twistsChoice = snap.twistsChoice;
    if (snap.twistKinds != null) room.twistKinds = snap.twistKinds;
    if (ROOM_ANSWER_TIMES.includes(snap.answerChoice)) room.answerChoice = snap.answerChoice;
    if (ROOM_WIN_SCORES.includes(snap.winChoice)) room.winChoice = snap.winChoice;
    if (snap.shareInfo && typeof snap.shareInfo === "object") room.shareInfo = { decks: cleanShareDecks(snap.shareInfo.decks) };
    if (snap.decksInfo && typeof snap.decksInfo === "object") room.decksInfo = { n: snap.decksInfo.n | 0, w: snap.decksInfo.w | 0, b: snap.decksInfo.b | 0 };
    if (snap.winScore) { room.winScore = snap.winScore; room.custom = snap.custom; room.jolly = snap.jolly !== false; room.base = snap.base !== false; }
    if (snap.game) {
      const deck = mergeCustom(snap.base !== false ? cards : { white: [], black: [] }, snap.custom);
      room.game = Game.restore(snap.game, deck);
      room.pool = room.game.pool;
      room.custom = snap.custom; room.jolly = snap.jolly !== false; room.base = snap.base !== false; room.winScore = snap.winScore ?? room.game.opts.winScore;
    } else {
      room.pool = { white: new Set(snap.pool?.white ?? []), black: new Set(snap.pool?.black ?? []) };
    }
    rooms.set(room.code, room);
    for (const p of room.players) {
      const conn = !p.isBot && p.net ? connFor?.(p.net) ?? null : null;
      if (conn) { conn.room = null; attachPlayer(room, p, conn); p.awayAt = null; p.left = false; }
      else if (!p.isBot && !room.game) startGrace(room, p);
    }
    // L'ospite è chi ha riaperto l'app: gli altri lo vedono rientrare.
    const hostPlayer = room.players.find((p) => p.id === room.hostId && !p.isBot);
    if (hostPlayer) notice(room, "back", hostPlayer);
    afterChange(room);
    return room.code;
  }

  return {
    rooms,
    handle,
    leave,
    snapshot,
    restore,
    // Riga dell'elenco delle stanze: poche cose, niente password né giocatori per nome (a parte l'ospite).
    info(code) {
      const room = rooms.get(code);
      if (!room) return null;
      const host = room.players.find((p) => p.id === room.hostId && !p.isBot);
      return {
        title: room.title || `Stanza di ${host?.name ?? "?"}`, host: host?.name ?? "", avatar: host?.avatar ?? 0,
        players: room.players.length, max: ROOM_MAX_PLAYERS,
        started: !!room.game,                     // partita in corso (o finita e non ancora chiusa): non si entra
        locked: room.visibility === "private",    // serve la password
        time: answerOf(room),                     // secondi per rispondere (0 = senza limite)
        win: room.winChoice ?? room.winScore ?? 5, // punti per vincere
      };
    },
    // Rimanda lo stato a tutti i telefoni collegati (dopo che la rete dell'ospite è tornata).
    refresh() {
      for (const room of rooms.values()) broadcast(room);
    },
    // Connessione per un telefono. send riceve la stringa JSON da inviargli.
    connection(id, sendRaw) {
      return { id, send: sendRaw, room: null, playerId: null, onClose: null };
    },
  };
}
