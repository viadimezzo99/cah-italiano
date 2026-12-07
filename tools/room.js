// Stanza online gestita dal telefono di chi l'ha creata (l'ospite).
// Stessa logica del vecchio server: codici, giocatori, token di riconnessione, turni a tempo.
// I messaggi arrivano da "connessioni" (un telefono = una connessione) e le risposte tornano con conn.send.
// Usa Game e mergeCustom del motore già presente nella pagina.

const ROOM_MIN_PLAYERS = 3;
const ROOM_MAX_PLAYERS = 10;
// Gli avatar (volti nelle schede dei giocatori): ognuno ne ha uno, diverso dagli altri finché ce ne sono. Il numero è quello di AVATARS nella pagina.
const ROOM_AVATARS = 8;
const ROOM_WIN_SCORES = [3, 5, 8];
const ROOM_CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // niente I, L, O, 0, 1
const ROOM_PAUSE_MS = 4000;

function randomHex(bytes) {
  const b = new Uint8Array(bytes);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

function randomCode() {
  let code = "";
  const b = new Uint32Array(4);
  crypto.getRandomValues(b);
  for (let i = 0; i < 4; i++) code += ROOM_CODE_CHARS[b[i] % ROOM_CODE_CHARS.length];
  return code;
}

// cards: il mazzo ufficiale. turnSeconds: 0 = nessun tempo. reconnectMs: quanto resta la stanza senza nessuno.
// lobbyGraceMs: in sala d'attesa, per quanto resta il posto di chi perde la connessione (in partita il posto resta sempre).
// onChange: chiamata a ogni cambiamento della stanza (serve a salvarla, per riprenderla se l'app dell'ospite viene chiusa).
function createRoomHost({ cards, turnSeconds = 60, reconnectMs = 10 * 60 * 1000, lobbyGraceMs = 2 * 60 * 1000, onRoomGone, onChange }) {
  const rooms = new Map();
  const NOTICE_KEEP = 8;

  // Avvisi per tutti i giocatori ("X ha lasciato la stanza", "X è rientrato"): viaggiano nello stato, ognuno ha un numero crescente,
  // così chi li ha già visti non li rivede. Il testo lo compone il telefono: qui c'è solo il tipo e il nome.
  function notice(room, kind, player) {
    room.noticeSeq = (room.noticeSeq ?? 0) + 1;
    room.notices = [...(room.notices ?? []), { id: room.noticeSeq, kind, name: player.name, pid: player.id }].slice(-NOTICE_KEEP);
  }

  function cleanName(name) {
    const n = String(name ?? "").replace(/\s+/g, " ").trim().slice(0, 20);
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
      turnSeconds,
      jolly: room.jollyChoice !== false,   // scelta dell'ospite per la prossima partita: la vedono tutti
      reshuffles: room.reshufflesChoice ?? 3,   // idem per i cambi mano a testa (0 mai, 99 a ogni turno)
      twists: room.twistsChoice ?? 1,           // idem per i round speciali (0 mai, 1 ogni tanto, 2 spesso)
      twistKinds: room.twistKinds ?? [...TWISTS],   // e quali: l'elenco delle varianti accese
      players: room.players.map((p) => ({ id: p.id, name: p.name, isBot: !!p.isBot, connected: !!p.conn || !!p.isBot, ready: !!p.isBot || !!p.ready, avatar: p.avatar ?? 0, stats: p.stats ?? null })),
      notices: room.notices ?? [],
      game: g ? withAvatars(room, { ...g.publicState(player.id), winScore: g.opts.winScore, lastWinner: g.lastWinner }) : null,
    };
  }

  // I giocatori della partita (nome, punteggio...) portano anche il loro avatar e le statistiche del profilo, per le schede in alto
  // (toccando il volto di un giocatore si apre la sua scheda). I bot non hanno statistiche.
  function withAvatars(room, pub) {
    const by = new Map(room.players.map((p) => [p.id, p]));
    return { ...pub, players: pub.players.map((p) => ({ ...p, avatar: by.get(p.id)?.avatar ?? 0, stats: by.get(p.id)?.stats ?? null, isBot: !!by.get(p.id)?.isBot,
      connected: !!by.get(p.id)?.conn || !!by.get(p.id)?.isBot })) };
  }

  // Le statistiche del profilo arrivano dal telefono di chi entra: si accettano solo quattro numeri interi ragionevoli.
  function cleanStats(raw) {
    if (!raw || typeof raw !== "object") return null;
    const n = (v) => (Number.isFinite(v) ? Math.min(Math.max(0, Math.floor(v)), 99999) : 0);
    return { games: n(raw.games), wins: n(raw.wins), rounds: n(raw.rounds), jolly: n(raw.jolly) };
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
    const ms = { playing: turnSeconds * 1000, judging: turnSeconds * 1000, roundEnd: ROOM_PAUSE_MS }[g.phase];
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
            try { g.autoPlay(p.id); } catch { /* questo giocatore resta in attesa */ }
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

  // I bot girano sul telefono dell'ospite: giocano o scelgono con un piccolo ritardo, come nella partita locale.
  function driveBots(room) {
    const g = room.game;
    if (!g || g.phase === "over") return;
    const { phase, round } = g;
    const playPending = phase === "playing" && g.players.some((p) => p.isBot && p.id !== g.judge.id && !g.submissions.has(p.id));
    const judgePending = phase === "judging" && g.judge.isBot;
    if (!playPending && !judgePending) return;
    clearTimeout(room.botTimer);
    room.botTimer = setTimeout(() => {
      room.botTimer = null;
      if (room.game !== g || g.phase !== phase || g.round !== round) return;
      try {
        if (phase === "playing") g.playBots();
        else g.advanceBotJudge();
      } catch { /* stato già cambiato */ }
      afterChange(room);
    }, phase === "judging" ? BOT_JUDGE_VIEW_MS : 2000);   // il Re bot sfoglia e sceglie a passi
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
    if (seated.length >= ROOM_MIN_PLAYERS && seated.every((p) => p.isBot || p.ready)) startGame(room, room.winScore, room.custom, room.jolly, room.base !== false);
  }

  // L'avatar scelto da chi entra (il suo profilo) se è libero, altrimenti il primo libero; finiti quelli liberi si riparte da capo.
  function pickAvatar(room, preferred) {
    const taken = new Set(room.players.map((p) => p.avatar));
    const want = Number.isInteger(preferred) && preferred >= 0 && preferred < ROOM_AVATARS ? preferred : -1;
    if (want >= 0 && !taken.has(want)) return want;
    for (let i = 0; i < ROOM_AVATARS; i++) if (!taken.has(i)) return i;
    return room.players.length % ROOM_AVATARS;
  }

  function addPlayer(room, conn, name, avatar, stats) {
    const player = { id: randomHex(8), name, token: randomHex(16), conn: null, net: null, graceTimer: null, awayAt: null, left: false, ready: false, avatar: pickAvatar(room, avatar), stats: cleanStats(stats) };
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
      clearTimeout(room.botTimer);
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

  function dispatch(conn, msg) {
    switch (msg.type) {
      case "create": {
        if (conn.room) throw new Error("Sei già in una stanza");
        const name = cleanName(msg.name);
        // Il codice lo sceglie il telefono che crea la stanza (serve anche nel database).
        const proposed = String(msg.code ?? "").toUpperCase();
        let code = /^[A-Z2-9]{4}$/.test(proposed) ? proposed : randomCode();
        if (rooms.has(code)) throw new Error("Codice già usato, riprova");
        const room = { code, hostId: null, players: [], game: null, timer: null, botTimer: null, cleanup: null, jollyChoice: true, notices: [], noticeSeq: 0 };
        rooms.set(code, room);
        addPlayer(room, conn, name, msg.avatar, msg.stats);
        broadcast(room);
        return;
      }
      case "join": {
        if (conn.room) throw new Error("Sei già in una stanza");
        const code = String(msg.code ?? "").toUpperCase().replace(/\s+/g, "");
        const room = rooms.get(code);
        if (!room) throw new Error("Stanza non trovata");
        if (room.game) throw new Error("La partita è già iniziata");
        if (room.players.length >= ROOM_MAX_PLAYERS) throw new Error("Stanza piena (massimo 10 giocatori)");
        const joined = addPlayer(room, conn, cleanName(msg.name), msg.avatar, msg.stats);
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
        const winScore = ROOM_WIN_SCORES.includes(msg.winScore) ? msg.winScore : 5;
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
        clearTimeout(room.botTimer);
        room.botTimer = null;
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
        clearTimeout(room.botTimer);
        room.timer = null;
        room.botTimer = null;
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
      case "setJolly": {
        // Nella lobby l'ospite sceglie se la prossima partita avrà la regola del jolly: lo vedono tutti.
        const { room, player } = requireRoom(conn);
        if (room.hostId !== player.id) throw new Error("Solo chi ha creato la stanza può cambiare il jolly");
        if (room.game) throw new Error("La partita è già in corso");
        room.jollyChoice = msg.jolly !== false;
        broadcast(room);
        return;
      }
      case "addBot": {
        const { room, player } = requireRoom(conn);
        if (room.hostId !== player.id) throw new Error("Solo chi ha creato la stanza può aggiungere bot");
        if (room.game) throw new Error("La partita è già in corso");
        if (room.players.length >= ROOM_MAX_PLAYERS) throw new Error("Stanza piena (massimo 10 giocatori)");
        // Il nome lo sceglie l'ospite; se manca (o è il nome di un personaggio), il bot si chiama come il personaggio del suo avatar.
        const chosen = String(msg.name ?? "").replace(/\s+/g, " ").trim().slice(0, 16);
        const avatar = pickAvatar(room, null);
        const name = uniqueName(chosen && !isPersonaName(chosen) ? chosen : personaFor(avatar).breve, new Set(room.players.map((p) => p.name)));
        room.players.push({ id: `bot-${randomHex(4)}`, name, token: null, conn: null, ready: true, isBot: true, avatar });
        broadcast(room);
        return;
      }
      case "removeBot": {
        const { room, player } = requireRoom(conn);
        if (room.hostId !== player.id) throw new Error("Solo chi ha creato la stanza può togliere bot");
        if (room.game) throw new Error("La partita è già in corso");
        const bot = [...room.players].reverse().find((p) => p.isBot);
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
        avatar: p.avatar ?? 0, stats: p.stats ?? null, awayAt: p.awayAt ?? null, left: !!p.left })),
      jollyChoice: room.jollyChoice !== false, reshufflesChoice: room.reshufflesChoice ?? null, twistsChoice: room.twistsChoice ?? null, twistKinds: room.twistKinds ?? null,
      winScore: room.winScore ?? null, custom: room.custom ?? null, jolly: room.jolly !== false, base: room.base !== false,
      pool: room.game ? null : { white: [...(room.pool?.white ?? [])], black: [...(room.pool?.black ?? [])] },
      game: room.game ? room.game.snapshot() : null,
      notices: room.notices ?? [], noticeSeq: room.noticeSeq ?? 0,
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
    };
    if (snap.reshufflesChoice != null) room.reshufflesChoice = snap.reshufflesChoice;
    if (snap.twistsChoice != null) room.twistsChoice = snap.twistsChoice;
    if (snap.twistKinds != null) room.twistKinds = snap.twistKinds;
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
