// Interfaccia da tavolo: logo, setup, partita locale (più persone e bot), impostazioni, animazioni.
const app = document.getElementById("app");
// Ogni schermata nuova entra con una leggera scorrevole; il tavolo di gioco no (si aggiorna da solo).
const replaceApp = app.replaceChildren.bind(app);
app.replaceChildren = (...nodes) => {
  replaceApp(...nodes);
  const first = app.firstElementChild;
  if (first && !first.classList.contains("game") && !first.classList.contains("home")) first.classList.add("enter");
};
const MAX_HUMANS = 6;

const FONTS = {
  moderno: { label: "Moderno", css: '"Bricolage Grotesque", system-ui, sans-serif' },
  classico: { label: "Classico", css: 'Fraunces, Georgia, serif' },
  tecnico: { label: "Tecnico", css: '"IBM Plex Sans", system-ui, sans-serif' },
  fumetto: { label: "Fumetto", css: '"Permanent Marker", cursive' },
};
const DEFAULT_SETTINGS = { theme: "system", font: "moderno", textScale: 1, cardScale: 1, music: true, musicVol: 0.6, sfx: true, uiSfx: true, sfxVol: 1, vibration: true, motion: true, adaptFx: true, sayBtn: true, flagBtn: true };

function loadSettings() {
  try { return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem("cah-settings") || "{}") }; }
  catch (e) { return { ...DEFAULT_SETTINGS }; }
}
function saveSettings() {
  try { localStorage.setItem("cah-settings", JSON.stringify(settings)); } catch (e) { /* memoria del browser non disponibile */ }
}

let settings = loadSettings();
let unlocked = false;   // l'audio parte solo dopo un gesto dell'utente
let game = null;
let cfg = { names: ["Tu"], nameFor: null, bots: [], botAv: [], winScore: 5, reshuffles: 3, twists: 1, twistKinds: [...TWISTS] }; // partita locale: persone e bot, mazzo scelto prima (niente jolly: vale solo online)

/**
 * Foglio con una griglia di tondi, uno per personaggio: si tocca il volto. Lo usano "Aggiungi un bot" (i personaggi già in partita restano spenti:
 * `taken`, indici degli avatar) e il profilo (il personaggio in uso ha il cerchio doppio: `current`).
 * @param {{title: string, hint: string, taken?: Set<number>, current?: number, onPick: (avatar: number) => void}} o
 */
function avatarSheet({ title, hint, taken = new Set(), current = -1, onPick }) {
  /** @type {HTMLElement} */ let bg;
  const close = () => closeSheet(bg);
  const tiles = Array.from({ length: Math.max(AVATARS.length, 1) }, (_, i) => {
    const persona = personaFor(i), humor = HUMORS[persona.humor];
    const used = taken.has(i), on = i === current;
    return el("button", { type: "button", class: "botpick" + (used ? " used" : "") + (on ? " on" : ""), disabled: used, "aria-pressed": current < 0 ? null : String(on),
      "aria-label": `${persona.breve}, umorismo ${humor.nome.toLowerCase()}${used ? ", già in partita" : ""}${on ? ", scelto" : ""}`,
      onclick: () => { close(); onPick(i); } },
      el("span", { class: "bp-face" }, faceNode(i, "bp-img")),
      el("b", {}, persona.breve), el("small", {}, humor.nome));
  });
  bg = openSheet({ title, body: [el("p", { class: "hidden-msg" }, hint), el("div", { class: "bot-grid" }, tiles)], actions: [cancelBtn(close)] });
}
/** Foglio "Aggiungi un bot": il bot ha il nome e l'umorismo del suo personaggio, quindi non si scrive nulla. @param {Set<number>} taken @param {(avatar: number) => void} onPick */
const pickBot = (taken, onPick) => avatarSheet({ title: "Aggiungi un bot", hint: "Tocca un personaggio: ha il suo nome e il suo tipo di umorismo.", taken, onPick });
/** @type {Record<string, number>} */
let localAvatars = {};  // partita locale: l'avatar di ogni giocatore (id -> posizione in AVATARS)
let viewer = null;      // chi sta guardando lo schermo in questo momento
let lastViewer = null;
let lastActKey = null;
let countedSeq = -1;    // partita locale già contata nelle statistiche   // ultimo turno in cui questo telefono doveva agire (online), per suonare una volta sola
let curtain = false;    // schermata "passa il telefono" da chiudere prima di vedere le carte
let selected = [];      // ids delle carte scelte da chi guarda, in ordine di click
let judgeSel = null;    // combinazione scelta dal Re, prima della conferma
let judgeView = 0;
let judgeMode = "browse";
let judgeRound = -1;
let dealPending = false;
let slamPending = false;
let roundIntroPending = false;   // un nuovo round è appena cominciato (non il primo della partita): al prossimo disegno parte l'intermezzo
let enterPending = false;
let wonRound = -1;
let blindNow = false;   // round "Al buio" in corso: la carta nera è coperta
let blindRound = -1;    // il turno in cui la carta è stata coperta: serve a scoprirla con un'animazione
let shrinkRound = -1;  // round in cui la carta vincente è già diventata il segnaposto
let botTimer = null;
let judgeTimer = null;
let roundTimer = null;     // passaggio automatico al round successivo (solo locale)
const LOCAL_ROUND_PAUSE_MS = 1900;   // dopo il volo della carta scelta (600 ms) e il punto (1050 ms)
let jollyDraft = "";                  // testo scritto a mano sul jolly, mentre lo si compone sulla carta nera
let mem = null;                       // Memory del Re: tessere, carte aperte, round a cui appartiene
const MEMORY_IMGS = /*MEMORY_IMGS*/[];
const AVATARS = /*AVATARS*/[];   // { cut: il personaggio senza sfondo, bg: l'illustrazione con la cornice (ne viene il colore della carta) }
const JOLLY_IMG = "/*JOLLY_IMG*/";   // carta jolly in mano
const MEMORY_HUE = [0, 30, -25, 45, -40, 20, -15, 60];   // una tonalità diversa per ogni coppia
let wordsShown = 0;                  // quante parole sono già comparse sulla carta nera (non si ripetono)
let scrolledSel = null;
let comboScroll = null;               // posizione della fila combinazioni prima di un aggiornamento              // combinazione già portata in vista nella fila
let stripShown = -1;                 // ultima combinazione già comparsa nella fila
let shrinkGhost = null;             // copia della carta vincente in volo: si toglie se si salta la pausa
let online = null;      // partita online: { code, you, state, offline, winScore } oppure null

// Icona impostazioni: una carta nera con lo spazio da riempire, come nel gioco.
// Un disegno SVG scritto come testo diventa un nodo (el() mette innerHTML come attributo, non come contenuto).
const svgNode = (html) => { if (!html) return null; const t = document.createElement("span"); t.innerHTML = html; return t.firstElementChild; };
const settingsIcon = () => { const t = document.createElement("span"); t.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><rect x="4" y="2.5" width="16" height="19" rx="2.5" fill="currentColor"/><path d="M8 14.5h8" stroke="var(--bg)" stroke-width="2" stroke-linecap="round"/><circle cx="8" cy="7" r="1.2" fill="var(--bg)"/></svg>'; return t.firstElementChild; };
const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") n.className = v;
    else if (k === "style") n.setAttribute("style", v);
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null && v !== false) n.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat()) {
    if (kid === null || kid === undefined || kid === false) continue;
    n.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return n;
};

// ------------------------------------------------------------------ impostazioni

function applySettings() {
  const root = document.documentElement;
  root.style.setProperty("--ts", "1");   // il testo non si regola a mano: segue la grandezza della carta
  root.style.setProperty("--cs", settings.cardScale);
  root.style.setProperty("--card-font", FONTS[settings.font].css);
  if (settings.theme === "system") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", settings.theme);
  document.body.classList.toggle("no-motion", !settings.motion);
  document.body.classList.toggle("motion-on", settings.motion);
  Sound.setSfx(settings.sfx);
  Sound.setUiSounds(settings.uiSfx);
  Sound.setSfxVolume(settings.sfxVol);
  Sound.setHaptics(settings.vibration);
  Sound.setVolume(settings.musicVol);
  // La musica parte già all'avvio; il browser può bloccarla finché non c'è un tocco, e il primo tocco la riattiva.
  Sound.setMusic(settings.music);
}

// Aggiornamento dal repository: legge l'ultima release e offre la nuova APK.
const APP_VERSION = "0.2.78";
const UPDATE_API = "https://api.github.com/repos/viadimezzo99/cah-italiano/releases/latest";
const isNewer = (a, b) => {
  const x = a.split(".").map(Number), y = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  }
  return false;
};
function updateBox() {
  const out = el("div", { class: "status", role: "status", "aria-live": "polite" }, "Non ancora controllato");
  const check = async () => {
    out.textContent = "Controllo in corso…";
    try {
      const r = await fetch(UPDATE_API, { headers: { accept: "application/vnd.github+json" } });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const rel = await r.json();
      const latest = String(rel.tag_name || "").replace(/^v/, "");
      const apk = (rel.assets || []).find((a) => /\.apk$/i.test(a.name));
      if (!latest || !apk) { out.textContent = "Nessuna versione scaricabile al momento."; return; }
      if (!isNewer(latest, APP_VERSION)) { out.textContent = `Sei aggiornato (${APP_VERSION}).`; return; }
      // Dentro l'app il file APK lo apre il telefono (browser/gestore download), non la pagina interna.
      // Dentro l'app il telefono scarica l'APK da solo e poi chiede di installarlo: nessuna pagina web.
      const openApk = () => {
        if (window.AndroidBridge?.installUpdate) window.AndroidBridge.installUpdate(apk.browser_download_url);
        else if (window.AndroidBridge?.openUrl) window.AndroidBridge.openUrl(apk.browser_download_url);
        else window.open(apk.browser_download_url, "_blank", "noopener");
      };
      // Niente link: la barra si riempie nella schermata, poi il telefono prende il file da solo.
      const start = () => {
        out.replaceChildren(el("span", {}, `Scarico la versione ${latest}…`),
          el("span", { class: "upd-bar", "aria-hidden": "true" }, el("span", { class: "upd-fill" })),
          el("p", { class: "hidden-msg" }, "Quando il file è pronto il telefono ti chiede di installarlo."));
        setTimeout(openApk, 2600);
      };
      out.replaceChildren(el("span", {}, `Versione ${latest} disponibile. `),
        el("button", { type: "button", class: "primary", onclick: start }, "Scarica aggiornamento"));
    } catch {
      out.textContent = "Non riesco a controllare. Serve la connessione e un repository pubblico.";
    }
  };
  return el("div", { class: "col", style: "gap:8px" }, out,
    el("button", { type: "button", class: "ghost", onclick: check }, "Controlla aggiornamenti"));
}

// Lettura ad alta voce: la voce, come leggere e una prova. Il pulsante «Leggi» sta sulle frasi che il Re sfoglia.
/** @param {(key: string, label: string) => HTMLElement} toggle */
function speechGroup(toggle) {
  const head = el("span", { class: "label" }, "Lettura ad alta voce");
  if (!Speech.available()) return el("div", { class: "group" }, head, el("p", { class: "hidden-msg" }, "Questo dispositivo non ha la sintesi vocale."));
  const st = Speech.state();
  const voices = Speech.voices();
  const testing = Speech.speaking() === "prova";
  const msg = !st.ready ? "Carico le voci del telefono…"
    : st.failed ? "Sul telefono non c'è nessun motore di sintesi vocale."
    : voices.length === 0 ? "Nessuna voce italiana installata: userà quella di sistema, se c'è."
    : `${voices.length} ${voices.length === 1 ? "voce italiana" : "voci italiane"} sul dispositivo.`;
  return el("div", { class: "group" }, head,
    toggle("sayBtn", "Pulsante «Leggi» sulla carta"),
    el("p", { class: "hidden-msg" }, settings.sayBtn ? "Il tondo con l'altoparlante in alto a destra sulla carta nera legge la frase ad alta voce." : "Spento: la carta nera non ha il pulsante per leggere."),
    el("div", { class: "row" }, el("span", {}, "Voce"),
      el("select", { class: "voice-select", "aria-label": "Voce per la lettura ad alta voce", onchange: (/** @type {Event} */ e) => Speech.setVoice(/** @type {HTMLSelectElement} */ (e.target).value) },
        el("option", { value: "" }, "Predefinita"),
        voices.map((v) => el("option", { value: v.id, selected: v.id === Speech.voice() }, v.label)))),
    el("p", { class: "hidden-msg" }, msg),
    el("div", { class: "seg", role: "group", "aria-label": "Come leggere" }, Object.entries(SPEECH_PROFILES).map(([k, pr]) =>
      el("button", { type: "button", "aria-pressed": String(Speech.profile() === k), onclick: () => Speech.setProfile(k) }, pr.label))),
    el("button", { type: "button", class: "ghost", onclick: () => { if (testing) Speech.stop(); else if (!Speech.speak("Il Re ha deciso: vince la risposta più strana.", "prova")) toast("La lettura ad alta voce non è disponibile", "warn"); } },
      testing ? "Ferma" : "Prova la voce"));
}

// Le frasi segnalate durante le partite: quante sono, copiarle tutte, svuotarle.
/** @param {() => void} rebuild @param {() => void} closeSettings */
function reportsGroup(rebuild, closeSettings) {
  const n = reportsCount();
  return el("div", { class: "col", style: "gap:8px" },
    el("div", { class: "row" }, el("span", {}, "Frasi strane segnalate"), el("span", { class: "status" }, String(n))),
    el("p", { class: "hidden-msg" }, "La bandierina sulle frasi del Re ne salva una qui e la copia; «Segnala» nella Prova frasi (Mazzi) ne salva con una nota. Qui le leggi, le condividi con chi deve correggerle o le copi per intero."),
    el("div", { class: "row" },
      el("button", { type: "button", class: "ghost", disabled: n === 0, onclick: () => frasiSalvate({ prima: closeSettings, apri: !inGame(), cambiato: rebuild }) }, "Apri l'elenco"),
      el("button", { type: "button", class: "ghost", disabled: n === 0, onclick: () => frasiCondividi(reportsReadable()) }, "Condividi")),
    el("div", { class: "row" },
      el("button", { type: "button", class: "ghost", disabled: n === 0, onclick: () => copyText(reportsText(), `${n} ${n === 1 ? "segnalazione copiata" : "segnalazioni copiate"}`) }, "Copia (JSON)"),
      el("button", { type: "button", class: "ghost danger", disabled: n === 0,
        onclick: () => askConfirm(n === 1 ? "Svuotare la segnalazione?" : `Svuotare le ${n} segnalazioni?`, () => { reportsClear(); toast("Segnalazioni svuotate", "ok"); rebuild(); }, "Svuota") }, "Svuota")));
}

function openSettings() {
  const close = () => { offSpeech(); Speech.stop(); closeSheet(bg); };
  const set = (key, value) => {
    settings[key] = value; saveSettings(); applySettings(); rebuild();
    if (key === "sayBtn" && !value) Speech.stop();   // il pulsante sparisce: la voce che stava leggendo non resta orfana
    if ((key === "sayBtn" || key === "flagBtn") && inGame()) render();   // la carta in gioco prende o perde i tondi subito
  };
  // Le voci del telefono arrivano un attimo dopo l'apertura, e il pulsante «Prova» cambia mentre si parla: il foglio si rifà da solo.
  const offSpeech = Speech.onChange(() => { if (bg?.isConnected) rebuild(); });
  const seg = (key, options) => el("div", { class: "seg" }, options.map(([v, label]) =>
    el("button", { type: "button", "aria-pressed": String(settings[key] === v), onclick: () => set(key, v) }, label)));
  const toggle = (key, label) => el("div", { class: "row" },
    el("span", {}, label),
    el("button", { class: "toggle", type: "button", "aria-pressed": String(!!settings[key]), onclick: () => set(key, !settings[key]) }, settings[key] ? "Attivo" : "Spento"));
  const slider = (key, label, min, max, step, fmt) => el("div", { class: "row", style: "flex-direction:column;align-items:stretch" },
    el("div", { class: "row" }, el("span", {}, label), el("span", { class: "status" }, fmt(settings[key]))),
    el("input", { type: "range", min, max, step, value: settings[key], "aria-label": label,
      oninput: (e) => { settings[key] = Number(e.target.value); applySettings(); saveSettings(); e.target.parentElement.querySelector(".status").textContent = fmt(settings[key]); } }));

  const rebuild = () => {
    sheet.replaceChildren(...buildSheetContent());
  };
  const buildSheetContent = () => [
    el("div", { class: "row" }, el("h2", { style: "font-size:22px" }, "Impostazioni"),
      el("button", { type: "button", class: "ghost", onclick: close }, "Chiudi")),
    // Il tutorial: un giro dell'app e una partita di prova. Non si può far partire a metà partita (la prova ne comincia una sua).
    el("div", { class: "group" }, el("span", { class: "label" }, "Tutorial"),
      el("button", { type: "button", class: "ghost", disabled: inGame() || !!online, onclick: () => { close(); startTutorial(); } }, "Avvia tutorial"),
      el("p", { class: "hidden-msg" }, inGame() || online ? "Si può avviare dalla schermata iniziale, fuori da una partita o da una stanza." : "Un giro guidato dell'app e una partita di prova.")),
    el("div", { class: "group" }, el("span", { class: "label" }, "Tema"),
      seg("theme", [["system", "Sistema"], ["light", "Chiaro"], ["dark", "Scuro"]])),
    el("div", { class: "group" }, el("span", { class: "label" }, "Font delle carte"),
      el("div", { class: "fonts" }, Object.entries(FONTS).map(([k, f]) =>
        el("button", { type: "button", style: `font-family:${f.css}`, "aria-pressed": String(settings.font === k), onclick: () => set("font", k) }, f.label)))),
    el("div", { class: "group" }, el("span", { class: "label" }, "Dimensioni"),
      slider("cardScale", "Grandezza delle carte", 0.8, 1.3, 0.05, (v) => `${Math.round(v * 100)}%`)),
    el("div", { class: "group" }, el("span", { class: "label" }, "Audio"),
      toggle("music", "Musica di sottofondo"),
      slider("musicVol", "Volume musica", 0, 1, 0.05, (v) => `${Math.round(v * 100)}%`),
      // I brani della home si alternano da soli; qui si vede quale suona e si può passare al successivo.
      (() => {
        const info = settings.music ? Sound.info() : null;
        return info ? el("div", { class: "row" }, el("span", {}, `Brano ${info.index} di ${info.total}`),
          el("button", { type: "button", class: "ghost", onclick: () => { Sound.skip(); rebuild(); } }, "Prossimo brano")) : null;
      })(),
      toggle("sfx", "Effetti sonori"),
      toggle("uiSfx", "Suoni d'interfaccia (tocchi e digitazione)"),
      slider("sfxVol", "Volume effetti", 0, 1, 0.05, (v) => `${Math.round(v * 100)}%`),
      toggle("vibration", "Vibrazione")),
    el("div", { class: "group" }, el("span", { class: "label" }, "Movimento"),
      toggle("motion", "Animazioni")),
    speechGroup(toggle),
    el("div", { class: "group" }, el("span", { class: "label" }, "Frasi"),
      toggle("adaptFx", "Evidenzia adattamenti grammaticali"),
      el("p", { class: "hidden-msg" }, "Sperimentale: quando una frase compare, per un istante si illuminano le parole che il motore ha adattato (articoli, preposizioni, concordanze). Si vede con le animazioni attive."),
      toggle("flagBtn", "Pulsante «Segnala» sulla carta"),
      el("p", { class: "hidden-msg" }, settings.flagBtn ? "La bandierina in alto a destra sulla carta nera salva una frase che suona strana." : "Spento: la carta nera non ha la bandierina per segnalare."),
      reportsGroup(rebuild, close)),
    el("div", { class: "group" }, el("span", { class: "label" }, `Aggiornamenti · versione ${APP_VERSION}`),
      updateBox()),
    el("button", { type: "button", class: "ghost", onclick: () => { settings = { ...DEFAULT_SETTINGS }; saveSettings(); applySettings(); rebuild(); } }, "Ripristina predefiniti"),
  ];

  const sheet = el("div", { class: "sheet", role: "dialog", "aria-label": "Impostazioni" }, buildSheetContent());
  const bg = el("div", { class: "sheet-bg", onclick: (e) => { if (e.target === bg && downTarget === bg) close(); } }, sheet);
  document.body.append(bg);
}

// ------------------------------------------------------------------ logo

// Icona del gioco (la stessa dell'app): carta nera con "Cards / Against / Humanity".
const APP_ICON = "data:image/png;base64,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ZPznvDSwoVDIL2vIkCHccccdzJkzJ0/uKyoq4rvf/S6nnXYas2fP5s4772T8+PF5iamj0SgzZszg7rvvpr6+Htd1fe76mc98hoceeojzzjuP8vJyQqEQ4XCYUCiErusUFhYyZswYfvKTn3DHHXdQWVnpL1+mafopaXOzwP/4xz/m8ssvJxaL+ZzHMAyGDh3Kr371K66//nps284zsXgpZb3s8d6SG4vF/Lr2leFisRiRSATDMFi7di0bN26koKDA77tp06b5GURz5fOZM2cye/Zsv62xWIyNGzfy2GOP+avIe74Eex01Z84c2tvb/eSFubJLPB7njDPOyFtyDwdETdP8NAdv9VxfOdRbArwlx7ZtvvKVr/idmZs80MtzfN111xGLxaiqqgIgFovlfSudTlNfX8/nP/95brzxRjKZDGeddRb/+Z//SXFxMfF43B/spqYm0uk0o0aN8nMm27bNBRdcQFNTE9/85jfzlJ1cZewLX/gCs2fPBiAUCuWle0in04TDYa699lqeffZZVq1aha7r/nLslef9ndsf/fWh9z9vrO677z6mTZvm5zgJh8OccMIJrFy5Mk8ZmjlzJpWVlZimSSgUwnEcHn/8cV95Otrl95gA0MtAfuWVV3LllVceFWiPJBMe6ZkjPZfroopEItTV1bF69WoeeeQRysrK+MxnPkNVVZWv+Z133nm+DPbAAw9QVFTE5ZdfTm1tbR7HO/300/nVr35FPB7n5JNPpqyszOekIsIPf/hDHn30UVKpFCeffDLf//73GTRokK84nH/++fz2t79l165dvuznceRoNMrs2bM5ePAgixYtorW1lRNOOIF58+b5gHQch2HDhnHGGWewatWqvPwoudpoaWkpDzzwALt37+acc85hwYIFPkdXVZV77rmHp556Ck3T2LhxIwDPPvssnZ2dfhYqXdc555xzuPPOOzFN03f3TZ8+PY8rtrS0sGjRoiOatd4zJcSb7YcTRDVN88H6XpA3Kzdv3syXvvQlVq9eDcCaNWu48847CYVCfsqtXbt28fWvf53nn38egBUrVnDfffcRCoX8wauoqPA10TvuuIPHH3+csrIy6uvraW9v55577vG/vXnzZk4++WQuu+wynyMZhsHAgQPZtWtXvzbDtrY2Pve5z/HEE08AUFlZyR//+EfOP/98f0KJCEOGDDnsRHZdl2g0SkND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dIjnc920aVO/bhnv7wEDBjBu3DhfjgqHw+zcuZOGhoa8gEuAESNGMHXqVAYOHEh3dzcrV66ksbER27YZNmwY9fX1vokmk8mwceNG2tvbqaysZMKECX5Z0WiU7du3s2XLFn82e/F2hYWFmKbpL6uNjY1+e8LhMJMmTaKkpMSf/T09PaxatcoXG1RVpb6+nrlz51JTU4OI0NDQwIsvvsiBAweora3luOOO832rlmWxZs0auru7qa6uZvz48XnBBG+88QabNm3K67Py8nImTJjgT/BYLMbu3bvZsGEDABMmTGDIkCGk02lfTNi4cSNtbW158mA0GuUTn/gEEydOJBKJICI0NzezbNky36PjjZnXT3/729+YP3++Lyrous6NN97ID3/4Q0Kh0GEZzj91UxLvwYYbL/av76Vpmh+P+H5fiqIcMfbtcG14P663G6MXCoWkqKhIABk6dKisXLlSRETS6bQ4jiO7d++WE088sd+NZ7zXm5L67p3wQp+OpBX1tw+i794DjwN55eduIPJcaf3t2/AE/FyZz6tX3zD73P0suc/03ffRd+9Dbl09paKvf9ezqXkyUt/2ekrD2+mL3D7zOGLf9hypL3L/zpUX+9vC4Loup5xyCv/6r//Ktm3bmDJlCtOmTcvzCr344ousXLnymG98l+D6+F5edLeu63LLLbfkRU67riumaYqIyL59+44598tNnhtcfHz3GAMyfPhwaWxsFBER0zTFcRwfiPv375eLL77YB9+x3E/8wYmdCuh9JW8jVUdHB+FwGNM0aW1t5YUXXuC2227jtdde8+1+xzKS6UOUUSKg9yLYoq88eyy3YAYADOhdBZkEAAzoo8d1gy4IKABgQAEAAwooAGBAAQADCigAYEABAAMKKABgQAEAAwooAGBAAQADCigAYEABAAMKKABgQAEAAwooAGBAAQADCigAYEABAAMKKABgQAEAAwooAGBAAQADCigAYEABAAMKKABgQAEAAwooAGBAAQADCigAYEABAAMKKABgQAEAAwoAGFBAAQADCgAYUEABAAP6eNH/D2sRb903BWs8AAAAAElFTkSuQmCC";
// ------------------------------------------------------------------ setup

// Le schermate che si ridisegnano da sole (aggiungi persona, cambio categoria) non rifanno le animazioni.
let paintKey = "";
function still(key) {
  app.classList.toggle("still", key === paintKey);
  paintKey = key;
}

function setup() {
  stopSentenceSpeech();
  magicSeen.clear();
  if (homeTab !== "rooms") stopRoomList();
  dropStrayFocus();   // nome o codice appena scritti: la tastiera si chiude prima che i campi spariscano
  game = null;
  practice = false;
  wins = [];
  localGameSeq++;
  still("setup:" + homeTab);
  Sound.setTheme("menu");
  document.body.classList.remove("in-game");
  dropGameOverlays();
  clearTimeout(botTimer); clearTimeout(judgeTimer); clearTimeout(roundTimer); roundTimer = null;
  if (homeTab === "local") return showLocal();
  if (homeTab === "online") return showOnline();
  if (homeTab === "rooms") return showRooms();
  return showHome();
}

// Nomi lunghi (fino a 16 lettere) nelle schermate a tutta larghezza: il corpo si riduce, così il nome non esce dallo schermo.
/** @param {string} name */
function nameFit(name) {
  return `font-size:${Math.min(1, 10 / Math.max(1, String(name).length)).toFixed(2)}em`;
}

// Home: un titolo forte e tre voci di menu. Nessuna scatola, nessuno scorrimento.
// Marchio testuale: tre righe, "Against" in arancio. Usato in home e nell'animazione d'apertura.
function wordmarkNode(cls) {
  return el("div", { class: cls + " wm", role: "img", "aria-label": "Cards Against Humanity, edizione italiana" },
    el("span", {}, "Cards"), el("span", { class: "acc" }, "Against"), el("span", {}, "Humanity"));
}

let introDone = false;
// Il browser non lascia parlare né suonare prima di un tocco dell'utente: le voci in attesa partono al primo tocco.
const introWaiting = [];
function gestureReady() {
  return !navigator.userActivation || navigator.userActivation.hasBeenActive;
}
function whenAudible(fn) {
  if (gestureReady()) { fn(); return; }
  introWaiting.push(fn);
  const flush = () => {
    if (!gestureReady()) return;
    ["pointerdown", "keydown", "touchend"].forEach((ev) => document.removeEventListener(ev, flush, true));
    while (introWaiting.length) introWaiting.shift()();
  };
  ["pointerdown", "keydown", "touchend"].forEach((ev) => document.addEventListener(ev, flush, true));
}
// Apertura: sul fondo della pagina, chiaro o scuro (nessun nero che cambia, nessuna tenda), con gli stessi colori del marchio in alto.
// "Cards" e "Humanity" entrano dai lati con lo spazio vuoto in mezzo, "Against" lo riempie; poi il marchio sale al suo posto e le carte si distribuiscono.
// Così in entrambi i temi non ci sono contrasti e il cambio con il marchio vero, alla fine, non si vede.
// Tempi dell'apertura (ms dall'avvio). Il marchio parte a INTRO_FLY_AT e sale in INTRO_FLY_MS; le carte della home iniziano a distribuirsi
// solo quando il marchio è salito sopra la prima (INTRO_DEAL_AT): prima, il marchio grande le passerebbe sopra mentre compaiono.
const INTRO_FLY_AT = 2000, INTRO_FLY_MS = 800, INTRO_DEAL_AT = 2340;
// `holdMs`: fino a quando lo schermo non risponde ai tocchi (apertura e distribuzione delle carte finite).
function playIntro(target, holdMs = INTRO_DEAL_AT + 1000) {
  introDone = true;
  if (!motionOn()) return;
  // Finché l'apertura non è finita nessun tocco passa agli elementi sotto (e nemmeno la tastiera): quello che si fa non si sovrappone all'animazione.
  const shield = el("div", { class: "intro-shield", "aria-hidden": "true" });
  document.body.append(shield);
  app.setAttribute("inert", "");
  // Come nella carta nera del gioco: "Cards" e "Humanity" con lo spazio vuoto in mezzo (il rettangolo con la riga arancio sotto);
  // poi "Against" riempie lo spazio, in arancio. Sul fondo del tema, chiaro o scuro, senza nero e senza tenda.
  const box = el("span", { class: "gap-box" });
  const acc = el("span", { class: "acc" }, "Against");
  const cards = el("span", {}, "Cards"), hum = el("span", {}, "Humanity");
  const mark = el("div", { class: "iw" }, cards, el("span", { class: "gap-slot" }, box, acc), hum);
  const ov = el("div", { class: "intro", "aria-hidden": "true" }, mark);
  document.body.append(ov);
  target.style.visibility = "hidden";
  const ease = "cubic-bezier(.2,.8,.2,1)";
  // Uno dopo l'altro: Cards da sinistra, lo spazio che si apre, Humanity da destra; poi Against nello spazio.
  cards.animate([{ opacity: 0, transform: "translateX(-64px)" }, { opacity: 1, transform: "none" }], { duration: 600, delay: 100, easing: ease, fill: "backwards" });
  box.animate([{ transform: "scaleX(0)" }, { transform: "none" }], { duration: 400, delay: 350, easing: ease, fill: "backwards" });
  hum.animate([{ opacity: 0, transform: "translateX(64px)" }, { opacity: 1, transform: "none" }], { duration: 600, delay: 450, easing: ease, fill: "backwards" });
  box.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 250, delay: 1150, fill: "forwards" });
  acc.animate([{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], { duration: 420, delay: 1150, easing: "ease-out", fill: "both" });
  // Il marchio in alto può essere stato ridisegnato nel frattempo: si cerca quello che c'è.
  const logo = () => /** @type {HTMLElement} */ (target.isConnected ? target : (document.querySelector(".hdr-logo") ?? target));
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    logo().style.visibility = ""; target.style.visibility = "";
    ov.remove(); shield.remove(); app.removeAttribute("inert");
  };
  setTimeout(() => {
    const from = mark.getBoundingClientRect();
    const dest = logo();
    const to = dest.getBoundingClientRect();
    if (!to.width) { release(); return; }
    // Il marchio vero ha un'altra forma (girato, è su una riga sola): un volo finirebbe con un salto, quindi uno sfuma nell'altro.
    const shape = from.height / from.width;
    if (Math.abs(to.height / to.width - shape) > 0.35 * shape) {
      mark.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, easing: "ease-out", fill: "forwards" }).onfinish = () => ov.remove();
      dest.style.visibility = ""; target.style.visibility = "";
      dest.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, easing: "ease-out" });
      return;
    }
    const k = to.width / from.width;
    const fly = mark.animate([{ transform: "none" }, { transform: `translate(${to.left - from.left}px, ${to.top - from.top}px) scale(${k})` }],
      { duration: INTRO_FLY_MS, easing: ease, fill: "forwards" });
    // All'arrivo il marchio vero prende il posto di quello in volo: stessa misura, stessi colori.
    fly.onfinish = () => { dest.style.visibility = ""; target.style.visibility = ""; ov.remove(); };
  }, INTRO_FLY_AT);
  setTimeout(release, holdMs);   // anche se l'animazione non finisce (pagina in secondo piano), lo schermo non resta bloccato
}

// Movimento delle carte della home. Stesso gesto per entrare e uscire: le carte "si distribuiscono" dal basso.
const motionOn = () => !document.body.classList.contains("no-motion");
let leavingHome = false;
// Tocco su una carta: quella scelta si ingrandisce, le altre scivolano giù e svaniscono, poi cambia schermata.
function leaveHome(tapped, next) {
  if (leavingHome) return;
  if (!motionOn() || !tapped.animate) { next(); return; }
  leavingHome = true;
  tapped.animate([{ transform: "none" }, { transform: "scale(1.05) rotate(-1.2deg)" }],
    { duration: 240, easing: "cubic-bezier(.2,.8,.2,1)", fill: "forwards" });
  document.querySelectorAll(".hcard").forEach((c) => {
    if (c === tapped) return;
    c.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateY(60px) scale(.94)" }],
      { duration: 260, easing: "cubic-bezier(.4,0,.6,1)", fill: "forwards" });
  });
  document.querySelector(".home-top")?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: "forwards" });
  setTimeout(() => { leavingHome = false; next(); }, 260);
}
// Carte distribuite una dopo l'altra. Alla prima apertura aspettano che il logo sia arrivato in alto.
// Restituisce quanto dura in tutto (ms dall'inizio), 0 senza animazioni.
function dealHome(cards, delay0) {
  if (!motionOn()) return 0;
  cards.forEach((c, i) => c.animate([{ opacity: 0, transform: "translateY(54px) scale(.94)" }, { opacity: 1, transform: "none" }],
    { duration: 520, delay: delay0 + i * 110, easing: "cubic-bezier(.2,.8,.2,1)", fill: "backwards" }));
  return delay0 + Math.max(0, cards.length - 1) * 110 + 520;
}

// Profilo: avatar scelto tra le carte del Memory e statistiche di questo telefono.
const PROFILE_KEY = "cah-profile";
const EMPTY_PROFILE = { name: "", avatar: 0, games: 0, wins: 0, rounds: 0, jolly: 0, ...PROFILE_COUNTERS };
function loadProfile() {
  let p;
  try { p = { ...EMPTY_PROFILE, ...JSON.parse(localStorage.getItem(PROFILE_KEY) || "{}") }; } catch { p = { ...EMPTY_PROFILE }; }
  // Quattro personaggi sono stati tolti (erano tagliati male): chi li aveva scelti riparte dal primo. Poi il numero resta valido.
  // Gli avatar disegnati in vettoriale (della 0.2.48) sono stati tolti: chi ne aveva scelto uno riparte dal primo.
  if (!p.av3) { if (p.avatar > 3) p.avatar = 0; p.av2 = 1; p.av3 = 1; saveProfile(p); }
  p.avatar = Math.min(Math.max(0, p.avatar | 0), Math.max(0, AVATARS.length - 1));
  p.name = clipName(p.name); // un nome salvato da una versione che ne ammetteva di più si accorcia
  // Obiettivi sbloccati (id → quando) e scheda scelta: oggetti nuovi a ogni lettura, e una scelta non più valida torna a quella di partenza.
  p.goals = p.goals && typeof p.goals === "object" && !Array.isArray(p.goals) ? { ...p.goals } : {};
  // Quante volte è stato completato ogni obiettivo (id → numero). Senza (profilo di una versione vecchia) resta assente: il primo controllo lo riempie senza festeggiare.
  if (p.gt && typeof p.gt === "object" && !Array.isArray(p.gt)) {
    /** @type {Record<string, number>} */
    const gt = {};
    for (const g of GOALS) { const n = Math.max(0, Math.floor(Number(p.gt[g.id]) || 0)); if (n > 0) gt[g.id] = n; }
    p.gt = gt;
  } else delete p.gt;
  p.look = cleanLook(p.look, p);
  return p;
}
function saveProfile(p) {
  try { localStorage.setItem(PROFILE_KEY, JSON.stringify(p)); } catch { /* memoria del browser non disponibile */ }
  try { syncUserSoon(); } catch { /* la rete non è ancora pronta: si aggiorna alla prima connessione */ }
}
// Le statistiche del profilo: viaggiano con l'ingresso in stanza, così gli altri le vedono sulla scheda del giocatore.
// Partite, vittorie e round sono i totali (locali + online); le voci in più (vedi tools/goals.js) ci sono solo se hanno un valore.
function profileStats() {
  const p = loadProfile();
  /** @type {Record<string, any>} */
  const out = { games: p.games + p.og, wins: p.wins + p.ow, rounds: p.rounds + p.or, jolly: p.jolly };
  for (const k of ["og", "ow", "fw", "bs"]) if (p[k]) out[k] = p[k];
  const ng = goalsDone(p);
  if (ng) out.ng = ng;
  const look = lookRecord(p);
  if (look) out.look = { ti: "", fr: "", bg: "", ...look };
  return out;
}
// Se il profilo non ha ancora un nome, quello scelto per giocare (in locale o in stanza) diventa anche il suo: si sceglie una volta sola.
function rememberName(name) {
  const p = loadProfile();
  if (name && !p.name) { saveProfile({ ...p, name: clipName(name) }); refreshStatCard(); }
}
function bumpStat(key) { const p = loadProfile(); p[key] = (p[key] || 0) + 1; saveProfile(p); checkGoals(); }

// Una partita finita: i contatori (locali o online) e la serie di vittorie; poi si guardano gli obiettivi.
let countedOnlineGame = "";                 // l'ultima partita online già contata (stanza + seme della vittoria): un rientro non la conta due volte
let jollyMine = /** @type {boolean|null} */ (null);   // online: il jolly è mio? (null = non lo so ancora, così un rientro non lo conta di nuovo)
function countGame(/** @type {boolean} */ isOnline, /** @type {boolean} */ won) {
  const p = loadProfile();
  const [g, w] = isOnline ? ["og", "ow"] : ["games", "wins"];
  saveProfile(afterGame({ ...p, [g]: p[g] + 1, [w]: p[w] + (won ? 1 : 0) }, won));
  checkGoals();
}
// Un round finito: round vinti, round a punti doppi, punti rubati, bonus Lampo e round giudicati da Re. In locale contano le persone (il telefono passa di mano),
// online solo io.
function countRound(/** @type {any} */ s, /** @type {any} */ last) {
  if (practice) return;
  const me = online ? online.you : null;
  const q = { ...loadProfile() };
  const mine = online ? last.id === me : !last.isBot;
  if (mine) {
    q[online ? "or" : "rounds"] += 1;
    if (s.twist === "double") q.dw += 1;
    if (s.twist === "steal" && s.steal && s.steal.toId === last.id) q.sw += 1;
    if (s.fast && s.fastResult?.won && s.fastResult.id === (online ? me : last.id)) q.fw += 1;
  }
  if (online ? s.judgeId === me : !game.player(s.judgeId)?.isBot) q.jd += 1;
  saveProfile(q);
  deckRound();
  checkGoals();
}

// ===== Obiettivi =====
// Dopo ogni cambiamento dei numeri si guarda se ne è stato raggiunto uno nuovo: il premio si registra nel profilo e compare un avviso.
// All'avvio si guarda anche per chi aveva già giocato: gli obiettivi sono retroattivi.
const goalExtra = () => { const c = loadCustom(); return { dc: c.decks.filter((x) => x.id !== "senza").length, dp: deckPlayedCount(), cc: c.white.length + c.black.length }; };
function checkGoals(quiet = false) {
  const p = loadProfile();
  const up = goalUpdate(p, goalExtra());
  if (!up.changed) return;
  const now = Date.now();
  saveProfile({ ...p, goals: { ...p.goals, ...Object.fromEntries(up.fresh.map((g) => [g.id, now])) }, gt: up.gt });
  if (quiet) return;
  if (up.fresh.length) announceGoals(up.fresh);
  if (up.again.length) announceAgain(up.again, up.fresh.length ? 3600 : 1500);
}
function announceGoals(/** @type {typeof GOALS} */ list) {
  const title = list.length === 1 ? "Obiettivo sbloccato" : `${list.length} obiettivi sbloccati`;
  const text = list.length === 1 ? `${list[0].name} · ${rewardText(list[0].reward)}` : "I premi sono nel tuo profilo";
  // Dopo gli avvisi della partita (fine round, Lampo), che prendono lo stesso posto.
  setTimeout(() => { Sound.play("pair"); toast(text, "goal", title); }, 1500);
}
// Un obiettivo già sbloccato e rifatto: il contatore sale (×2, ×3...), il premio era già tuo.
function announceAgain(/** @type {{goal: any, times: number}[]} */ list, /** @type {number} */ delay) {
  const title = list.length === 1 ? "Obiettivo rifatto" : `${list.length} obiettivi rifatti`;
  const text = list.length === 1 ? `${list[0].goal.name} · ×${list[0].times}` : list.slice(0, 3).map((x) => `${x.goal.name} ×${x.times}`).join(" · ") + (list.length > 3 ? "…" : "");
  setTimeout(() => { Sound.play("pair"); toast(text, "goal", title); }, delay);
}
// Colore medio dell'immagine: la carta profilo prende quella tinta, così l'immagine si fonde con lo sfondo.
function tintFrom(img, card) {
  try {
    // Colore più frequente dell'illustrazione: è lo sfondo, il personaggio e la cornice contano poco.
    const N = 64;
    const c = document.createElement("canvas");
    c.width = N; c.height = N;
    const x = c.getContext("2d");
    x.drawImage(img, 0, 0, N, N);
    const d = x.getImageData(0, 0, N, N).data;
    const bins = new Map();
    for (let i = 0; i < d.length; i += 4) {
      const k = (d[i] >> 3) * 1024 + (d[i + 1] >> 3) * 32 + (d[i + 2] >> 3);
      bins.set(k, (bins.get(k) || 0) + 1);
    }
    let best = 0, key = 0;
    for (const [k, v] of bins) if (v > best) { best = v; key = k; }
    const r = Math.floor(key / 1024) * 8 + 4, g = Math.floor((key % 1024) / 32) * 8 + 4, b = (key % 32) * 8 + 4;
    card.style.setProperty("--tint", `rgb(${r}, ${g}, ${b})`);
  } catch { /* immagine non leggibile: resta il colore di base */ }
}
// Tinta della scheda per avatar: si calcola una volta sola, così cambiando avatar la scheda non lampeggia.
const tintCache = new Map();
function applyTint(card, avatar) {
  const av = AVATARS[avatar];
  if (!av) return;
  const hit = tintCache.get(avatar);
  if (hit) { card.style.setProperty("--tint", hit); return; }
  // Il colore della carta viene dallo sfondo dell'illustrazione originale (quella con la cornice, senza ritagli).
  const src = new Image();
  src.onload = () => {
    tintFrom(src, card);
    const v = card.style.getPropertyValue("--tint");
    if (v) tintCache.set(avatar, v);
  };
  src.src = av.bg;
}
// Un nome sta sempre su una riga sola: se a questa larghezza non entra, il carattere si rimpicciolisce (non sotto `min` px) invece di uscire dalla scheda;
// sotto il minimo (nomi di sole W su un telefono stretto) l'ultimo caso è il troncamento con i puntini (classe .fit-clip). La misura si rifà da sola
// quando cambia la larghezza della scheda (rotazione, tastiera, foglio che si apre) o quando arrivano i caratteri del gioco.
const nameFitRO = typeof ResizeObserver === "function"
  ? new ResizeObserver((list) => requestAnimationFrame(() => list.forEach((e) => fitName(/** @type {HTMLElement} */ (e.target)))))
  : null;
function fitName(/** @type {HTMLElement|null} */ node, min = 0) {
  if (!node || !node.isConnected) return;
  if (min) node.dataset.fitMin = String(min);
  const floor = Number(node.dataset.fitMin) || 14;
  node.style.fontSize = "";
  node.classList.remove("fit-clip");
  const room = node.clientWidth, need = node.scrollWidth;
  if (!room || need <= room + 0.5) return;
  const base = parseFloat(getComputedStyle(node).fontSize) || 24;
  const px = Math.max(floor, Math.floor((base * room / need) * 10) / 10);
  node.style.fontSize = `${px}px`;
  if (node.scrollWidth > node.clientWidth + 0.5) node.classList.add("fit-clip");
}
function fitNameLive(/** @type {HTMLElement} */ node, min = 14) {
  node.dataset.fitMin = String(min);
  nameFitRO?.observe(node);
  fitName(node);
  return node;
}
if (document.fonts) document.fonts.ready.then(() => document.querySelectorAll("[data-fit-min]").forEach((n) => fitName(/** @type {HTMLElement} */ (n))));

// La scheda allenatore: titolo, cornice e sfondo scelti dal proprietario (si sbloccano con gli obiettivi, vedi tools/goals.js) e le voci in più dei suoi numeri.
const LOOK_KEY = { title: "ti", frame: "fr", bg: "bg" };
function applyLook(/** @type {HTMLElement} */ card, /** @type {{ti: string, fr: string, bg: string}} */ look) {
  if (look.fr) card.dataset.fr = look.fr; else delete card.dataset.fr;
  if (look.bg) card.dataset.bg = look.bg; else delete card.dataset.bg;
}
const lookTitle = (/** @type {{ti: string}} */ look) => (look.ti ? el("div", { class: "pcs-title" }, rewardName("title", look.ti)) : null);
/** Le quattro voci principali di una scheda (partite, vittorie, round, Memory), dai numeri di un profilo. */
const mainNums = (/** @type {any} */ st) => [["Partite", st.games], ["Vittorie", st.wins], ["Round", st.rounds], ["Memory", st.jolly]];
const numSpan = (/** @type {string} */ l, /** @type {any} */ v) => el("span", { class: "hc-num" }, el("span", { class: "n" }, String(v)), el("span", { class: "l" }, l));
/** Le voci in più: partite online (vinte/giocate), Lampo, serie migliore, obiettivi. Solo quelle che hanno un valore (le versioni vecchie non le mandano). */
function moreNums(/** @type {any} */ st) {
  if (!st) return null;
  /** @type {[string, string][]} */
  const rows = [];
  if (st.og) rows.push(["Online", `${st.ow ?? 0}/${st.og}`]);
  if (st.fw) rows.push(["Lampo", String(st.fw)]);
  if (st.bs) rows.push(["Serie", String(st.bs)]);
  if (st.ng) rows.push(["Obiettivi", `${st.ng}/${GOALS.length}`]);
  return rows.length ? el("div", { class: "pcs-more", "aria-label": "Altri risultati" }, rows.map(([l, v]) => numSpan(l, v))) : null;
}

function statCard(p) {
  const st = profileStats();
  const nums = mainNums(st);
  const av = AVATARS[p.avatar];
  const img = av ? el("img", { class: "hc-avatar", src: av.cut, alt: "", draggable: "false" }) : null;
  const card = el("button", { type: "button", class: "hcard hc-stats", "aria-label": "Profilo e statistiche", onclick: openProfile },
    img ? el("span", { class: "hc-art" }, img) : null,
    el("span", { class: "hc-badge fr-badge" + (pendingRequests() ? " on" : ""), "aria-label": "Richieste di amicizia" }, String(pendingRequests())),
    fitNameLive(el("span", { class: "hc-title display" }, p.name || "Il tuo nome")),
    el("span", { class: "hc-nums" }, nums.map(([l, v]) => numSpan(l, v))));
  applyTint(card, p.avatar);
  applyLook(card, cleanLook(st.look));
  card.dataset.avatar = String(p.avatar);
  return card;
}
// La scheda in home segue il profilo mentre lo si cambia (nome, avatar, statistiche, cornice e sfondo), senza ricostruirla.
function refreshStatCard() {
  const card = /** @type {HTMLElement|null} */ (document.querySelector(".hc-stats"));
  if (!card) return;
  const p = loadProfile();
  const title = card.querySelector(".hc-title");
  const text = p.name || "Il tuo nome";
  if (title && title.textContent !== text) { title.textContent = text; fitName(/** @type {HTMLElement} */ (title)); }
  if (card.dataset.avatar !== String(p.avatar)) {
    const av = AVATARS[p.avatar];
    const img = /** @type {HTMLImageElement|null} */ (card.querySelector(".hc-avatar"));
    if (av && img) img.src = av.cut;
    card.dataset.avatar = String(p.avatar);
    applyTint(card, p.avatar);
  }
  const st = profileStats();
  const vals = mainNums(st).map(([, v]) => v);
  card.querySelectorAll(".hc-num .n").forEach((n, i) => { const v = String(vals[i] ?? 0); if (n.textContent !== v) n.textContent = v; });
  applyLook(card, cleanLook(st.look));
}
/** La scheda del profilo: il personaggio al centro, il nome (con il titolo scelto), chi è, i numeri e le voci in più. `compact`: più bassa, per l'anteprima nella finestra di modifica. */
function profileCard(/** @type {boolean} */ compact = false, /** @type {{ti: string, fr: string, bg: string}|null} */ lookOverride = null) {
  const q = loadProfile();
  const stats = profileStats();
  const look = lookOverride ?? cleanLook(stats.look);
  const art = AVATARS[q.avatar];
  const persona = personaFor(q.avatar);
  const card = el("div", { class: "pcs pcs-me" + (compact ? " compact" : ""), role: "group", "aria-label": "La tua scheda" },
    art ? el("span", { class: "pcs-face" }, el("img", { src: art.cut, alt: "", draggable: "false" })) : null,
    fitNameLive(el("div", { class: "pcs-name display" }, q.name || "Il tuo nome"), 17),
    lookTitle(look),
    compact ? null : el("p", { class: "pcs-persona" }, persona.nome, el("span", { class: "pcs-humor" }, `Umorismo ${HUMORS[persona.humor].nome.toLowerCase()}`)),
    el("div", { class: "pcs-nums" }, mainNums(stats).map(([l, v]) => numSpan(l, v))),
    compact ? null : moreNums(stats));
  applyTint(card, q.avatar);
  applyLook(card, look);
  return card;
}
function openProfile() {
  let bg;
  const close = () => { closeSheet(bg); refreshStatCard(); };
  const p = loadProfile();
  // Nome: si aggiorna mentre si scrive; sulla scheda in home compare alla chiusura del foglio.
  const name = el("input", { type: "text", maxlength: String(PLAYER_NAME_MAX), value: p.name || "", placeholder: "Il tuo nome", "aria-label": "Il tuo nome",
    oninput: (e) => {
      saveProfile({ ...loadProfile(), name: clipName(e.target.value) });
      refreshStatCard();
      const pn = cardBox.querySelector(".pcs-name");   // la scheda segue il nome mentre si scrive
      if (pn) { pn.textContent = clipName(e.target.value) || "Il tuo nome"; fitName(/** @type {HTMLElement} */ (pn)); }
    } });
  // La scheda; il personaggio si cambia dal foglio a tondi, come per i bot, e titolo, cornice e sfondo dalla finestra «Personalizza».
  const cardBox = el("div", { class: "me-box" });
  const paintCard = () => cardBox.replaceChildren(profileCard());
  paintCard();
  const change = () => avatarSheet({ title: "Il tuo personaggio", hint: "Tocca un personaggio: è il volto della tua scheda.", current: loadProfile().avatar,
    onPick: (a) => { saveProfile({ ...loadProfile(), avatar: a }); Sound.play("tap"); paintCard(); refreshStatCard(); } });
  const reset = () => askConfirm("Azzerare le statistiche di questo telefono? Gli obiettivi sbloccati e i premi restano tuoi.", () => {
    saveProfile({ ...loadProfile(), games: 0, wins: 0, rounds: 0, jolly: 0, ...PROFILE_COUNTERS });
    saveDeckStats({});
    close();
  }, "Azzera");
  const mostPlayed = Object.entries(loadDeckStats()).filter(([id, e]) => e.g > 0 && decksList().some((d) => d.id === id)).sort((a, b) => b[1].g - a[1].g)[0];
  const goalsBtn = el("button", { type: "button", class: "goals-btn", onclick: () => { close(); openGoals(); } },
    el("span", { class: "goal-ic ic-s done", "aria-hidden": "true" }, goalIcon("trophy")),
    el("span", { class: "fb-text" }, el("b", {}, "Obiettivi"), el("small", {}, `${goalsDone(p)} di ${GOALS.length} sbloccati`)),
    el("span", { class: "fr-chev", "aria-hidden": "true" }, "›"));
  bg = openSheet({
    title: "Il tuo profilo",
    body: [
      el("span", { class: "label" }, "Nome"), name,
      el("span", { class: "label" }, "Amici"),
      friendsEntry(close),
      el("span", { class: "label" }, "Il tuo ID per gli amici"), idBox(),
      el("p", { class: "hidden-msg" }, "Dallo a chi vuoi come amico: lo cerca con questo ID. Resta sempre lo stesso su questo telefono."),
      el("span", { class: "label" }, "La tua scheda"), cardBox,
      el("div", { class: "me-btns" },
        el("button", { type: "button", class: "ghost", onclick: change }, "Cambia personaggio"),
        el("button", { type: "button", class: "ghost", onclick: () => openLookEditor(() => { paintCard(); refreshStatCard(); }, close) }, "Personalizza la scheda")),
      goalsBtn,
      el("p", { class: "hidden-msg" }, "Contano le partite locali e online giocate su questo telefono."
        + (mostPlayed ? ` Mazzo più giocato: ${decksList().find((d) => d.id === mostPlayed[0])?.name} (${mostPlayed[1].g}).` : "")),
      el("div", { class: "actions" }, el("button", { type: "button", class: "ghost", onclick: reset }, "Azzera statistiche")),
    ],
    actions: [primaryBtn("Chiudi", close)],
  });
}

/**
 * La finestra di modifica della scheda: l'anteprima viva in alto e, sotto, solo ciò che si è sbloccato (cornici, sfondi, titoli), ciascuno disegnato come sarà.
 * Quello che manca si sblocca con gli obiettivi: una riga in fondo porta alla loro lista. `changed`: si chiama a ogni scelta (il profilo e la home si ridisegnano);
 * `leaveProfile`: chiude il profilo sotto, quando si passa agli obiettivi (da lì si torna a un profilo nuovo).
 * @param {() => void} changed @param {() => void} leaveProfile
 */
function openLookEditor(changed, leaveProfile) {
  /** @type {HTMLElement} */ let bg;
  const close = () => { closeSheet(bg); changed(); };
  const preview = el("div", { class: "look-pre" });
  const groups = el("div", { class: "look-groups" });
  const paint = () => {
    const q = loadProfile();
    const look = cleanLook(q.look, q);
    const open = unlockedRewards(q);
    preview.replaceChildren(profileCard(true, look));
    const pick = (/** @type {"title"|"frame"|"bg"} */ kind, /** @type {string} */ id) => {
      const z = loadProfile();
      saveProfile({ ...z, look: { ...z.look, [LOOK_KEY[kind]]: id } });
      Sound.play("tap");
      paint();
      changed();
    };
    const section = (/** @type {"title"|"frame"|"bg"} */ kind, /** @type {string} */ label, /** @type {string} */ cls, /** @type {(r: {id: string, name: string}) => HTMLElement} */ swatch) => {
      const mine = LOOK_KINDS[kind].filter((r) => open[kind].has(r.id));
      return el("section", { class: "look-sec" },
        el("span", { class: "label" }, label),
        el("div", { class: "look-grid " + cls, role: "group", "aria-label": label }, mine.map((r) => {
          const on = look[LOOK_KEY[kind]] === r.id;
          return el("button", { type: "button", class: "look-tile" + (on ? " on" : ""), "aria-pressed": String(on), "aria-label": r.name, "data-kind": kind, "data-id": r.id, onclick: () => pick(kind, r.id) },
            swatch(r), el("small", {}, r.name));
        })));
    };
    // Un riquadro come la scheda vera, con quella cornice o quello sfondo (le stesse regole di stile): quello che vedi è quello che avrai.
    const mini = (/** @type {Record<string, string>} */ data) => { const n = el("span", { class: "pcs pcs-sw", "aria-hidden": "true" }); for (const [k, v] of Object.entries(data)) if (v) n.dataset[k] = v; applyTint(n, q.avatar); return n; };
    groups.replaceChildren(
      section("bg", "Sfondo", "sw", (r) => mini({ bg: r.id, fr: look.fr })),
      section("frame", "Cornici ed effetti", "sw", (r) => mini({ fr: r.id, bg: look.bg })),
      section("title", "Titolo", "ti", (r) => el("span", { class: "ti-sw" }, r.id ? el("span", { class: "pcs-title" }, r.name) : el("span", { class: "ti-none" }, r.name))));
  };
  paint();
  bg = openSheet({
    title: "Personalizza la scheda",
    body: [
      preview, groups,
      el("p", { class: "hidden-msg" }, "Qui ci sono solo i premi che hai già sbloccato. Gli altri si sbloccano con gli obiettivi."),
      el("button", { type: "button", class: "ghost", onclick: () => { close(); leaveProfile(); openGoals(); } }, "Vedi gli obiettivi"),
    ],
    actions: [primaryBtn("Fatto", close)],
  });
}

// I disegni degli obiettivi (stessa mano delle icone di categoria: linea, 24x24). La chiave è `icon` di ciascun obiettivo in tools/goals.js.
const GOAL_ICONS = {
  flag: '<path d="M5.5 21.5v-18"/><path d="M5.5 4h12.2l-2.7 4.2 2.7 4.2H5.5"/>',
  play: '<circle cx="12" cy="12" r="9"/><path d="m10 8.4 5.6 3.6-5.6 3.6z"/>',
  shield: '<path d="M12 2.8 19.5 6v5.6c0 4.7-3.1 7.9-7.5 9.6-4.4-1.7-7.5-4.9-7.5-9.6V6z"/><path d="m8.8 12 2.3 2.3 4.2-4.6"/>',
  medal: '<circle cx="12" cy="14.6" r="5.6"/><path d="m8.7 10 -2.6-6.5h4.5l1.5 3.6M15.3 10l2.6-6.5h-4.5l-1.5 3.6"/><path d="m12 12.2.9 1.8 2 .3-1.4 1.4.3 2-1.8-.9-1.8.9.3-2-1.4-1.4 2-.3z"/>',
  trophy: '<path d="M8 3.5h8v5.6a4 4 0 0 1-8 0z"/><path d="M8 5.5H4.8a3 3 0 0 0 3.4 4.2M16 5.5h3.2a3 3 0 0 1-3.4 4.2"/><path d="M12 13.2v4M8.2 20.5h7.6M9.6 17.2h4.8"/>',
  podium: '<path d="M3 21h18"/><rect x="9" y="9" width="6" height="12" rx="1"/><rect x="3" y="14" width="6" height="7" rx="1"/><rect x="15" y="16.5" width="6" height="4.5" rx="1"/><path d="m12 3.4.8 1.7 1.8.2-1.3 1.2.4 1.8-1.7-.9-1.7.9.4-1.8-1.3-1.2 1.8-.2z"/>',
  crown: '<path d="M3.2 8.2 7.6 12 12 5l4.4 7 4.4-3.8-1.8 11H5z"/><path d="M5.6 20.4h12.8"/>',
  check: '<circle cx="12" cy="12" r="9"/><path d="m7.8 12.3 2.9 2.9 5.5-6"/>',
  star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
  gavel: '<path d="m9 6.2 3.1-3.1 6.2 6.2-3.1 3.1z"/><path d="m11.6 10.8-7 7"/><path d="M13.5 20.5h7"/>',
  grid: '<rect x="3.8" y="3.8" width="7" height="7" rx="1.6"/><rect x="13.2" y="3.8" width="7" height="7" rx="1.6" fill="currentColor" fill-opacity=".22"/><rect x="3.8" y="13.2" width="7" height="7" rx="1.6" fill="currentColor" fill-opacity=".22"/><rect x="13.2" y="13.2" width="7" height="7" rx="1.6"/>',
  pen: '<path d="m4.2 20 1-4.4L16.4 4.4a2 2 0 0 1 2.8 0l.4.4a2 2 0 0 1 0 2.8L8.4 18.8z"/><path d="m14.4 6.4 3.2 3.2"/>',
  bolt: '<path d="M13.2 2.5 5 13.3h6.2l-.8 8.2L19 10.4h-6.1z"/>',
  layers: '<path d="m12 3.4 9 4.8-9 4.8-9-4.8z"/><path d="m3 12.4 9 4.8 9-4.8"/><path d="m3 16.6 9 4.8 9-4.8" opacity=".55"/>',
  hat: '<path d="M7.2 14.2V6.4a1.6 1.6 0 0 1 1.6-1.6h6.4a1.6 1.6 0 0 1 1.6 1.6v7.8"/><path d="M7.2 11.2h9.6"/><path d="M3 18c0-2.2 3.2-3.8 9-3.8s9 1.6 9 3.8-3.2 2.8-9 2.8S3 20.2 3 18z"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3c3.2 3 3.2 15 0 18M12 3c-3.2 3-3.2 15 0 18"/>',
  people: '<circle cx="9" cy="8.2" r="3.2"/><path d="M3 20c0-3.4 2.7-6 6-6s6 2.6 6 6"/><circle cx="17.2" cy="9" r="2.4"/><path d="M16.6 14.2c2.6.2 4.4 2.3 4.4 5.6"/>',
  flame: '<path d="M12 2.8c.9 3.6 5.4 5.4 5.4 10.4a5.4 5.4 0 0 1-10.8 0c0-2.2 1-3.5 2.1-4.6 0 1.7.8 2.5 1.7 2.7C10 8.4 10.8 5.4 12 2.8z"/>',
  books: '<rect x="3.6" y="4" width="4.6" height="16.4" rx="1.1"/><rect x="9.8" y="4" width="4.6" height="16.4" rx="1.1"/><path d="m16.2 6.2 4-1 3.2 12.6-4 1z" transform="translate(-1.4 0)"/>',
  plus: '<rect x="5" y="3" width="14" height="18" rx="2.6"/><path d="M12 8.2v7.6M8.2 12h7.6"/>',
  hourglass: '<path d="M6 3h12M6 21h12"/><path d="M7 3v3.5c0 2.2 2.2 3.4 5 5.5-2.8 2.1-5 3.3-5 5.5V21M17 3v3.5c0 2.2-2.2 3.4-5 5.5 2.8 2.1 5 3.3 5 5.5V21"/>',
  gem: '<path d="M6.5 4h11l4 5.2L12 20.5 2.5 9.2z"/><path d="M2.5 9.2h19M9 4l-1.5 5.2L12 20.5M15 4l1.5 5.2L12 20.5"/>',
  roller: '<path d="M4 5.5h13a2 2 0 0 1 2 2v2.5a2 2 0 0 1-2 2H4z"/><path d="M19 8.7h2v5H12V12"/><path d="M12 13.7v6.8"/>',
  scales: '<path d="M12 3.5v17M7.5 20.5h9"/><path d="M5 7h14"/><path d="m5 7-3 6.2a3.2 3.2 0 0 0 6 0zM19 7l-3 6.2a3.2 3.2 0 0 0 6 0z"/>',
  siren: '<path d="M6 17v-5a6 6 0 0 1 12 0v5"/><path d="M4 20.5h16V17H4z"/><path d="M12 3v1.6M3.8 6.6l1.2 1.1M20.2 6.6 19 7.7"/>',
  fork: '<path d="M7 3v6a2.5 2.5 0 0 0 5 0V3M9.5 3v18"/><path d="M17.5 3c-2.2 2-3.2 4.6-3.2 7.8h3.2V21"/>',
  mask: '<path d="M3 8.5c0-1.4 2-2 4-2h10c2 0 4 .6 4 2v3c0 3-2.5 4.5-5 4.5-1.8 0-2.5-1.2-3.5-1.2S10.3 16 8.5 16C5.5 16 3 14.5 3 11.5z"/><circle cx="8.5" cy="11" r="1.3"/><circle cx="15.5" cy="11" r="1.3"/>',
  house: '<path d="M3.5 11 12 4l8.5 7"/><path d="M6 9.5V20h12V9.5"/><path d="M10 20v-5h4v5"/>',
  fish: '<path d="M3 12c3-5 8-6 13-3l5-3v12l-5-3c-5 3-10 2-13-3z"/><circle cx="8" cy="11" r=".6"/>',
  skull: '<path d="M5 11a7 7 0 0 1 14 0c0 2.5-1 4-2.5 5V19h-9v-3C6 15 5 13.5 5 11z"/><circle cx="9.5" cy="11" r="1.5"/><circle cx="14.5" cy="11" r="1.5"/><path d="M10.5 19v-2.5M13.5 19v-2.5"/>',
  devil: '<path d="M6.2 9C3.6 8.4 3 5 3.6 3c2 .5 4 1.8 5 3.5"/><path d="M17.8 9c2.6-.6 3.2-4 2.6-6-2 .5-4 1.8-5 3.5"/><circle cx="12" cy="13.5" r="6.5"/><path d="M9 12.3h.01M15 12.3h.01" stroke-width="2.6"/><path d="M9.5 16.2c1.5 1.2 3.5 1.2 5 0"/>',
  note: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h3"/>',
  thumbdown: '<path d="M7 14V4H4v10z"/><path d="M7 14l4 7a2.5 2.5 0 0 0 2.2-3.2L12.5 15H19a2 2 0 0 0 2-2.3l-1.3-7A2 2 0 0 0 17.7 4H7"/>',
  bandage: '<rect x="2.5" y="8.5" width="19" height="7" rx="3.5" transform="rotate(-40 12 12)"/><path d="M10 10h.01M14 14h.01M12 12h.01" stroke-width="2.4"/>',
  factory: '<path d="M3 21V10l6 3.5V10l6 3.5V7h4v14z"/><path d="M3 21h18"/><path d="M8 17h.01M12 17h.01M16 17h.01" stroke-width="2.4"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  ban: '<circle cx="12" cy="12" r="9"/><path d="m5.6 5.6 12.8 12.8"/>',
  door: '<path d="M14 4.5H7A1.5 1.5 0 0 0 5.5 6v12A1.5 1.5 0 0 0 7 19.5h7"/><path d="M11 12h9M17 8.5l3.5 3.5-3.5 3.5"/>',
  share: '<path d="M12 15V4M8 7.5l4-4 4 4"/><path d="M5 12v7a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19v-7"/>',
};
/** Il disegno di un obiettivo come nodo SVG. @param {string} name */
function goalIcon(name) {
  const n = svgNode(`<svg ${CAT_ICON_ATTRS}>${GOAL_ICONS[name] ?? GOAL_ICONS.star}</svg>`);
  n.setAttribute("class", "goal-svg");
  return n;
}
/** L'anteprima di un premio: un quadratino con il colore della cornice, lo sfondo o il titolo. @param {{kind: string, id: string}} r */
// Titolo: la scritta «Aa». Cornice e sfondo: una scheda in miniatura con gli stessi stili di quella vera (data-fr / data-bg).
const prizeSwatch = (r) => r.kind === "title"
  ? el("span", { class: "prize-sw", "data-kind": "title", "aria-hidden": "true" }, "Aa")
  : el("span", { class: "pcs pcs-sw pcs-sm", [r.kind === "frame" ? "data-fr" : "data-bg"]: r.id, "aria-hidden": "true" });

// Gli obiettivi: un disegno, l'avanzamento e il premio di ciascuno. I premi sono solo estetici (titolo, cornice o sfondo della propria scheda).
function openGoals() {
  let bg;
  const back = () => { closeSheet(bg); openProfile(); };
  const p = loadProfile();
  const extra = goalExtra();
  const states = goalStates(p, extra);
  const done = states.filter((x) => x.unlocked).length;
  const total = states.reduce((n, x) => n + x.times, 0);
  const bar = (/** @type {number} */ value, /** @type {number} */ need, /** @type {string} */ label) =>
    el("div", { class: "goal-bar", role: "progressbar", "aria-label": label, "aria-valuemin": "0", "aria-valuemax": String(need), "aria-valuenow": String(value) },
      el("i", { style: `width:${Math.round((100 * value) / need)}%` }));
  const summary = el("div", { class: "goals-sum" },
    el("span", { class: "goal-ic ic-l done", "aria-hidden": "true" }, goalIcon("trophy")),
    el("div", { class: "goals-sum-t" },
      el("b", {}, `${done} di ${GOALS.length}`),
      el("small", {}, done === GOALS.length ? "Hai sbloccato tutto!" : "obiettivi sbloccati"),
      total > done ? el("small", { class: "goals-total" }, `${total} completamenti in tutto`) : null,
      bar(done, GOALS.length, "Obiettivi sbloccati")));
  const rows = states.map((x) => {
    const again = !x.goal.once;   // si può rifare: il contatore (×2, ×3...) sale a ogni volta
    return el("div", { class: "goal" + (x.unlocked ? " done" : "") + (again ? " again" : ""), "data-goal": x.goal.id },
      el("span", { class: "goal-ic", "aria-hidden": "true" }, goalIcon(x.goal.icon), x.unlocked ? el("i", { class: "goal-tick" }, "✓") : null),
      el("div", { class: "goal-body" },
        el("div", { class: "goal-top" }, el("b", {}, x.goal.name),
          el("span", { class: "goal-state" }, x.unlocked ? (again ? `×${x.times}` : "Sbloccato") : `${x.value} / ${x.need}`)),
        el("p", { class: "goal-text" }, x.goal.text),
        x.unlocked && !again ? null : bar(x.value, x.need, x.goal.name),
        x.unlocked && again ? el("p", { class: "goal-next" }, x.goal.streak ? `Serie in corso: ${x.value} / ${x.need}` : `Prossima volta: ${x.value} / ${x.need}`) : null,
        el("p", { class: "goal-prize" }, prizeSwatch(x.goal.reward), el("span", {}, "Premio: ", el("b", {}, rewardText(x.goal.reward)), x.unlocked && again ? " (già tuo)" : ""))));
  });
  bg = openSheet({
    title: "Obiettivi",
    body: [summary,
      el("p", { class: "hidden-msg" }, "Contano anche le partite già giocate. Quasi tutti si possono rifare: ogni volta il numero accanto (×2, ×3…) sale; il premio si prende solo la prima volta. L'ultimo obiettivo si sblocca completando almeno una volta tutti gli altri. I premi cambiano solo l'aspetto della tua scheda: si scelgono dal profilo."),
      el("div", { class: "goals" }, rows)],
    actions: [primaryBtn("Torna al profilo", back)],
  });
}

// Scheda di un giocatore: si apre toccando il suo volto in alto. Mostra l'avatar, i punti di questa partita e il ruolo; poi,
// per una persona (online), le statistiche del suo profilo (le manda il suo telefono entrando in stanza: chi ha una versione
// vecchia non ne ha); per un bot, il personaggio che è, con il suo tipo di umorismo e ciò che gli piace.
function openPlayerCard(p, s) {
  const mine = !!online && p.id === online.you;
  const stats = mine ? profileStats() : p.stats;
  const idx = playerAvatar(p);
  const av = avatarAt(idx);
  const persona = p.isBot ? personaFor(idx) : null;
  const humor = persona ? HUMORS[p.humor] ?? HUMORS[persona.humor] : null;
  const tags = [p.id === s.judgeId ? "Re di questo turno" : "", s.jollyHolder === p.id ? "Ha il jolly" : "", mine ? "Sei tu" : "",
    p.isBot ? "Bot" : "", humor ? `Umorismo ${humor.nome.toLowerCase()}` : ""].filter(Boolean);
  const winScore = game?.opts?.winScore;
  const nums = !p.isBot && stats ? mainNums(stats) : null;
  const look = cleanLook(!p.isBot ? stats?.look : null);
  // In basso: per un bot la descrizione del personaggio, per una persona le statistiche. L'avatar non le copre mai.
  const below = persona
    ? el("div", { class: "pcs-bio" },
      el("p", { class: "pcs-persona" }, persona.nome),
      el("p", {}, persona.testo),
      humor ? el("p", { class: "pcs-taste" }, el("strong", {}, "Gli piace: "), humor.gusti, ". ", el("strong", {}, "Storce il naso davanti a: "), humor.storce, ".") : null)
    : nums
      ? [el("div", { class: "pcs-nums" }, nums.map(([l, v]) => numSpan(l, v))), moreNums(stats)]
      : el("p", { class: "pcs-none" }, "Statistiche non disponibili.");
  // Una persona che ha mandato il suo ID (entrando in stanza): dalla sua scheda la si aggiunge agli amici o se ne apre la scheda completa.
  const uid = !p.isBot && !mine && p.uid ? String(p.uid) : "";
  let bg;
  const close = () => { userCardUIs.delete(paint); closeSheet(bg); };
  const box = el("div", { class: "fr-card" });
  const paint = () => {
    if (bg && !bg.isConnected) { userCardUIs.delete(paint); return; }
    const rel = uid ? relationOf(getFriends(), uid) : "none";
    const relTag = { friend: "Tuo amico", incoming: "Richiesta ricevuta", outgoing: "Richiesta inviata", none: "" }[rel];
    const allTags = relTag ? [...tags, relTag] : tags;
    const card = el("div", { class: "pcs", role: "group", "aria-label": `Scheda di ${p.name}` },
      el("div", { class: "pcs-top" },
        av ? el("span", { class: "pcs-art" }, el("img", { src: av.cut, alt: "", draggable: "false" })) : null,
        allTags.length ? el("div", { class: "pcs-tags" }, allTags.map((t) => el("span", { class: "pcs-tag" }, t))) : null,
        fitNameLive(el("div", { class: "pcs-name display" }, p.name), 17),
        lookTitle(look),
        el("div", { class: "pcs-pts" }, `${p.score} ${p.score === 1 ? "punto" : "punti"}${winScore ? ` su ${winScore}` : ""} in questa partita`)),
      below);
    applyTint(card, ((idx % AVATARS.length) + AVATARS.length) % AVATARS.length);
    applyLook(card, look);
    box.replaceChildren(...[card,
      nums ? el("p", { class: "hidden-msg" }, "Statistiche delle partite giocate sul suo telefono.") : null,
      uid ? el("div", { class: "fr-actions" }, ...relationButtons(uid, { name: p.name, avatar: idx }, { done: paint }),
        el("button", { type: "button", class: "ghost", onclick: () => openUserCard(uid, { name: p.name, avatar: idx, stats }) }, "Scheda completa")) : null].filter(Boolean));
  };
  userCardUIs.add(paint);
  paint();
  // L'ospite può espellere un giocatore (o togliere un bot) anche a partita in corso.
  const canKick = !!online && !!hostRoom && !mine && !!game && game.phase !== "over";
  bg = openSheet({
    title: p.isBot ? "Scheda del bot" : "Scheda del giocatore",
    body: [box],
    actions: [canKick ? el("button", { type: "button", class: "ghost danger", onclick: () => { close(); askKickInGame(p, s); } }, p.isBot ? "Togli il bot" : "Espelli") : null, primaryBtn("Chiudi", close)].filter(Boolean),
  });
}

// --- Amici ---------------------------------------------------------------------------------------------------------------------
// L'ID pubblico e il profilo stanno in rooms/_users/<ID>; le richieste viaggiano come lettere in rooms/_box/<ID> (vedi tools/friends.js).
// La lista amici sta su questo telefono. Tutto ciò che serve la rete funziona solo con l'app aperta: niente notifiche.
const USERS_PATH = "rooms/_users";
const BOX_PATH = "rooms/_box";
const USER_KEY = "cah-user";
const FRIENDS_KEY = "cah-friends";
/** @type {{id: string, secret: string, reg?: boolean}|null} */
let userIdent = null;
/** @type {any} */ let friendsState = null;
/** @type {Record<string, any>} */ const friendsLive = {};   // i profili pubblici letti dal database, per ID
/** @type {Map<string, any>} */ const liveRefs = new Map();
/** @type {(() => void)|null} */ let friendsUI = null;      // ridisegna il foglio Amici, se è aperto
/** @type {Set<() => void>} */ const userCardUIs = new Set();   // ridisegnano le schede di profilo aperte (possono essere impilate)
let userSyncTimer = 0;
/** @type {any} */ let boxRef = null;
let boxId = "";

/** L'ID e il segreto di questo telefono (si creano alla prima volta e restano). */
function myUser() {
  if (userIdent) return userIdent;
  try {
    const v = JSON.parse(localStorage.getItem(USER_KEY) || "null");
    if (v && cleanUserId(v.id) && typeof v.secret === "string" && v.secret) userIdent = { id: cleanUserId(v.id), secret: v.secret, reg: !!v.reg };
  } catch { /* illeggibile: se ne fa uno nuovo */ }
  if (!userIdent) { userIdent = { id: newUserId(), secret: newUserSecret() }; saveUser(); }
  return userIdent;
}
function saveUser() { try { localStorage.setItem(USER_KEY, JSON.stringify(userIdent)); } catch { /* resta in memoria */ } }
function getFriends() {
  if (!friendsState) { try { friendsState = loadFriendsState(localStorage.getItem(FRIENDS_KEY)); } catch { friendsState = emptyFriends(); } }
  return friendsState;
}
function setFriends(/** @type {any} */ st) {
  friendsState = st;
  try { localStorage.setItem(FRIENDS_KEY, JSON.stringify(st)); } catch { /* resta in memoria */ }
  refreshFriendsBadge();
  friendsUI?.();
  for (const repaint of [...userCardUIs]) repaint();
}
const pendingRequests = () => Object.keys(getFriends().incoming).length;

/** Il mio profilo pubblico si aggiorna poco dopo ogni cambio (nome, avatar, statistiche). */
function syncUserSoon() {
  clearTimeout(userSyncTimer);
  userSyncTimer = window.setTimeout(syncUser, 1200);
}
/** Registra l'ID (la prima volta), scrive il profilo, segna che sono in linea e si mette in ascolto della posta. */
async function syncUser() {
  if (!fbDb || !netConnected) return;
  const me = myUser();
  const key = userKey(me.secret);
  try {
    let ref = fbDb.ref(`${USERS_PATH}/${me.id}`);
    if (!me.reg) {
      // Un ID già preso da un altro telefono (rarissimo): se ne sceglie un altro, finché nessuno ha mai visto il nostro.
      for (let i = 0; i < 6; i++) {
        const v = (await ref.once("value")).val();
        if (!v || v.k === key) break;
        me.id = newUserId(); saveUser();
        ref = fbDb.ref(`${USERS_PATH}/${me.id}`);
      }
    }
    // `update` lascia le voci che non si scrivono: quelle in più (online, Lampo, serie, obiettivi, scheda) che non ci sono più si tolgono con null.
    const pr = loadProfile();
    const rec = /** @type {Record<string, any>} */ (publicProfileRecord({ ...pr, ng: goalsDone(pr), look: lookRecord(pr) }));
    for (const k of ["og", "ow", "fw", "bs", "ng", "lk"]) if (!(k in rec)) rec[k] = null;
    await ref.update(fbPlain({ ...rec, k: key, on: true, t: awayStamp() }));
    ref.onDisconnect().update({ on: false, t: awayStamp() });
    if (!me.reg) { me.reg = true; saveUser(); }
    watchBox(me.id);
    refreshFriendsBadge();
  } catch { /* senza rete o senza permessi: ci si riprova alla prossima connessione */ }
}
function watchBox(/** @type {string} */ id) {
  if (!fbDb || (boxRef && boxId === id)) return;
  try { boxRef?.off(); } catch { /* già staccato */ }
  boxId = id;
  boxRef = fbDb.ref(`${BOX_PATH}/${id}`);
  boxRef.on("child_added", (/** @type {any} */ snap) => {
    const raw = snap.val();
    snap.ref.remove();
    const m = cleanMail(raw, serverNow());
    if (m) handleMail(m);
  });
}
/** Una lettera nella posta: cambia la lista, risponde se serve e avvisa. */
function handleMail(/** @type {any} */ m) {
  const before = getFriends();
  const r = applyMail(before, myUser().id, m, serverNow());
  if (r.state !== before) setFriends(r.state);
  for (const s of r.send) sendMail(s.to, s.type);
  const nm = m.name || before.friends[m.from]?.name || "Un giocatore";
  if (m.type === "req" && r.state.incoming[m.from] && !before.incoming[m.from]) toast(`${nm} ti chiede l'amicizia`, "friend");
  else if ((m.type === "acc" || m.type === "req") && r.state.friends[m.from] && !before.friends[m.from]) toast(`${nm} e tu siete amici`, "friend");
  else if (m.type === "rm" && before.friends[m.from] && !r.state.friends[m.from]) toast(`${nm} ti ha tolto dagli amici`, "friend");
  if (r.invite) showInvite(r.invite);
}
/** Spedisce una lettera nella posta di `to`. false se la rete non c'è proprio. */
function sendMail(/** @type {string} */ to, /** @type {string} */ type, extra = {}) {
  if (!fbDb) return false;
  const p = loadProfile();
  try {
    fbDb.ref(`${BOX_PATH}/${to}`).push(fbPlain({ type, from: myUser().id, n: clipName(p.name), a: p.avatar, t: awayStamp(), ...extra }));
    return true;
  } catch { return false; }
}
/** Cerca un ID: il profilo pubblico o null se non esiste. Lancia se la rete non risponde. */
async function lookupUser(/** @type {string} */ id) {
  initNet();
  if (!fbDb) throw new Error("offline");
  const snap = await Promise.race([
    fbDb.ref(`${USERS_PATH}/${id}`).once("value"),
    new Promise((_, no) => setTimeout(() => no(new Error("timeout")), 8000)),
  ]);
  const v = snap.val();
  return v && typeof v.k === "string" ? cleanPublicProfile(v) : null;   // senza `k` non è un profilo registrato da un telefono
}
/** Un'azione sulla lista (chiedi, accetta, rifiuta, ritira, togli). true se è andata. */
function friendDo(/** @type {"request"|"accept"|"decline"|"cancel"|"remove"} */ action, /** @type {string} */ id, who = { name: "", avatar: 0 }) {
  const me = myUser().id, st = getFriends();
  const r = action === "request" ? friendActions.request(st, me, id, who) : friendActions[action](st, me, id);
  if (r.error) { toast(r.error, "warn"); return false; }
  if (r.send.length && !fbDb) { toast("Serve la connessione.", "warn"); return false; }
  setFriends(r.state);
  for (const s of r.send) sendMail(s.to, s.type);
  return true;
}

// I profili degli amici in diretta (in linea, statistiche): si ascoltano solo mentre il foglio Amici è aperto.
function watchLive() {
  if (!fbDb) return;
  for (const id of Object.keys(getFriends().friends)) {
    if (liveRefs.has(id)) continue;
    const ref = fbDb.ref(`${USERS_PATH}/${id}`);
    liveRefs.set(id, ref);
    ref.on("value", (/** @type {any} */ snap) => {
      const prof = snap.val() && typeof snap.val().k === "string" ? cleanPublicProfile(snap.val()) : null;
      friendsLive[id] = prof;
      const st = getFriends(), cur = st.friends[id];
      // Se ha cambiato nome o avatar, la lista sul telefono lo segue.
      if (prof && cur && (cur.name !== prof.name || cur.avatar !== prof.avatar) && prof.name) {
        setFriends({ ...st, friends: { ...st.friends, [id]: { ...cur, name: prof.name, avatar: prof.avatar } } });
      } else friendsUI?.();
    });
  }
}
function unwatchLive() {
  for (const ref of liveRefs.values()) { try { ref.off(); } catch { /* già staccato */ } }
  liveRefs.clear();
}

function refreshFriendsBadge() {
  const n = pendingRequests();
  document.querySelectorAll(".fr-badge").forEach((b) => { b.textContent = String(n); b.classList.toggle("on", n > 0); });
}

// --- Amici: interfaccia -------------------------------------------------------------------------------------------------------
/** Il volto di un amico in un cerchio, con il pallino "in linea" se lo si sa (true/false); null = nessun pallino. */
const friendFace = (/** @type {number} */ avatar, /** @type {boolean|null} */ on = null) =>
  el("span", { class: "fr-face" }, el("span", { class: "bp-face sm" }, faceNode(avatar, "bp-img")),
    on === null ? null : el("span", { class: "fr-dot" + (on ? " on" : ""), title: on ? "In linea" : "Non in linea" }));
const statsLine = (/** @type {any} */ p) => `${p.games} ${p.games === 1 ? "partita" : "partite"} · ${p.wins} ${p.wins === 1 ? "vittoria" : "vittorie"}`;
/** Sotto il nome di un amico: se è in linea o quando si è visto. Prima che arrivi il profilo non si inventa niente. */
function friendStatus(/** @type {string} */ id) {
  const live = friendsLive[id];
  if (live) return lastSeenText(live.on, live.seen, serverNow());
  return live === null ? "Profilo non trovato" : netConnected ? "Controllo…" : "Stato non disponibile";
}

/** Il proprio ID in grande, con Copia e Condividi (il menu di Android, o quello del browser; altrimenti si copia il testo). */
function idBox() {
  const me = myUser();
  return el("div", { class: "uid-box" },
    el("span", { class: "uid", "aria-label": `Il tuo ID è ${formatUserId(me.id).replace("·", " ")}` }, formatUserId(me.id)),
    el("div", { class: "uid-btns" },
      el("button", { type: "button", class: "ghost sm", onclick: () => { copyText(me.id, "ID copiato"); } }, "Copia"),
      el("button", { type: "button", class: "ghost sm", onclick: shareMyId }, "Condividi")));
}
function shareMyId() {
  const text = `Aggiungimi su Cards Against Humanity, edizione italiana: il mio ID è ${formatUserId(myUser().id)}.`;
  const bridge = window.AndroidBridge;
  if (bridge && typeof bridge.shareText === "function") { bridge.shareText(text); return; }
  if (typeof navigator.share === "function") { navigator.share({ text }).catch(() => { /* annullato */ }); return; }
  copyText(text, "Testo copiato: incollalo dove vuoi");
}

/** Si può invitare: si ospita una stanza in sala d'attesa. */
const canInviteNow = () => !!hostRoom && !!online && !online.state?.game;
/** Chi ho già invitato nella stanza di adesso (si azzera cambiando stanza). */
let invitedFor = "";
const invitedIds = new Set();
function invitedNow() {
  const k = hostCode || "";
  if (invitedFor !== k) { invitedFor = k; invitedIds.clear(); }
  return invitedIds;
}

/** Togliere un amico chiede conferma. */
function askRemoveFriend(/** @type {string} */ id, /** @type {string} */ name, /** @type {() => void} */ after) {
  let bg;
  const c = () => closeSheet(bg);
  bg = openSheet({ title: `Togliere ${name || "questo amico"}?`, body: [el("p", { class: "hidden-msg" }, "Sparisce dai tuoi amici e anche tu dai suoi.")],
    actions: [cancelBtn(c), el("button", { type: "button", class: "primary", onclick: () => { c(); if (friendDo("remove", id)) after(); } }, "Togli")] });
}

/**
 * I pulsanti giusti per il rapporto con `id`: aggiungi, accetta/rifiuta, annulla la richiesta; con `full` (la scheda completa) anche
 * invita in stanza e togli dagli amici. `done` ridisegna chi li mostra; `close` chiude la scheda (dopo aver tolto un amico).
 */
function relationButtons(/** @type {string} */ id, /** @type {{name: string, avatar: number}} */ who, { full = false, done = () => {}, close = () => {} } = {}) {
  if (!id || id === myUser().id) return [];
  const rel = relationOf(getFriends(), id);
  const name = who.name || "Il giocatore";
  const b = (/** @type {string} */ label, /** @type {string} */ cls, /** @type {() => void} */ fn) => el("button", { type: "button", class: cls, onclick: fn }, label);
  if (rel === "none") return [b("Aggiungi agli amici", "primary", () => { if (friendDo("request", id, who)) { toast("Richiesta inviata: aspetta che la accetti.", "ok"); done(); } })];
  if (rel === "incoming") return [
    el("p", { class: "hidden-msg" }, `${name} ti ha chiesto l'amicizia.`),
    el("div", { class: "fr-pair" },
      b("Accetta", "primary", () => { if (friendDo("accept", id)) { toast(`${name} e tu siete amici`, "friend"); done(); } }),
      b("Rifiuta", "ghost", () => { if (friendDo("decline", id)) done(); }))];
  if (rel === "outgoing") return [
    el("p", { class: "hidden-msg" }, "Richiesta inviata: la vede quando apre l'app."),
    b("Annulla la richiesta", "ghost", () => { if (friendDo("cancel", id)) done(); })];
  if (!full) return [];
  const invited = invitedNow().has(id);
  return [
    canInviteNow()
      ? (invited ? el("button", { type: "button", class: "ghost", disabled: true }, "Invito mandato") : b("Invita nella mia stanza", "primary", () => { if (inviteFriend(id)) done(); }))
      : el("p", { class: "hidden-msg" }, online ? (hostRoom ? "L'invito si può mandare finché la partita non è iniziata." : "Può invitare solo l'ospite della stanza.") : "Crea una stanza dalla schermata Online e potrai invitarlo da qui."),
    b("Togli dagli amici", "ghost danger", () => askRemoveFriend(id, who.name, close))];
}

/**
 * La scheda completa di un profilo, da dovunque lo si tocchi: amici, richieste, risultato di una ricerca, giocatore in stanza.
 * `seed` è ciò che già si sa (nome, avatar, statistiche) finché non arriva il profilo dal database.
 */
function openUserCard(/** @type {string} */ id, /** @type {{name?: string, avatar?: number, stats?: any}} */ seed = {}) {
  initNet();
  let bg;
  let loading = !!fbDb, ref = null;
  const detach = () => { userCardUIs.delete(paint); try { ref?.off(); } catch { /* già staccato */ } ref = null; };
  const close = () => { detach(); closeSheet(bg); };
  const box = el("div", { class: "fr-card" });
  const acts = el("div", { class: "fr-actions" });
  const paint = () => {
    if (bg && !bg.isConnected) { detach(); return; }
    const st = getFriends(), rel = relationOf(st, id);
    const stored = st.friends[id] ?? st.incoming[id] ?? st.outgoing[id] ?? null;
    const raw = friendsLive[id], live = raw ?? null;
    const name = live?.name || stored?.name || seed.name || "Senza nome";
    const idx = live ? live.avatar : (stored?.avatar ?? seed.avatar ?? 0);
    const av = avatarAt(idx);
    const persona = personaFor(idx), humor = HUMORS[persona.humor];
    const stats = live ?? seed.stats ?? null;
    const status = live ? lastSeenText(live.on, live.seen, serverNow()) : loading ? "Controllo…" : raw === null ? "Profilo non trovato" : "Non in linea";
    const relTag = { friend: "Tuo amico", incoming: "Richiesta ricevuta", outgoing: "Richiesta inviata", none: "" }[rel];
    const rate = stats ? winRate(stats) : null;
    const since = rel === "friend" ? friendSinceText(stored?.t, serverNow()) : "";
    const meta = [rate === null ? "" : `Vince il ${rate}% delle partite`, since].filter(Boolean).join(" · ");
    const look = cleanLook(stats?.look);
    const card = el("div", { class: "pcs", role: "group", "aria-label": `Scheda di ${name}` },
      el("div", { class: "pcs-top" },
        av ? el("span", { class: "pcs-art" }, el("img", { src: av.cut, alt: "", draggable: "false" })) : null,
        el("div", { class: "pcs-tags" },
          el("span", { class: "pcs-tag" + (live?.on ? " on" : "") }, status),
          relTag ? el("span", { class: "pcs-tag" }, relTag) : null),
        fitNameLive(el("div", { class: "pcs-name display" }, name), 17),
        lookTitle(look)),
      el("div", { class: "pcs-bio" },
        el("p", { class: "pcs-persona" }, persona.nome, el("span", { class: "pcs-humor" }, `Umorismo ${humor.nome.toLowerCase()}`)),
        el("p", {}, persona.testo)),
      stats
        ? el("div", { class: "pcs-nums" }, mainNums(stats).map(([l, v]) => numSpan(l, v)))
        : el("p", { class: "pcs-none" }, loading ? "Carico le statistiche…" : "Statistiche non disponibili (serve la connessione)."),
      moreNums(stats),
      meta ? el("p", { class: "pcs-meta" }, meta) : null);
    applyTint(card, ((idx % AVATARS.length) + AVATARS.length) % AVATARS.length);
    applyLook(card, look);
    box.replaceChildren(card,
      el("div", { class: "fr-id" }, el("span", {}, "ID ", el("b", {}, formatUserId(id))),
        el("button", { type: "button", class: "ghost sm", onclick: () => { copyText(id, "ID copiato"); } }, "Copia")));
    acts.replaceChildren(...relationButtons(id, { name: stored?.name || name, avatar: idx }, { full: true, done: paint, close }));
    const title = bg?.querySelector(".sheet > .label");
    const want = rel === "friend" ? "Scheda dell'amico" : "Scheda del giocatore";
    if (title && title.textContent !== want) title.textContent = want;
  };
  userCardUIs.add(paint);
  paint();
  bg = openSheet({ title: "Scheda del giocatore", body: [box, acts], actions: [primaryBtn("Chiudi", close)] });
  paint();
  // Il profilo si segue in diretta finché la scheda è aperta (in linea, statistiche), anche se non è un amico.
  if (fbDb) {
    try {
      ref = fbDb.ref(`${USERS_PATH}/${id}`);
      ref.on("value", (/** @type {any} */ snap) => {
        const v = snap.val();
        friendsLive[id] = v && typeof v.k === "string" ? cleanPublicProfile(v) : null;
        loading = false;
        paint();
      }, () => { loading = false; paint(); });
      setTimeout(() => { if (loading) { loading = false; paint(); } }, 8000);
    } catch { loading = false; paint(); }
  }
}

/** Foglio "Amici": il mio ID, cerca per ID, richieste ricevute e inviate, lista. Ogni riga apre la scheda completa. */
function openFriends() {
  initNet();
  let bg;
  const close = () => { friendsUI = null; unwatchLive(); closeSheet(bg); refreshFriendsBadge(); };
  const result = el("div", { class: "fr-result", "aria-live": "polite" });
  const idIn = el("input", { type: "text", maxlength: "8", placeholder: "ID dell'amico, es. ABC·22K", "aria-label": "ID dell'amico", autocomplete: "off", autocapitalize: "characters", spellcheck: "false",
    style: "text-transform:uppercase", onkeydown: (e) => { if (e.key === "Enter") search(); } });
  const note = (/** @type {string} */ t, err = false) => result.replaceChildren(el("p", { class: "hidden-msg" + (err ? " err" : "") }, t));
  /** Una riga: la parte a sinistra (volto, nome, stato) apre la scheda; a destra i pulsanti dell'azione. */
  const row = (/** @type {string} */ id, /** @type {any} */ e, /** @type {boolean|null} */ on, /** @type {string} */ sub, /** @type {Node[]} */ right, /** @type {Node[]} */ below = []) =>
    el("div", { class: "fr-row" + (below.length ? " has-below" : "") },
      el("div", { class: "fr-line" },
        el("button", { type: "button", class: "fr-main", "aria-label": `Scheda di ${e.name || "senza nome"}`, onclick: () => openUserCard(id, { name: e.name, avatar: e.avatar, stats: e.stats }) },
          friendFace(e.avatar, on),
          el("span", { class: "bot-n" }, el("b", {}, e.name || "Senza nome"), el("small", {}, sub))),
        ...right),
      ...below);
  const search = async () => {
    const id = cleanUserId(idIn.value);
    if (!id) { note("Un ID ha 6 caratteri, lettere e cifre (niente I, L, O, 0, 1).", true); return; }
    if (id === myUser().id) { note("Questo è il tuo ID: dallo a un amico.", true); return; }
    note("Cerco…");
    let prof;
    try { prof = await lookupUser(id); } catch (err) {
      note(/permission/i.test(String(err?.code ?? err?.message ?? "")) ? "Il servizio degli amici non è attivo: le regole del database non lo permettono (vedi il README)." : "Non riesco a collegarmi: serve la connessione.", true);
      return;
    }
    if (!prof) { note("Nessun giocatore con questo ID.", true); return; }
    friendsLive[id] = prof;
    const paintFound = () => {
      const e = { name: prof.name, avatar: prof.avatar, stats: prof };
      const rel = relationOf(getFriends(), id);
      const right = rel === "friend" ? [el("span", { class: "fr-state" }, "Già amici")]
        : rel === "outgoing" ? [el("span", { class: "fr-state" }, "Richiesta inviata")]
          : rel === "incoming" ? [el("button", { type: "button", class: "primary sm", onclick: () => { if (friendDo("accept", id)) { note(`${prof.name || "Il giocatore"} è tuo amico.`); } } }, "Accetta")]
            : [el("button", { type: "button", class: "primary sm", onclick: () => { if (friendDo("request", id, { name: prof.name, avatar: prof.avatar })) { note("Richiesta inviata: aspetta che la accetti."); } } }, "Aggiungi")];
      const r = row(id, e, !!prof.on, `${statsLine(prof)} · tocca per la scheda`, right);
      r.classList.add("fr-found");
      result.replaceChildren(r);
    };
    paintFound();
  };
  const list = el("div", { class: "fr-list" });
  const paint = () => {
    if (bg && !bg.isConnected) { friendsUI = null; unwatchLive(); return; }   // il foglio si è chiuso (Indietro, tocco fuori): si smette di ascoltare
    const st = getFriends(), kids = [];
    const inc = Object.entries(st.incoming), out = Object.entries(st.outgoing);
    const fr = sortedFriends(st, friendsLive);
    const on = fr.filter((f) => f.live?.on).length;
    if (inc.length) {
      kids.push(el("span", { class: "label" }, `Richieste ricevute (${inc.length})`));
      for (const [id, e] of inc) kids.push(row(id, e, null, `ID ${formatUserId(id)}`, [], [
        el("div", { class: "fr-pair" },
          el("button", { type: "button", class: "primary sm", onclick: () => { if (friendDo("accept", id)) toast(`${e.name || "Il giocatore"} e tu siete amici`, "friend"); } }, "Accetta"),
          el("button", { type: "button", class: "ghost sm", onclick: () => friendDo("decline", id) }, "Rifiuta"))]));
    }
    if (out.length) {
      kids.push(el("span", { class: "label" }, `Richieste inviate (${out.length})`));
      for (const [id, e] of out) kids.push(row(id, e, null, "In attesa di risposta", [el("button", { type: "button", class: "ghost sm", onclick: () => friendDo("cancel", id) }, "Annulla")]));
    }
    kids.push(el("span", { class: "label" }, `Amici (${fr.length})${on ? ` · ${on} in linea` : ""}`));
    if (!fr.length) {
      kids.push(el("div", { class: "fr-empty" },
        el("b", {}, "Ancora nessun amico"),
        el("p", { class: "hidden-msg" }, "Cerca un amico con il suo ID qui sopra, oppure mandagli il tuo (lo trovi qui sotto): appena accetta, comparirà qui e potrai invitarlo nelle tue stanze.")));
    }
    const can = canInviteNow(), sent = invitedNow();
    for (const f of fr) {
      const live = f.live;
      const e = { name: live?.name || f.name, avatar: live ? live.avatar : f.avatar, stats: live };
      const right = can
        ? [el("button", { type: "button", class: "sm" + (sent.has(f.id) ? " ghost" : " primary"), disabled: sent.has(f.id), onclick: () => { if (inviteFriend(f.id)) paint(); } }, sent.has(f.id) ? "Invitato" : "Invita")]
        : [el("span", { class: "fr-chev", "aria-hidden": "true" }, "›")];
      kids.push(row(f.id, e, live ? !!live.on : null, friendStatus(f.id), right));
    }
    list.replaceChildren(...kids);
    watchLive();
  };
  friendsUI = paint;
  paint();
  bg = openSheet({
    title: "Amici",
    body: [
      el("span", { class: "label" }, "Aggiungi un amico"),
      el("div", { class: "fr-search" }, idIn, el("button", { type: "button", onclick: search }, "Cerca")),
      result, list,
      el("span", { class: "label" }, "Il tuo ID"), idBox(),
      el("p", { class: "hidden-msg" }, "Dallo a chi vuoi come amico. Le richieste e gli inviti arrivano quando l'altro ha l'app aperta."),
    ],
    actions: [primaryBtn("Chiudi", close)],
  });
}

/** Invita un amico nella stanza che ospito (se è in sala d'attesa). L'invito dura pochi minuti e arriva se ha l'app aperta. */
function inviteFriend(/** @type {string} */ id) {
  const info = hostRoom && hostCode ? hostRoom.info(hostCode) : null;
  if (!info || info.started) { toast("Puoi invitare finché la partita non è iniziata.", "warn"); return false; }
  if (!sendMail(id, "inv", { code: hostCode, title: info.title, locked: info.locked ? 1 : 0 })) { toast("Serve la connessione.", "warn"); return false; }
  invitedNow().add(id);
  const f = getFriends().friends[id];
  toast(`Invito mandato${f?.name ? ` a ${f.name}` : ""}: lo vede se ha l'app aperta.`, "ok");
  for (const repaint of [...userCardUIs]) repaint();
  return true;
}
/** Scelta di chi invitare, dalla sala d'attesa: prima chi è in linea. */
function openInvitePicker() {
  let bg;
  const close = () => { friendsUI = null; unwatchLive(); closeSheet(bg); };
  const list = el("div", { class: "fr-list" });
  const paint = () => {
    if (bg && !bg.isConnected) { friendsUI = null; unwatchLive(); return; }
    const fr = sortedFriends(getFriends(), friendsLive);
    if (!fr.length) {
      list.replaceChildren(el("div", { class: "fr-empty" },
        el("b", {}, "Non hai ancora amici"),
        el("p", { class: "hidden-msg" }, "Aggiungili con il loro ID: poi potrai invitarli da qui con un tocco."),
        el("button", { type: "button", onclick: () => { close(); openFriends(); } }, "Aggiungi amici")));
      return;
    }
    const sent = invitedNow();
    const { online: on, offline: off } = splitOnline(fr);
    const rowFor = (/** @type {any} */ f) => el("div", { class: "fr-row" }, el("div", { class: "fr-line" },
      el("button", { type: "button", class: "fr-main", "aria-label": `Scheda di ${f.live?.name || f.name || "senza nome"}`,
        onclick: () => openUserCard(f.id, { name: f.live?.name || f.name, avatar: f.live ? f.live.avatar : f.avatar, stats: f.live }) },
        friendFace(f.live ? f.live.avatar : f.avatar, f.live ? !!f.live.on : null),
        el("span", { class: "bot-n" }, el("b", {}, f.live?.name || f.name || "Senza nome"), el("small", {}, friendStatus(f.id)))),
      el("button", { type: "button", class: "sm" + (sent.has(f.id) ? " ghost" : " primary"), disabled: sent.has(f.id), onclick: () => { if (inviteFriend(f.id)) paint(); } }, sent.has(f.id) ? "Invitato" : "Invita")));
    const todo = on.filter((f) => !sent.has(f.id));
    list.replaceChildren(...[
      todo.length > 1 ? el("button", { type: "button", class: "primary", onclick: () => { for (const f of todo) inviteFriend(f.id); paint(); } }, `Invita tutti quelli in linea (${todo.length})`) : null,
      on.length ? el("span", { class: "label" }, `In linea (${on.length})`) : null, ...on.map(rowFor),
      off.length ? el("span", { class: "label" }, `Non in linea (${off.length})`) : null, ...off.map(rowFor)].filter(Boolean));
    watchLive();
  };
  friendsUI = paint;
  paint();
  bg = openSheet({ title: "Invita un amico", body: [el("p", { class: "hidden-msg" }, "L'invito dura pochi minuti e arriva a chi ha l'app aperta."), list], actions: [primaryBtn("Chiudi", close)] });
}

/** Mi hanno invitato in una stanza (solo da un amico, fresco): si può entrare o lasciar perdere. */
function showInvite(/** @type {any} */ inv) {
  if (online || inGame()) { toast(`${inv.name} ti invita nella stanza ${inv.code}`, "friend"); return; }
  Sound.play("tap");
  let bg;
  const close = () => closeSheet(bg);
  const f = getFriends().friends[inv.from];
  bg = openSheet({ title: `${inv.name} ti invita`,
    body: [el("div", { class: "fr-row fr-found" }, el("div", { class: "fr-line" },
      el("span", { class: "fr-main" }, friendFace(f?.avatar ?? inv.avatar ?? 0),
        el("span", { class: "bot-n" }, el("b", {}, `«${inv.title || "Stanza"}»`), el("small", {}, `Codice ${inv.code}${inv.locked ? " · privata: serve la password" : ""}`)))))],
    actions: [el("button", { type: "button", class: "ghost", onclick: close }, "Non ora"), primaryBtn("Entra", () => {
      close();
      const name = currentOnlineName();
      if (inv.locked) askRoomPassword(inv.code, name, "", "online");
      else if (name) startJoin(inv.code, name, "", "online");
      else askNameThenJoin(inv.code);
    })] });
}

function showHome() {
  const first = !introDone;
  // Tre carte del gioco: la nera per la modalità principale, le altre due affiancate sotto.
  const card = (kind, title, sub, go) => el("button", { type: "button", class: `hcard ${kind}`,
    onclick: (e) => leaveHome(e.currentTarget, go) },
    el("span", { class: "hc-ico", "aria-hidden": "true" }, svgNode(HOME_ICONS[kind])),
    el("span", { class: "hc-title display" }, title),
    el("span", { class: "hc-sub" }, sub),
    el("span", { class: "hc-arr", "aria-hidden": "true" }, "→"));
  const top = wordmarkNode("hdr-logo");
  // La prima volta il marchio in alto arriva volando dall'apertura: finché non arriva resta nascosto (niente doppio marchio).
  if (first && motionOn()) top.style.visibility = "hidden";
  app.replaceChildren(el("section", { class: "home" },
    el("div", { class: "home-top" }, top,
      el("button", { type: "button", class: "home-settings", "aria-label": "Impostazioni", title: "Impostazioni", onclick: openSettings }, settingsIcon())),
    el("nav", { class: "hand", "aria-label": "Menu" },
      card("hc-black", "Locale", el("span", {}, "Con amici e bot, ", el("span", { class: "blank" }), " un telefono solo."), () => { homeTab = "local"; setup(); }),
      statCard(loadProfile()),
      card("hc-white", "Online", pendingRejoin() ? "Hai una partita in corso: rientra." : "Stanza con codice, fino a 10.", () => { homeTab = "online"; setup(); }),
      card("hc-accent", "Le carte", "Carte, categorie e pacchetti.", () => cardsScreen()))));
  const dealMs = dealHome([...app.querySelectorAll(".hcard")], first ? INTRO_DEAL_AT : 0);
  if (first && motionOn()) app.querySelector(".home-settings")?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 450, delay: INTRO_DEAL_AT, easing: "ease-out", fill: "backwards" });
  if (first) {
    requestAnimationFrame(() => playIntro(top, dealMs + 60));
    setTimeout(maybeAutoTutorial, Math.max(3400, dealMs + 250));   // la prima volta il tutorial parte da solo, a logo e carte finiti
  }
}

// Disegni delle carte della home (tratto, colore del testo della carta): telefono che passa di mano, mondo, carte in pila.
const HOME_ICON_ATTRS = 'viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"';
const HOME_ICONS = {
  "hc-black": `<svg ${HOME_ICON_ATTRS}><rect x="15" y="6" width="18" height="32" rx="4"/><path d="M21 11h6"/><circle cx="24" cy="33" r="1.4" fill="currentColor" stroke="none"/><path d="M8 18c-2.4 3.4-2.4 7.6 0 11M40 18c2.4 3.4 2.4 7.6 0 11M4 15c-3.6 5-3.6 12 0 17M44 15c3.6 5 3.6 12 0 17"/></svg>`,
  "hc-white": `<svg ${HOME_ICON_ATTRS}><circle cx="24" cy="24" r="16"/><ellipse cx="24" cy="24" rx="7" ry="16"/><path d="M8 24h32M10 15h28M10 33h28"/></svg>`,
  // Due carte piene, come nel gioco: dietro la nera, davanti la bianca. Colori fissi (le carte sono sempre bianche o nere).
  "hc-accent": `<svg ${HOME_ICON_ATTRS}><g transform="rotate(-13 16 28)"><rect x="4" y="9" width="24" height="33" rx="4.5" fill="#111" stroke="#fbf8f0" stroke-width="1.8"/><path d="M10 33h12" stroke="#fbf8f0" stroke-width="2.4"/></g><g transform="rotate(9 31 25)"><rect x="18" y="7" width="24" height="33" rx="4.5" fill="#fff" stroke="#111" stroke-width="2.4"/><path d="M23.5 16h13M23.5 22h13M23.5 28h7" stroke="#111" stroke-width="2.4"/></g></svg>`,
};

// Cambia mano: quante volte a testa (una per turno) si possono scartare tutte le carte e pescarne di nuove.
const RESHUFFLE_CHOICES = [["Mai", 0], ["3 a testa", 3], ["A ogni turno", 99]];
const reshuffleName = (v) => (v === 0 ? "mai" : v >= 99 ? "a ogni turno" : `${v} a testa`);
const reshuffleHint = (v) => (v === 0 ? "Le carte in mano restano quelle che escono."
  : v >= 99 ? "Una volta per turno puoi scartare tutta la mano e pescarne di nuove."
  : `In ogni partita puoi cambiare tutta la mano ${v} volte, al massimo una per turno.`);
const reshuffleSeg = (current, set) => el("div", { class: "seg" }, RESHUFFLE_CHOICES.map(([label, v]) => el("button", {
  type: "button", "aria-pressed": String(current === v), onclick: () => set(v) }, label)));
// Round speciali: ogni tanto un turno cambia regola (vedi TWISTS nel motore). Mai / Ogni tanto / Spesso.
const TWIST_CHOICES = [["Mai", 0], ["Ogni tanto", 1], ["Spesso", 2]];
const twistName = (v) => (v === 0 ? "mai" : v >= 2 ? "spesso" : "ogni tanto");
/** "punto doppio, ruba punto o carta al buio" */
const twistList = (kinds) => {
  const n = normalizeTwistKinds(kinds).map((k) => TWIST_INFO[k].phrase);
  return n.length > 1 ? `${n.slice(0, -1).join(", ")} o ${n[n.length - 1]}` : (n[0] ?? "");
};
const twistHint = (v, kinds) => (v === 0 ? "Tutti i turni seguono le regole di sempre."
  : `${v >= 2 ? "Spesso" : "Ogni tanto"} un turno cambia regola: ${twistList(kinds)}. Un'icona sopra la mano lo dice a tutti: toccandola si legge la regola.`);
const twistSeg = (current, set) => el("div", { class: "seg" }, TWIST_CHOICES.map(([label, v]) => el("button", {
  type: "button", "aria-pressed": String(current === v), onclick: () => set(v) }, label)));
/** Le varianti si accendono e spengono una per una; ne resta sempre almeno una (per non averne c'è "Mai").
 *  @param {string[]|undefined} current @param {(kinds: string[]) => void} set */
/** Il Lampo premia chi risponde per primo: con più persone su un solo telefono non c'è gara, quindi in locale c'è solo con una persona. */
const localTwistsOffered = (/** @type {number} */ humans) => (humans > 1 ? TWISTS.filter((k) => k !== "fast") : [...TWISTS]);
const localTwistKinds = (/** @type {string[]|undefined} */ kinds, /** @type {number} */ humans = cfg.names.length) => {
  const offered = localTwistsOffered(humans), on = normalizeTwistKinds(kinds).filter((k) => offered.includes(k));
  return on.length ? on : offered;
};
const twistKindsRow = (current, set, /** @type {string[]} */ kinds = TWISTS) => {
  const on = new Set(normalizeTwistKinds(current).filter((k) => kinds.includes(k)));
  return el("div", { class: "tw-opts", role: "group", "aria-label": "Quali round speciali possono uscire" }, kinds.map((k) => {
    const t = TWIST_INFO[k], sel = on.has(k);
    return el("button", { type: "button", class: "tw-opt", "aria-pressed": String(sel), onclick: () => {
      const next = new Set(on);
      if (sel) next.delete(k); else next.add(k);
      if (!next.size) { toast("Ne serve almeno uno. Per non averne scegli Mai.", "warn"); return; }
      set(kinds.filter((x) => next.has(x)));
    } },
      el("span", { class: "tw-ic", "aria-hidden": "true" }, t.svg ? svgNode(t.svg) : t.glyph),
      el("span", { class: "tw-t" }, el("b", {}, t.name), el("small", {}, t.short)));
  }));
};

function subHead(title, back = "home") {
  return el("div", { class: "subhead" },
    el("button", { type: "button", class: "ghost back", onclick: () => { homeTab = back; setup(); } }, back === "online" ? "← Online" : "← Home"),
    el("h2", { class: "display" }, title));
}

function showLocal() {
  app.replaceChildren(el("section", { class: "subscreen" }, subHead("Locale"), localPanel()));
}

function showOnline() {
  const rj = pendingRejoin();
  app.replaceChildren(el("section", { class: "subscreen" }, subHead("Online"),
    rj ? el("div", { class: "panel rejoin" },
      el("span", { class: "label" }, "Partita in corso"),
      el("p", { class: "hidden-msg" }, `Sei uscito dalla stanza ${rj.code}: il tuo posto è ancora lì.`),
      el("button", { type: "button", class: "primary", onclick: rejoinRoom }, "Rientra nella partita"),
      el("button", { type: "button", class: "ghost", onclick: () => { saveSession(null); setup(); } }, "Lascia la stanza")) : null,
    onlinePanel()));
}

function localPanel() {
  // Il primo giocatore è chi possiede il telefono: parte con il nome del profilo (si sceglie una volta sola, lì).
  // Se il profilo cambia nome, vale il nuovo; senza nome nel profilo resta "Tu".
  const mine = loadProfile().name;
  if (cfg.nameFor !== mine) { cfg.names[0] = mine || "Tu"; cfg.nameFor = mine; }
  const hint = el("p", { class: "hidden-msg" });
  let problem = null;
  const startBtn = el("button", { class: "primary", type: "button", "aria-live": "polite",
    onclick: () => { if (problem) nudge(startBtn, problem); else start(); } }, "Inizia la partita");

  const refresh = () => {
    const total = cfg.names.length + cfg.bots.length;
    const ok = total >= 3;
    problem = !ok ? `Servono almeno 3 giocatori (ora ${total})` : deckProblemShort();
    setBlocked(startBtn, !!problem);
    hint.textContent = ok
      ? `${total} giocatori${cfg.bots.length ? ` (${cfg.bots.length} bot)` : ""} · vittoria a ${cfg.winScore} punti`
      : "Servono almeno 3 giocatori: aggiungi dei bot se siete meno.";
  };

  // I bot si scelgono per personaggio: una riga con il volto tondo, il nome del personaggio e il suo umorismo.
  const botRows = () => cfg.bots.map((_, i) => {
    const av = cfg.botAv[i], persona = personaFor(av), humor = HUMORS[persona.humor];
    return el("div", { class: "nrow botrow" },
      el("span", { class: "bp-face sm" }, faceNode(av, "bp-img")),
      el("span", { class: "bot-n" }, el("b", {}, persona.breve), el("small", {}, `Umorismo ${humor.nome.toLowerCase()}`)),
      el("button", { type: "button", class: "ghost", "aria-label": `Togli ${persona.breve}`, onclick: () => { cfg.bots.splice(i, 1); cfg.botAv.splice(i, 1); setup(); } }, "✕"));
  });

  const nameRows = () => cfg.names.map((n, i) => el("div", { class: "nrow" },
    el("input", { type: "text", value: n, maxlength: String(PLAYER_NAME_MAX), placeholder: i === 0 ? "Il tuo nome" : `Giocatore ${i + 1}`, "aria-label": `Nome giocatore ${i + 1}`,
      oninput: (e) => { cfg.names[i] = e.target.value; refresh(); } }),
    cfg.names.length > 1 ? el("button", { type: "button", class: "ghost", "aria-label": "Rimuovi", onclick: () => { cfg.names.splice(i, 1); setup(); } }, "✕") : null));

  const winBtns = [3, 5, 8].map((n) => el("button", {
    type: "button", "aria-pressed": String(cfg.winScore === n),
    onclick: () => { cfg.winScore = n; setup(); },
  }, `${n} punti`));
  const deckBox = deckPicker(() => refresh());

  refresh();
  return el("div", { class: "panel" },
    el("span", { class: "label" }, `Giocatori (${cfg.names.length}/${MAX_HUMANS})`),
    el("div", { class: "names" }, nameRows()),
    cfg.names.length < MAX_HUMANS ? el("button", { type: "button", class: "ghost", onclick: () => { cfg.names.push(""); setup(); } }, "+ Aggiungi persona") : null,
    cfg.bots.length ? el("span", { class: "label" }, "Bot") : null,
    cfg.bots.length ? el("div", { class: "names" }, botRows()) : null,
    cfg.names.length + cfg.bots.length < 10 ? el("button", { type: "button", class: "ghost",
      onclick: () => pickBot(new Set([loadProfile().avatar, ...cfg.botAv]), (av) => { cfg.bots.push(""); cfg.botAv.push(av); setup(); }) }, "+ Aggiungi bot") : null,
    el("span", { class: "label" }, "Vittoria · decidetela prima di iniziare"),
    el("div", { class: "seg" }, winBtns),
    el("span", { class: "label" }, "Cambia mano · carte nuove"),
    reshuffleSeg(cfg.reshuffles, (v) => { cfg.reshuffles = v; setup(); }),
    el("p", { class: "hidden-msg" }, reshuffleHint(cfg.reshuffles)),
    el("span", { class: "label" }, "Round speciali · una regola diversa"),
    twistSeg(cfg.twists, (v) => { cfg.twists = v; setup(); }),
    cfg.twists > 0 ? twistKindsRow(localTwistKinds(cfg.twistKinds), (k) => { cfg.twistKinds = k; setup(); }, localTwistsOffered(cfg.names.length)) : null,
    el("p", { class: "hidden-msg" }, twistHint(cfg.twists, localTwistKinds(cfg.twistKinds)), cfg.names.length > 1 ? " Il Lampo non c'è quando si passa il telefono: nessuno può essere più veloce." : ""),
    el("span", { class: "label" }, "Carte · quali mazzi entrano"),
    deckBox,
    hint,
    startBtn);
}

// Il primo giocatore ha l'avatar del suo profilo; gli altri (persone e bot) ne prendono uno diverso, finché ce ne sono.
/** @param {string[]} ids @returns {Record<string, number>} */
function assignLocalAvatars(ids, want = {}) {
  /** @type {Record<string, number>} */
  const out = {};
  const used = new Set();
  const n = AVATARS.length;
  // Il primo giocatore ha l'avatar del suo profilo; poi i bot hanno quello scelto (se è libero); gli altri prendono i primi liberi.
  if (ids.length) { const a = loadProfile().avatar; out[ids[0]] = a; used.add(a); }
  for (const id of ids) {
    const a = want[id];
    if (!(id in out) && Number.isInteger(a) && a >= 0 && a < n && !used.has(a)) { out[id] = a; used.add(a); }
  }
  let next = 0;
  for (const id of ids) {
    if (id in out) continue;
    while (used.has(next % n) && used.size < n) next++;
    const a = next % n; next++;
    used.add(a); out[id] = a;
  }
  return out;
}

/**
 * Parte la partita locale. Senza argomenti usa le scelte fatte nella schermata Locale; con `over` (la partita di prova del tutorial)
 * usa quelle e basta: niente nome salvato nel profilo, niente statistiche.
 * @param {{names: string[], bots: string[], botAv?: number[], winScore: number, reshuffles: number, twists?: number, twistKinds?: string[], firstJudge?: number}|null} [over]
 */
function start(over = null) {
  dropFocus();   // un nome appena scritto: la tastiera non deve restare aperta (né ricomparire) in partita
  unlocked = true;
  applySettings();
  const c = over ?? cfg;
  const names = c.names.map((n, i) => clipName(n) || `Giocatore ${i + 1}`);
  if (!over && names[0] !== "Tu" && !names[0].startsWith("Giocatore ")) rememberName(names[0]);   // il profilo non ha ancora un nome: questo diventa il suo
  /** @type {import("../types/cah.js").PlayerInput[]} */
  const players = [...names.map((name, i) => ({ id: `h${i}`, name })), ...c.bots.map((n, i) => ({ id: `b${i}`, name: n.trim(), isBot: true }))];
  /** @type {Record<string, number>} */
  const wantAv = {};
  (c.botAv ?? []).forEach((a, i) => { if (Number.isInteger(a)) wantAv[`b${i}`] = a; });   // il personaggio scelto per ogni bot
  localAvatars = assignLocalAvatars(players.map((p) => p.id), wantAv);
  // Un bot senza nome (o con il nome di un personaggio) si chiama come il suo personaggio; due uguali si distinguono con un numero.
  for (const p of players) {
    if (!p.isBot) continue;
    if (!p.name || isPersonaName(p.name)) p.name = personaFor(localAvatars[p.id]).breve;
    p.name = uniqueName(p.name, new Set(players.filter((q) => q !== p && q.name).map((q) => q.name)));
  }
  // Ogni bot ha l'umorismo del suo personaggio (quello del suo avatar): guida le carte che pesca e gioca, e le risposte che premia da Re.
  for (const p of players) if (p.isBot) p.humor = personaFor(localAvatars[p.id]).humor;
  // Mazzo base spento e mazzi personali senza carte nere (o bianche): la partita non può partire.
  const deck = deckFor();
  if (!deck.black.length || !deck.white.length) {
    Sound.play("error");
    toast(!deck.black.length
      ? "I mazzi scelti non hanno carte nere: attiva il mazzo base o aggiungi una carta nera."
      : "I mazzi scelti non hanno carte bianche: attiva il mazzo base o aggiungi delle carte bianche.", "warn");
    return;
  }
  warnCustomCut(activeCustom());
  localGameSeq++;
  botsScheduled = null;
  wins = [];
  practice = !!over;
  game = new Game(players, deck, { winScore: c.winScore, pool: localPool, jolly: false, reshuffles: c.reshuffles, twists: c.twists ?? 0, twistKinds: localTwistKinds(c.twistKinds, c.names.length), firstJudge: over?.firstJudge });   // il jolly (e il Memory del Re) esiste solo online
  if (!practice) deckGameStart();
  selected = [];
  judgeSel = null;
  viewer = null;
  lastViewer = null;
  dealPending = true;
  slamPending = true;
  game.start();
  Sound.play("shuffle");
  step();
}

// ------------------------------------------------------------------ carte e categorie

const CUSTOM_KEY = "cah-custom";
// Categorie fisse. Bianche: soggetti, luoghi, oggetti, azioni, situazioni. Nere: divise per numero di risposte.
const WHITE_CATS = ["Soggetti", "Luoghi", "Oggetti", "Azioni", "Situazioni", "Frasi"];
const BLACK_CATS = ["1 risposta", "2 risposte", "3 risposte"];
const CAT_COLOR = {
  "Soggetti": "#c4502a", "Luoghi": "#2f6fa3", "Oggetti": "#b8862b", "Azioni": "#7a4fb0", "Situazioni": "#2f8f7f", "Frasi": "#c0397f",
  "1 risposta": "#5f7d2e", "2 risposte": "#b04a7a", "3 risposte": "#3d5a80",
};
const KIND = { "Soggetti": "Soggetto", "Luoghi": "Luogo", "Oggetti": "Oggetto", "Azioni": "Azione", "Situazioni": "Situazione", "Frasi": "Frase" };
// Loghi di categoria: stesso tratto per tutti (24 x 24, 2 px, colore del testo). Bianche: persona, luogo, scatola, fulmine, fumetto.
// Nere: una carta con 1, 2 o 3 spazi da riempire.
const CAT_ICON_ATTRS = 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"';
const slotsIcon = (lines) => `<rect x="5" y="2.8" width="14" height="18.4" rx="2.6"/><path d="${lines}"/>`;
const CAT_ICONS = {
  "Soggetti": '<circle cx="12" cy="8" r="3.6"/><path d="M4.8 20.5c.6-4.2 3.4-6.6 7.2-6.6s6.6 2.4 7.2 6.6"/>',
  "Luoghi": '<path d="M12 21.5S5.5 15.8 5.5 10a6.5 6.5 0 0 1 13 0c0 5.8-6.5 11.5-6.5 11.5z"/><circle cx="12" cy="10" r="2.5"/>',
  "Oggetti": '<path d="M12 2.8l8.2 4.3v9.8L12 21.2l-8.2-4.3V7.1z"/><path d="M3.8 7.1L12 11.4l8.2-4.3M12 11.4v9.8"/>',
  "Azioni": '<path d="M13.2 2.5L5 13.3h6.2l-.8 8.2L19 10.4h-6.1z"/>',
  "Situazioni": '<path d="M4 5.5h16v11h-8.8l-4.7 4v-4H4z"/><path d="M8.5 11h.01M12 11h.01M15.5 11h.01" stroke-width="2.6"/>',
  // Frasi: le virgolette di una citazione.
  "Frasi": '<path d="M10.2 7.5H6.4a1 1 0 0 0-1 1v4.2h3.6c0 1.9-.9 3-2.6 3.8"/><path d="M18.6 7.5h-3.8a1 1 0 0 0-1 1v4.2h3.6c0 1.9-.9 3-2.6 3.8"/>',
  "1 risposta": slotsIcon("M8.5 12h7"),
  "2 risposte": slotsIcon("M8.5 9.5h7M8.5 15h7"),
  "3 risposte": slotsIcon("M8.5 8h7M8.5 12h7M8.5 16h7"),
  "altro": '<path d="M3.5 12.5v-8h8l9 9-8 8z"/><circle cx="8" cy="9" r="1.2"/>',
};
/** Logo di una categoria come nodo SVG. @param {string} name @param {string} [cls] */
function catIcon(name, cls = "cat-ico") {
  const n = svgNode(`<svg ${CAT_ICON_ATTRS}>${CAT_ICONS[name] ?? CAT_ICONS["altro"]}</svg>`);
  n.setAttribute("class", cls);
  return n;
}
// Una carta nera sta nella categoria del suo numero di spazi: non si sceglie a mano.
const blackCatFor = (text) => BLACK_CATS[Math.min(3, Math.max(1, String(text).split("____").length - 1)) - 1];
const ORIG_COLOR = "#9a9186";
let cardsView = { tab: "white", cat: "Tutte", deck: null, q: "", hum: /** @type {string[]} */ ([]), humFor: /** @type {string|null} */ (null) };
const BASE_ID = "base";

const catsOf = (color) => (color === "b" ? BLACK_CATS : WHITE_CATS);
const validCat = (name, color) => catsOf(color).includes(name);
const defaultCat = (color) => (color === "b" ? BLACK_CATS[0] : "Situazioni");   // le carte importate senza categoria vanno in Situazioni; "Frasi" si sceglie a mano

// Spazio da riempire: due o più trattini bassi. Nelle carte si scrive sempre "____".
const hasBlank = (t) => /_{2,}/.test(t);
const normBlanks = (t) => t.replace(/_{2,}/g, "____");
function loadCustom() {
  let d = null;
  try { d = JSON.parse(localStorage.getItem(CUSTOM_KEY) || "null"); } catch { d = null; }
  d = d && typeof d === "object" ? d : {};
  // Mazzi personali. "senza" è il contenitore delle carte che non hanno ancora un mazzo.
  const decks = (Array.isArray(d.decks) ? d.decks : [])
    .filter((x) => x && typeof x.id === "string" && x.id !== BASE_ID && x.id.length <= 40)
    .map((x) => ({ id: x.id, name: String(x.name || "Mazzo").replace(/\s+/g, " ").trim().slice(0, 30) || "Mazzo", use: x.use !== false }));
  if (!decks.some((x) => x.id === "senza")) decks.unshift({ id: "senza", name: "Senza mazzo", use: true });
  const ids = new Set([BASE_ID, ...decks.map((x) => x.id)]);   // anche il mazzo base può avere carte aggiunte a mano
  // Una carta bianca con lo spazio ____ è in realtà una nera (es. scritta o importata nel tipo sbagliato): passa tra le nere.
  const rawWhite = Array.isArray(d.white) ? d.white : [];
  const rawBlack = Array.isArray(d.black) ? d.black : [];
  const misplaced = rawWhite.filter((c) => c && typeof c.text === "string" && hasBlank(c.text));
  if (misplaced.length) {
    const known = new Set(rawBlack.map((c) => c && normBlanks(String(c.text))));
    d.white = rawWhite.filter((c) => !misplaced.includes(c));
    d.black = [...rawBlack, ...misplaced.filter((c) => !known.has(normBlanks(c.text))).map((c) => ({ ...c, text: normBlanks(c.text) }))];
  }
  const fix = (list, color) => (Array.isArray(list) ? list : [])
    .filter((c) => c && typeof c.text === "string" && c.text.trim())
    .map((c) => ({
      text: c.text,
      cat: color === "b" ? blackCatFor(c.text) : (validCat(c.cat, color) ? c.cat : defaultCat(color)),
      deck: ids.has(c.deck) ? c.deck : "senza",
      // L'umorismo scelto per una carta bianca (lettere i/f/s/c, "" = nessuno); se manca lo si indovina dalle parole.
      ...(color === "w" && typeof c.hum === "string" ? { hum: cleanHum(c.hum) } : {}),
    }));
  const catOverride = {};
  if (d.catOverride && typeof d.catOverride === "object") {
    for (const [id, cat] of Object.entries(d.catOverride)) if (!id.startsWith("b") && validCat(cat, "w")) catOverride[id] = cat;
  }
  const textOverride = {};
  if (d.textOverride && typeof d.textOverride === "object") {
    for (const [id, t] of Object.entries(d.textOverride)) {
      if (typeof t !== "string" || !t.trim()) continue;
      if (!id.startsWith("b") && hasBlank(t)) continue;   // una bianca ufficiale non può avere lo spazio ____
      textOverride[id] = t.replace(/\s+/g, " ").trim().slice(0, 200);
    }
  }
  // Umorismo scelto per le carte ufficiali (al posto di quello del mazzo).
  const humOverride = {};
  if (d.humOverride && typeof d.humOverride === "object") {
    for (const [id, h] of Object.entries(d.humOverride)) if (!id.startsWith("b") && typeof h === "string") humOverride[id] = cleanHum(h);
  }
  const hidden = {};
  if (d.hidden && typeof d.hidden === "object") for (const [id, v] of Object.entries(d.hidden)) if (v === true) hidden[id] = true;
  const out = {
    hidden,
    textOverride,
    white: fix(d.white, "w"),
    black: fix(d.black, "b"),
    decks,
    baseUse: d.baseUse !== false,   // il mazzo base (carte ufficiali) entra nelle partite
    catOverride,
    humOverride,
  };
  if (misplaced.length) saveCustom(out);   // la correzione resta: alla prossima apertura è già a posto
  return out;
}


function saveCustom(d) {
  try { localStorage.setItem(CUSTOM_KEY, JSON.stringify(d)); }
  catch { toast("Non riesco a salvare sul telefono", "err"); }
}

const catColor = (name) => CAT_COLOR[name] ?? ORIG_COLOR;
// Ordine in mano: Soggetti, Luoghi, Oggetti, Azioni, Situazioni; le nere non finiscono in mano.
const catRank = (name) => {
  if (name === "Jolly") return -1;   // il jolly è sempre la prima carta della mano: si vede subito
  const i = WHITE_CATS.indexOf(name);
  return i >= 0 ? i : 500;
};
const handSorted = (hand) => [...hand].sort((a, b) => catRank(a.cat) - catRank(b.cat));
// Le carte scelte passano in testa alla mano, nell'ordine in cui sono state selezionate.
const handForRail = (hand) => {
  const picked = selected.map((id) => hand.find((c) => c.id === id)).filter(Boolean);
  return [...picked, ...handSorted(hand).filter((c) => !selected.includes(c.id))];
};

// Le carte personali dei mazzi attivi (quelli con l'interruttore acceso).
const activeCustom = () => {
  const d = loadCustom();
  const on = new Set(d.decks.filter((x) => x.use).map((x) => x.id));
  if (d.baseUse) on.add(BASE_ID);   // le carte aggiunte al mazzo base seguono il suo interruttore
  return { white: d.white.filter((c) => on.has(c.deck)), black: d.black.filter((c) => on.has(c.deck)) };
};
// Categorie scelte dall'utente per le carte ufficiali.
const withOverrides = (cards) => {
  const { catOverride: o, textOverride: t, humOverride: hu, hidden } = loadCustom();
  const tag = (color) => (c) => {
    const text = t[c.id] ?? c.text;
    const cat = color === "b" ? blackCatFor(text) : (o[c.id] ?? c.cat);
    return { ...c, text, cat, ...(color === "w" && cat === "Frasi" ? { family: "CITAZIONE" } : {}), ...(color === "w" && c.id in hu ? { hum: hu[c.id] } : {}) };
  };
  const keep = (c) => !hidden[c.id];
  return { white: cards.white.filter(keep).map(tag("w")), black: cards.black.filter(keep).map(tag("b")) };
};
const deckFor = () => {
  const d = loadCustom();
  const base = d.baseUse ? withOverrides(CARDS) : { white: [], black: [] };
  return mergeCustom(base, activeCustom());
};

// Testi, categorie e umorismo: la stanza li ripulisce di nuovo prima di usarli.
// In una stanza entrano al massimo 2000 carte personali (CUSTOM_MAX_WHITE + CUSTOM_MAX_BLACK, in game.js): se sono di più, le ultime restano fuori.
function customPayload() {
  const a = activeCustom();
  const p = {
    white: a.white.slice(0, CUSTOM_MAX_WHITE).map((c) => ({ text: c.text, cat: c.cat, ...(typeof c.hum === "string" ? { hum: c.hum } : {}) })),
    black: a.black.slice(0, CUSTOM_MAX_BLACK).map((c) => ({ text: c.text, cat: c.cat })),
  };
  warnCustomCut(a);
  return p;
}
// Avvisa quando le carte personali scelte superano il tetto della stanza (online e in locale).
function warnCustomCut(a) {
  const out = Math.max(0, a.white.length - CUSTOM_MAX_WHITE) + Math.max(0, a.black.length - CUSTOM_MAX_BLACK);
  if (out > 0) toast(`Troppe carte personali: ne entrano ${CUSTOM_MAX_WHITE + CUSTOM_MAX_BLACK} (${CUSTOM_MAX_WHITE} bianche e ${CUSTOM_MAX_BLACK} nere), ${out} restano fuori`, "info");
}

function allCards() {
  const d = loadCustom();
  const cat = (c) => d.catOverride[c.id] ?? c.cat;
  const txt = (c) => d.textOverride[c.id] ?? c.text;
  const shown = (c) => !d.hidden[c.id];
  const orig = [
    ...CARDS.white.filter(shown).map((c) => ({ id: c.id, text: txt(c), color: "w", cat: cat(c), mine: false, hum: d.humOverride[c.id] ?? c.hum })),
    ...CARDS.black.filter(shown).map((c) => ({ id: c.id, text: txt(c), color: "b", cat: blackCatFor(txt(c)), mine: false })),
  ];
  const mine = [
    ...d.white.map((c, i) => ({ id: `m${i}`, idx: i, text: c.text, color: "w", cat: c.cat, deck: c.deck, mine: true, hum: c.hum })),
    ...d.black.map((c, i) => ({ id: `mb${i}`, idx: i, text: c.text, color: "b", cat: c.cat, deck: c.deck, mine: true })),
  ];
  return { orig, mine, d };
}

// Un'unica schermata: carte, categorie, interruttori per le proprie carte, pacchetti.
// Griglia delle carte negli elenchi dei mazzi. Due dita che si allontanano ingrandiscono le carte (meno colonne), che si
// avvicinano le rimpiccioliscono (più colonne); sul computer vale Ctrl + rotella (il pizzico del trackpad arriva così).
const GRID_STEPS = [1, 2, 3, 4, 6];
let gridCols = (() => { try { const v = Number(localStorage.getItem("cah-grid-cols")); return GRID_STEPS.includes(v) ? v : 2; } catch { return 2; } })();
// Cambio di colonne: la carta che si sta guardando resta dove sta sullo schermo, e solo le carte visibili si animano.
function regrid(node, next) {
  const tiles = /** @type {HTMLElement[]} */ ([...node.children]);
  const vh = window.innerHeight;
  const before = tiles.map((t) => t.getBoundingClientRect());
  let anchor = before.findIndex((r) => r.bottom > vh * 0.4 && r.top < vh * 0.6);
  if (anchor < 0) anchor = before.findIndex((r) => r.bottom > 0);
  const anchorTop = anchor >= 0 ? before[anchor].top : 0;
  gridCols = next;
  try { localStorage.setItem("cah-grid-cols", String(next)); } catch { /* memoria del browser non disponibile */ }
  node.style.setProperty("--cols", String(next));
  node.style.setProperty("--k", String(2 / next));
  node.dataset.cols = String(next);
  if (anchor >= 0) window.scrollBy(0, tiles[anchor].getBoundingClientRect().top - anchorTop);
  fitText(node);
  if (document.body.classList.contains("no-motion") || !node.animate) return;
  tiles.forEach((t, i) => {
    const a = before[i];
    if (a.bottom < -vh || a.top > vh * 2) return;   // fuori dallo schermo: nessuna animazione
    const b = t.getBoundingClientRect();
    if (!a.width || !b.width || !b.height) return;
    t.animate([
      { transform: `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(${a.width / b.width}, ${a.height / b.height})`, transformOrigin: "0 0" },
      { transform: "none", transformOrigin: "0 0" },
    ], { duration: 240, easing: "cubic-bezier(.2,.8,.2,1)" });
  });
}
function gridNode(children) {
  const node = el("div", { class: "cgrid", "data-cols": String(gridCols), style: `--cols:${gridCols};--k:${2 / gridCols}` }, children);
  /** @param {number} dir  -1 carte più grandi, +1 più piccole */
  const step = (dir) => {
    const j = GRID_STEPS.indexOf(gridCols) + dir;
    if (j >= 0 && j < GRID_STEPS.length) { regrid(node, GRID_STEPS[j]); Sound.play("tick"); }
  };
  const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  let d0 = 0;
  node.addEventListener("touchstart", (e) => { if (e.touches.length === 2) d0 = dist(e.touches); }, { passive: true });
  node.addEventListener("touchmove", (e) => {
    if (e.touches.length !== 2 || !d0) return;
    e.preventDefault();   // durante il pizzico la pagina non scorre
    const d = dist(e.touches);
    if (d > d0 * 1.3) { step(-1); d0 = d; }          // si allontanano: carte più grandi
    else if (d < d0 * 0.77) { step(1); d0 = d; }     // si avvicinano: più carte
  }, { passive: false });
  node.addEventListener("touchend", (e) => { if (e.touches.length < 2) d0 = 0; }, { passive: true });
  node.addEventListener("touchcancel", () => { d0 = 0; }, { passive: true });
  let wheelAt = 0;
  node.addEventListener("wheel", (e) => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    if (Date.now() - wheelAt < 220) return;
    wheelAt = Date.now();
    step(e.deltaY < 0 ? -1 : 1);
  }, { passive: false });
  requestAnimationFrame(() => fitText(node)); // il testo si adatta alla densità scelta
  return node;
}

// Scorrimento rapido negli elenchi lunghi: un cursore sul bordo destro compare mentre si scorre e si trascina per salire o
// scendere in fretta; mentre lo si trascina un cartellino dice a che carta si è ("120 / 480"). Si tocca solo il cursore:
// il resto del bordo resta delle carte. Negli elenchi corti non compare.
/** @type {{node: HTMLElement, setCount: (n: number) => void}|null} */
let fastScroll = null;
function fastScrollNode() {
  const thumb = el("button", { type: "button", class: "fs-thumb", role: "slider", "aria-label": "Scorri l'elenco", "aria-orientation": "vertical" }, "⇅");
  const bubble = el("div", { class: "fs-bubble", "aria-hidden": "true" });
  const node = el("div", { class: "fs" }, thumb, bubble);
  let count = 0, dragging = false, hideT = 0;
  const maxScroll = () => Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
  const long = () => maxScroll() > window.innerHeight * 1.5;
  const show = () => { if (!long()) { node.classList.remove("on"); return; } node.classList.add("on"); clearTimeout(hideT); if (!dragging) hideT = window.setTimeout(() => node.classList.remove("on"), 1500); };
  const place = () => {
    const room = node.clientHeight - thumb.offsetHeight;
    const r = maxScroll() ? Math.min(1, Math.max(0, window.scrollY / maxScroll())) : 0;
    thumb.style.transform = `translateY(${Math.round(r * room)}px)`;
    thumb.setAttribute("aria-valuenow", String(Math.round(r * 100)));
    bubble.style.transform = `translateY(${Math.round(r * room)}px)`;
    if (count) bubble.textContent = `${Math.min(count, Math.round(r * (count - 1)) + 1)} / ${count}`;
  };
  const onScroll = () => {
    if (!node.isConnected) { window.removeEventListener("scroll", onScroll); window.removeEventListener("resize", onScroll); return; }
    place(); show();
  };
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onScroll);
  const scrollToY = (clientY) => {
    const r = node.getBoundingClientRect();
    const k = Math.min(1, Math.max(0, (clientY - r.top - thumb.offsetHeight / 2) / Math.max(1, r.height - thumb.offsetHeight)));
    window.scrollTo(0, k * maxScroll());
  };
  thumb.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    dragging = true;
    thumb.setPointerCapture(e.pointerId);
    node.classList.add("on", "drag");
    clearTimeout(hideT);
    Sound.play("tick");
  });
  thumb.addEventListener("pointermove", (e) => { if (dragging) scrollToY(e.clientY); });
  const end = () => { if (!dragging) return; dragging = false; node.classList.remove("drag"); show(); };
  thumb.addEventListener("pointerup", end);
  thumb.addEventListener("pointercancel", end);
  thumb.addEventListener("keydown", (e) => {
    const page = window.innerHeight * 0.8;
    const to = { ArrowUp: -120, ArrowDown: 120, PageUp: -page, PageDown: page }[e.key];
    if (to !== undefined) { e.preventDefault(); window.scrollBy(0, to); }
    else if (e.key === "Home") { e.preventDefault(); window.scrollTo(0, 0); }
    else if (e.key === "End") { e.preventDefault(); window.scrollTo(0, maxScroll()); }
  });
  fastScroll = { node, setCount: (n) => { count = n; requestAnimationFrame(() => { place(); }); } };
  // Appena si apre l'elenco il cursore si fa vedere un attimo, così si sa che c'è.
  requestAnimationFrame(() => { place(); show(); });
  return node;
}

// Elenco dei mazzi: il mazzo base (carte ufficiali) e quelli personali.
function decksList() {
  const d = loadCustom();
  return [{ id: BASE_ID, name: "Base", official: true, use: d.baseUse }, ...d.decks.map((x) => ({ ...x, official: false }))];
}

// ---- Statistiche d'uso dei mazzi, su questo telefono: partite giocate (g), vinte (w), round giocati (r) e l'ultima volta (t) per mazzo.
// Contano le partite che il telefono avvia (locali o come ospite di una stanza): chi entra in una stanza non conosce i mazzi dell'ospite, se non il numero di carte.
const DECKSTATS_KEY = "cah-deckstats";
/** @returns {Record<string, {g: number, w: number, r: number, t: number}>} */
function loadDeckStats() {
  let raw = null;
  try { raw = JSON.parse(localStorage.getItem(DECKSTATS_KEY) || "null"); } catch { raw = null; }
  /** @type {Record<string, {g: number, w: number, r: number, t: number}>} */
  const out = {};
  const n = (/** @type {any} */ v) => (Number.isFinite(Number(v)) ? Math.min(999999, Math.max(0, Math.floor(Number(v)))) : 0);
  if (raw && typeof raw === "object") for (const [id, v] of Object.entries(raw).slice(0, 120)) {
    if (id.length > 40 || !v || typeof v !== "object") continue;
    out[id] = { g: n(/** @type {any} */ (v).g), w: n(/** @type {any} */ (v).w), r: n(/** @type {any} */ (v).r), t: Math.max(0, Math.floor(Number(/** @type {any} */ (v).t)) || 0) };
  }
  return out;
}
function saveDeckStats(/** @type {any} */ o) { try { localStorage.setItem(DECKSTATS_KEY, JSON.stringify(o)); } catch { /* niente memoria: si perde solo il conteggio */ } }
/** Con quanti mazzi diversi si è giocato almeno una partita. */
const deckPlayedCount = () => Object.values(loadDeckStats()).filter((x) => x.g > 0).length;
// I mazzi della partita in corso su questo telefono (con la partita a cui appartengono: se è un'altra, non si contano).
let gameDecks = /** @type {{key: string, ids: string[]}} */ ({ key: "", ids: [] });
const deckGameKey = () => (online ? `o:${online.code}` : `l:${localGameSeq}`);
function deckGameStart() {
  // Contano i mazzi che hanno davvero carte (il contenitore «Senza mazzo», vuoto, non è un mazzo giocato).
  const { orig, mine } = allCards();
  const ids = decksList().filter((d) => d.use && deckPool(d, orig, mine).length > 0).map((d) => d.id);
  gameDecks = { key: deckGameKey(), ids };
  const o = loadDeckStats();
  const now = Date.now();
  for (const id of ids) { const e = o[id] ?? { g: 0, w: 0, r: 0, t: 0 }; o[id] = { ...e, g: e.g + 1, t: now }; }
  saveDeckStats(o);
}
function deckBump(/** @type {"w"|"r"} */ field) {
  if (!gameDecks.ids.length || gameDecks.key !== deckGameKey()) return;
  const o = loadDeckStats();
  for (const id of gameDecks.ids) if (o[id]) o[id] = { ...o[id], [field]: o[id][field] + 1 };
  saveDeckStats(o);
}
function deckRound() { deckBump("r"); }
function deckGameOver(/** @type {boolean} */ won) { if (won) deckBump("w"); gameDecks = { key: "", ids: [] }; }
/** "Giocato 12 volte · 5 vinte · 87 round", o "" se non è mai stato usato. */
function deckUseText(/** @type {string} */ id) {
  const e = loadDeckStats()[id];
  if (!e || !e.g) return "";
  return `Giocato ${e.g} ${e.g === 1 ? "volta" : "volte"} · ${e.w} ${e.w === 1 ? "vinta" : "vinte"} · ${e.r} round`;
}

// Conteggi con il singolare giusto: "1 bianca", "0 nere".
const nBianche = (n) => `${n} ${n === 1 ? "bianca" : "bianche"}`;
const nNere = (n) => `${n} ${n === 1 ? "nera" : "nere"}`;
const nCarte = (n) => `${n} ${n === 1 ? "carta" : "carte"}`;
const countText = (w, b) => (w + b ? `${nBianche(w)} · ${nNere(b)}` : "Mazzo vuoto");
// La pila di carte di un mazzo (una nera dietro, due bianche davanti, l'iniziale del nome): la stessa nel selettore e nella gestione.
const deckStack = (name) => el("span", { class: "dpk-stack", "aria-hidden": "true" },
  el("i", { class: "k" }), el("i", { class: "w2" }),
  el("i", { class: "w1" }, el("b", {}, (name.trim().charAt(0) || "?").toUpperCase())));

// Le carte di un mazzo. Il base ha le ufficiali (con le tue modifiche) e quelle che gli hai aggiunto.
function deckPool(dk, orig, mine) {
  return dk.official ? [...orig, ...mine.filter((c) => c.deck === BASE_ID)] : mine.filter((c) => c.deck === dk.id);
}

// Interruttore di un mazzo: entra o no nelle partite.
function toggleDeck(id, refresh) {
  const x = loadCustom();
  if (id === BASE_ID) x.baseUse = !x.baseUse;
  else { const k = x.decks.find((y) => y.id === id); if (k) k.use = !k.use; }
  saveCustom(x);
  refresh();
}

// Quante carte entrano in partita con i mazzi accesi (conta solo quelle che esistono davvero: niente nascoste).
function deckTotals() {
  const { orig, mine } = allCards();
  const t = { decks: 0, w: 0, b: 0 };
  for (const dk of decksList()) {
    if (!dk.use) continue;
    t.decks++;
    for (const c of deckPool(dk, orig, mine)) c.color === "w" ? t.w++ : t.b++;
  }
  return t;
}
/** Come deckProblem, ma una riga breve da scrivere sul pulsante. */
function deckProblemShort(t = deckTotals()) {
  if (!t.decks) return "Scegli almeno un mazzo";
  if (!t.b) return "I mazzi scelti non hanno carte nere";
  if (!t.w) return "I mazzi scelti non hanno carte bianche";
  return null;
}
/** Perché con questi mazzi la partita non può partire (oppure null). */
function deckProblem(t = deckTotals()) {
  if (!t.decks) return "Scegli almeno un mazzo.";
  if (!t.b) return "I mazzi scelti non hanno carte nere: accendi il mazzo Base o aggiungi una carta nera.";
  if (!t.w) return "I mazzi scelti non hanno carte bianche: accendi il mazzo Base o aggiungi delle carte bianche.";
  return null;
}

// Scelta dei mazzi della partita, in locale e online: una tessera per mazzo, con la pila di carte, i conteggi e la spunta.
// Un tocco accende o spegne il mazzo; la tessera cambia sul posto, senza ridisegnare la schermata.
/** @param {() => void} [onChange] chiamata dopo ogni tocco, a conteggi aggiornati */
function deckPicker(onChange) {
  const { orig, mine } = allCards();
  const rows = decksList().map((dk) => {
    const cs = deckPool(dk, orig, mine);
    return { id: dk.id, dk, w: cs.filter((c) => c.color === "w").length, b: cs.filter((c) => c.color === "b").length };
  });
  const sum = el("p", { class: "dpk-sum", role: "status" });
  const tiles = rows.map((r) => el("button", { type: "button", class: "dpk" + (r.dk.official ? " base" : ""), "aria-pressed": String(r.dk.use),
    onclick: () => { toggleDeck(r.id, sync); Sound.play("flip"); } },
    deckStack(r.dk.name),
    el("span", { class: "dpk-tick", "aria-hidden": "true" }, "✓"),
    el("span", { class: "dpk-name display" }, r.dk.name),
    el("span", { class: "dpk-count" }, countText(r.w, r.b))));
  function sync() {
    const now = decksList();
    tiles.forEach((btn, i) => {
      const on = !!now.find((x) => x.id === rows[i].id)?.use;
      btn.classList.toggle("on", on);
      btn.setAttribute("aria-pressed", String(on));
    });
    const t = deckTotals();
    const problem = deckProblem(t);
    sum.classList.toggle("bad", !!problem);
    sum.textContent = problem ?? `In partita: ${t.decks} ${t.decks === 1 ? "mazzo" : "mazzi"} · ${nBianche(t.w)} · ${nNere(t.b)}`;
    if (onChange) onChange();
  }
  const box = el("div", { class: "deckpick", role: "group", "aria-label": "Mazzi della partita" }, el("div", { class: "dpk-grid" }, tiles), sum);
  tiles.forEach((btn, i) => btn.classList.toggle("on", !!rows[i].dk.use));
  const t0 = deckTotals();
  const p0 = deckProblem(t0);
  sum.classList.toggle("bad", !!p0);
  sum.textContent = p0 ?? `In partita: ${t0.decks} ${t0.decks === 1 ? "mazzo" : "mazzi"} · ${nBianche(t0.w)} · ${nNere(t0.b)}`;
  return box;
}

// Nuovo mazzo o rinomina: piccolo foglio con il nome.
function openDeckForm(current, done) {
  const input = el("input", { type: "text", maxlength: "30", placeholder: "Nome del mazzo, es. Politica", "aria-label": "Nome del mazzo" });
  input.value = current ? current.name : "";
  let bg;
  const close = () => closeSheet(bg);
  const save = () => {
    const name = input.value.replace(/\s+/g, " ").trim().slice(0, 30);
    if (!name) { toast("Scrivi un nome", "warn"); return; }
    const x = loadCustom();
    let id = current ? current.id : null;
    if (current) { const k = x.decks.find((y) => y.id === current.id); if (k) k.name = name; }
    else { id = `m${Date.now().toString(36)}`; x.decks.push({ id, name, use: true }); }
    saveCustom(x);
    close();
    done(id);
  };
  bg = openSheet({ title: current ? "Rinomina mazzo" : "Nuovo mazzo", body: [input], actions: [cancelBtn(close), primaryBtn("Salva", save)] });
  input.focus({ preventScroll: true });
}

// Menu di un mazzo: tutte le azioni sul mazzo stanno qui, non in fondo alla pagina.
function deckMenu(dk, deckId) {
  const x = loadCustom();
  const hidden = Object.keys(x.hidden).length;
  const removable = !dk.official && dk.id !== "senza";
  const use = deckUseText(dk.id);
  openMenu(dk.name, [
    !dk.official ? { label: "Rinomina", run: () => openDeckForm(dk, () => cardsScreen({ keep: true })) } : null,
    { label: "Condividi o importa", run: () => openPackSheet(dk, deckId) },
    dk.official && hidden ? { label: `Ripristina ${hidden} ${hidden === 1 ? "carta eliminata" : "carte eliminate"}`, run: () => { const y = loadCustom(); y.hidden = {}; saveCustom(y); cardsScreen(); } } : null,
    removable ? { label: "Elimina mazzo", danger: true, run: () => deleteDeck(dk) } : null,
  ], use ? [el("p", { class: "hidden-msg" }, use)] : []);
}

// ---- Passare un mazzo a un altro telefono con un codice breve: niente file, niente messaggi troppo lunghi.
// Il mazzo si carica su Firebase (decks/<codice>) e dura 14 giorni; l'altro telefono scrive il codice e lo riceve.
const DECK_CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const DECK_CODE_LEN = 6;
const DECK_SHARE_DAYS = 14;
const DECK_SHARE_MAX = CUSTOM_MAX_WHITE + CUSTOM_MAX_BLACK;
const SENT_KEY = "cah-decks-sent";
// Oltre questa lunghezza un messaggio di testo rischia di essere tagliato o rifiutato.
const LONG_TEXT = 3500;

const withTimeout = (p, ms = NET_TIMEOUT_MS) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error("La rete non risponde. Riprova.")), ms))]);
const shareError = (e) => /permission|denied/i.test(String(e?.code ?? e?.message ?? ""))
  ? "Il servizio dei codici non è attivo. Copia le frasi qui sotto, oppure riprova più tardi."
  : String(e?.message || "Qualcosa è andato storto. Riprova.");
const sentDecks = () => {
  try { const a = JSON.parse(localStorage.getItem(SENT_KEY) || "[]"); return Array.isArray(a) ? a.filter((x) => x && typeof x.code === "string") : []; } catch { return []; }
};
const saveSent = (a) => { try { localStorage.setItem(SENT_KEY, JSON.stringify(a.slice(-30))); } catch { /* niente storage: si perde solo la pulizia */ } };

/** Le carte di un mazzo come si mandano: testo pulito, e la categoria per le bianche. */
function packOf(dk) {
  const { orig, mine } = allCards();
  const cards = deckPool(dk, orig, mine);
  return {
    name: dk.name,
    white: cards.filter((c) => c.color === "w").map((c) => (typeof c.hum === "string" ? [c.text, c.cat, c.hum] : [c.text, c.cat])),
    black: cards.filter((c) => c.color === "b").map((c) => c.text),
  };
}

// Dove sta un mazzo: prima decks/<codice>. Se le regole del database non lo permettono si usa rooms/dk<codice>,
// cioè lo stesso percorso delle stanze, che funziona già: così non serve cambiare nessuna regola.
const DECK_PLACES = [(c) => `decks/${c}`, (c) => `rooms/dk${c}`];
const isDenied = (e) => /permission|denied/i.test(String(e?.code ?? e?.message ?? ""));
/** Prova un'operazione su ogni posto, passando al successivo solo se il permesso è negato. @param {(place: (c: string) => string) => Promise<any>} fn */
async function tryPlaces(fn) {
  let last = null;
  for (const place of DECK_PLACES) {
    try { return await fn(place); } catch (e) { last = e; if (!isDenied(e)) throw e; }
  }
  throw last;
}

/** Carica il mazzo e restituisce il codice. @param {{name: string, white: any[], black: any[]}} pack */
async function sendDeckCode(pack) {
  initNet();
  if (!fbDb) throw new Error("Serve la rete: il servizio non è disponibile su questo telefono.");
  const total = pack.white.length + pack.black.length;
  if (!total) throw new Error("Il mazzo è vuoto.");
  if (total > DECK_SHARE_MAX) throw new Error(`Troppe carte (${total}): ne entrano al massimo ${DECK_SHARE_MAX}.`);
  // I codici miei più vecchi di 14 giorni si tolgono ora: nessun altro li può più usare.
  const keep = [];
  for (const x of sentDecks()) {
    if (Date.now() - x.t > DECK_SHARE_DAYS * 864e5) for (const place of DECK_PLACES) fbDb.ref(place(x.code)).remove().catch(() => {});
    else keep.push(x);
  }
  const code = await tryPlaces(async (place) => {
    let c = "";
    for (let tries = 0; tries < 8; tries++) {
      c = Array.from({ length: DECK_CODE_LEN }, () => DECK_CODE_CHARS[Math.floor(Math.random() * DECK_CODE_CHARS.length)]).join("");
      const snap = await withTimeout(fbDb.ref(place(c)).once("value"));
      if (!snap.exists()) break;
    }
    await withTimeout(fbDb.ref(place(c)).set(fbPlain({ v: 1, created: Date.now(), name: pack.name, white: pack.white, black: pack.black })));
    return c;
  });
  saveSent([...keep, { code, t: Date.now() }]);
  return code;
}

/** Toglie il mazzo dal servizio: il codice smette di funzionare. */
async function retractDeckCode(code) {
  initNet();
  if (fbDb) {
    let done = false, last = null;
    for (const place of DECK_PLACES) {
      try { await withTimeout(fbDb.ref(place(code)).remove()); done = true; } catch (e) { last = e; if (!isDenied(e)) throw e; }
    }
    if (!done && last) throw last;
  }
  saveSent(sentDecks().filter((x) => x.code !== code));
}

/** Scarica il mazzo del codice e lo salva come mazzo nuovo. @returns {Promise<{id: string, name: string, w: number, b: number}>} */
async function receiveDeck(raw) {
  const code = String(raw).toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (code.length !== DECK_CODE_LEN) throw new Error(`Il codice ha ${DECK_CODE_LEN} caratteri.`);
  initNet();
  if (!fbDb) throw new Error("Serve la rete: il servizio non è disponibile su questo telefono.");
  // Il mazzo può stare in uno dei due posti: si guarda in entrambi. Se in nessuno si può nemmeno leggere, è un problema di permessi.
  let v = null, read = false, denied = null;
  for (const place of DECK_PLACES) {
    try {
      const got = (await withTimeout(fbDb.ref(place(code)).once("value"))).val();
      read = true;
      if (got) { v = got; break; }
    } catch (e) { if (!isDenied(e)) throw e; denied = e; }
  }
  if (!v && !read && denied) throw denied;
  if (!v || typeof v !== "object") throw new Error("Codice non trovato. Controlla di averlo scritto giusto.");
  if (Date.now() - Number(v.created || 0) > DECK_SHARE_DAYS * 864e5) throw new Error("Codice scaduto: chiedi di crearne uno nuovo.");
  const list = (x) => (Array.isArray(x) ? x : x && typeof x === "object" ? Object.values(x) : []);
  const x = loadCustom();
  const name = String(v.name || "").replace(/\s+/g, " ").trim().slice(0, 30) || "Mazzo ricevuto";
  const id = `m${Date.now().toString(36)}`;
  const seen = new Set();
  let w = 0, b = 0;
  const add = (text0, cat0, wantBlack, hum0 = undefined) => {
    const text = normBlanks(String(text0 ?? "").replace(/\s+/g, " ").trim().slice(0, 200));
    if (!text || seen.has(text.toLowerCase()) || w + b >= DECK_SHARE_MAX) return;
    if (wantBlack || hasBlank(text)) {
      const t = text.includes("____") ? text : `${text} ____`;
      if (t.split("____").length - 1 > 3) return;
      seen.add(text.toLowerCase());
      x.black.push({ text: t, cat: blackCatFor(t), deck: id });
      b++;
    } else {
      seen.add(text.toLowerCase());
      x.white.push({ text, cat: validCat(cat0, "w") ? cat0 : defaultCat("w"), deck: id, ...(typeof hum0 === "string" ? { hum: cleanHum(hum0) } : {}) });
      w++;
    }
  };
  for (const c of list(v.white)) add(Array.isArray(c) ? c[0] : c?.text, Array.isArray(c) ? c[1] : c?.cat, false, Array.isArray(c) ? c[2] : c?.hum);
  for (const c of list(v.black)) add(Array.isArray(c) ? c[0] : c?.text ?? c, null, true);
  if (!w && !b) throw new Error("Il mazzo ricevuto è vuoto.");
  x.decks.push({ id, name, use: true });
  saveCustom(x);
  return { id, name, w, b };
}

// ---- Condividere i mazzi in stanza (scelta dell'ospite, spenta all'inizio). L'ospite carica i suoi mazzi personali accesi con lo stesso
// servizio dei codici (sendDeckCode) e la stanza dice a tutti nome, codice e numero di carte; chi non li ha li salva sul proprio telefono.
// Il mazzo Base ce l'hanno tutti e non viaggia. I codici si ritirano quando si spegne o si chiude la stanza.
/** @type {Map<string, {sig: string, code: string, name: string, w: number, b: number}>} */
const shareCache = new Map();
let shareBusy = false, shareDirty = false;
/** I mazzi che l'ospite può dare: personali, accesi, con delle carte. */
function shareableDecks() {
  const { orig, mine } = allCards();
  return decksList().filter((d) => !d.official && d.use && deckPool(d, orig, mine).length > 0);
}
function stopShare() {
  for (const hit of shareCache.values()) retractDeckCode(hit.code).catch(() => {});
  shareCache.clear();
}
/** Allinea la stanza ai mazzi accesi: carica quelli nuovi o cambiati, ritira quelli spenti. `force`: anche se la stanza non lo sa ancora (appena acceso). */
async function syncShare(force = false) {
  if (!hostRoom) return;
  if (!force && !online?.state?.share) return;
  if (shareBusy) { shareDirty = true; return; }
  shareBusy = true;
  try {
    const before = (online?.state?.share?.decks ?? []).map((d) => d.code);
    const list = [];
    for (const dk of shareableDecks()) {
      const pack = packOf(dk);
      const sig = sha256Hex(JSON.stringify(pack));
      let hit = shareCache.get(dk.id);
      if (!hit || hit.sig !== sig) {
        if (hit) retractDeckCode(hit.code).catch(() => {});
        const code = await sendDeckCode(pack);
        hit = { sig, code, name: pack.name, w: pack.white.length, b: pack.black.length };
        shareCache.set(dk.id, hit);
      }
      list.push({ name: hit.name, code: hit.code, w: hit.w, b: hit.b });
    }
    const live = new Set(list.map((d) => d.code));
    for (const [id, hit] of [...shareCache]) if (!live.has(hit.code)) { retractDeckCode(hit.code).catch(() => {}); shareCache.delete(id); }
    if (JSON.stringify(list) !== JSON.stringify(online?.state?.share?.decks ?? null)) netSend({ type: "setShare", on: true, decks: list });
    // Codici di una stanza ripresa dopo la chiusura dell'app (la cache era vuota): non servono più.
    for (const c of before) if (!live.has(c)) retractDeckCode(c).catch(() => {});
  } catch (e) {
    toast(shareError(e), "err");
    stopShare();
    netSend({ type: "setShare", on: false });
  } finally {
    shareBusy = false;
    if (shareDirty) { shareDirty = false; syncShare(); }
  }
}
function setShare(/** @type {boolean} */ on) {
  if (!on) { stopShare(); netSend({ type: "setShare", on: false }); return; }
  netSend({ type: "setShare", on: true, decks: [] });
  syncShare(true);
}
const shareHint = (/** @type {any} */ share) => !share
  ? "Spento: gli altri giocano con i tuoi mazzi ma non li ricevono."
  : share.decks.length
    ? `Gli altri vedono ${share.decks.length === 1 ? "il tuo mazzo" : `i tuoi ${share.decks.length} mazzi`} personali in sala e possono salvarli sul loro telefono. Si ritirano quando chiudi la stanza.`
    : "Acceso, ma non hai mazzi personali accesi da condividere (il Base ce l'hanno tutti).";
/** Per chi non è l'ospite: i mazzi che l'ospite condivide, con «Salva sul mio telefono» (o «Già sul tuo telefono» se ce l'ha già). */
function sharedDecksBox(/** @type {any} */ st) {
  const list = st.share?.decks;
  if (!list?.length) return null;
  const { orig, mine } = allCards();
  const have = decksList().filter((d) => !d.official).map((d) => {
    const cs = deckPool(d, orig, mine);
    return { name: d.name.toLowerCase(), w: cs.filter((c) => c.color === "w").length, b: cs.filter((c) => c.color === "b").length };
  });
  const rows = list.map((d) => {
    const there = have.some((h) => h.name === d.name.toLowerCase() && h.w === d.w && h.b === d.b);
    const btn = el("button", { type: "button", class: "ghost sm", disabled: there }, there ? "Già sul tuo telefono" : "Salva sul mio telefono");
    btn.onclick = async () => {
      btn.disabled = true; btn.textContent = "Salvo…";
      try {
        const r = await receiveDeck(d.code);
        Sound.play("saved");
        toast(`Mazzo «${r.name}» salvato: ${nBianche(r.w)}, ${nNere(r.b)}`, "ok");
        btn.textContent = "Già sul tuo telefono";
      } catch (e) {
        toast(shareError(e), "err");
        btn.disabled = false; btn.textContent = "Salva sul mio telefono";
      }
    };
    return el("div", { class: "sd-row" },
      el("span", { class: "sd-t" }, el("b", {}, d.name), el("small", {}, countText(d.w, d.b))), btn);
  });
  return el("div", { class: "rules-card shared-decks" },
    el("span", { class: "label" }, "Mazzi dell'ospite"),
    el("p", { class: "hidden-msg" }, "L'ospite gioca con questi mazzi. Se non li hai, puoi salvarli sul tuo telefono."),
    ...rows);
}

async function copyText(text, okMsg, field = null) {
  // Nell'app Android gli appunti li dà il telefono (la copia della pagina nella WebView non è sempre permessa).
  try { if (window.AndroidBridge?.copyText && window.AndroidBridge.copyText(text)) { toast(okMsg, "ok"); return; } } catch { /* ripiego sotto */ }
  try { await navigator.clipboard.writeText(text); toast(okMsg, "ok"); return; } catch { /* ripiego sotto */ }
  const box = field ?? el("textarea", { readonly: "", style: "position:fixed;opacity:0;pointer-events:none" });
  if (!field) { box.value = text; document.body.append(box); }
  box.focus(); box.select();
  let ok = false;
  try { ok = document.execCommand("copy"); } catch { ok = false; }
  if (!field) box.remove();
  toast(ok ? okMsg : "Tieni premuto sul testo, poi copia", ok ? "ok" : "info");
}

// "Ricevi mazzo": si scrive il codice, il mazzo arriva come mazzo nuovo.
function openReceiveSheet() {
  let bg;
  const close = () => closeSheet(bg);
  const input = el("input", { type: "text", class: "code-input", maxlength: "10", autocapitalize: "characters", autocomplete: "off",
    spellcheck: "false", inputmode: "text", placeholder: "K7M2QX", "aria-label": "Codice del mazzo" });
  const msg = el("p", { class: "hidden-msg", role: "status" }, "Scrivi il codice di 6 caratteri che ti hanno mandato.");
  const go = el("button", { type: "button", class: "primary" }, "Ricevi il mazzo");
  const run = async () => {
    go.disabled = true; go.textContent = "Cerco il mazzo…"; msg.classList.remove("err");
    try {
      const r = await receiveDeck(input.value);
      close();
      cardsView.deck = r.id; cardsView.tab = "white"; cardsView.cat = "Tutte"; cardsView.q = "";
      Sound.play("saved");
      toast(`Mazzo «${r.name}» ricevuto: ${nBianche(r.w)}, ${nNere(r.b)}`, "ok");
      cardsScreen();
    } catch (e) {
      msg.textContent = shareError(e); msg.classList.add("err");
      go.disabled = false; go.textContent = "Ricevi il mazzo";
    }
  };
  go.onclick = run;
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") run(); });
  bg = openSheet({ title: "Ricevi un mazzo", body: [input, msg], actions: [cancelBtn(close), go] });
  input.focus({ preventScroll: true });
}

// Condividi o importa. Per un altro telefono: un codice. Per il testo: una frase per riga (con ____ per la nera), nei due sensi.
function openPackSheet(dk, deckId) {
  let bg;
  const close = () => closeSheet(bg);
  const packText = () => {
    const p = packOf(dk);
    return [...p.white.map((c) => c[0]), ...p.black].map((t) => String(t).replace(/\s+/g, " ").trim()).filter(Boolean).join("\n");
  };

  // Codice per un altro telefono.
  const codeArea = el("div", { class: "code-area" });
  const retract = async (code) => {
    try { await retractDeckCode(code); toast("Codice ritirato", "ok"); showStart(); } catch (e) { toast(shareError(e), "err"); }
  };
  const showCode = (code) => codeArea.replaceChildren(
    el("div", { class: "code-big", "aria-label": `Codice ${code.split("").join(" ")}` }, code),
    el("p", { class: "hidden-msg" }, "Mandalo con un messaggio. Sull'altro telefono: Mazzi, Ricevi mazzo. Dura 14 giorni."),
    el("div", { class: "actions" },
      el("button", { type: "button", class: "ghost", onclick: () => retract(code) }, "Ritira il codice"),
      el("button", { type: "button", class: "primary", onclick: () => copyText(code, "Codice copiato") }, "Copia il codice")));
  const make = async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true; btn.textContent = "Carico il mazzo…";
    try { showCode(await sendDeckCode(packOf(dk))); } catch (e) { showStart(shareError(e)); }
  };
  function showStart(problem = "") {
    codeArea.replaceChildren(...[
      el("p", { class: "hidden-msg" }, "Crea un codice di 6 caratteri e mandalo con un messaggio: l'altro telefono lo scrive e riceve il mazzo."),
      problem ? el("p", { class: "hidden-msg err", role: "alert" }, problem) : null,
      el("button", { type: "button", class: "primary", onclick: make }, "Crea il codice"),
    ].filter(Boolean));
  }
  showStart();

  // Testo.
  const exportBox = el("textarea", { class: "pack-text", rows: "5", readonly: "", "aria-label": "Frasi del mazzo",
    placeholder: "Nessuna carta in questo mazzo" });
  exportBox.value = packText();
  const copy = () => { if (!exportBox.value) { toast("Il mazzo è vuoto", "warn"); return; } copyText(exportBox.value, "Frasi copiate", exportBox); };
  const long = exportBox.value.length > LONG_TEXT;
  const pasteIn = el("textarea", { class: "pack-text", rows: "5", placeholder: "Una frase per riga\nCon ____ diventa una nera",
    "aria-label": "Frasi da incollare" });
  bg = openSheet({
    title: `Mazzo ${dk.name}`,
    body: [
      el("span", { class: "label" }, "A un altro telefono"),
      codeArea,
      el("span", { class: "label" }, "Come testo"),
      long ? el("p", { class: "hidden-msg" }, `Sono ${exportBox.value.length.toLocaleString("it-IT")} caratteri: in un messaggio rischiano di essere tagliati. Meglio il codice.`) : null,
      exportBox,
      el("div", { class: "actions" }, el("button", { type: "button", class: "ghost", onclick: copy }, "Copia le frasi")),
      el("span", { class: "label" }, "Incolla"),
      pasteIn,
      el("p", { class: "hidden-msg" }, "Una frase per riga. Con ____ diventa una nera, senza diventa una bianca."),
    ],
    actions: [cancelBtn(close), primaryBtn("Aggiungi le carte", () => { const t = pasteIn.value; close(); importPack(t, deckId); })],
  });
}

// Elimina un mazzo personale: le sue carte passano in "Senza mazzo".
function deleteDeck(dk) {
  askConfirm(`Eliminare il mazzo "${dk.name}"? Le sue carte passano in Senza mazzo.`, () => {
    const x = loadCustom();
    x.decks = x.decks.filter((y) => y.id !== dk.id);
    for (const c of [...x.white, ...x.black]) if (c.deck === dk.id) c.deck = "senza";
    saveCustom(x);
    cardsView.deck = null;
    cardsScreen();
  });
}

// ---- Fogli di gestione: un solo modello per tutti.
// Ogni foglio ha: titolo, contenuto, e in fondo "Annulla" a sinistra e l'azione principale a destra.
// I menu di carte e mazzi usano la stessa lista di azioni, con "Annulla" a tutta larghezza.
function openSheet({ title, body = [], actions = [] }) {
  const bg = el("div", { class: "sheet-bg", onclick: (e) => { if (e.target === bg && downTarget === bg) closeSheet(bg); } },
    el("div", { class: "sheet card-form" },
      el("p", { class: "label" }, title),
      ...body,
      el("div", { class: "actions" }, ...actions)));
  document.body.append(bg);
  return bg;
}
const cancelBtn = (fn) => el("button", { type: "button", class: "ghost", onclick: fn }, "Annulla");
const primaryBtn = (label, fn) => el("button", { type: "button", class: "primary", onclick: fn }, label);
// Lista di azioni: ogni voce chiude il foglio e poi esegue l'azione.
function actionList(items, close) {
  return el("div", { class: "action-list" }, items.filter(Boolean).map((it) => el("button", {
    type: "button", class: it.danger ? "danger" : "",
    onclick: () => { close(); it.run(); },
  }, it.label)));
}
// Menu: una lista di azioni e "Annulla". Ogni voce chiude il foglio prima di agire.
function openMenu(title, items, extra = []) {
  let bg;
  const close = () => closeSheet(bg);
  bg = openSheet({ title, body: [actionList(items, close), ...extra], actions: [cancelBtn(close)] });
}

// Conferma dentro la pagina: confirm() del browser non funziona nelle anteprime.
function askConfirm(text, yes, label = "Elimina") {
  let bg;
  const close = () => closeSheet(bg);
  bg = openSheet({ title: text, actions: [cancelBtn(close), primaryBtn(label, () => { close(); yes(); })] });
}

// keep: ridisegno dentro la stessa schermata (ricerca, filtri, tab): la pagina resta dov'è.
// Senza keep (apertura di un mazzo, ritorno indietro) si riparte dall'alto.
function cardsScreen(opts = {}) {
  game = null;
  still("cards");
  document.body.classList.remove("in-game");
  dropGameOverlays();
  clearTimeout(botTimer); clearTimeout(judgeTimer); clearTimeout(roundTimer); roundTimer = null;
  if (!opts.keep) window.scrollTo(0, 0);
  // Ridisegnando la schermata il browser può spostare la pagina (il cursore nella ricerca lo fa): rimetto la posizione.
  const keepY = window.scrollY;
  const v = cardsView;
  if (!v.deck || !decksList().some((x) => x.id === v.deck)) { v.deck = null; renderDecks(); }
  else renderDeck(v.deck, !!opts.partial);
  if (opts.keep) window.scrollTo(0, keepY);
}

// Schermata dei mazzi: una anteprima per mazzo, con il conteggio e due carte di esempio.
// Una carta bianca vera del mazzo, mostrata mentre esce dalla scatola.
function sampleCard(cards) {
  const whites = cards.filter((c) => c.color === "w");
  return whites.length ? whites[Math.floor(Math.random() * whites.length)].text : "";
}

function renderDecks() {
  const v = cardsView;
  const { orig, mine } = allCards();
  // Stesse tessere della scelta dei mazzi in Locale e Online. Il tocco apre il mazzo; la spunta in alto lo accende o lo spegne.
  const tile = (dk) => {
    const cards = deckPool(dk, orig, mine);
    const nW = cards.filter((c) => c.color === "w").length;
    const nB = cards.filter((c) => c.color === "b").length;
    const go = () => { v.deck = dk.id; v.tab = "white"; v.cat = "Tutte"; v.q = ""; cardsScreen(); };
    const open = el("button", { type: "button", class: "dpk mg" + (dk.use ? " on" : ""), "aria-label": `Apri il mazzo ${dk.name}`, onclick: go },
      deckStack(dk.name),
      el("span", { class: "dpk-name display" }, dk.name),
      el("span", { class: "dpk-count" }, countText(nW, nB)),
      deckUseText(dk.id) ? el("span", { class: "dpk-use" }, deckUseText(dk.id).replace(/ · \d+ round$/, "")) : null);
    const label = (on) => `${dk.name}: ${on ? "in partita" : "escluso"}. Tocca per cambiare`;
    const toggle = el("button", { type: "button", class: "dpk-toggle", "aria-pressed": String(dk.use), "aria-label": label(dk.use),
      onclick: () => {
        toggleDeck(dk.id, () => {
          const on = !!decksList().find((x) => x.id === dk.id)?.use;
          open.classList.toggle("on", on);
          toggle.setAttribute("aria-pressed", String(on));
          toggle.setAttribute("aria-label", label(on));
        });
        Sound.play("flip");
      } }, el("span", { class: "dpk-tick", "aria-hidden": "true" }, "✓"));
    return el("div", { class: "dpk-wrap" + (dk.official ? " base" : "") }, open, toggle);
  };
  const extra = (icon, name, hint, run) => el("div", { class: "dpk-wrap" },
    el("button", { type: "button", class: "dpk dpk-new", onclick: run },
      el("span", { class: "dpk-plus", "aria-hidden": "true" }, icon),
      el("span", { class: "dpk-name display" }, name),
      el("span", { class: "dpk-count" }, hint)));
  app.replaceChildren(el("section", { class: "cards-screen" },
    el("div", { class: "subhead" },
      el("button", { type: "button", class: "ghost back", onclick: () => { homeTab = "home"; setup(); } }, "← Home"),
      el("div", { class: "head-row" }, el("h2", { class: "display" }, "Mazzi"))),
    el("p", { class: "hidden-msg" }, "Tocca un mazzo per modificarne le carte. La spunta decide se entra nelle partite."),
    el("div", { class: "dpk-grid" }, [
      ...decksList().map(tile),
      extra("+", "Nuovo mazzo", "Crealo da zero", () => openDeckForm(null, (id) => { cardsView.deck = id; cardsScreen(); })),
      extra("↓", "Ricevi mazzo", "Con un codice", openReceiveSheet),
      extra("⇄", "Prova frasi", "Nere e bianche a scelta", frasiScreen),
    ])));
}

// Dentro un mazzo. Tocco su una carta: la modifica. Tenerla premuta: la elimina (o la nasconde, per le ufficiali).
// Il pulsante + aggiunge una carta. "Opzioni" raccoglie tutto ciò che riguarda il mazzo.
// ---- Filtro e equilibrio del mazzo -------------------------------------------------------------------------------------------------
// I tipi di umorismo di una carta bianca della lista: quelli scelti, oppure dedotti dalle parole (come fa il gioco).
const humorsOf = (c) => [...cardHumor({ hum: c.hum, text: c.text })].map((ch) => HUMOR_BY_CODE[ch]).filter(Boolean);
const HUM_NONE = "nessuno";   // nel filtro: le carte senza nessun umorismo
const HUM_COLOR = { ignorante: "#c4502a", forbito: "#2f6fa3", sessuale: "#c0397f", cupo: "#5f5a52", assurdo: "#7a4fb0", scorretto: "#b8862b", satirico: "#2f8f7f", nerd: "#3d5a80", [HUM_NONE]: ORIG_COLOR };
/** Le carte che l'elenco mostra: tipo (bianche o nere), categoria, umorismo (solo bianche) e ricerca. */
function deckList(pool, v) {
  const color = v.tab === "black" ? "b" : "w";
  let list = pool.filter((c) => c.color === color);
  if (v.cat !== "Tutte") list = list.filter((c) => c.cat === v.cat);
  if (color === "w" && v.hum?.length) list = list.filter((c) => { const t = humorsOf(c); return v.hum.some((h) => (h === HUM_NONE ? t.length === 0 : t.includes(h))); });
  const q = (v.q ?? "").trim().toLowerCase();
  if (q) list = list.filter((c) => c.text.toLowerCase().includes(q));
  return list;
}
const FILTER_ICON = `<svg ${CAT_ICON_ATTRS}><path d="M3.5 5h17l-6.5 7.6V19l-4 1.6v-8z"/></svg>`;
const catIconNode = (html) => { const n = svgNode(html); n.setAttribute("class", "cat-ico"); return n; };
/** Il pulsante accanto alla ricerca: apre il foglio del filtro; con un filtro acceso si colora e mostra quanti sono. */
function filterButton(pool, v, refresh) {
  const active = (v.cat !== "Tutte" ? 1 : 0) + (v.tab === "black" ? 0 : v.hum.length);
  const btn = el("button", { type: "button", class: "filter-btn", "aria-label": active ? `Filtro e equilibrio, ${active} attiv${active === 1 ? "o" : "i"}` : "Filtro e equilibrio del mazzo",
    "aria-pressed": String(active > 0), onclick: () => openFilterSheet(pool, v, refresh) }, catIconNode(FILTER_ICON));
  if (active) btn.append(el("span", { class: "filter-n", "aria-hidden": "true" }, String(active)));
  return btn;
}
/**
 * Foglio del filtro: per ogni tipo di carta e per ogni umorismo, quante carte ci sono e che parte del mazzo sono, così si vede che cosa
 * manca (più Soggetti? più Azioni? più Frasi?). Toccando una riga si filtra l'elenco (la categoria una alla volta, gli umorismi anche più insieme).
 */
function openFilterSheet(pool, v, refresh) {
  const color = v.tab === "black" ? "b" : "w";
  const all = pool.filter((c) => c.color === color);
  let bg;
  const box = el("div", { class: "fsheet" });
  const more = primaryBtn("", () => closeSheet(bg));
  const row = (label, n, color, pressed, onclick, icon) => {
    const share = all.length ? n / all.length : 0;
    return el("button", { type: "button", class: "frow", "aria-pressed": String(pressed), onclick },
      icon ?? el("span", { class: "frow-dot", style: `background:${color}` }),
      el("span", { class: "frow-name" }, label),
      el("span", { class: "frow-n" }, `${n} · ${Math.round(share * 100)}%`),
      el("span", { class: "frow-bar", "aria-hidden": "true" }, el("i", { style: `width:${Math.max(n ? 2 : 0, Math.round(share * 100))}%;background:${color}` })));
  };
  // "Più carte / meno carte": non c'è un numero giusto, ma si vede subito dove il mazzo pende.
  const hint = (items) => {
    const sorted = [...items].sort((x, y) => y[1] - x[1]);
    if (sorted.length < 2 || sorted[0][1] === sorted[sorted.length - 1][1]) return null;
    const low = sorted.filter((x) => x[1] === sorted[sorted.length - 1][1]).map((x) => x[0]).join(", ");
    return el("p", { class: "hidden-msg" }, `Più carte: ${sorted[0][0]} (${sorted[0][1]}). Meno carte: ${low} (${sorted[sorted.length - 1][1]}).`);
  };
  const paint = () => {
    const cats = catsOf(color).map((name) => [name, all.filter((c) => c.cat === name).length]);
    const kids = [
      el("span", { class: "label" }, color === "w" ? "Tipo di carta" : "Carte nere, per numero di risposte"),
      ...cats.map(([name, n]) => row(name, n, catColor(name), v.cat === name, () => { v.cat = v.cat === name ? "Tutte" : name; paint(); refresh(); }, catIcon(name, "cat-ico frow-ico"))),
      hint(cats),
    ];
    if (color === "w") {
      const types = Object.keys(HUMORS).map((t) => [t, all.filter((c) => humorsOf(c).includes(t)).length]);
      const none = all.filter((c) => humorsOf(c).length === 0).length;
      const toggle = (key) => { v.hum = v.hum.includes(key) ? v.hum.filter((x) => x !== key) : [...v.hum, key]; paint(); refresh(); };
      kids.push(
        el("span", { class: "label" }, "Umorismo · una carta può averne più di uno"),
        ...types.map(([t, n]) => row(HUMORS[t].nome, n, HUM_COLOR[t], v.hum.includes(t), () => toggle(t))),
        row("Nessuno", none, HUM_COLOR[HUM_NONE], v.hum.includes(HUM_NONE), () => toggle(HUM_NONE)),
        hint(types.map(([t, n]) => [HUMORS[t].nome, n])));
    }
    box.replaceChildren(...kids.filter(Boolean));
    more.textContent = `Mostra ${nCarte(deckList(pool, v).length)}`;
  };
  const clear = () => { v.cat = "Tutte"; v.hum = []; paint(); refresh(); };
  bg = openSheet({ title: `Filtro e equilibrio · ${nCarte(all.length)}`, body: [box], actions: [el("button", { type: "button", class: "ghost", onclick: clear }, "Azzera"), more] });
  paint();
}

function renderDeck(deckId, partial = false) {
  const v = cardsView;
  const dk = decksList().find((x) => x.id === deckId);
  const { orig, mine } = allCards();
  const pool = deckPool(dk, orig, mine);
  const color = v.tab === "black" ? "b" : "w";
  if (v.humFor !== deckId) { v.hum = []; v.humFor = deckId; }   // il filtro per umorismo vale per un mazzo alla volta
  const list = deckList(pool, v);
  const count = (c) => pool.filter((x) => x.color === c).length;
  // Ridisegna solo l'elenco: la barra di ricerca e l'intestazione restano dove sono.
  const refresh = () => cardsScreen({ keep: true, partial: true });

  const tile = (c) => {
    const held = { v: false };
    const node = el("button", { type: "button", class: `pcard ${c.color === "w" ? "w" : "b"}`, style: `--cat:${catColor(c.cat)}`,
      onclick: () => { if (!held.v) openCardForm({ card: c, done: refresh }); } },
      c.color === "w" ? null : el("span", { class: "cat-mark" }, catIcon(c.cat)),   // le bianche non hanno il logo trasparente sullo sfondo
      el("span", { class: "txt" }, c.text),
      el("span", { class: "tag" }, catIcon(c.cat), el("span", {}, c.cat)));
    attachHold(node, () => { held.v = true; Sound.play("flip"); cardActions(c, () => cardsScreen({ keep: true })); }, held);
    return node;
  };

  const search = el("input", { type: "search", class: "card-search", placeholder: "Cerca una carta", "aria-label": "Cerca tra le carte",
    oninput: (e) => { v.q = e.target.value; refresh(); } });
  search.value = v.q ?? "";
  const tabBtn = (id, label) => el("button", { type: "button", "aria-pressed": String(v.tab === id),
    onclick: () => { v.tab = id; v.cat = "Tutte"; refresh(); } }, label);
  const catBtn = (name) => el("button", { type: "button", class: "chip", "aria-pressed": String(v.cat === name),
    onclick: () => { v.cat = name; refresh(); } }, name === "Tutte" ? null : catIcon(name, "cat-ico chip-ico"), name);

  const shell = el("div", { class: "deck-shell", "data-deck": deckId },
    el("div", { class: "topbar" },
      el("button", { type: "button", class: "ghost", onclick: () => { v.deck = null; cardsScreen(); } }, "← Mazzi"),
      el("button", { type: "button", class: "ghost", "aria-label": "Opzioni del mazzo", onclick: () => deckMenu(dk, deckId) }, "Opzioni")),
    el("div", { class: "deck-title" },
      el("h2", { class: "display" }, dk.name),
      el("span", { class: "label" }, dk.official ? `Carte ufficiali · ${nBianche(count("w"))} · ${nNere(count("b"))}` : `${nBianche(count("w"))} · ${nNere(count("b"))}`)),
    el("div", { class: "searchrow" }, search, filterButton(pool, v, refresh)));

  const body = el("div", { class: "deck-body" },
    el("div", { class: "tabs", role: "group", "aria-label": "Tipo di carta" }, tabBtn("white", `Bianche`), tabBtn("black", `Nere`)),
    el("div", { class: "chips", role: "group", "aria-label": "Categorie" }, ["Tutte", ...catsOf(color)].map(catBtn)),
    list.length
      ? gridNode(list.map(tile))
      : el("p", { class: "hidden-msg" }, pool.length ? "Nessuna carta con questo filtro."
        : dk.official ? "Nessuna carta." : "Il mazzo è vuoto. Premi + per aggiungere una carta."));

  // Pulsante per aggiungere: sempre in basso a destra, come in tutte le schermate di gestione.
  const fab = el("button", { type: "button", class: "fab", "aria-label": "Nuova carta",
    onclick: () => openCardForm({ deckId, done: (c) => { v.tab = c === "b" ? "black" : "white"; v.cat = "Tutte"; v.q = ""; cardsScreen(); } }) }, "+");

  const current = /** @type {HTMLElement|null} */ (app.querySelector(".deck-shell"));
  if (partial && current && current.dataset.deck === deckId) {
    app.querySelector(".deck-body").replaceWith(body);
    current.querySelector(".filter-btn")?.replaceWith(filterButton(pool, v, refresh));   // il numero dei filtri accesi segue le scelte
    if (fastScroll && fastScroll.node.isConnected) fastScroll.setCount(list.length);
  } else {
    app.replaceChildren(el("section", { class: "cards-screen" }, shell, body, fab, fastScrollNode()));
    if (fastScroll) fastScroll.setCount(list.length);
  }
}

// Pressione lunga su una carta: la tua si elimina; un'ufficiale si nasconde, o si ripristina se modificata.
function cardActions(c, refresh) {
  const edited = !c.mine && hasOverride(c.id);
  openMenu(c.color === "w" ? "Carta bianca" : "Carta nera", [
    c.mine
      ? { label: "Elimina", danger: true, run: () => deleteCard(c, refresh) }
      : { label: "Nascondi", danger: true, run: () => hideOfficial(c.id, refresh) },
    edited ? { label: "Ripristina l'originale", run: () => { resetOverride(c.id); refresh(); } } : null,
  ]);
}

const hasOverride = (id) => { const d = loadCustom(); return id in d.textOverride || id in d.catOverride || id in d.humOverride || id in d.hidden; };
function resetOverride(id) {
  const d = loadCustom();
  delete d.textOverride[id];
  delete d.catOverride[id];
  delete d.humOverride[id];
  delete d.hidden[id];
  saveCustom(d);
}
// Una carta ufficiale eliminata sparisce dalle liste e dalle partite locali; si può ripristinare.
function hideOfficial(id, refresh) {
  const d = loadCustom();
  d.hidden[id] = true;
  saveCustom(d);
  toast("Carta eliminata", "ok");
  refresh();
}

function applyCat(c, name) {
  if (c.color !== "w" || !validCat(name, "w")) return;
  const d = loadCustom();
  if (c.mine) (c.color === "w" ? d.white : d.black)[c.idx].cat = name;
  else d.catOverride[c.id] = name;
  saveCustom(d);
}

function deleteCard(c, refresh) {
  askConfirm("Eliminare questa carta?", () => deleteCardNow(c, refresh));
}
function deleteCardNow(c, refresh) {
  const d = loadCustom();
  (c.color === "w" ? d.white : d.black).splice(c.idx, 1);
  saveCustom(d);
  refresh();
}

// Una scheda sola per carta: nuova (bianca o nera) o modifica. Nera: la categoria segue gli spazi ____.
// Bianca: si sceglie la categoria.
/** @param {{card?: any, deckId?: string, done?: (color?: string) => void}} [opts] */
function openCardForm({ card = null, deckId = "senza", done = () => {} } = {}) {
  let color = card ? card.color : "w";
  let catVal = card ? card.cat : catsOf("w")[0];
  const txt = el("textarea", { maxlength: "200", rows: "3", placeholder: "Scrivi la carta…", "aria-label": "Testo della carta" });
  if (card) txt.value = card.text;

  const catRow = el("div", { class: "card-cats", role: "group", "aria-label": "Categoria" });
  const paintCats = () => catRow.replaceChildren(...catsOf("w").map((n) => el("button", {
    type: "button", class: "chip", "aria-pressed": String(n === catVal), onclick: () => { catVal = n; paintCats(); },
  }, catIcon(n, "cat-ico chip-ico"), n)));

  // Umorismo (solo bianche): i bot pescano e giocano più volentieri le carte del loro tipo. "Auto" lo deduce dalle parole; altrimenti si
  // scelgono uno o più tipi (il primo scelto conta di più), o nessuno. Una carta ufficiale parte da quello scelto nel mazzo.
  const official = !!card && !card.mine;
  const typeNames = (hum) => [...String(hum ?? "")].map((ch) => HUMOR_BY_CODE[ch]).filter(Boolean);
  const HUM_TYPES = Object.keys(HUMORS);
  /** @type {string[]|null} */
  let humVal = null;
  if (card && card.color === "w") {
    if (official) humVal = typeNames(card.hum);
    else if (typeof card.hum === "string") humVal = typeNames(card.hum);
  }
  const humLabel = el("span", { class: "label" }, "Umorismo · per i bot, anche più di uno");
  const humRow = el("div", { class: "card-cats", role: "group", "aria-label": "Umorismo" });
  const humNote = el("p", { class: "hidden-msg", "aria-live": "polite" });
  const humList = (names) => names.map((t) => HUMORS[t].nome.toLowerCase()).join(", ");
  const paintHumNote = () => {
    if (humVal === null) {
      const g = typeNames(guessHumor(txt.value));
      humNote.textContent = `Dedotto dalle parole: ${g.length ? humList(g) : "nessuno"}. Tocca uno o più tipi per sceglierli tu.`;
    } else {
      humNote.textContent = humVal.length
        ? `Piace ai bot con umorismo ${humList(humVal)}. ${humVal.length > 1 ? "Il primo scelto conta di più." : "Se ci sta in più categorie, tocca anche gli altri tipi."}`
        : "Nessun umorismo: i bot la giocano solo se non hanno di meglio.";
    }
  };
  const paintHum = () => {
    const toggle = (t) => { humVal = !humVal ? [t] : humVal.includes(t) ? humVal.filter((x) => x !== t) : [...humVal, t]; paintHum(); };
    humRow.replaceChildren(
      ...(official ? [] : [el("button", { type: "button", class: "chip", "aria-pressed": String(humVal === null), onclick: () => { humVal = null; paintHum(); } }, "Auto")]),
      ...HUM_TYPES.map((t) => {
        const at = humVal ? humVal.indexOf(t) : -1;
        // Con due o più tipi scelti, un numero sul chip dice l'ordine: il primo conta di più.
        return el("button", { type: "button", class: "chip", "aria-pressed": String(at >= 0), ...(at >= 0 && humVal.length > 1 ? { "data-n": String(at + 1) } : {}), onclick: () => toggle(t) }, HUMORS[t].nome);
      }));
    paintHumNote();
  };

  // Il tipo si sceglie solo per le carte nuove: in modifica resta quello della carta.
  const colorSeg = el("div", { class: "seg", role: "group", "aria-label": "Tipo di carta", hidden: card ? "" : null });
  const paintColor = () => colorSeg.replaceChildren(...[["w", "Bianca"], ["b", "Nera"]].map(([k, label]) => el("button", {
    type: "button", class: "chip", "aria-pressed": String(color === k), onclick: () => { color = k; paintColor(); update(); },
  }, label)));

  // Suggerimenti in tempo reale (stile T9).
  const hints = el("div", { class: "spell-hints", "aria-live": "polite" });
  const catNote = el("p", { class: "hidden-msg", "aria-live": "polite" });
  const pickHint = (word) => {
    const cur = txt.value;
    const m = cur.match(/[\p{L}'-]+$/u);
    const base = m ? cur.slice(0, cur.length - m[0].length) : cur;
    const cap = m && /^\p{Lu}/u.test(m[0]) ? word.charAt(0).toUpperCase() + word.slice(1) : word;
    txt.value = base + cap + " ";
    update();
    txt.focus({ preventScroll: true });
  };
  const update = () => {
    const word = currentWord(txt.value);
    if (SPELL) {
      const h = spellHints(SPELL, word);
      hints.replaceChildren(...h.items.map((w) =>
        el("button", { type: "button", class: h.exact ? "chip" : "chip fix", onclick: () => pickHint(w) }, h.exact ? w : `${w} ?`)));
    } else {
      hints.replaceChildren();
      loadSpell().then(() => update());
    }
    // Una bianca con lo spazio ____ diventa nera al salvataggio: lo si dice subito, mentre si scrive.
    const black = color === "b" || (hasBlank(txt.value) && !(card && !card.mine));
    catRow.hidden = black;
    humLabel.hidden = humRow.hidden = humNote.hidden = black;
    paintHumNote();
    catNote.hidden = !black && !hasBlank(txt.value);
    if (!black && hasBlank(txt.value)) catNote.textContent = "Le carte bianche ufficiali non possono avere lo spazio ____.";
    if (black) {
      const text = normBlanks(txt.value.replace(/\s+/g, " ").trim());
      const withBlank = text.includes("____") ? text : `${text} ____`.trim();
      const moved = color === "w" ? "Ha lo spazio ____: sarà salvata come carta nera. " : "";
      catNote.textContent = moved + (text ? `Categoria: ${blackCatFor(withBlank)}` : "Scrivi ____ dove va la risposta, fino a 3 volte.");
    }
  };
  txt.addEventListener("input", (e) => { if (e.inputType !== "deleteContentBackward") Sound.play("key"); update(); });

  const save = () => {
    const d = loadCustom();
    let text = normBlanks(txt.value.replace(/\s+/g, " ").trim());
    if (!text) { toast("Scrivi il testo della carta", "warn"); return; }
    // Bianca con lo spazio ____: le personali diventano nere, le ufficiali non si possono salvare così.
    if (color === "w" && hasBlank(text)) {
      if (card && !card.mine) { toast("Le carte bianche non possono avere lo spazio ____: crea una carta nera.", "warn"); Sound.play("error"); return; }
      color = "b";
      toast("Ha lo spazio ____: salvata come carta nera.", "info");
    }
    if (color === "b") {
      if (!text.includes("____")) text += " ____";
      if (text.split("____").length - 1 > 3) { toast("Una carta nera può avere al massimo 3 spazi", "warn"); return; }
    }
    const cat = color === "w" ? catVal : blackCatFor(text);
    // L'umorismo scelto (lettere): undefined = automatico, "" = nessuno. Le nere non ne hanno.
    const hum = color === "w" && humVal !== null ? humVal.map((t) => HUMOR_CODES[t]).join("") : undefined;
    if (!card) {
      (color === "w" ? d.white : d.black).push({ text, cat, deck: deckId, ...(hum !== undefined ? { hum } : {}) });
      Sound.play("saved");
    } else if (card.mine && card.color !== color) {
      // Era bianca ed è diventata nera: lascia le bianche e passa tra le nere, nello stesso mazzo.
      const [old] = d.white.splice(card.idx, 1);
      d.black.push({ text, cat, deck: old?.deck ?? deckId });
    } else if (card.mine) {
      const target = (card.color === "w" ? d.white : d.black)[card.idx];
      Object.assign(target, { text, cat });
      if (card.color === "w") { if (hum === undefined) delete target.hum; else target.hum = hum; }
    } else {
      // Ufficiale: si salvano solo testo, categoria e umorismo; l'originale resta intatto e si può ripristinare.
      d.textOverride[card.id] = text;
      if (card.color === "w") {
        d.catOverride[card.id] = cat;
        if (hum === (CARDS.white.find((c) => c.id === card.id)?.hum ?? "")) delete d.humOverride[card.id];   // uguale al mazzo: niente da ricordare
        else d.humOverride[card.id] = hum ?? "";
      }
    }
    saveCustom(d);
    closeSheet(bg);
    done(color);
  };
  const close = () => closeSheet(bg);
  paintColor();
  paintCats();
  paintHum();
  const bg = openSheet({
    title: !card ? "Nuova carta" : card.mine ? "Modifica carta" : "Modifica carta ufficiale",
    body: [colorSeg, txt, hints, catNote, catRow, humLabel, humRow, humNote],
    actions: [cancelBtn(close), primaryBtn("Salva", save)],
  });
  update();
  if (!card) txt.focus({ preventScroll: true });
}

// Testo semplice: una frase per riga. Con ____ è nera, senza è bianca.
function importLines(text, deckId = "senza") {
  const d = loadCustom();
  const seen = new Set([...d.white, ...d.black].map((c) => c.text.toLowerCase()));
  let added = 0;
  for (const raw of String(text).split(/\r?\n/)) {
    let t = raw.replace(/\s+/g, " ").trim();
    if (!t || t.startsWith("#")) continue;
    t = t.slice(0, 200);
    if (seen.has(t.toLowerCase())) continue;
    seen.add(t.toLowerCase());
    if (t.includes("____")) {
      if (t.split("____").length - 1 > 3) continue;
      d.black.push({ text: t, cat: blackCatFor(t), deck: deckId });
    } else {
      d.white.push({ text: t, cat: defaultCat("w"), deck: deckId });
    }
    added++;
  }
  saveCustom(d);
  toast(added === 1 ? "Importata 1 carta" : `Importate ${added} carte`, "ok");
  cardsScreen();
}

function importPack(text, deckId = "senza") {
  const trimmed = String(text).trim();
  if (trimmed && !trimmed.startsWith("{")) { importLines(trimmed, deckId); return; }
  let data;
  try { data = JSON.parse(text); } catch { toast("Pacchetto non valido", "err"); return; }
  if (!data || data.formato !== "cah-pacchetto") { toast("Non è un pacchetto di CAH", "err"); return; }
  const clean = (list, color) => (Array.isArray(list) ? list : []).slice(0, 300).map((c) => ({
    text: String(c?.text ?? "").replace(/\s+/g, " ").trim().slice(0, 200),
    cat: color === "b" ? blackCatFor(String(c?.text ?? "")) : (validCat(c?.cat, color) ? c.cat : defaultCat(color)),
    ...(color === "w" && typeof c?.hum === "string" ? { hum: cleanHum(c.hum) } : {}),
  })).filter((c) => c.text);
  const d = loadCustom();
  const same = (list, x) => list.some((y) => y.text === x.text && y.cat === x.cat);
  let added = 0;
  for (const c of clean(data.white, "w")) if (!same(d.white, c)) { d.white.push({ ...c, deck: deckId }); added++; }
  for (const c of clean(data.black, "b")) {
    if (!c.text.includes("____")) c.text += " ____";
    if (c.text.split("____").length - 1 > 3 || same(d.black, c)) continue;
    d.black.push({ ...c, deck: deckId }); added++;
  }
  saveCustom(d);
  toast(added === 1 ? "Importata 1 carta" : `Importate ${added} carte`, "ok");
  cardsScreen();
}

const readingMs = (n) => Math.min(60000, 15000 + 8000 * n);
const humanIds = () => game.players.filter((p) => !p.isBot).map((p) => p.id);
// Carte già uscite nelle partite locali di questa pagina: non si ripetono finché i mazzi non finiscono.
const localPool = { white: new Set(), black: new Set() };

// Chi deve guardare lo schermo adesso: chi deve giocare, o il Re.
function viewerFor() {
  if (online) return online.you;
  const humans = humanIds();
  if (game.phase === "playing") {
    return humans.find((id) => id !== game.judge.id && !game.submissions.has(id)) ?? humans[0];
  }
  return game.judge.isBot ? humans[0] : game.judge.id;
}

function step() {
  clearTimeout(botTimer); clearTimeout(judgeTimer); clearTimeout(roundTimer); roundTimer = null; cancelVeilStart();
  if (online) return render();   // online: il server decide tutto, la UI segue lo stato
  if (!game) return;
  if (game.phase === "playing") {
    scheduleLocalBots();
  } else if (game.phase === "judging" && game.judge.isBot) {
    armLocalJudge(practice ? PRACTICE_JUDGE_MS : BOT_JUDGE_VIEW_MS);   // il Re bot sfoglia e sceglie a passi, con il tempo di leggere (nel tutorial più svelto)
  }
  render();
}

// Chi guarda può tenere fermo il Re bot sulla combinazione che sta ascoltando (Leggi) o segnalando (Segnala): senza, la carta cambia sotto le dita.
// La pausa finisce da sé (HOLD_MAX_MS alla volta, HOLD_TURN_MS in tutto per turno) e finché si ascolta una frase il Re aspetta.
/** @type {{round: number, seq: number, until: number, spent: number}} */
let judgeHold = { round: -1, seq: -1, until: 0, spent: 0 };
const saidFrase = () => (Speech.speaking() ?? "").startsWith("frase:");
function armLocalJudge(/** @type {number} */ delay) {
  const seq = localGameSeq, round = game.round;
  judgeTimer = setTimeout(() => {
    if (!game || seq !== localGameSeq || game.round !== round || game.phase !== "judging" || !game.judge.isBot) return;
    const h = judgeHold.round === round && judgeHold.seq === seq ? judgeHold : null;
    if (h && h.spent < HOLD_TURN_MS && (saidFrase() || Date.now() < h.until)) { h.spent += 700; armLocalJudge(700); return; }
    game.advanceBotJudge(); step();
  }, delay);
}
/** Il Re bot resta dov'è ancora `ms` (0 = ripartire). Online lo chiede all'ospite, che comanda i bot. */
function holdBotJudge(/** @type {number} */ ms) {
  if (online) {
    const g = online.state?.game;
    if (g && g.phase === "judging" && g.players.find((/** @type {any} */ p) => p.id === g.judgeId)?.isBot) netSend({ type: "hold", ms });
    return;
  }
  if (!game || game.phase !== "judging" || !game.judge.isBot) return;
  if (judgeHold.round !== game.round || judgeHold.seq !== localGameSeq) judgeHold = { round: game.round, seq: localGameSeq, until: 0, spent: 0 };
  judgeHold.until = Date.now() + Math.max(0, Math.min(HOLD_MAX_MS, ms));
}

const HOLD_AFTER_SAY_MS = 3000, HOLD_AFTER_FLAG_MS = 4000;   // quanto resta ferma la carta dopo l'ascolto e dopo la segnalazione
const PRACTICE_JUDGE_MS = 3000;   // il Re bot della partita di prova del tutorial
let botsScheduled = null;   // { round, ids }: bot già programmati per questo turno
let localGameSeq = 0;       // cambia a ogni nuova partita: i timer dei bot della partita precedente non devono più agire
function scheduleLocalBots() {
  const round = game.round;
  const seq = localGameSeq;
  if (!botsScheduled || botsScheduled.round !== round) botsScheduled = { round, ids: new Set() };
  for (const p of game.players) {
    if (!p.isBot || p.id === game.judge.id || game.submissions.has(p.id) || botsScheduled.ids.has(p.id)) continue;
    botsScheduled.ids.add(p.id);
    const delay = practice ? 1200 + Math.random() * 1300 : botPlayDelay();   // ogni bot col suo tempo (nel tutorial più svelto)
    setTimeout(() => {
      if (seq !== localGameSeq || !game || game.phase !== "playing" || game.round !== round || game.submissions.has(p.id)) return;
      game.autoPlay(p.id);
      step();
    }, delay);
  }
}

// Una volta per turno: la mano viene sostituita con 10 carte nuove. Le carte selezionate spariscono con la mano.

// Cos'è e come funziona il jolly: lo si legge quando lo si vince, nella mano e mentre lo si scrive.
const JOLLY_HOW = "Vale come una carta bianca scritta da te. Dopo il turno torna in palio: il prossimo Re può rivincerlo col Memory.";
const JOLLY_BAR = "Vale come una carta bianca scritta da te.";   // una riga sola: la barra non deve coprire la carta nera
const JOLLY_WON_TIP = "È la prima carta della tua mano: toccala e scrivi quello che vuoi.";

// Casella di testo del jolly: una barra vera, visibile, fissata in cima allo schermo (la tastiera sta in basso e non la copre mai), con il campo,
// il conteggio dei caratteri e "Fatto". Il testo compare anche sulla carta nera, mentre si scrive. Sta fuori da #app, così ridisegnare la
// partita (arriva uno stato, risponde un bot) non toglie il campo né fa sparire la tastiera. Compare quando si tocca il jolly in mano e sparisce
// quando lo si toglie, si risponde o il turno cambia; il testo scritto resta in jollyDraft finché il jolly è scelto.
/** @type {HTMLElement|null} */
let jollyBar = null;
/** @type {HTMLInputElement|null} */
let jollyKeys = null;
function jollyKeyboard() {
  if (!jollyBar) {
    const k = document.createElement("input");
    k.type = "text";
    k.maxLength = JOLLY_MAX;
    k.autocomplete = "off";
    k.autocapitalize = "sentences";
    k.enterKeyHint = "done";
    k.placeholder = "Scrivi qui quello che vuoi…";
    k.setAttribute("aria-label", "Testo del jolly");
    k.className = "jolly-input";
    const count = el("span", { class: "jb-count" }, `${jollyDraft.length}/${JOLLY_MAX}`);
    k.addEventListener("input", () => { jollyDraft = k.value; count.textContent = `${k.value.length}/${JOLLY_MAX}`; updateJollyPreview(); });
    k.addEventListener("focus", () => { app.classList.add("typing"); });
    k.addEventListener("blur", () => { app.classList.remove("typing"); });
    k.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); k.blur(); } });
    jollyBar = el("div", { class: "jolly-bar", role: "group", "aria-label": "Scrivi il jolly" },
      el("div", { class: "jb-head" }, el("span", { class: "jb-title" }, "Il tuo jolly"), count),
      el("p", { class: "jb-help" }, JOLLY_BAR),
      el("div", { class: "jb-row" }, k,
        el("button", { type: "button", class: "jb-done", onclick: () => k.blur() }, "Fatto")));
    document.body.append(jollyBar);
    jollyKeys = k;
  }
  return /** @type {HTMLInputElement} */ (jollyKeys);
}
function openJollyKeyboard() {
  const k = jollyKeyboard();
  k.value = jollyDraft;
  const c = jollyBar?.querySelector(".jb-count");
  if (c) c.textContent = `${jollyDraft.length}/${JOLLY_MAX}`;
  k.focus();   // il tocco sul jolly dà il permesso di aprire la tastiera; se non si aprisse, basta toccare la casella
}
function closeJollyKeyboard() {
  if (jollyBar) { const b = jollyBar; const k = jollyKeys; jollyBar = null; jollyKeys = null; k?.blur(); b.remove(); }   // prima il blur, così la tastiera si chiude
  app.classList.remove("typing");
}
// Aggiorna la carta nera a ogni tasto: il testo si adatta alla lunghezza.
function updateJollyPreview() {
  const span = app.querySelector(".jolly-typed");
  if (span) { span.textContent = jollyDraft; span.classList.toggle("empty", !jollyDraft); }
  fitText(app);
  syncJollyReady();
}

// Il V del giocatore si accende solo quando il jolly ha un testo.
function syncJollyReady() {
  const v = /** @type {HTMLButtonElement|null} */ (app.querySelector(".cc-v"));
  if (v && selected.includes(JOLLY)) v.disabled = !jollyDraft.trim();
}

// Memory del Re, mentre gli altri scelgono: 8 coppie, 16 tessere. Finito in tempo, vince il jolly.
function newMemory(round) {
  const tiles = [];
  for (let pair = 0; pair < MEMORY_IMGS.length; pair++) { tiles.push({ pair }, { pair }); }
  for (let i = tiles.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [tiles[i], tiles[j]] = [tiles[j], tiles[i]]; }
  return { round, tiles: tiles.map((t) => ({ ...t, up: false, done: false })), open: [], busy: false, won: false };
}

function memoryTap(i) {
  if (!mem || mem.busy || mem.won) return;
  const t = mem.tiles[i];
  if (t.up || t.done) return;
  t.up = true;
  mem.open.push(i);
  Sound.play("flip");
  if (mem.open.length === 2) {
    mem.busy = true;
    const [a, b] = mem.open.map((k) => mem.tiles[k]);
    setTimeout(() => {
      if (a.pair === b.pair) { a.done = true; b.done = true; Sound.play("pair"); }
      else { a.up = false; b.up = false; }
      mem.open = [];
      mem.busy = false;
      if (mem.tiles.every((x) => x.done)) { mem.won = true; memoryWon(); }
      render();
    }, 700);
  }
  render();
}

// Tempo scaduto: tutti hanno scelto e il Memory non è finito. Scritta che sfuma, senza suoni.
function expiredFlash() {
  const n = el("div", { class: "expired", role: "status" }, "Tempo scaduto: il jolly resta in gioco");
  document.body.append(n);
  setTimeout(() => n.remove(), 2400);
}

// Il Re ha finito il Memory: il server decide se è in tempo per il jolly.
function memoryWon() {
  Sound.play("trumpet");   // tromba e vibrazione: il jolly è vinto
  showJollyWon();
  if (online) { netSend({ type: "memoryDone" }); render(); return; }
  bumpStat("jolly");
  game.awardJolly(viewer);
  step();
}

// Finestra con la carta jolly vinta: si chiude toccandola.
function showJollyWon() {
  const n = el("div", { class: "jolly-won", role: "dialog", "aria-label": "Jolly vinto", onclick: () => n.remove() },
    el("img", { class: "jolly-reveal", src: JOLLY_IMG, alt: "Carta jolly vinta" }),
    el("p", { class: "jolly-cap" }, el("b", {}, "Hai vinto il jolly! "), JOLLY_WON_TIP));
  document.body.append(n);
}

function memoryBoard(s) {
  if (!mem || mem.round !== s.round) mem = newMemory(s.round);
  const tile = (t, i) => el("button", {
    type: "button",
    class: "mtile" + (t.up || t.done ? " up" : "") + (t.done ? " done" : ""),
    "aria-label": t.up || t.done ? "Carta girata" : "Carta coperta",
    style: `--hue:${MEMORY_HUE[t.pair]}deg`,
    onclick: () => memoryTap(i),
  },
    el("span", { class: "mface mfront" }, el("img", { src: MEMORY_IMGS[t.pair], alt: "", draggable: "false" })),
    el("span", { class: "mface mback" }, el("span", { class: "mlogo" }, el("b", {}, "Cards"), el("em", {}, "Against"), el("b", {}, "Humanity"))));
  if (mem.won) {
    // Jolly vinto: compare al centro, grande, con una leggera animazione.
    return el("div", { class: "memory jolly-won", role: "status" },
      el("p", { class: "memory-hint" }, "Hai vinto il jolly!"),
      el("img", { class: "jolly-reveal", src: JOLLY_IMG, alt: "Carta jolly vinta" }),
      el("p", { class: "jolly-cap" }, JOLLY_WON_TIP + " " + JOLLY_HOW));
  }
  return el("div", { class: "memory", role: "group", "aria-label": "Memory per il jolly" },
    el("p", { class: "memory-hint" }, "Trova le coppie prima che gli altri rispondano: vinci il jolly."),
    el("div", { class: "memgrid" }, mem.tiles.map(tile)));
}

function humanPlay() {
  if (selected.length !== game.currentBlack.blanks) return;
  if (selected.includes(JOLLY) && !jollyDraft.trim()) return;
  const usedJolly = selected.includes(JOLLY);
  try {
    game.play(viewer, selected, jollyDraft.trim());
    if (usedJolly && !practice) bumpStat("jp");
    selected = [];
    jollyDraft = "";
    Sound.play("confirm");
  } catch (err) {
    Sound.play("error");
    render();
    return;
  }
  step();
}

let pendingFrom = null;   // carta scelta dal Re: da dove parte il volo verso il punto
function humanConfirmJudge() {
  if (judgeSel === null) return;
  const src = app.querySelector(`.combo[data-idx="${judgeSel}"] .black`);
  pendingFrom = src ? { rect: src.getBoundingClientRect(), node: src } : null;
  game.pick(viewer, judgeSel);
  judgeSel = null;
  Sound.play("confirm");
  step();
}

function nextRound() {
  clearTimeout(roundTimer); roundTimer = null;
  if (!game || game.phase !== "roundEnd") return;
  const go = () => {
    if (!game || game.phase !== "roundEnd") return;   // un tocco in più mentre il velo si chiude: il round è già partito
    if (shrinkGhost) { shrinkGhost.remove(); shrinkGhost = null; }
    game.nextRound();
    selected = [];
    judgeSel = null;
    dealPending = true;
    slamPending = true;
    roundIntroPending = !!veil;   // senza velo (senza movimenti, partita di prova) il cambio è subito, come prima
    if (veil) setTimeout(() => Sound.play("slam"), VEIL_REVEAL_MS); else Sound.play("slam");   // il colpo sulla carta nera arriva quando la carta entra
    step();
  };
  if (!veil) closeRoundVeil(game.round + 1);   // un tocco che salta la pausa, o la pausa finita prima che il velo partisse
  veilWhenClosed(go);
}

// Il Re cambia combinazione: la vista va agli altri (online al server, in locale direttamente alla partita).
function setJudgeView(i) {
  judgeView = i;
  if (online) netSend({ type: "peek", index: i });
  else if (game) game.peekTo(game.judge.id, i);
}

// ---- Strumenti sulla frase che il Re legge: «Leggi» (ad alta voce) e «Segnala» (frase strana, salvata nel telefono e copiata).
const SPEAK_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5v5h3.5l5 4v-13l-5 4z" fill="currentColor"/><path d="M16 9a4 4 0 0 1 0 6"/><path d="M18.6 6.4a8 8 0 0 1 0 11.2"/></svg>';
const STOP_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2.2"/></svg>';
const FLAG_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 21V4"/><path d="M5 4h11l-2 4 2 4H5" fill="currentColor" fill-opacity="0"/></svg>';
/** La carta com'è nel mazzo: il jolly non ha un id fisso, vale quello che c'è scritto. @param {{id: string, text: string}} c */
const reportCardId = (c) => (c.id === JOLLY ? "jolly:" + c.text : String(c.id));
/** Si ferma la lettura di una frase (non quella di prova delle impostazioni). */
function stopSentenceSpeech() { if (Speech.speaking()?.startsWith("frase:")) Speech.stop(); }
/** @param {string} text @param {string} key */
function toggleSay(text, key) {
  if (Speech.speaking() === key) { Speech.stop(); return; }
  if (!Speech.speak(text, key)) toast("La lettura ad alta voce non è disponibile su questo dispositivo", "warn");
}
/** I pulsanti «Leggi» si accendono mentre si parla e si spengono alla fine (senza ridisegnare la partita). */
let wasSaying = false;
/** @type {ReturnType<typeof setInterval>|null} */
let sayHoldTimer = null;
function syncSayButtons() {
  const on = Speech.speaking();
  // Mentre si ascolta una frase il Re bot non cambia carta; quando finisce c'è ancora un attimo (per segnalarla, o riascoltarla).
  const saying = saidFrase();
  if (saying && !wasSaying) {
    holdBotJudge(HOLD_MAX_MS);
    if (sayHoldTimer) clearInterval(sayHoldTimer);
    sayHoldTimer = setInterval(() => { if (saidFrase()) holdBotJudge(HOLD_MAX_MS); else if (sayHoldTimer) { clearInterval(sayHoldTimer); sayHoldTimer = null; } }, 8000);
  } else if (!saying && wasSaying) {
    if (sayHoldTimer) { clearInterval(sayHoldTimer); sayHoldTimer = null; }
    holdBotJudge(HOLD_AFTER_SAY_MS);
  }
  wasSaying = saying;
  document.querySelectorAll(".sl-btn.say").forEach((b) => {
    const me = /** @type {HTMLElement} */ (b).dataset.say === on;
    b.classList.toggle("on", me);
    b.setAttribute("aria-pressed", String(me));
    b.setAttribute("aria-label", me ? "Ferma la lettura" : "Leggi ad alta voce");
  });
}
Speech.onChange(syncSayButtons);
/** @param {HTMLElement} btn @param {{blackId: string, whiteIds: string[]}} rep @param {string} text */
function flagSentence(btn, rep, text) {
  const r = reportAdd({ ...rep, renderedText: text });
  copyText(r.line, r.added ? "Frase segnalata e copiata" : "Era già segnalata: riga copiata di nuovo");
  btn.classList.add("on", "sent");
  setTimeout(() => btn.classList.remove("sent"), 1300);
  holdBotJudge(HOLD_AFTER_FLAG_MS);   // il Re bot non cambia carta mentre si legge l'avviso
}
/**
 * «Leggi» e «Segnala» per una combinazione: due tondi bianchi in alto a destra sulla carta nera, il testo gira attorno al segnaposto.
 * @param {HTMLElement} card la carta nera (con `.black` e `.text` dentro)
 * @param {any} s stato pubblico @param {{id: string, text: string}[]} cards le risposte della combinazione
 */
function addSentenceTools(card, s, cards) {
  const blk = card.querySelector(".black"), txt = card.querySelector(".black .text");
  if (!blk || !txt) return;
  const text = sentencePlain(s.black.text, cards.map((c) => c.text));
  const rep = { blackId: String(s.black.id), whiteIds: cards.map(reportCardId) };
  const key = "frase:" + reportKey(rep);
  const speaking = Speech.speaking() === key;
  const say = settings.sayBtn !== false && Speech.available() ? el("button", { type: "button", class: "sl-btn say" + (speaking ? " on" : ""), "data-say": key, "aria-pressed": String(speaking),
    "aria-label": speaking ? "Ferma la lettura" : "Leggi ad alta voce", title: "Leggi ad alta voce",
    onclick: (/** @type {Event} */ e) => { e.stopPropagation(); toggleSay(text, key); } },
    el("span", { class: "sl-ic ic-play" }, svgNode(SPEAK_SVG)), el("span", { class: "sl-ic ic-stop" }, svgNode(STOP_SVG))) : null;
  const flag = settings.flagBtn === false ? null : el("button", { type: "button", class: "sl-btn flag" + (reportHas(rep) ? " on" : ""), "aria-label": "Segnala frase strana", title: "Segnala frase strana",
    onclick: (/** @type {Event} */ e) => { e.stopPropagation(); flagSentence(/** @type {HTMLElement} */ (e.currentTarget), rep, text); } },
    el("span", { class: "sl-ic" }, svgNode(FLAG_SVG)));
  if (!say && !flag) return;
  // Una barra in alto dentro il testo (non sopra): occupa la sua riga, quindi il testo si dispone sotto e `fitText` la conta nello spazio.
  txt.prepend(el("div", { class: "sl-tools" }, say, flag));
}

// Le risposte in fila: le altre persone le vedono comparire mentre il Re le sfoglia, e poi quella scelta si evidenzia.
// Combinazioni a grandezza di carta, affiancate: le vede il Re e, dopo "Vedi tutte", anche gli altri.
function comboRow(s, selectedIdx, interactive, peekIdx = null) {
  const total = s.reveal.length;
  let k = 0;
  const row = el("div", { class: "combo-row", role: "group", "aria-label": "Combinazioni" },
    s.reveal.map((r) => {
      // peekIdx: fino a quale combinazione il Re ha sfogliato. Le altre restano coperte per chi non è il Re.
      const unseen = peekIdx !== null && r.index > peekIdx;
      const fresh = peekIdx !== null && !unseen && r.index > stripShown;
      let card;
      if (unseen || !r.cards) {
        card = el("div", { class: "black-wrap", role: "img", "aria-label": `Combinazione ${r.index + 1} di ${total}, ancora coperta` },
          el("div", { class: "black hidden-black" },
            el("div", { class: "text" }, "…"),
            el("div", { class: "foot" }, `Combinazione ${r.index + 1}`)));
      } else {
        card = blackCard(s, r.cards.map((c) => c.text), { label: `Combinazione ${r.index + 1} di ${total}` });
      }
      card.className = "black-wrap combo" + (selectedIdx === r.index ? " sel" : "") + (unseen ? " unseen" : "") + (fresh ? " rv-new" : "");
      card.dataset.idx = String(r.index);
      if (fresh) { const txt = card.querySelector(".text"); if (txt) txt.style.animationDelay = `${k * 220}ms`; k += 1; }
      if (interactive && selectedIdx === r.index) {
        // Sulla carta scelta: X arancione per tornare alle combinazioni, V arancione per confermare.
        const ctrl = el("div", { class: "combo-ctrl" },
          el("button", { type: "button", class: "cc-x", "aria-label": "Torna alle combinazioni", onclick: (e) => { e.stopPropagation(); setJudgeSel(null); Sound.play("pick"); render(); } }, "✕"),
          el("button", { type: "button", class: "cc-v", "aria-label": "Conferma questa risposta", onclick: (e) => { e.stopPropagation(); humanConfirmJudge(); } }, "✓"));
        card.append(ctrl);
        // Sulla carta scelta anche «Leggi» e «Segnala», in alto a destra: il testo gira attorno a un segnaposto.
        if (r.cards) addSentenceTools(card, s, r.cards);
      }
      // Chi guarda e non è il Re: gli strumenti stanno sulla combinazione che il Re sta scegliendo, o sull'ultima che ha sfogliato.
      if (!interactive && r.cards && !unseen && r.index === (selectedIdx ?? peekIdx)) {
        addSentenceTools(card, s, r.cards);
      }
      if (interactive) card.onclick = () => { if (selectedIdx === r.index) return; setJudgeSel(r.index); Sound.play("pick"); render(); };
      return card;
    }));
  if (peekIdx !== null) stripShown = Math.max(stripShown, peekIdx);
  return row;
}

function markCompare() {
  if (online) netSend({ type: "compare" });
  else if (game) game.compareAll(game.judge.id);
}

function setJudgeSel(i) {
  judgeSel = i;
  if (online) netSend({ type: "select", index: i });
  else if (game) game.selectTo(game.judge.id, i);
}

function resetJudgeIfNewRound() {
  if (judgeRound !== game.round) {
    judgeRound = game.round;
    judgeView = 0;
    judgeMode = "browse";
    judgeSel = null;
  }
}

// Il pulsante dice quante combinazioni ci sono davvero.
function vediTutteLabel(total) {
  const n = { 2: "due", 3: "tre", 4: "quattro", 5: "cinque", 6: "sei" }[total];
  return n ? `Vedi tutte e ${n}` : `Vedi tutte (${total})`;
}

function previewWhites(s) {
  // Dopo la scelta del Re la carta nera mostra la risposta vincente, compilata.
  if (s.phase === "roundEnd" && s.winnerCards?.length) return [...s.winnerCards];
  const out = new Array(s.black.blanks).fill(null);
  if (s.phase === "judging" && s.judgeId !== viewer && s.mine) return s.mine.slice(0, out.length);
  if (s.phase === "judging" && s.judgeId === viewer) {
    const r = s.reveal[judgeView];
    if (r) r.cards.forEach((c, i) => { out[i] = c.text; });
  } else if (s.phase === "playing") {
    selected.forEach((id, i) => { out[i] = id === JOLLY ? (jollyDraft || "Jolly") : game.text(id); });
  }
  return out;
}

// ---- Magia del motore: le parole adattate (articolo, preposizione, concordanza) si illuminano per un attimo quando la frase compare.
// Una frase si illumina una volta sola finché resta sullo schermo: se si ridisegna a metà, l'effetto continua da dove era; se esce di vista e torna, riparte.
const MAGIC_MS = 1400;
/** @type {Map<string, number>} */
const magicSeen = new Map();       // frase → istante in cui è comparsa
let magicUsed = new Set();         // le frasi disegnate in questo giro
/** Da quanti millisecondi si vede questa frase; -1 se l'effetto è finito. @param {string} key */
function magicAge(key) {
  magicUsed.add(key);
  const now = performance.now();
  if (!magicSeen.has(key)) magicSeen.set(key, now);
  const age = now - /** @type {number} */ (magicSeen.get(key));
  return age < MAGIC_MS ? age : -1;
}
/** Dopo ogni disegno della partita: le frasi non più sullo schermo si dimenticano (così riparte l'effetto, se tornano). */
function magicPrune() {
  for (const k of [...magicSeen.keys()]) if (!magicUsed.has(k)) magicSeen.delete(k);
  magicUsed = new Set();
}
const MAGIC_TITLES = { articolo: "Articolo adattato", preposizione: "Preposizione adattata", concordanza: "Concordanza adattata" };
/**
 * Il testo di un segmento con le parole adattate dentro un'etichetta che si illumina.
 * @param {string} str il pezzo da disegnare @param {number} off dove comincia dentro il segmento
 * @param {{start: number, end: number, kind: string}[]|undefined} marks gli intervalli dell'intero segmento @param {number} age da quanto si vede (ms), -1 = niente effetto
 * @returns {string|(string|HTMLElement)[]}
 */
function markedText(str, off, marks, age) {
  if (!marks || !marks.length || age < 0 || !str) return str;
  const out = [];
  let pos = 0;
  for (const k of marks) {
    const a = Math.max(k.start - off, 0), b = Math.min(k.end - off, str.length);
    if (b <= a || a < pos) continue;
    if (a > pos) out.push(str.slice(pos, a));
    // Un ridisegno a metà: l'animazione riprende da dove era (ritardo negativo). Senza animazioni resta un'evidenziazione ferma per lo stesso tempo.
    const n = el("span", { class: "adapt " + k.kind, title: MAGIC_TITLES[/** @type {keyof typeof MAGIC_TITLES} */ (k.kind)] ?? "", style: `animation-delay:${-Math.round(age)}ms` }, str.slice(a, b));
    if (!motionOn()) { n.classList.add("hold"); setTimeout(() => n.classList.remove("hold"), Math.max(0, MAGIC_MS - age)); }
    out.push(n);
    pos = b;
  }
  if (pos < str.length) out.push(str.slice(pos));
  return out;
}

/**
 * @param {any} s stato pubblico della partita
 * @param {string[]} whites testi da inserire negli spazi
 * @param {{canPlay?: boolean, label?: string, slam?: boolean, jollyAt?: number, turn?: boolean, covered?: boolean}} [opts]   turn: scrive "Turno N" in fondo alla carta; covered: round "Al buio", il testo non si legge
 */
function blackCard(s, whites, { canPlay, label, slam, jollyAt = -1, turn = false, covered = false } = {}) {
  if (covered) {
    // Al buio: solo un punto di domanda arancione e, in fondo, quante risposte servono (così si sa quante carte scegliere); la spiegazione sta nell'icona del round speciale.
    return el("div", { class: "black-wrap" },
      el("div", { class: "black covered", role: "region", "aria-label": "Carta nera coperta" },
        el("div", { class: "text" }, el("span", { class: "cv-q", "aria-hidden": "true" }, "?")),
        el("div", { class: "foot" }, catIcon(BLACK_CATS[Math.min(3, Math.max(1, s.black.blanks)) - 1], "cat-ico"),
          el("span", {}, label ?? (s.black.blanks > 1 ? `${s.black.blanks} risposte` : "1 risposta")),
          turn ? turnTag(s, "turn-no") : null)));
  }
  const segs = fillSentence(s.black.text, whites);
  // Magia del motore: le parole che il motore ha adattato si illuminano per un attimo (solo se l'impostazione è accesa).
  const marks = settings.adaptFx ? adaptationMarks(s.black.text, whites, segs) : [];
  /** @type {Map<number, {seg: number, start: number, end: number, kind: string}[]>} */
  const markBySeg = new Map();
  for (const m of marks) markBySeg.set(m.seg, [...(markBySeg.get(m.seg) ?? []), { ...m }]);
  const magicMs = marks.length ? magicAge(s.black.text + "\u0001" + whites.join("\u0001")) : -1;
  // La virgoletta che apre una citazione ("«") sta con la risposta: non resta sola in fondo alla riga.
  /** @type {Map<number, string>} */
  const openQuote = new Map();
  segs.forEach((x, idx) => {
    const prev = segs[idx - 1];
    if (x.t === "word" && prev && prev.t === "text" && /[«“]$/.test(prev.v)) { openQuote.set(idx, prev.v.slice(-1)); prev.v = prev.v.slice(0, -1); }
  });
  // Solo le parole appena inserite si animano; le altre restano ferme quando si tocca altro.
  let k = 0;
  let wi = -1;
  const nodes = segs.map((x, idx) => {
    if (x.t === "text") return markedText(x.v, 0, markBySeg.get(idx), magicMs);
    if (x.t === "word") {
      wi += 1;
      // Il jolly non passa dalla grammatica: quello che scrivi resta com'è.
      if (wi === jollyAt) {
        return el("span", { class: "word jolly-word" }, el("span", { class: "jolly-typed" + (jollyDraft ? "" : " empty") }, jollyDraft));
      }
      const fresh = canPlay && k >= wordsShown; k += 1;
      // Il punto (o la virgola) che segue la risposta resta attaccato all'ultima parola: non va mai a capo da solo.
      const next = segs[idx + 1];
      const punct = next && next.t === "text" ? (next.v.match(/^[.,;:!?»”]+/) || [""])[0] : "";
      if (punct && next.t === "text") {
        next.v = next.v.slice(punct.length);
        for (const k of markBySeg.get(idx + 1) ?? []) { k.start -= punct.length; k.end -= punct.length; }   // le parole evidenziate dopo il punto scalano con il testo
      }
      const m = x.v.match(/^(.*?)(\S+)$/s);
      const body = m ? m[1] : "";
      const last = (m ? m[2] : x.v) + punct;
      const wm = markBySeg.get(idx);
      return el("span", { class: "word" + (fresh ? " fresh" : "") }, openQuote.get(idx) ?? "", markedText(body, 0, wm, magicMs), el("span", { class: "nw" }, markedText(last, body.length, wm, magicMs)));
    }
    return el("span", { class: canPlay ? "slot lit" : "slot" }, "_____");
  });
  wordsShown = k;
  return el("div", { class: "black-wrap" },
    el("div", { class: "black" + (slam ? " slam" : ""), role: "region", "aria-label": "Carta nera" },
      el("div", { class: "text" }, ...nodes),
      el("div", { class: "foot" }, catIcon(BLACK_CATS[Math.min(3, Math.max(1, s.black.blanks)) - 1], "cat-ico"),
        el("span", {}, label ?? (s.black.blanks > 1 ? `${s.black.blanks} risposte` : "1 risposta")),
        turn ? turnTag(s, "turn-no") : null)));
}
// Round speciali: un'icona grande come il tondo del cambia mano, sulla stessa fascia sopra la mano (a sinistra); toccandola, a destra compare il testo con la regola
// (a turno concluso racconta com'è andata).
const SWAP_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3 4 7l4 4"/><path d="M4 7h16"/><path d="m16 21 4-4-4-4"/><path d="M20 17H4"/></svg>';
const BOLT_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 2.5 5.5 13.5H11l-1 8 7.5-11H12z"/></svg>';
/** @type {Record<string, {name: string, phrase: string, short: string, rule: string, glyph?: string, svg?: string}>} */
const TWIST_INFO = {
  double: { name: "Punto doppio", phrase: "punto doppio", short: "2 punti a chi vince", rule: "Chi vince il turno prende 2 punti.", glyph: "×2" },
  fast: { name: "Lampo", phrase: "lampo", short: "Il più veloce vale doppio", rule: "Chi risponde per primo, se poi vince il turno, prende 2 punti.", svg: BOLT_SVG },
  steal: { name: "Ruba punto", phrase: "ruba punto", short: "Rubi un punto a chi è avanti", rule: "Chi vince prende anche 1 punto a chi è più avanti.", svg: SWAP_SVG },
  blind: { name: "Al buio", phrase: "carta al buio", short: "Carta nera coperta", rule: "La carta nera si scopre dopo: rispondi senza saperla.", glyph: "?" },
};
// Il testo con la regola si apre solo toccando l'icona e si richiude da solo dopo qualche secondo, toccando fuori o cambiando turno. Non sposta mai nulla.
let twistOpen = false;
/** @type {ReturnType<typeof setTimeout>|null} */
let twistTimer = null;
let twistPulseRound = -1;            // l'icona lampeggia una sola volta per turno, per farsi notare senza aprire nulla
const TWIST_AUTO_CLOSE_MS = 4500;
function closeTwist() {
  twistOpen = false;
  if (twistTimer) { clearTimeout(twistTimer); twistTimer = null; }
  const box = app.querySelector(".twist");
  if (box) { box.classList.remove("open"); box.querySelector(".tw-btn")?.setAttribute("aria-expanded", "false"); }
}
function toggleTwist() {
  if (twistOpen) { closeTwist(); return; }
  twistOpen = true;
  const box = app.querySelector(".twist");
  if (box) { box.classList.add("open"); box.querySelector(".tw-btn")?.setAttribute("aria-expanded", "true"); }
  if (twistTimer) clearTimeout(twistTimer);
  twistTimer = setTimeout(closeTwist, TWIST_AUTO_CLOSE_MS);
}
/** @param {any} s stato pubblico della partita */
function twistBanner(s) {
  const t = s.twist ? TWIST_INFO[s.twist] : null;
  if (!t) { twistOpen = false; return null; }
  let rule = t.rule;
  if (s.phase === "roundEnd" || s.phase === "over") {
    const nameOf = (/** @type {string|null|undefined} */ id) => s.players.find((/** @type {any} */ p) => p.id === id)?.name ?? "";
    const winner = nameOf(game?.lastWinner);
    if (s.twist === "double" && winner) rule = `${winner} prende 2 punti.`;
    else if (s.twist === "fast" && s.fastResult) {
      const f = nameOf(s.fastResult.id);
      rule = s.fastResult.won ? `${f} era il più veloce e ha vinto: 2 punti.` : `${f} era il più veloce, ma non ha vinto: niente bonus.`;
    }
    else if (s.twist === "steal") rule = s.steal ? `${nameOf(s.steal.toId)} prende un punto a ${nameOf(s.steal.fromId)}.` : "Nessuno aveva punti da prendere.";
  }
  const pulse = twistPulseRound !== s.round;
  if (pulse) { twistOpen = false; if (twistTimer) { clearTimeout(twistTimer); twistTimer = null; } }   // nuovo turno: il fumetto riparte chiuso
  twistPulseRound = s.round;
  return el("div", { class: "twist" + (twistOpen ? " open" : "") + (pulse ? " pulse" : ""), onclick: (/** @type {Event} */ e) => e.stopPropagation() },
    el("button", { type: "button", class: "tw-btn", "aria-expanded": twistOpen ? "true" : "false", "aria-label": `Round speciale: ${t.name}. ${rule}`, title: t.name, onclick: toggleTwist },
      el("span", { class: "tw-ic", "aria-hidden": "true" }, t.svg ? svgNode(t.svg) : t.glyph)),
    el("div", { class: "tw-pop", role: "status", onclick: closeTwist }, el("b", {}, t.name), el("small", {}, rule)));
}
// Lampo (round speciale): chi risponde per primo lo sa subito, tutti sanno com'è finita a turno concluso.
function fastMineTag(/** @type {any} */ s) {
  return s.fastMine ? el("b", { class: "fast-me" }, " ⚡ Hai risposto per primo: se vinci prendi 2 punti.") : null;
}
function fastResultToast(/** @type {any} */ s, /** @type {string} */ myId) {
  const f = s.fastResult;
  if (!s.fast || !f) return;
  const who = s.players.find((/** @type {any} */ p) => p.id === f.id);
  const me = f.id === myId;
  toast(f.won
    ? (me ? "Lampo! Sei stato il più veloce e hai vinto: 2 punti" : `Lampo! ${who?.name ?? "Il più veloce"} era il più veloce e ha vinto: 2 punti`)
    : (me ? "Lampo: eri il più veloce, ma non hai vinto: niente bonus" : `Lampo: ${who?.name ?? "Il più veloce"} era il più veloce, ma non ha vinto: niente bonus`), "fast");
}
// "Turno 7": solo la scritta, discreta. Le partite finiscono quando qualcuno arriva al punteggio, quindi il totale dei turni non si conosce.
function turnTag(s, cls) {
  return el("span", { class: cls, role: "status", "aria-label": `Turno ${s.round}` }, `Turno ${s.round}`);
}


const CROWN_SVG = '<svg viewBox="0 0 64 40" aria-hidden="true"><path d="M4 34 L8 9 L22 22 L32 3 L42 22 L56 9 L60 34 Z" fill="#ff7a3d"/><rect x="4" y="31" width="56" height="7" rx="2" fill="#ff7a3d"/></svg>';
// Martelletto del Re: mazzuolo con due fasce sulla testa, manico e blocchetto sotto. Pieno, perché a 14 px i tratti sottili si perdono.
const GAVEL_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><g transform="rotate(-38 12 8)"><rect x="2.5" y="4.2" width="19" height="7.2" rx="2.2"/><rect x="6.2" y="2.2" width="3" height="11.2" rx="1"/><rect x="14.8" y="2.2" width="3" height="11.2" rx="1"/><rect x="10.7" y="10" width="2.6" height="13" rx="1.3"/></g><rect x="13" y="20.2" width="9.5" height="3" rx="1.2"/></svg>';
// Cambia mano: due frecce che girano (stile "aggiorna"), a tratto, come le altre icone.
const CHANGE_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/></svg>';

// Schermata di vittoria per tutti: stesso stile del passaggio di turno, con la corona e un segnaposto per punto.
// Chi gioca con il nome "Tu" vince in seconda persona: "Hai vinto tu, grazie alla tua…", non "Ha vinto Tu… alla sua".
const isYou = (name) => name === "Tu";
const wonLabel = (name) => (isYou(name) ? "Hai vinto" : "Ha vinto");
function toSecondPerson(line) {
  const map = { suo: "tuo", sua: "tua", suoi: "tuoi", sue: "tue" };
  return line.replace(/\b(suo|sua|suoi|sue)\b/g, (w) => map[w]).replace(/\bnon sa\b/g, "non sai");
}
const WINNER_LINES = [
  "Grazie al suo talento nel parlare con i piccioni.",
  "Grazie alla sua collezione di pantofole che parlano.",
  "Grazie ai suoi occhi a forma di tegola.",
  "Grazie alla sua passione per le patate lessate.",
  "Grazie al suo gatto che sa leggere il futuro.",
  "Grazie alle sue sopracciglia, che hanno un lavoro part-time.",
  "Grazie al suo cugino che vende aria in scatola.",
  "Grazie alla sua zia che ha sposato un frigorifero.",
  "Grazie al suo naso, che ha una pensione.",
  "Grazie alla sua dieta a base di cuscini.",
  "Grazie al suo grande segreto: non sa nuotare.",
  "Grazie alle sue ginocchia, che cantano nelle riunioni.",
  "Grazie al suo sogno di diventare un ombrello.",
  "Grazie alla sua abitudine di salutare le sedie.",
  "Grazie al suo pappagallo che insulta i vicini.",
  "Grazie alla sua barba, che ha vinto due medaglie.",
  "Grazie al suo vestito fatto di carta da forno.",
  "Grazie alla sua mania di contare le nuvole.",
  "Grazie al suo maestro di yoga, un tostapane.",
  "Grazie alla sua ricetta della torta al sapone.",
  "Grazie alla sua capacità di piangere per le lasagne.",
  "Grazie alle sue scarpe che parlano in dialetto.",
  "Grazie al suo vicino di casa, un antico pinguino.",
  "Grazie alla sua lezione sulla pazienza delle lumache.",
  "Grazie alla sua playlist dedicata ai sanpietrini.",
  "Grazie al suo cane che ha paura dei gelati.",
  "Grazie alla sua faccia da gelatina scaduta.",
  "Grazie al suo primo amore: una lampada da comodino.",
  "Grazie alla sua abitudine di dormire in piedi.",
  "Grazie alla sua sorella, che fa la maga delle olive.",
  "Grazie alla sua scoperta: il formaggio è un cappello.",
  "Grazie alla sua collezione di tappi di bottiglia parlanti.",
  "Grazie al suo orologio che va all'indietro.",
  "Grazie alla sua nonna, che ha inventato il ping pong a mano.",
  "Grazie alla sua mania di parlare con le porte.",
  "Grazie alla sua voce da trombone arrabbiato.",
  "Grazie al suo libro preferito: il manuale delle spugne.",
  "Grazie alla sua tecnica per scaldare il ghiaccio.",
  "Grazie al suo esame di guida con il cavallo.",
  "Grazie alla sua bici a forma di cetriolo.",
  "Grazie al suo talento nel fare nodi alle nuvole.",
  "Grazie alla sua fotografia di un cucchiaio triste.",
  "Grazie alla sua sete di gelatina alla menta.",
  "Grazie al suo ombrello che piove dentro.",
  "Grazie alla sua coppa di cristallo per i cani.",
  "Grazie alla sua abilità nel mangiare le nuvole a cucchiaiate.",
  "Grazie alla sua tesi sulla vita segreta dei calzini.",
  "Grazie al suo viaggio su Marte in pantofole.",
  "Grazie alla sua faccia che sembra un cassetto.",
  "Grazie al suo amico immaginario, un tergicristallo.",
  "Grazie alla sua crema per il viso al gusto di pizza.",
  "Grazie alle sue ciabatte, che hanno la patente.",
  "Grazie al suo spazzolino da denti da cantante lirico.",
  "Grazie alla sua nuova casa sull'albero di un bidone.",
  "Grazie alla sua carriera da mimo in metropolitana.",
  "Grazie alla sua collezione di sassi con la faccia.",
  "Grazie alla sua abitudine di abbracciare i lampioni.",
  "Grazie alla sua pizza con sopra un ombrello.",
  "Grazie alla sua gara di sbadigli contro il gatto.",
  "Grazie al suo cappello a forma di piccione.",
  "Grazie alla sua paura dei cucchiai di legno.",
  "Grazie alla sua lezione di salto con la corda invisibile.",
  "Grazie al suo gelato al sapore di scarpa.",
  "Grazie alla sua fede nei vampiri vegetariani.",
  "Grazie alla sua vacanza in un armadio.",
  "Grazie alla sua maschera da polpo per l'esame.",
  "Grazie alla sua canzone sul divano che piange.",
  "Grazie al suo tatuaggio di una patata sorridente.",
  "Grazie alla sua pasta cotta con il pettine.",
  "Grazie alla sua nuova dieta fatta di sassolini.",
  "Grazie alla sua collezione di fischietti per gatti.",
  "Grazie al suo laboratorio di colla per cuscini.",
  "Grazie alla sua lettera d'amore al semaforo.",
  "Grazie alla sua vittoria contro un pomodoro.",
  "Grazie alla sua invenzione: il cucchiaio con le ruote.",
  "Grazie al suo corso di equitazione sui gabbiani.",
  "Grazie alla sua fama tra i pesci rossi.",
  "Grazie alla sua faccia da stufa accesa.",
  "Grazie al suo castello di sabbia con il Wi-Fi.",
  "Grazie alla sua ansia per i tergicristalli.",
  "Grazie alla sua tenda da campeggio in un bicchiere.",
  "Grazie alla sua fidanzata di gomma piuma.",
  "Grazie alla sua tazza che canta ogni mattina.",
  "Grazie alla sua gita in barca con un pinguino.",
  "Grazie al suo maglione di lana di cactus.",
  "Grazie alla sua fissazione per i pettini.",
  "Grazie alla sua passione per le lumache in smoking.",
  "Grazie alla sua macchina da scrivere che russa.",
  "Grazie alla sua zuppa di mattoni tiepidi.",
  "Grazie alla sua ombra che ha preso la patente.",
  "Grazie alla sua collezione di pesci di carta.",
  "Grazie alle sue gambe, che fanno il bagno nel latte.",
  "Grazie al suo sogno di lavorare come sedia.",
  "Grazie alla sua abilità nel parlare con le zanzare.",
  "Grazie al suo aeroplano di carta da pane.",
  "Grazie alla sua faccia da orologio svizzero.",
  "Grazie alla sua tesi su come sbucciare le nuvole.",
  "Grazie alla sua nonna, che guida un trattore a pois.",
  "Grazie al suo fan club di calzini spaiati.",
  "Grazie alla sua coda di cometa per il bucato.",
];

let winnerLine = "", winnerKey = "";

// La frase la sceglie il motore, una volta sola a fine partita (winnerSeed, un numero a caso tra 0 e 1): tutti i giocatori della stanza
// vedono la stessa frase, la stessa schermata e la stessa animazione. Se manca (stanza di un'altra versione) la frase si ricava dal nome
// e dal turno, che sono uguali per tutti.
function winnerLineFor(seed, key) {
  let x = typeof seed === "number" && seed >= 0 && seed < 1 ? seed : -1;
  if (x < 0) { let h = 2166136261; for (const ch of key) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0; x = h / 4294967296; }
  return WINNER_LINES[Math.min(WINNER_LINES.length - 1, Math.floor(x * WINNER_LINES.length))];
}

function renderWinner() {
  dropGameOverlays(true);
  const w = game.player(game.winner);
  const key = `${game.round}:${game.winner}:${game.winnerSeed ?? ""}`;   // il numero a caso distingue una partita dall'altra (stesso turno, stesso vincitore)
  const again = winnerKey === key; // già mostrata: niente animazione da capo a ogni aggiornamento
  if (!again) { winnerKey = key; winnerLine = winnerLineFor(game.winnerSeed, key); }
  const crown = el("span", { class: "cr-crown" });
  crown.innerHTML = CROWN_SVG;
  // Come l'apertura: corona e "Ha vinto", una casella per il nome, "grazie" in bianco,
  // poi una casella sotto per la frase. Le caselle si riempiono dall'alto in basso.
  const rest0 = winnerLine.replace(/^Grazie\s+/i, "");
  const rest = isYou(w.name) ? toSecondPerson(rest0) : rest0;
  app.replaceChildren(el("div", { class: "crown-screen" + (again ? " done" : ""), role: "dialog", "aria-label": `${wonLabel(w.name)} ${w.name}` },
    el("div", { class: "iw" },
      crown,
      el("span", { class: "cr-line" }, wonLabel(w.name)),
      el("span", { class: "cr-slot" }, el("span", { class: "cr-gap" }), el("span", { class: "cr-name", style: nameFit(w.name) }, w.name)),
      el("span", { class: "cr-line" }, "grazie"),
      el("span", { class: "cr-pslot" }, el("span", { class: "cr-pgap" }), el("span", { class: "cr-phrase" }, rest))),
    el("div", { class: "cr-actions" },
      el("button", { class: "primary cr-btn", type: "button", onclick: online ? () => netSend({ type: "back" }) : () => { homeTab = "local"; exitGame(); } },
        online ? "Torna alla stanza" : "Torna al locale"),
      // La combinazione che ha chiuso la partita (online, con un server che non la manda ancora, resta l'ultima ricordata).
      wins.length ? shareButton(wins[wins.length - 1], "cr-share") : null)));
  Sound.setTheme("menu");
}

// Passaggio del telefono: la schermata sta nel body, fuori dal disegno della partita. Ogni volta che un bot risponde la partita si ridisegna:
// se la schermata fosse parte del disegno ricomincerebbe da capo (il nome sparisce e riappare) e un tocco in quel momento andrebbe perso.
/** @type {HTMLElement | null} */
let curtainEl = null;
let curtainFor = "";
/** @param {boolean} [fade] */
function dropCurtain(fade = false) {
  const c = curtainEl;
  curtainEl = null; curtainFor = "";
  if (!c) return;
  if (fade && motionOn() && c.animate) {
    // Dissolvenza breve: intanto copre ancora lo schermo, così un doppio tocco non sceglie una carta per sbaglio.
    c.onclick = null;
    c.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: "ease-out", fill: "forwards" }).onfinish = () => c.remove();
  } else c.remove();
}
/** @param {boolean} show @param {string} id @param {string} name */
function syncCurtain(show, id, name) {
  if (!show) { dropCurtain(); return; }
  if (curtainEl && curtainEl.isConnected && curtainFor === id) return;   // già sullo schermo per lui: non si tocca
  dropCurtain();
  const reveal = () => { curtain = false; dropCurtain(true); Sound.play("deal"); render(); };
  curtainEl = el("div", { class: "curtain", role: "dialog", "aria-label": "È il turno di", onclick: reveal },
    el("div", { class: "iw" },
      name === "Tu"
        ? el("span", {}, "È il tuo turno")
        : [el("span", {}, "È il turno di"),
           el("span", { class: "cur-slot" }, el("span", { class: "cur-gap" }), el("span", { class: "cur-name", style: nameFit(name) }, name))],
      el("span", { class: "cur-sub" }, "Le tue carte sono nascoste finché non tocchi.")));
  curtainFor = id;
  document.body.append(curtainEl);
}

// Passaggio tra un round e l'altro, in un gesto solo. Il velo sta nel body (come il passaggio del telefono) e ha tre momenti:
//  1. si chiude sul finale della pausa, quando la carta vincente è già atterrata: compare «Turno N» nella casella arancione (come «Against» nel marchio);
//  2. mentre copre tutto la partita passa al round nuovo, sotto: il cambio non si vede (niente scatto, niente lampo);
//  3. si apre: compare il nome del Re, il testo svanisce e il velo si alza mentre entrano la carta nera e la mano.
const VEIL_CLOSE_MS = 380;     // quanto ci mette a chiudersi
const VEIL_HOLD_MS = 1000;      // il velo resta chiuso un secondo in più sul finale, con il nome del Re ben leggibile
const VEIL_REVEAL_MS = 620 + VEIL_HOLD_MS;   // dopo il cambio: da qui entrano la carta nera e la mano (il velo si sta aprendo)
const VEIL_LIFT_AT = 560 + VEIL_HOLD_MS;     // dopo il cambio: quando il velo comincia ad aprirsi
const VEIL_LIFT_MS = 460;      // quanto ci mette ad aprirsi
const VEIL_FAIL_MS = 7000;     // se il round nuovo non arriva (stanza chiusa, rete) il velo non resta a vita
/** @type {{ el: HTMLElement, inner: HTMLElement, king: HTMLElement, full: boolean, opening: boolean, waiting: Array<() => void>, fail: number } | null} */
let veil = null;
let veilStart = 0;             // timer che chiude il velo poco prima della fine della pausa
let veilRound = -1;            // round per cui la chiusura è già programmata (online)
function cancelVeilStart() { clearTimeout(veilStart); veilStart = 0; }
/** Toglie il velo (con una breve dissolvenza se si vede) e annulla ciò che era programmato. @param {boolean} [fade] */
function dropRoundIntro(fade = false) {
  cancelVeilStart();
  veilRound = -1;
  const v = veil;
  veil = null;
  if (!v) return;
  clearTimeout(v.fail);
  v.waiting.length = 0;
  if (fade && motionOn() && v.el.animate) {
    const from = +getComputedStyle(v.el).opacity;
    v.el.animate([{ opacity: from }, { opacity: 0 }], { duration: 200, easing: "ease-out", fill: "forwards" }).onfinish = () => v.el.remove();
  } else v.el.remove();
}
// Tutto ciò che sta sopra la partita fuori dal suo disegno: da togliere quando si esce dalla partita.
/** @param {boolean} [fade] */
function dropGameOverlays(fade = false) { dropCurtain(); dropRoundIntro(fade); closeJollyKeyboard(); }
/** Esegue `fn` quando il velo è chiuso del tutto (subito se non c'è un velo che si sta chiudendo). @param {() => void} fn */
function veilWhenClosed(fn) {
  if (veil && !veil.full) veil.waiting.push(fn); else fn();
}
/** Il velo c'è online e in locale con una persona sola (e i bot): se più persone si passano il telefono, il passaggio ha già la sua schermata. */
const veilAllowed = () => motionOn() && !practice && (!!online || humanIds().length <= 1);
/** Chiude il velo sulla partita. @param {number} round il turno che sta per cominciare */
function closeRoundVeil(round) {
  if (veil || !veilAllowed()) return;
  const lbl = el("span", { class: "rt-lbl" }, "Turno");
  const box = el("span", { class: "rt-box" });
  const num = el("span", { class: "rt-num" }, String(round));
  const king = el("div", { class: "rt-king" });
  const inner = el("div", { class: "rt-in" }, lbl, el("span", { class: "rt-slot" }, box, num), king);
  const ov = el("div", { class: "rt", "aria-hidden": "true" }, inner);
  document.body.append(ov);
  /** @type {NonNullable<typeof veil>} */
  const v = { el: ov, inner, king, full: false, opening: false, waiting: [], fail: 0 };
  veil = v;
  const ease = "cubic-bezier(.2,.8,.2,1)";
  ov.animate([{ opacity: 0 }, { opacity: 1 }], { duration: VEIL_CLOSE_MS - 60, easing: "ease-out", fill: "forwards" });
  lbl.animate([{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }], { duration: 260, delay: 60, easing: ease, fill: "backwards" });
  box.animate([{ transform: "scaleX(0)" }, { transform: "none" }], { duration: 300, delay: 120, easing: ease, fill: "backwards" });
  num.animate([{ opacity: 0, transform: "scale(.5)" }, { opacity: 1, transform: "scale(1.12)", offset: .7 }, { opacity: 1, transform: "none" }],
    { duration: 380, delay: 220, easing: "cubic-bezier(.2,.9,.3,1.2)", fill: "backwards" });
  setTimeout(() => { if (veil !== v) return; v.full = true; v.waiting.splice(0).forEach((f) => f()); }, VEIL_CLOSE_MS);
  v.fail = window.setTimeout(() => dropRoundIntro(true), VEIL_FAIL_MS);
}
/** Il round nuovo è già disegnato sotto il velo: compare il Re, poi il velo si apre. @param {string} kingName */
function openRoundVeil(kingName) {
  const v = veil;
  if (!v) return;
  clearTimeout(v.fail);
  v.opening = true;
  // Finché la carta nera e la mano non sono entrate non c'è niente da toccare: un tocco non deve finire su carte ancora invisibili.
  v.el.style.pointerEvents = "auto";
  window.setTimeout(() => { if (veil === v) v.el.style.pointerEvents = ""; }, VEIL_REVEAL_MS);
  if (kingName) {
    v.king.replaceChildren(svgNode(GAVEL_SVG), kingName === "Tu" ? el("span", {}, "Il Re sei ", el("b", {}, "tu")) : el("span", {}, "Il Re è ", el("b", {}, kingName)));
    v.king.animate([{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], { duration: 260, delay: 60, easing: "cubic-bezier(.2,.8,.2,1)", fill: "backwards" });
  }
  // Il testo svanisce per primo, poi il velo si alza da solo mentre la carta nera entra: la scritta non resta mai sopra la carta.
  v.inner.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, delay: VEIL_REVEAL_MS - 180, easing: "ease-in", fill: "forwards" });
  v.el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: VEIL_LIFT_MS, delay: VEIL_LIFT_AT, easing: "ease-in-out", fill: "forwards" });
  v.fail = window.setTimeout(() => dropRoundIntro(), VEIL_LIFT_AT + VEIL_LIFT_MS + 80);
}
/** Programma la chiusura del velo negli ultimi istanti della pausa di fine round. @param {number} round il turno che comincia @param {number} pauseMs la pausa intera */
function scheduleRoundVeil(round, pauseMs) {
  cancelVeilStart();
  if (!veilAllowed()) return;
  veilStart = window.setTimeout(() => {
    veilStart = 0;
    if (game && game.phase === "roundEnd" && inGame()) closeRoundVeil(round);
  }, Math.max(0, pauseMs - VEIL_CLOSE_MS - 60));
}

function render() {
  // Il velo si sta chiudendo: il disegno del round nuovo aspetta che copra tutto, così il cambio non si vede.
  if (veil && !veil.full) { if (!veil.waiting.includes(render)) veil.waiting.push(render); return; }
  if (online && !online.state?.game) { dropGameOverlays(); Sound.setTheme("menu"); return renderLobby(); }
  if (!game) return setup();
  app.classList.remove("still"); paintKey = "game"; // in partita le animazioni restano sempre attive
  // Entrando in partita nessun campo di testo deve restare attivo (e con lui la tastiera): fa eccezione solo il jolly mentre si scrive.
  dropStrayFocus();
  Sound.setTheme("game");
  document.body.classList.add("in-game");
  const next = viewerFor();
  if (next !== lastViewer) {
    lastViewer = next;
    viewer = next;
    selected = [];
    judgeSel = null;
    curtain = !online && humanIds().length > 1;
    if (curtain) Sound.play("turn");
  }
  viewer = next;
  const s = game.publicState(viewer);
  // Il Memory del Re non è finito prima che tutti rispondessero: il jolly sfuma via con un'animazione.
  if (mem && mem.round === s.round && !mem.won && !mem.expired && s.phase !== "playing") { mem.expired = true; expiredFlash(); }
  // Le copie della carta in volo non devono sopravvivere fuori dalla pausa di fine round.
  if (s.phase !== "roundEnd") document.querySelectorAll(".shrink-ghost").forEach((n) => n.remove());
  if (s.phase === "playing" && selected.length === 0) wordsShown = 0;
  if (s.phase === "playing") stripShown = -1;   // nuovo giro: le combinazioni ripartono coperte
  // Il jolly vinto con il Memory si conta quando lo stato dice che è mio (non quando lo si gioca, né di nuovo a ogni rientro nella stanza).
  if (online) {
    const holds = s.jollyHolder === online.you;
    if (jollyMine === false && holds) bumpStat("jolly");
    jollyMine = holds;
  } else jollyMine = null;
  if (s.phase === "over") {
    if (!online && !practice && countedSeq !== localGameSeq) {
      countedSeq = localGameSeq;
      countGame(false, !game.player(game.winner).isBot);
      deckGameOver(!game.player(game.winner).isBot);
    } else if (online && s.winnerSeed != null && countedOnlineGame !== `${online.code}#${s.winnerSeed}`) {
      countedOnlineGame = `${online.code}#${s.winnerSeed}`;
      countGame(true, game.winner === online.you);
      deckGameOver(game.winner === online.you);
    }
    recordWin(s, game.player(game.winner).name);   // l'ultimo turno passa direttamente a "finita": la combinazione che ha chiuso la partita
    return renderWinner();
  }
  const isJudge = s.judgeId === viewer;
  const me = s.players.find((p) => p.id === viewer);
  const need = s.black ? s.black.blanks : 1;
  const judging = s.phase === "judging" && isJudge;
  if (judging) resetJudgeIfNewRound();
  // Online il telefono non cambia "giocatore di turno": il segnale è il passaggio a "devi agire", una volta per fase.
  const actionable = !!online && (s.phase === "playing" ? (!isJudge && !!me && !me.hasPlayed) : (s.phase === "judging" && isJudge));
  const actKey = actionable ? `${s.round}:${s.phase}` : null;
  if (actKey && actKey !== lastActKey) Sound.play("turn");
  lastActKey = actKey;
  const showPrivate = !curtain;
  // Intermezzo del nuovo round: non quando il passaggio del telefono copre già lo schermo, né nella partita di prova del tutorial.
  const rt = roundIntroPending && s.phase === "playing" && !curtain && !practice && motionOn() && !!veil;
  if (s.phase === "playing") roundIntroPending = false;
  // Il velo serve solo se c'è il round nuovo da scoprire: con il passaggio del telefono o fuori dal giro si toglie (e non resta programmato).
  if (s.phase !== "roundEnd") { cancelVeilStart(); if (veil && !rt && !veil.opening) dropRoundIntro(true); }   // un altro disegno mentre il velo si apre (un bot risponde, arriva uno stato) non lo interrompe

  // La carta vincente vola sotto il nome del vincitore all'inizio della pausa, poi il turno successivo parte.
  const roundPause = online ? 4000 : LOCAL_ROUND_PAUSE_MS;
  const shrinkNow = s.phase === "roundEnd" && shrinkRound !== s.round;
  if (shrinkNow) shrinkRound = s.round;

  // Una scheda per giocatore: il volto del suo avatar in un cerchio, il nome e il punteggio. Il Re ha la scheda arancione;
  // chi ha già risposto ha il cerchio verde (nessuna scritta: il Re e lo stato restano leggibili anche per chi non vede i colori).
  // La scheda si tocca per aprire quella del giocatore: online tutte (con le statistiche), in locale solo i bot (con la loro descrizione).
  const board = el("div", { class: "board", role: "group", "aria-label": "Giocatori" },
    s.players.map((p) => {
      const won = s.phase === "roundEnd" && game.lastWinner === p.id;
      const isRe = p.id === s.judgeId;
      const tappable = !!online || !!p.isBot;
      // In locale la scheda arancione è di chi tiene il telefono (con un solo umano e dei bot, sempre lui); il Re si riconosce dal martelletto.
      // Online resta com'era: arancione il Re, un filo scuro attorno a te.
      const isNow = !online && p.id === viewer;
      const open = tappable ? () => { Sound.play("tap"); openPlayerCard(p, s); } : null;
      return el("div", {
        class: ["seat", isRe ? "re" : "", online && isRe ? "judge" : "", isNow ? "now" : "", s.phase === "playing" && p.hasPlayed ? "played" : "", won ? "won" : "",
          online && p.id === viewer && !isRe ? "turn" : "", tappable ? "tappable" : "", online && p.connected === false ? "off" : ""].join(" "),
        role: tappable ? "button" : "group",
        ...(tappable ? { tabindex: "0", "aria-haspopup": "dialog", onclick: open,
          onkeydown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } } } : {}),
        "aria-label": `${p.name}${isRe ? ", Re" : ""}${online && p.connected === false ? ", non collegato" : ""}${s.phase === "playing" && p.hasPlayed ? ", ha risposto" : ""}, ${p.score} ${p.score === 1 ? "punto" : "punti"}`,
      },
        faceNode(playerAvatar(p), "av"),
        el("div", { class: "who" },
          el("div", { class: "name" }, s.jollyHolder === p.id ? el("span", { class: "jolly-crown", title: "Ha il jolly", innerHTML: CROWN_SVG }) : null, p.name),
          // Nel turno in cui giudica il Re non fa punti: nel tondo del punteggio c'è il martelletto.
          isRe ? el("div", { class: "pts gv", role: "img", "aria-label": "Re" }, svgNode(GAVEL_SVG)) : el("div", { class: "pts" }, p.score)));
    }));

  let mainCard = null;
  let extraRow = null;    // fila delle combinazioni, sotto la carta nera (per chi non è il Re)
  let note = null;
  let actions = null;
  let rail = null;
  let railLabel = "";

  if (s.phase === "over") {
    const w = game.player(game.winner);
    note = el("div", { class: "banner win" },
      el("h2", {}, `${wonLabel(w.name)} ${w.name}`),
      el("p", { class: "hidden-msg" }, `Punteggio finale: ${w.score} punti.`),
      el("button", { class: "primary", type: "button", onclick: exitGame }, "Nuova partita"));
  } else if (judging && showPrivate) {
    const total = s.reveal.length;
    if (judgeMode === "browse") {
      const r = s.reveal[judgeView];
      mainCard = blackCard(s, r.cards.map((c) => c.text), { label: `Combinazione ${judgeView + 1} di ${total}`, turn: true });
      note = el("p", { class: "hidden-msg" }, "Leggi tutte le combinazioni. Non sai chi le ha giocate.");
      actions = el("div", { class: "judge-nav" },
        el("button", { type: "button", disabled: judgeView === 0, onclick: () => { setJudgeView(judgeView - 1); render(); } }, "← Precedente"),
        judgeView < total - 1
          ? el("button", { class: "primary", type: "button", onclick: () => { setJudgeView(judgeView + 1); Sound.play("flip"); render(); } }, "Successiva →")
          : el("button", { class: "primary", type: "button", onclick: () => { setJudgeView(total - 1); markCompare(); judgeMode = "compare"; enterPending = true; Sound.play("flip"); render(); } }, vediTutteLabel(total)));
    } else {
      // Solo le carte: un tocco seleziona, poi sulla carta compaiono la X (torna) e la V (conferma).
      note = null;
      enterPending = false;
      mainCard = comboRow(s, judgeSel, true);
    }
  } else if (s.phase === "judging" && s.compare) {
    // Gli altri vedono le combinazioni affiancate, come il Re, e la scelta che sta facendo.
    note = el("p", { class: "hidden-msg" }, `${s.players.find((p) => p.id === s.judgeId)?.name ?? "Il Re"} sta scegliendo…`);
    mainCard = comboRow(s, s.selected, false);
  } else if (s.phase === "judging") {
    note = el("p", { class: "hidden-msg" }, `${game.judge.name} sta leggendo le risposte…`, fastMineTag(s));
    if (!isJudge) { mainCard = comboRow(s, null, false, s.peek ?? -1); }
  } else if (s.phase === "roundEnd") {
    const last = game.lastWinner ? game.player(game.lastWinner) : null;
    if (wonRound !== s.round && last) {
      wonRound = s.round;
      countRound(s, last);
      recordWin(s, last.name);
      Sound.play("win");
      fastResultToast(s, me.id);
    }
    note = null;
    // In locale il round successivo parte da solo; online lo fa il server. In entrambi i casi il velo si chiude negli ultimi istanti della pausa.
    if (!online && !roundTimer) { roundTimer = setTimeout(nextRound, LOCAL_ROUND_PAUSE_MS); scheduleRoundVeil(s.round + 1, LOCAL_ROUND_PAUSE_MS); }
    if (online && veilRound !== s.round) { veilRound = s.round; scheduleRoundVeil(s.round + 1, roundPause); }
  } else if (isJudge) {
    // Il Memory esiste solo online: in locale il telefono passa di mano, quindi non avrebbe senso.
    note = (online && s.jolly !== false && s.jollyHolder === null && !(mem && mem.won && mem.round === s.round)) ? memoryBoard(s) : el("p", { class: "hidden-msg" }, "Sei il Re: aspetta che gli altri confermino.");
  } else if (s.phase === "playing" && !me.hasPlayed) {
    note = null;   // niente istruzioni in primo piano: la carta nera stessa dice quando è pronta
  } else if (me.hasPlayed) {
    note = el("p", { class: "hidden-msg" }, "Risposta confermata. Aspetta gli altri giocatori.", fastMineTag(s));
  }

  // Carta nera in cima. Nella vista "tutte e tre" del Re compare solo quando ha scelto una risposta,
  // già compilata con quella scelta; le altre restano in elenco.
  // Chi non è il Re vede la stessa schermata del Re (combinazioni affiancate), senza poter scegliere.
  const comparing = (judging && judgeMode === "compare" && showPrivate) || (s.phase === "judging" && !isJudge);
  blindNow = false;
  const memoryUp = !!(note && note.classList && note.classList.contains("memory"));
  if (!comparing && !memoryUp) {
    const canPlay = s.phase === "playing" && !isJudge && !me.hasPlayed && showPrivate;
    const slam = slamPending;
    slamPending = false;
    if (!selected.includes(JOLLY)) { jollyDraft = ""; closeJollyKeyboard(); }
    // Chi deve rispondere vede a che punto è: "1 di 2 scelte", poi "Pronta" quando compaiono la X e la V.
    const progress = canPlay && need > 0 && selected.length > 0
      ? (selected.length >= need ? "Pronta" : `${selected.length} di ${need} scelte`)
      : undefined;
    // Al buio: finché si risponde, la carta nera resta coperta (per tutti, anche per il Re); si scopre quando comincia il giudizio.
    blindNow = s.twist === "blind" && s.phase === "playing";
    mainCard = blackCard(s, previewWhites(s), { canPlay, slam, jollyAt: canPlay ? selected.indexOf(JOLLY) : -1, label: progress, turn: true, covered: blindNow });
    // Il Re che sfoglia: «Leggi» e «Segnala» sulla combinazione che ha davanti.
    if (judging && showPrivate && judgeMode === "browse" && s.reveal[judgeView]?.cards) addSentenceTools(mainCard, s, s.reveal[judgeView].cards);
    // Risposte complete: sulla carta nera compaiono X (annulla la scelta) e V (conferma), come per il Re.
    if (canPlay && need > 0 && selected.length === need) {
      const blk = mainCard.querySelector(".black");
      if (blk) {
        blk.classList.add("ready");
        const ctrl = el("div", { class: "combo-ctrl" },
          el("button", { type: "button", class: "cc-x", "aria-label": "Annulla la scelta", onclick: (e) => { e.stopPropagation(); selected = []; wordsShown = 0; Sound.play("pick"); render(); } }, "✕"),
          el("button", { type: "button", class: "cc-v", "aria-label": "Conferma la risposta", disabled: selected.includes(JOLLY) && !jollyDraft.trim(), onclick: (e) => { e.stopPropagation(); humanPlay(); } }, "✓"));
        blk.append(ctrl);
      }
      // Frase completa: «Leggi» e «Segnala» anche a chi non è il Re (non con il jolly, che è testo libero, né al buio, dove leggere svelerebbe la carta).
      if (!blindNow && !selected.includes(JOLLY)) addSentenceTools(mainCard, s, selected.map((id) => ({ id, text: game.text(id) })));
    }
  } else if (jollyBar || jollyDraft) { jollyDraft = ""; closeJollyKeyboard(); }   // giudizio, Memory o fine: il jolly non si scrive più

  // Al buio: la prima volta che la domanda si vede (inizio del giudizio) la carta si scopre con un piccolo giro.
  if (blindNow) blindRound = s.round;
  else if (blindRound === s.round && s.phase !== "playing" && mainCard) {
    blindRound = -1;
    mainCard.classList.add("unveil");
    Sound.play("flip");
  }

  // Mano: fila di default quando non stai giudicando e lo schermo è tuo.
  if (s.phase !== "over" && !judging && me.hand && showPrivate && !memoryUp) {
    const canSelect = s.phase === "playing" && !isJudge && !me.hasPlayed;
    railLabel = "";
    const deal = dealPending;
    dealPending = false;
    rail = el("div", { class: "rail", role: "group", "aria-label": "La tua mano" },
      handForRail(me.hand).map((c, i) => {
        const idx = selected.indexOf(c.id);
        // Con una sola risposta da dare, toccarne un'altra sostituisce la scelta; con più risposte si deseleziona prima.
        const full = need > 1 && selected.length >= need && idx < 0;
        const node = el("button", {
          class: "card" + (idx >= 0 ? " sel" : "") + (deal ? " deal" : ""),
          type: "button",
          disabled: !canSelect || full,
          "aria-pressed": String(idx >= 0),
          onclick: () => {
            if (c.jolly) { if (idx >= 0) closeJollyKeyboard(); else openJollyKeyboard(); }
            // Scelte in ordine: deselezionando la prima, la seconda diventa la prima.
            if (idx >= 0) selected.splice(idx, 1);
            else if (need === 1) { selected = [c.id]; wordsShown = 0; }   // la parola nuova deve comparire con l'animazione
            else selected.push(c.id);
            Sound.play("pick");
            render();
          },
        }, el("span", { class: "num" }, idx >= 0 ? String(idx + 1) : ""),
          c.jolly ? el("img", { class: "jolly-img", src: JOLLY_IMG, alt: "Carta jolly", draggable: "false" }) : el("span", { class: "txt" }, c.text));
        node.style.setProperty("--i", i);
        node.style.setProperty("--cat", catColor(c.cat));
        if (c.jolly) node.classList.add("jolly");
        else node.append(el("span", { class: "kind" }, catIcon(c.cat), el("span", {}, KIND[c.cat] ?? c.cat)));
        if (c.jolly) return node;
        return node;
      }));
  }

  // Cambia mano: sopra la mano, finché hai da rispondere. Un tondo come il volto dei giocatori: il simbolo è arancione e il numerino in alto dice
  // quanti cambi restano (∞ se si può a ogni turno, una volta). Esaurito, o già usato in questo turno, il tondo diventa grigio. Alla conferma scarta tutto.
  const twistNode = twistBanner(s);   // l'icona del round speciale (null se il turno è normale)
  const toolsOn = !!rail && s.phase === "playing" && !isJudge && !me.hasPlayed;
  let reshuffleBtn = null;
  if (toolsOn && s.reshuffleRule > 0) {
    const left = s.reshufflesLeft, unlimited = s.reshuffleRule >= 99, can = !!s.canReshuffle;
    const said = can ? (unlimited ? "Cambia mano, una volta a turno" : `Cambia mano, ${left} ${left === 1 ? "cambio rimasto" : "cambi rimasti"}`)
      : s.reshuffledNow ? `Mano cambiata in questo turno${unlimited ? "" : `, ${left} ${left === 1 ? "cambio rimasto" : "cambi rimasti"}`}` : "Cambi finiti";
    reshuffleBtn = el("button", { type: "button", class: "reshuffle", disabled: !can, "aria-label": said, title: said, onclick: () => askReshuffle(me.id, left, unlimited) },
      svgNode(CHANGE_SVG),
      el("span", { class: "rs-badge" + (unlimited ? " inf" : ""), "aria-hidden": "true" }, unlimited ? "∞" : String(left)));
  }
  // Un'unica fascia: a sinistra l'icona del round speciale, a destra il cambia mano (stessa grandezza, stessa altezza). Sopra la mano quando c'è;
  // nelle altre fasi del turno (il Re che aspetta o giudica, la pausa) la fascia sta in cima al fondo dello schermo, con la sola icona.
  const reshuffleRow = toolsOn && (reshuffleBtn || twistNode) ? el("div", { class: "rail-tools" }, twistNode, reshuffleBtn) : null;
  const twistStrip = !toolsOn && twistNode ? el("div", { class: "rail-tools" }, twistNode) : null;
  // Con il jolly in mano (è la prima carta) una riga lo ricorda, finché non lo si tocca.
  const jollyTip = rail && s.phase === "playing" && !isJudge && !me.hasPlayed && !selected.includes(JOLLY) && me.hand.some((c) => c.jolly)
    ? el("p", { class: "rail-tip" }, el("b", {}, "Hai il jolly: "), "toccalo e scrivi quello che vuoi.") : null;
  const railBlock = rail ? el("div", { class: "col rail-block", style: "gap:6px" },
    railLabel ? el("span", { class: "label" }, railLabel) : null,
    reshuffleRow,
    jollyTip,
    rail) : null;

  // Passaggio di turno: "Passa a" · una barra che si riempie · il nome · "il telefono".
  // Sotto, la frase sulle carte nascoste. Toccando lo schermo si mostrano le carte.
  // Stessa struttura dell'apertura: "Passa a" · la casella che diventa il nome · "il telefono".
  syncCurtain(curtain, me.id, me.name);

  // Al primo render di pausa la carta resta visibile: sarà shrinkWinner a farla rimpicciolire.
  // Nei render successivi (stesso round) è già finita, quindi resta nascosta.
  if (s.phase === "roundEnd" && !shrinkNow && shrinkRound === s.round && mainCard) mainCard.style.visibility = "hidden";
  // Se il Re ha già scelto, il punto parte dalla combinazione che gli altri vedevano.
  const oldSrc = s.phase === "roundEnd" && s.pickedIndex != null ? app.querySelector(`.combo[data-idx="${s.pickedIndex}"] .black`) : null;
  if (oldSrc && !pendingFrom) pendingFrom = { rect: oldSrc.getBoundingClientRect(), node: oldSrc };
  // Il volo parte dalla combinazione che si vedeva: la carta grande della vincente non compare a parte.
  if (s.phase === "roundEnd" && pendingFrom && mainCard) mainCard.style.visibility = "hidden";
  requestAnimationFrame(() => { fitText(app); refreshFades(app); keepSeatsInView(); });
  const oldRow = app.querySelector(".combo-row");
  comboScroll = oldRow ? oldRow.scrollLeft : null;
  const oldLeft = app.querySelector(".reshuffle .rs-badge")?.textContent;
  app.replaceChildren(
    el("div", { class: "game", onclick: () => { if (twistOpen) closeTwist(); }, ...(rt ? { style: `--rt:${VEIL_REVEAL_MS}ms` } : {}) },
      el("header", { class: "hud" }, boardWrap(board)),
      el("main", { class: "stage" }, mainCard && !mainCard.classList.contains("black-wrap") ? turnTag(s, "turn-top") : null, mainCard, extraRow, note),
      el("footer", { class: "dock" }, twistStrip, actions, railBlock)));
  if (rt) openRoundVeil(s.players.find((p) => p.id === s.judgeId)?.name ?? "");
  // Il numerino dei cambi che scende fa un piccolo balzo.
  const newLeft = app.querySelector(".reshuffle .rs-badge");
  if (newLeft && oldLeft != null && oldLeft !== newLeft.textContent && motionOn() && newLeft.animate) {
    newLeft.animate([{ transform: "scale(1)" }, { transform: "scale(1.6)" }, { transform: "scale(1)" }], { duration: 420, easing: "cubic-bezier(.2,.9,.3,1.4)" });
  }
  // La fila ricostruita riprende la posizione in cui la stava guardando chi scorre.
  const row = app.querySelector(".combo-row");
  if (row && comboScroll !== null) row.scrollLeft = comboScroll;
  comboScroll = null;
  // Si scorre alla combinazione scelta solo quando cambia, non a ogni aggiornamento.
  const selNode = /** @type {HTMLElement|null} */ (app.querySelector(".combo.sel"));
  const selKey = selNode ? selNode.dataset.idx : null;
  if (selKey !== scrolledSel) { scrolledSel = selKey; selNode?.scrollIntoView({ inline: "center", block: "nearest" }); }
  if (shrinkNow) {
    const from = pendingFrom;
    pendingFrom = null;
    setTimeout(() => shrinkWinner(roundPause, from), 0);
  }
  // Offline: toccando lo schermo durante la pausa si passa subito al turno dopo.
  if (!online && s.phase === "roundEnd") {
    app.querySelector(".game")?.addEventListener("click", () => { if (game && game.phase === "roundEnd") nextRound(); }, { once: true });
  }
  magicPrune();
  // La frase che si stava leggendo non è più sullo schermo (altra combinazione, scelta fatta, nuovo turno): la voce si ferma.
  const reading = Speech.speaking();
  if (reading?.startsWith("frase:") && ![...app.querySelectorAll(".sl-btn.say")].some((b) => /** @type {HTMLElement} */ (b).dataset.say === reading)) Speech.stop();
}

// Animazione della carta vincente: una copia fissa sopra tutto scende fino al segnaposto sotto il vincitore.
// La copia sta fuori dalla scena (che taglia ciò che esce), così passa sopra le informazioni e non sparisce.
function shrinkWinner(total, from = null) {
  const card = /** @type {HTMLElement|null} */ (app.querySelector(".stage .black"));
  const mini = /** @type {HTMLElement|null} */ (app.querySelector(".seat.won .av"));   // la carta atterra sul volto del vincitore
  const src = from ? from.node : card;
  if (!src || !mini) return;
  if (!motionOn()) return;
  keepSeatsInView(true);   // il posto del vincitore deve essere in vista prima di calcolare dove atterra la carta
  const wait = 150, run = 900; // il volo dura poco; il segnaposto resta dopo
  const a = from ? from.rect : card.getBoundingClientRect(), t = mini.getBoundingClientRect();
  const k = Math.min(t.width / a.width, 0.2);
  const dx = t.left + t.width / 2 - (a.left + a.width / 2);
  const dy = t.top + t.height / 2 - (a.top + a.height / 2);
  const ghost = src.cloneNode(true);
  /** @type {HTMLElement} */ (ghost).querySelector(".twist")?.remove();   // l'icona del round speciale non vola con la carta
  ghost.querySelectorAll(".sl-tools").forEach((n) => n.remove());   // «Leggi» e «Segnala» restano sulla carta del Re, non volano
  ghost.classList.add("shrink-ghost");
  ghost.removeAttribute("style");
  Object.assign(ghost.style, {
    position: "fixed", left: a.left + "px", top: a.top + "px",
    width: a.width + "px", height: a.height + "px", margin: "0",
    zIndex: "200", pointerEvents: "none", transform: "none",
  });
  app.append(ghost);   // dentro la schermata: la prossima aggiornamento della partita la toglie, senza copie vaganti
  if (card) card.style.visibility = "hidden";
  ghost.animate([{ transform: "none" }, { transform: `translate(${dx}px, ${dy}px) scale(${k})` }],
    { duration: run, delay: wait, easing: "cubic-bezier(.5,0,.2,1)", fill: "forwards" });
  // All'arrivo il volto e il punteggio fanno un piccolo balzo.
  mini.animate([{ transform: "scale(1)" }, { transform: "scale(1.22)" }, { transform: "scale(1)" }], { duration: 420, delay: wait + run - 80, easing: "ease-out" });
  const pts = app.querySelector(".seat.won .pts");
  if (pts) pts.animate([{ transform: "scale(1)" }, { transform: "scale(1.5)" }, { transform: "scale(1)" }], { duration: 480, delay: wait + run - 80, easing: "cubic-bezier(.2,.9,.3,1.4)" });
  shrinkGhost = ghost;
  setTimeout(() => { ghost.remove(); if (shrinkGhost === ghost) shrinkGhost = null; }, wait + run);
}

// Nessuno zoom della pagina: il browser dentro iOS ignora user-scalable=no e manda "gesturestart"; sul computer Ctrl + rotella zooma.
// (Il pizzico che ingrandisce le carte negli elenchi dei mazzi ascolta i tocchi per conto suo e non ne dipende.)
for (const type of ["gesturestart", "gesturechange", "gestureend"]) document.addEventListener(type, (e) => e.preventDefault());
document.addEventListener("wheel", (e) => { if (e.ctrlKey) e.preventDefault(); }, { passive: false });

// Ogni pulsante suona e vibra un poco (i pulsanti disattivati no).
document.addEventListener("click", (e) => {
  const b = /** @type {HTMLButtonElement|null} */ (/** @type {Element} */ (e.target).closest?.("button"));
  if (b && !b.disabled && !b.classList.contains("chip")) Sound.play("tap");
  else if (b && b.classList.contains("chip")) Sound.play("pick");
}, true);

// Primo gesto dell'utente: sblocca l'audio e applica le impostazioni sonore.
document.addEventListener("pointerdown", () => {
  if (unlocked) return;
  unlocked = true;
  Sound.unlock();
  applySettings();
}, { once: false });

// ------------------------------------------------------------------ online
// Il server tiene stanze, mani e turni. Qui c'è solo la connessione e una "partita"
// che legge lo stato ricevuto, con gli stessi metodi del motore locale.

const SESSION_KEY = "cah-online";
// Online con Firebase Realtime Database. Il telefono di chi crea la stanza la fa girare (tools/room.js);
// gli altri scrivono nella casella "inbox" della stanza e leggono le risposte in "out/<loro id>".
const FIREBASE_CONFIG = {
  apiKey: "AIzaSyBPB0vXofcHsCCB6SpBY2RzxxnvBBdQZRE",
  authDomain: "cah-italiano.firebaseapp.com",
  databaseURL: "https://cah-italiano-default-rtdb.europe-west1.firebasedatabase.app",
  projectId: "cah-italiano",
  storageBucket: "cah-italiano.firebasestorage.app",
  messagingSenderId: "68861634686",
  appId: "1:68861634686:web:fbc0c14a031dfef91cd02f",
};
const NET_TIMEOUT_MS = 15000;
// Se l'ospite cade (rete, schermo spento) la stanza resta: i giocatori aspettano il suo ritorno per questo tempo.
const HOST_GRACE_MS = 10 * 60 * 1000;
// L'ora in cui l'ospite è caduto la mette il server nel momento della caduta (non quella di quando si è registrato l'avviso: se la stanza è
// aperta da più di 10 minuti, un'ora vecchia farebbe sembrare l'ospite "non tornato" fin dal primo istante).
/**
 * Firebase rifiuta ogni valore con `undefined` dentro (anche in fondo a un oggetto): lancia "value argument contains undefined".
 * Prima di scrivere si passa tutto di qui: le chiavi senza valore spariscono, come nel JSON.
 * @template T @param {T} v @returns {T}
 */
const fbPlain = (v) => JSON.parse(JSON.stringify(v));
const awayStamp = () => (window.firebase?.database?.ServerValue?.TIMESTAMP ?? Date.now());
// Stato dell'ospite dalla stanza: "here" se collegato, "away" se assente da poco, "gone" se oltre il tempo.
function hostState(v) {
  if (!v) return "here";
  return Date.now() - Number(v) > HOST_GRACE_MS ? "gone" : "away";
}
// Avviso fisso in alto, visibile su ogni schermata della stanza. Stringa vuota = niente avviso.
function netBanner(text) {
  let b = document.getElementById("net-banner");
  if (!text) { b?.remove(); return; }
  if (!b) { b = el("div", { id: "net-banner", class: "net-banner", role: "status" }); document.body.append(b); }
  b.textContent = text;
}
let fbDb = null;           // database Firebase, null se l'SDK non si è caricato
let netConnected = false;
let myNetId = null;        // identità di questo telefono nella rete
let hostRoom = null;       // stanza ospitata da questo telefono
let hostCode = null;
let hostSelf = null;       // connessione del padrone di casa verso la propria stanza
const hostConns = new Map();
let joinedCode = null;     // stanza a cui sono collegato come giocatore
let onlineWin = 5;
let homeTab = "home";   // "local" | "online" nella schermata iniziale
let onlineName = "";
let onlineNameFor = "";   // il nome del profilo nel momento in cui si è scritto quello della stanza: se poi il profilo cambia, vale il profilo
let onlineError = "";

// L'elenco delle stanze: ogni stanza ospitata pubblica una riga leggera (nome, ospite, quanti sono, se è privata, se la partita è iniziata) in
// rooms/_lobby/<codice>. La riga sparisce quando la stanza si chiude o l'ospite cade (onDisconnect) e si rinnova ogni pochi minuti, così un
// telefono morto non lascia stanze fantasma. Sta sotto "rooms" per lo stesso motivo del codice dei mazzi: di norma le regole del database lo permettono già.
const LOBBY_PATH = "rooms/_lobby";
const LOBBY_BEAT_MS = 4 * 60 * 1000;     // ogni quanto l'ospite rinnova la riga
const LOBBY_STALE_MS = 15 * 60 * 1000;   // una riga più vecchia di così non si mostra (l'ospite è sparito senza salutare)
let lobbySig = "";        // l'ultima riga pubblicata: si riscrive solo se cambia
let lobbyTimer = 0;
let lobbyBeat = 0;
let serverOffset = 0;     // differenza tra l'ora del server e quella del telefono
const serverNow = () => Date.now() + serverOffset;
const LOBBY_VIS_KEY = "cah-room-vis";
/** @type {"public"|"private"} */
let newRoomVis = (() => { try { return localStorage.getItem(LOBBY_VIS_KEY) === "private" ? "private" : "public"; } catch { return "public"; } })();
let newRoomPw = "";       // la password che l'ospite ha scelto per la stanza (solo in memoria: in rete va solo l'impronta)
let hostPwPlain = "";     // e quella della stanza aperta, per ricordargliela nella sala d'attesa
let joinFrom = "online";  // da dove si è tentato di entrare ("online" o "rooms"): lì si torna se non si entra
/** @type {{code: string, name: string, hadPw: boolean}|null} */
let joinTry = null;

// La sessione (stanza + token) sta nella memoria del telefono, non solo della scheda: se l'app viene chiusa per sbaglio, riaprendola
// si rientra in stanza da soli. { code, token, host: la stanza è ospitata da questo telefono, left: sono uscito io (si rientra dalla Home), t: ultimo uso }.
const SESSION_TTL_MS = 3 * 60 * 60 * 1000;
const HOST_SNAP_KEY = "cah-host-room";
const loadSession = () => {
  try {
    const v = JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
    if (v && v.code && v.token && Date.now() - (v.t || 0) < SESSION_TTL_MS) return v;
  } catch { /* sessione illeggibile: come se non ci fosse */ }
  return null;
};
const saveSession = (v) => {
  try {
    if (v) localStorage.setItem(SESSION_KEY, JSON.stringify({ ...v, t: Date.now() }));
    else localStorage.removeItem(SESSION_KEY);
  } catch { /* nessuno storage: si perde solo la riconnessione */ }
};
// La stanza ospitata da questo telefono: se l'app si chiude, riaprendola la stanza riparte da qui (partita compresa).
let hostSaveTimer = 0;
const flushHostSnap = () => {
  clearTimeout(hostSaveTimer);
  hostSaveTimer = 0;
  if (!hostRoom || !hostCode) return;
  try {
    const snap = hostRoom.snapshot(hostCode);
    if (snap) localStorage.setItem(HOST_SNAP_KEY, JSON.stringify({ t: Date.now(), net: netId(), snap }));
  } catch { /* memoria piena: la stanza non sarà riprendibile, il gioco continua */ }
};
const saveHostSoon = () => { if (!hostSaveTimer) hostSaveTimer = window.setTimeout(flushHostSnap, 400); };
const loadHostSnap = () => {
  try {
    const v = JSON.parse(localStorage.getItem(HOST_SNAP_KEY) || "null");
    if (v && v.snap && v.net === netId() && Date.now() - (v.t || 0) < HOST_GRACE_MS) return v.snap;
  } catch { /* illeggibile */ }
  return null;
};
const clearHostSnap = () => { clearTimeout(hostSaveTimer); hostSaveTimer = 0; try { localStorage.removeItem(HOST_SNAP_KEY); } catch { /* niente */ } };
// L'app va in secondo piano (o viene chiusa): la stanza si salva subito, senza aspettare.
document.addEventListener("visibilitychange", () => { if (document.hidden) flushHostSnap(); });
window.addEventListener("pagehide", flushHostSnap);

// Il telefono avvisa così di un problema nativo (per esempio nell'aggiornamento), senza chiudere l'app.
window.onNativeError = (msg) => toast(msg, "err");

// ===== Avvisi =====
// Un solo stile per tutti gli avvisi (toast e avvisi della stanza): scheda con un tondo colorato e l'icona del tipo, in alto sotto la barra di sistema,
// dove non copre i pulsanti né le carte. Non si tocca (lascia passare i tocchi); resta quanto serve a leggerlo.
const NTF_ICONS = {
  ok: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5"/><path d="M12 7.8h.01" stroke-width="2.8"/>',
  warn: '<path d="M12 3.8 21 19.6H3z"/><path d="M12 10v4.2"/><path d="M12 17h.01" stroke-width="2.8"/>',
  err: '<circle cx="12" cy="12" r="9"/><path d="m9 9 6 6M15 9l-6 6"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2.2"/><path d="M8.2 10.5V8a3.8 3.8 0 0 1 7.6 0v2.5"/>',
  friend: '<circle cx="9.5" cy="8.2" r="3.4"/><path d="M3 20c0-3.5 2.8-6 6.5-6"/><path d="M17 10.5v6M14 13.5h6"/>',
  net: '<path d="M3 9.2a13 13 0 0 1 18 0M6 12.6a8.6 8.6 0 0 1 12 0M9 16a4.2 4.2 0 0 1 6 0"/><path d="M12 19.4h.01" stroke-width="2.8"/>',
  exit: '<path d="M14 4.5H7A1.5 1.5 0 0 0 5.5 6v12A1.5 1.5 0 0 0 7 19.5h7"/><path d="M11 12h9M17 8.5l3.5 3.5-3.5 3.5"/>',
};
/** Il tipo di avviso → il nome del suo disegno (quelli che mancano qui usano il disegno omonimo di NTF_ICONS o di GOAL_ICONS). */
const NTF_ICON_OF = { goal: "trophy", fast: "bolt" };
/** Mette un avviso in cima allo schermo. `cls` è "toast" o "notice"; `title` è una riga in grassetto sopra il testo. */
function showNtf(/** @type {string} */ cls, /** @type {string} */ kind, /** @type {string} */ text, title = "") {
  let box = document.getElementById("notices");
  if (!box) { box = el("div", { id: "notices", class: "notices", "aria-live": "polite" }); document.body.append(box); }
  const name = NTF_ICON_OF[kind] ?? kind;
  const path = NTF_ICONS[name] ?? GOAL_ICONS[name] ?? NTF_ICONS.info;
  const icon = svgNode(`<svg ${CAT_ICON_ATTRS}>${path}</svg>`);
  const n = el("div", { class: `${cls} ntf`, role: "status", "data-k": NTF_ICONS[name] || GOAL_ICONS[name] ? kind : "info" },
    el("span", { class: "ntf-ic", "aria-hidden": "true" }, icon),
    el("span", { class: "ntf-t" }, title ? el("b", {}, title) : null, el("span", {}, text)));
  box.append(n);
  while (box.children.length > 3) box.firstElementChild?.remove();
  // Quanto resta: il tempo di leggerlo (più è lungo, più resta).
  const ms = Math.min(7000, (cls === "toast" ? 2800 : 3400) + (text.length + title.length) * 45);
  setTimeout(() => { n.classList.add("out"); setTimeout(() => n.remove(), 300); }, ms);
  return n;
}
/** Un avviso: `kind` = ok | info | warn | err | lock | friend | net | goal | fast. Uno alla volta: l'ultimo prende il posto del precedente. */
function toast(/** @type {string} */ msg, kind = "info", title = "") {
  for (const old of document.querySelectorAll("#notices .toast")) old.remove();
  showNtf("toast", kind, msg, title);
}

// Lascia il campo di testo attivo (se c'è) prima di toglierlo dalla pagina: su Android, se un campo col focus sparisce senza
// aver perso il focus, la tastiera resta "agganciata" e ricompare al tocco successivo, anche sotto le carte.
function dropFocus() {
  const a = document.activeElement;
  if (a instanceof HTMLInputElement || a instanceof HTMLTextAreaElement) a.blur();
}

// Come dropFocus, ma solo per un campo che sta per sparire insieme alla schermata: non tocca i campi di un foglio aperto
// né il jolly mentre si scrive. Si chiama dove la pagina cambia schermata (menu, sala d'attesa, partita).
function dropStrayFocus() {
  const ae = document.activeElement;
  if (ae && !ae.closest(".sheet-bg") && !ae.closest(".jolly-bar")) dropFocus();
}

// Pulsante che non può ancora partire: sembra spento ma si tocca, e al tocco scrive sul pulsante perché (e non parte).
const nudgeTimers = new Map();
function setBlocked(btn, blocked) {
  btn.classList.toggle("blocked", blocked);
  btn.setAttribute("aria-disabled", String(blocked));
}
function nudge(btn, text) {
  if (!btn.dataset.label) btn.dataset.label = btn.textContent ?? "";
  btn.textContent = text;
  btn.classList.remove("shake");
  void btn.offsetWidth;   // fa ripartire l'animazione anche al secondo tocco
  btn.classList.add("shake");
  Sound.play("error");
  clearTimeout(nudgeTimers.get(btn));
  nudgeTimers.set(btn, setTimeout(() => { btn.textContent = btn.dataset.label ?? ""; btn.classList.remove("shake"); }, 2600));
}

// L'identità di questo telefono nella rete resta la stessa anche dopo aver chiuso l'app: serve a rientrare nella stanza di prima.
function netId() {
  if (myNetId) return myNetId;
  try { myNetId = localStorage.getItem("cah-net-id") || sessionStorage.getItem("cah-net-id"); } catch { /* nessuno storage */ }
  if (!myNetId) myNetId = Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  try { localStorage.setItem("cah-net-id", myNetId); } catch { /* nessuno storage */ }
  return myNetId;
}

function initNet() {
  if (fbDb || !window.firebase) return;
  try {
    if (!firebase.apps.length) firebase.initializeApp(FIREBASE_CONFIG);
    fbDb = firebase.database();
    try { fbDb.ref(".info/serverTimeOffset").on("value", (o) => { serverOffset = Number(o.val()) || 0; }); } catch { /* senza scarto vale l'ora del telefono */ }
    fbDb.ref(".info/connected").on("value", (s) => {
      netConnected = !!s.val();
      if (netConnected) { restoreNet(); syncUser(); }
      if (online) { online.offline = !netConnected; render(); }
    });
  } catch { fbDb = null; }
}

// Il telefono dell'ospite: una connessione per ogni telefono degli altri giocatori.
function hostConn(id) {
  let c = hostConns.get(id);
  if (!c) {
    c = hostRoom.connection(id, (raw) => { fbDb.ref(`rooms/${hostCode}/out/${id}`).push(fbPlain(raw)); });
    hostConns.set(id, c);
  }
  return c;
}

// Pubblica (o rinnova) la riga della stanza nell'elenco. Senza force si riscrive solo se qualcosa è cambiato.
function publishLobby(force = false) {
  if (!fbDb || !hostRoom || !hostCode) return;
  const info = hostRoom.info(hostCode);
  if (!info) return;
  const entry = { title: info.title, host: info.host, avatar: info.avatar, players: info.players, max: info.max, started: info.started ? 1 : 0, locked: info.locked ? 1 : 0,
    time: info.time, win: info.win };
  const sig = JSON.stringify(entry);
  if (!force && sig === lobbySig) return;
  lobbySig = sig;
  try {
    const ref = fbDb.ref(`${LOBBY_PATH}/${hostCode}`);
    ref.onDisconnect().remove();
    ref.set(fbPlain({ ...entry, t: awayStamp() })).catch(() => { lobbySig = ""; });
  } catch { lobbySig = ""; }
}
function publishLobbySoon() {
  if (lobbyTimer) return;
  lobbyTimer = window.setTimeout(() => { lobbyTimer = 0; publishLobby(); }, 400);
}
function unpublishLobby(code) {
  clearTimeout(lobbyTimer); lobbyTimer = 0;
  clearInterval(lobbyBeat); lobbyBeat = 0;
  lobbySig = "";
  if (!fbDb || !code) return;
  try {
    const ref = fbDb.ref(`${LOBBY_PATH}/${code}`);
    ref.onDisconnect().cancel();
    ref.remove();
  } catch { /* la riga scade da sola */ }
}

// snap: la stanza salvata, se l'app è stata chiusa e riaperta (vedi resumeSaved).
async function startHosting(code, snap = null) {
  hostCode = code;
  lobbySig = "";
  hostRoom = createRoomHost({ cards: withOverrides(CARDS), turnSeconds: 60, answerSeconds: 0, onRoomGone: () => {}, onChange: () => { saveHostSoon(); publishLobbySoon(); } });
  clearInterval(lobbyBeat);
  lobbyBeat = window.setInterval(() => publishLobby(true), LOBBY_BEAT_MS);
  hostSelf = hostRoom.connection(netId(), (raw) => { try { onMessage(JSON.parse(raw)); } catch { /* ignorato */ } });
  const base = fbDb.ref(`rooms/${code}`);
  if (snap) {
    // Chi è ancora collegato (presenza) viene riagganciato subito; gli altri si riagganciano da soli con il loro token.
    const here = (await base.child("presence").once("value")).val() || {};
    hostRoom.restore(snap, (/** @type {string} */ net) => (net === netId() ? hostSelf : here[net] ? hostConn(net) : null));
  }
  // Un "ospite assente" che compare mentre sono qui è il resto della vecchia connessione: lo tolgo, così nessuno aspetta invano.
  base.child("hostAway").on("value", (a) => { if (a.val() && hostRoom && netConnected) a.ref.remove(); });
  base.child("inbox").on("child_added", (snap) => {
    const d = snap.val();
    snap.ref.remove();
    if (d && d.from && d.msg && hostRoom) hostRoom.handle(hostConn(d.from), d.msg);
  });
  base.child("presence").on("child_removed", (snap) => {
    const c = hostConns.get(snap.key);
    if (c && hostRoom) hostRoom.leave(c);
  });
}

async function createRoom(name, vis = {}) {
  initNet();
  if (!fbDb) throw new Error("Online non disponibile su questo telefono.");
  let code = "";
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  for (let tries = 0; tries < 8; tries++) {
    code = Array.from({ length: 4 }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
    const snap = await fbDb.ref(`rooms/${code}`).once("value");
    if (!snap.exists()) break;
  }
  const ref = fbDb.ref(`rooms/${code}`);
  ref.onDisconnect().update({ hostAway: awayStamp() }); // se l'ospite cade, la stanza resta e i giocatori aspettano
  await ref.set({ host: netId(), created: Date.now() });
  await startHosting(code);
  const pwHash = vis.visibility === "private" ? roomPwHash(code, vis.pw ?? "") : undefined;
  hostPwPlain = vis.visibility === "private" ? String(vis.pw ?? "") : "";
  hostRoom.handle(hostSelf, { type: "create", name, code, avatar: loadProfile().avatar, stats: profileStats(), uid: myUser().id, visibility: vis.visibility ?? "public", pw: pwHash });
  joinedCode = null;
  if (online) online.code = code;
}

// Collega questo telefono alla stanza: ascolta le risposte e segnala la presenza.
function connectTo(code) {
  initNet();
  if (!fbDb) throw new Error("Online non disponibile su questo telefono.");
  joinedCode = code;
  const base = fbDb.ref(`rooms/${code}`);
  const me = base.child(`presence/${netId()}`);
  me.onDisconnect().remove();
  me.set(true);
  base.child(`out/${netId()}`).on("child_added", (snap) => {
    const raw = snap.val();
    snap.ref.remove();
    try { onMessage(JSON.parse(raw)); } catch { /* messaggio non valido: ignorato */ }
  });
  lastHostState = "here";
  // L'ospite chiude la stanza (Esci / Chiudi la stanza): la chiave "host" sparisce, e chi era dentro lo sa invece di restare ad aspettare.
  base.child("host").on("value", (snap) => {
    if (snap.exists() || !online || online.code !== code || !online.you || hostRoom) return;
    saveSession(null);
    leaveNet();
    online = null; game = null;
    homeTab = "home";
    setup();
    toast("L'ospite ha chiuso la stanza.", "net");
  });
  base.child("hostAway").on("value", (snap) => {
    if (!online || online.code !== code) return;
    const st = hostState(snap.val());
    netBanner(st === "away" ? "L'ospite si è disconnesso. La partita riprende quando torna."
      : st === "gone" ? "L'ospite non è tornato: la stanza non è più attiva." : "");
    // L'ospite è tornato (magari dopo aver chiuso e riaperto l'app): mi riaggancio con il mio token, senza aspettare.
    if (st === "here" && lastHostState !== "here" && online.you) {
      const sess = loadSession();
      if (sess && sess.code === code) netSend({ type: "resume", code, token: sess.token });
    }
    lastHostState = st;
  });
}
let lastHostState = "here";

async function joinRoom(code, name, password = "") {
  initNet();
  if (!fbDb) throw new Error("Online non disponibile su questo telefono.");
  const snap = await fbDb.ref(`rooms/${code}`).once("value");
  if (!snap.exists()) throw new Error("Stanza non trovata");
  if (hostState(snap.val().hostAway) === "gone") throw new Error("La stanza non è più attiva");
  connectTo(code);
  online = { code, you: null, state: null, offline: false, winScore: onlineWin };
  joinTry = { code, name, hadPw: !!password };
  netSend({ type: "join", code, name, avatar: loadProfile().avatar, stats: profileStats(), uid: myUser().id, ...(password ? { pw: roomPwHash(code, password) } : {}) });
  setTimeout(() => {
    if (online && !online.you && joinedCode === code) {
      onlineError = "La stanza non risponde: l'ospite potrebbe avere chiuso l'app.";
      leaveNet();
      online = null;
      onlineMenu();
    }
  }, NET_TIMEOUT_MS);
}

function netSend(obj) {
  if (hostRoom && hostSelf) { hostRoom.handle(hostSelf, obj); return; }
  if (joinedCode && fbDb) fbDb.ref(`rooms/${joinedCode}/inbox`).push(fbPlain({ from: netId(), msg: obj }));
}

// Esce dalla stanza: chi ospita la chiude per tutti; gli altri lasciano il proprio posto.
function leaveNet() {
  if (hostCode) stopShare();   // i mazzi condivisi in stanza si ritirano: il codice smette di funzionare
  if (hostCode && fbDb) {
    unpublishLobby(hostCode);
    const ref = fbDb.ref(`rooms/${hostCode}`);
    ref.onDisconnect().cancel();
    ref.off();
    ref.remove();
  }
  if (joinedCode && fbDb) {
    const base = fbDb.ref(`rooms/${joinedCode}`);
    base.child(`out/${netId()}`).off();
    base.child(`presence/${netId()}`).remove();
    base.child("hostAway").off();
    base.child("host").off();
  }
  netBanner("");
  for (const n of document.querySelectorAll("#notices .notice")) n.remove();   // gli avvisi della stanza non restano a schermo dopo l'uscita (un toast che si sta leggendo sì)
  if (hostRoom) clearHostSnap();
  clearTimeout(resumeTimer); resumeTimer = 0; resumeTries = 0;
  hostRoom = null; hostSelf = null; hostCode = null; hostConns.clear();
  hostPwPlain = ""; joinTry = null;
  joinedCode = null;
  noticeSeen = -1;
}

// Quando la rete torna, Firebase ha già tolto i "onDisconnect": va ripristinato tutto ciò che era legato alla connessione.
// Ospite: stanza di nuovo registrata e stato rimandato a tutti. Giocatore: presenza di nuovo segnata e riaggancio con il token.
function restoreNet() {
  if (!fbDb) return;
  try {
    if (hostRoom && hostCode) {
      const ref = fbDb.ref(`rooms/${hostCode}`);
      ref.update({ host: netId(), hostAway: null });
      ref.onDisconnect().update({ hostAway: awayStamp() });
      publishLobby(true);   // la riga dell'elenco cade con la connessione: si rimette
      hostRoom.refresh();
    }
    if (joinedCode && !hostRoom) {
      const me = fbDb.ref(`rooms/${joinedCode}/presence/${netId()}`);
      me.onDisconnect().remove();
      me.set(true);
      const s = loadSession();
      if (online?.you && s && s.code === joinedCode) netSend({ type: "resume", code: s.code, token: s.token });
    }
    // App riaperta senza rete: appena la rete torna si rientra in stanza.
    if (!hostRoom && !joinedCode && online && !online.you) resumeSaved();
  } catch { /* la prossima connessione riprova */ }
}

// Rientra nella stanza salvata: da guest ci si riaggancia con il token; da ospite la stanza riparte dalla fotografia salvata.
// Se la stanza non c'è più (o l'ospite non risponde) si torna alla home e si dice perché.
let resumeTimer = 0;
let resumeTries = 0;
let resuming = false;
async function resumeSaved() {
  const s = loadSession();
  if (!s || !fbDb || resuming || hostRoom || (joinedCode && online?.you)) return;
  resuming = true;
  const giveUp = (/** @type {string} */ msg, keep = false) => {
    if (keep) saveSession({ code: s.code, token: s.token, host: false, left: true }); else saveSession(null);
    clearHostSnap();
    leaveNet();
    online = null; game = null;
    onlineError = "";
    setup();
    if (msg) toast(msg, "net");
  };
  try {
    const snap = await Promise.race([
      fbDb.ref(`rooms/${s.code}`).once("value"),
      new Promise((_, no) => setTimeout(() => no(new Error("timeout")), NET_TIMEOUT_MS)),
    ]);
    if (!snap.exists()) return giveUp("La stanza non esiste più.");
    if (hostState(snap.val().hostAway) === "gone") return giveUp("La stanza non è più attiva.");
    if (s.host) {
      const saved = loadHostSnap();
      if (!saved) return giveUp("La stanza non si può riprendere.");
      try { await startHosting(s.code, saved); } catch (err) { console.warn("[stanza] ripresa non riuscita:", err); return giveUp("La stanza non si può riprendere."); }
      restoreNet();
      return;
    }
    if (!joinedCode) connectTo(s.code);
    netSend({ type: "resume", code: s.code, token: s.token });
    // Nessuna risposta: l'ospite potrebbe essere ancora in riavvio. Si riprova per un po', poi si rinuncia senza perdere il posto.
    clearTimeout(resumeTimer);
    resumeTimer = window.setTimeout(function again() {
      if (!online || online.you || joinedCode !== s.code) return;
      if (++resumeTries > 9) { giveUp("La stanza non risponde. Puoi riprovare dalla Home.", true); return; }
      netSend({ type: "resume", code: s.code, token: s.token });
      resumeTimer = window.setTimeout(again, 8000);
    }, 8000);
  } catch { /* nessuna rete: online resta "Riconnessione in corso…" e riprova quando la rete torna (restoreNet) */ } finally { resuming = false; }
}

// Avvisi della stanza: chi entra, esce, perde la connessione, rientra, o l'ospite che interrompe la partita.
let noticeSeen = -1;
const NOTICE_TEXT = {
  joined: (/** @type {string} */ n) => `${n} è entrato nella stanza`,
  left: (n) => `${n} ha lasciato la stanza`,
  away: (n) => `${n} ha lasciato la stanza · può rientrare`,
  back: (n) => `${n} è rientrato`,
  stopped: (n) => `${n} ha interrotto la partita`,
  kicked: (n) => `${n} è stato espulso dalla stanza`,
  short: () => "Restano meno di 3 giocatori: la partita è interrotta",
};
const NOTICE_KIND = { joined: "friend", left: "exit", away: "exit", back: "ok", stopped: "warn", kicked: "warn", short: "warn" };
function showNotices(/** @type {any} */ m, first) {
  const list = Array.isArray(m.notices) ? m.notices : [];
  if (first || noticeSeen < 0) { noticeSeen = list.reduce((x, n) => Math.max(x, n.id), 0); return; }
  for (const n of list) {
    if (n.id <= noticeSeen) continue;
    noticeSeen = n.id;
    const text = NOTICE_TEXT[n.kind]?.(n.name);
    if (text && n.pid !== m.you) pushNotice(text, NOTICE_KIND[n.kind] ?? "info");
  }
}
function pushNotice(/** @type {string} */ text, kind = "info") {
  showNtf("notice", kind, text);
  Sound.play("tap");
}

let sessionTouched = 0;
function onMessage(m) {
  if (m.type === "error") {
    Sound.play("error");
    if (m.message === "Sessione non valida") {
      saveSession(null);
      leaveNet();
      online = null;
      game = null;
      onlineError = "";
      setup();
      toast("Non sei più in quella stanza.", "net");
      return;
    }
    // Un tentativo di entrare respinto dall'ospite (password, stanza piena, partita iniziata, esclusione): si torna da dove si era partiti.
    if (online && !online.you && joinTry && joinedCode === joinTry.code) {
      const t = joinTry;
      leaveNet();
      online = null; game = null;
      if (m.message === "Password sbagliata") { askRoomPassword(t.code, t.name, t.hadPw ? "Password sbagliata, riprova." : ""); return; }
      if (joinFrom === "rooms") { homeTab = "rooms"; setup(); toast(m.message, "warn"); }
      else { onlineError = m.message; onlineMenu(); }
      return;
    }
    if (online) toast(m.message, "warn");
    else { onlineError = m.message; onlineMenu(); }
    return;
  }
  if (m.type === "kicked") {
    bumpStat("ke");
    saveSession(null);
    leaveNet();
    online = null; game = null;
    homeTab = "home";
    setup();
    toast("L'ospite ti ha espulso dalla stanza.", "err");
    return;
  }
  if (m.type === "joined") {
    online = { ...(online || {}), code: m.code, you: m.playerId, state: online?.state ?? null, offline: false, winScore: onlineWin };
    saveSession({ code: m.code, token: m.token, host: !!hostRoom, left: false });
    clearTimeout(resumeTimer); resumeTimer = 0; resumeTries = 0;
    onlineError = "";
    joinTry = null;
    return;
  }
  if (m.type === "state") {
    const prev = online?.state?.game ?? null;
    const firstState = !online?.state;
    online = { ...(online || {}), code: m.code, you: m.you, state: m, offline: false, winScore: onlineWin };
    showNotices(m, firstState);
    if (Date.now() - sessionTouched > 60000) { sessionTouched = Date.now(); const sess = loadSession(); if (sess) saveSession(sess); }
    if (m.game) {
      if (!prev || prev.round !== m.game.round) {
        dealPending = true;
        slamPending = true;
        roundIntroPending = !!prev;   // il primo round della partita (o un rientro) non ha l'intermezzo
        selected = [];
        judgeSel = null;
      } else if (reshuffleSent) {
        dealPending = true;   // la mano appena cambiata arriva con questo stato
        selected = [];
      } else if (prev.phase === "judging" && (prev.reveal?.length ?? 0) !== (m.game.reveal?.length ?? 0)) {
        judgeSel = null;      // una combinazione è sparita (giocatore espulso): la scelta del Re si riallinea
      }
      reshuffleSent = false;
      game = makeAdapter(m);
    } else {
      game = null;
    }
    render();
  }
}

// Stesso contratto del motore locale, ma i dati arrivano dal server e le azioni vanno via rete.
function makeAdapter(m) {
  const s = m.game;
  const handOf = () => s.players.find((p) => p.id === m.you)?.hand ?? [];
  return {
    phase: s.phase,
    round: s.round,
    judge: s.players.find((p) => p.id === s.judgeId) ?? { id: s.judgeId, name: "?" },
    players: s.players.map((p) => ({ ...p, isBot: false })),
    currentBlack: s.black,
    winner: s.winner,
    winnerSeed: s.winnerSeed,
    lastWinner: s.lastWinner,
    opts: { winScore: s.winScore, jolly: s.jolly !== false },
    publicState: () => s,
    player: (id) => s.players.find((p) => p.id === id),
    text: (id) => [...handOf(), ...(s.reveal || []).flatMap((r) => r.cards)].find((c) => c.id === id)?.text ?? "",
    play: (_id, ids, jolly) => netSend({ type: "play", cards: ids, jolly }),
    pick: (_id, index) => netSend({ type: "pick", index }),
    nextRound: () => netSend({ type: "next" }),
    reshuffleHand: () => netSend({ type: "reshuffle" }),
  };
}

// Cambia mano: chiede conferma (le carte scartate non tornano), poi scarta tutta la mano e ne pesca di nuove.
let reshuffleSent = false;   // online: la mano nuova arriva con il prossimo stato e va distribuita con l'animazione
function askReshuffle(id, left, unlimited) {
  let bg;
  const close = () => closeSheet(bg);
  const go = () => {
    close();
    selected = []; wordsShown = 0;
    try {
      if (online) { reshuffleSent = true; game.reshuffleHand(id); return; }
      game.reshuffleHand(id);
    } catch { reshuffleSent = false; return; }
    dealPending = true;
    Sound.play("deal");
    render();
  };
  const text = unlimited ? "Scarti le tue carte e ne peschi di nuove. Lo puoi fare una volta per turno."
    : `Scarti le tue carte e ne peschi di nuove. Dopo questo cambio te ne restano ${left - 1}.`;
  bg = openSheet({ title: "Cambiare tutta la mano?", body: [el("p", { class: "hidden-msg" }, text)],
    actions: [cancelBtn(close), primaryBtn("Cambia mano", go)] });
}

// Finestra "Partita in corso": al posto della freccia e dell'ingranaggio in alto. Si apre con il tasto o il gesto Indietro di Android,
// con uno scorrimento dal bordo sinistro verso destra o con Esc. Il gioco intorno non si ferma (come con le impostazioni).
const inGame = () => document.body.classList.contains("in-game");
const openSheets = () => [...document.querySelectorAll(".sheet-bg")].filter((b) => !(/** @type {HTMLElement} */ (b)).dataset.closing);
function openGameMenu() {
  if (!inGame() || openSheets().length) return;
  let bg;
  const close = () => closeSheet(bg);
  bg = openSheet({ title: "Partita in corso",
    body: [actionList([
      wins.length ? { label: "Combinazioni vincenti", run: openWinners } : null,
      { label: "Impostazioni", run: openSettings },
      online && hostRoom && game && game.phase !== "over" ? { label: "Espelli un giocatore…", run: pickKickInGame } : null,
      online && hostRoom && game && game.phase !== "over" ? { label: "Interrompi la partita", run: askStopGame } : null,
      { label: online && hostRoom ? "Chiudi la stanza" : "Esci dalla partita", danger: true, run: () => { homeTab = "home"; leaveOnline(); } },
    ], close)],
    actions: [primaryBtn("Continua a giocare", close)] });
}
// Indietro di Android (vedi MainActivity): prima chiude il foglio aperto, in partita apre la finestra; altrove false = si chiude l'app come prima.
window.onNativeBack = () => {
  const open = openSheets().pop();
  if (open) { closeSheet(open); return true; }
  if (tut) { tutorialEnd("skipped"); return true; }   // il tutorial si salta anche con Indietro
  if (inGame()) { openGameMenu(); return true; }
  if (homeTab === "rooms" && !online) { homeTab = "online"; setup(); return true; }   // dall'elenco delle stanze si torna a Online
  if (online) { homeTab = "home"; leaveOnline(); return true; }   // in sala d'attesa Indietro porta fuori dalla stanza (con conferma se serve)
  return false;
};
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || e.defaultPrevented) return;
  const open = openSheets().pop();
  if (open) closeSheet(open); else if (tut) tutorialEnd("skipped"); else openGameMenu();
});
// Scorrimento dal bordo sinistro verso destra. Con la navigazione a gesti di Android è il gesto Indietro del telefono a farlo (stessa finestra);
// qui serve con i tre tasti, nel browser e dove il bordo arriva alla pagina.
{
  /** @type {{x: number, y: number}|null} */
  let edge = null;
  document.addEventListener("touchstart", (e) => {
    const t = e.touches[0];
    edge = e.touches.length === 1 && t.clientX <= 18 && inGame() && !tut ? { x: t.clientX, y: t.clientY } : null;
  }, { passive: true });
  document.addEventListener("touchmove", (e) => {
    if (!edge) return;
    const t = e.touches[0], dx = t.clientX - edge.x, dy = Math.abs(t.clientY - edge.y);
    if (dx > 70 && dx > dy * 2) { edge = null; openGameMenu(); } else if (dy > 40 || dx < -20) edge = null;
  }, { passive: true });
  for (const type of ["touchend", "touchcancel"]) document.addEventListener(type, () => { edge = null; }, { passive: true });
}

function exitGame() {
  if (online) {
    // Chi non ospita e lascia una partita in corso conserva il posto (la stanza lo tiene): dalla Home si può rientrare.
    const sess = loadSession();
    const keep = !hostRoom && !!online.you && !!online.state?.game && online.state.game.phase !== "over" && !!sess;
    netSend({ type: "leave" });
    leaveNet();
    if (keep && sess) saveSession({ code: sess.code, token: sess.token, host: false, left: true }); else saveSession(null);
    online = null;
  }
  clearTimeout(botTimer); clearTimeout(judgeTimer); clearTimeout(roundTimer); roundTimer = null;
  game = null;
  setup();
}

// Uscire da una stanza online. Chi ospita la chiude per tutti; chi esce da una partita in corso conserva il posto e può rientrare.
// Per questo si chiede conferma (un tocco di troppo non deve costare la partita agli altri); da guest in sala d'attesa si esce subito.
function leaveOnline(go = () => exitGame()) {
  if (!online) { go(); return; }
  const isHost = !!hostRoom;
  const playing = !!online.state?.game && online.state.game.phase !== "over";
  if (!isHost && !playing) { go(); return; }
  let bg;
  const close = () => closeSheet(bg);
  bg = openSheet({ title: isHost ? "Chiudere la stanza?" : "Uscire dalla partita?",
    body: [el("p", { class: "hidden-msg" }, isHost
      ? `La stanza si chiude per tutti.${playing ? " Per fermare solo la partita e tornare alla stanza scegli «Interrompi la partita»." : ""}`
      : "Gli altri continuano a giocare. Puoi rientrare dalla Home finché la partita è in corso.")],
    actions: [el("button", { type: "button", class: "ghost", onclick: close }, "Resta"), primaryBtn(isHost ? "Chiudi la stanza" : "Esci", () => { close(); go(); })] });
}
// L'ospite interrompe la partita: tutti tornano alla stanza (stesse persone e bot), dove si cambiano le regole e si ricomincia.
function askStopGame() {
  let bg;
  const close = () => closeSheet(bg);
  bg = openSheet({ title: "Interrompere la partita?",
    body: [el("p", { class: "hidden-msg" }, "Tutti tornano alla stanza con gli stessi giocatori e bot. Lì puoi cambiare le regole, aggiungere bot e ricominciare. Il punteggio si azzera.")],
    actions: [el("button", { type: "button", class: "ghost", onclick: close }, "Continua a giocare"), primaryBtn("Interrompi", () => { close(); netSend({ type: "stop" }); })] });
}
// Sono uscito da una partita in corso e il mio posto c'è ancora: dalla Home si rientra.
const pendingRejoin = () => { const s = loadSession(); return s && s.left && !s.host ? s : null; };
function rejoinRoom() {
  const s = pendingRejoin();
  if (!s) return;
  saveSession({ code: s.code, token: s.token, host: false, left: false });
  online = { code: s.code, you: null, state: null, offline: true, winScore: onlineWin };
  resumeTries = 0;
  render();
  resumeSaved();
}

// Il nome da usare in stanza: quello scritto qui l'ultima volta, altrimenti quello del profilo (già inserito, modificabile).
function rememberOnlineName(name) {
  onlineName = name;
  onlineNameFor = loadProfile().name;
  rememberName(name);
}
const currentOnlineName = () => ((onlineName && onlineNameFor === loadProfile().name ? onlineName : loadProfile().name || onlineName) || "").trim();
const LOCK_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
const pwOk = (/** @type {string} */ pw) => pw.length >= ROOM_PW_MIN && pw.length <= ROOM_PW_MAX;
const PW_RULE = `La password va da ${ROOM_PW_MIN} a ${ROOM_PW_MAX} caratteri.`;

/** Foglio per entrare in una stanza privata: chiede la password (e, se manca, il nome). `err`: perché si chiede di nuovo. */
function askRoomPassword(/** @type {string} */ code, /** @type {string} */ name, err = "", from = joinFrom) {
  joinFrom = from;
  let bg;
  const close = () => closeSheet(bg);
  const nameIn = name ? null : el("input", { type: "text", maxlength: String(PLAYER_NAME_MAX), placeholder: "Il tuo nome", "aria-label": "Il tuo nome" });
  const pwIn = el("input", { type: "text", maxlength: String(ROOM_PW_MAX), placeholder: "Password", "aria-label": "Password della stanza", autocomplete: "off", autocapitalize: "off", spellcheck: "false" });
  const msg = el("p", { class: "hidden-msg err" }, err);
  const go = () => {
    const nm = (name || nameIn?.value || "").trim(), pw = pwIn.value.trim();
    if (!nm) { msg.textContent = "Scrivi il tuo nome."; return; }
    if (!pwOk(pw)) { msg.textContent = PW_RULE; return; }
    close();
    startJoin(code, nm, pw, from);
  };
  pwIn.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });
  bg = openSheet({ title: `Stanza ${code} · privata`,
    body: [el("p", { class: "hidden-msg" }, "Chiedi la password a chi ha creato la stanza."), nameIn, pwIn, msg],
    actions: [cancelBtn(close), primaryBtn("Entra", go)] });
  setTimeout(() => (nameIn ?? pwIn).focus(), 60);
}

/** Entra in una stanza. Se è privata e la password non c'è, l'ospite risponde "Password sbagliata" e il foglio si apre da solo. */
function startJoin(/** @type {string} */ code, /** @type {string} */ name, pw = "", from = "online") {
  onlineError = "";
  joinFrom = from;
  rememberOnlineName(name);
  toast("Mi collego al server…", "net");
  joinRoom(code, name, pw).catch((err) => {
    if (from === "rooms") { homeTab = "rooms"; setup(); toast(err.message, "err"); }
    else { onlineError = err.message; onlineMenu(); }
  });
}

// --- Elenco delle stanze ---------------------------------------------------------------------------------------------------
/** @type {any} */ let roomListRef = null;
function stopRoomList() {
  if (roomListRef) { try { roomListRef.off(); } catch { /* già staccato */ } roomListRef = null; }
}
/** Dalle righe del database alle stanze da mostrare: valori ripuliti (le scrive chiunque), niente righe scadute o con codice strano. */
function cleanLobby(/** @type {any} */ raw, now = serverNow()) {
  const rows = [];
  for (const [code, v] of Object.entries(raw && typeof raw === "object" ? raw : {})) {
    if (!/^[A-Z2-9]{4}$/.test(code) || !v || typeof v !== "object") continue;
    const e = /** @type {any} */ (v);
    const t = Number(e.t);
    if (Number.isFinite(t) && now - t > LOBBY_STALE_MS) continue;
    const n = (x, d, lo, hi) => (Number.isFinite(Number(x)) ? Math.min(hi, Math.max(lo, Math.floor(Number(x)))) : d);
    rows.push({
      code,
      title: String(e.title ?? "").replace(/\s+/g, " ").trim().slice(0, ROOM_TITLE_MAX) || "Stanza",
      host: clipName(e.host),
      avatar: n(e.avatar, 0, 0, 99),
      players: n(e.players, 1, 0, 10),
      max: n(e.max, 10, 1, 10),
      started: !!Number(e.started),
      locked: !!Number(e.locked),
      time: TIME_CHOICES.some(([, v]) => v === Number(e.time)) ? Number(e.time) : 0,   // regole in breve (le scrive chiunque: si accettano solo i valori previsti)
      win: ROOM_WINS.includes(Number(e.win)) ? Number(e.win) : 5,
    });
  }
  // Prima quelle in cui si può entrare, poi le piene, in fondo quelle già iniziate.
  const rank = (r) => (r.started ? 2 : r.players >= r.max ? 1 : 0);
  return rows.sort((a, b) => rank(a) - rank(b) || b.players - a.players || a.code.localeCompare(b.code));
}
/** Quali righe mostra la ricerca: per codice, nome della stanza o ospite. */
function filterRooms(/** @type {any[]} */ rows, /** @type {string} */ q) {
  const t = q.trim().toLowerCase();
  return t ? rows.filter((r) => `${r.code} ${r.title} ${r.host}`.toLowerCase().includes(t)) : rows;
}

function roomRow(/** @type {any} */ r) {
  const full = r.players >= r.max;
  const closed = r.started || full;
  const state = r.started ? "Partita in corso · non accessibile" : full ? "Stanza piena" : "In attesa di giocatori";
  return el("button", { type: "button", class: "room-row" + (closed ? " closed" : "") + (r.locked ? " locked" : ""), "aria-disabled": String(closed),
    "aria-label": `${r.title}, ${r.players} su ${r.max}, ${state}${r.locked ? ", privata" : ""}, ${r.win} punti, ${r.time ? `${r.time} secondi` : "senza limite di tempo"}`,
    onclick: () => {
      if (r.started) { toast("La partita è già iniziata: la stanza non è accessibile.", "warn"); return; }
      if (full) { toast("La stanza è piena.", "warn"); return; }
      const name = currentOnlineName();
      if (r.locked) askRoomPassword(r.code, name, "", "rooms");
      else if (name) startJoin(r.code, name, "", "rooms");
      else askNameThenJoin(r.code);
    } },
    el("span", { class: "bp-face sm" }, faceNode(r.avatar, "bp-img")),
    el("span", { class: "rr-t" },
      el("b", {}, r.title),
      el("small", {}, `${r.host ? `${r.host} · ` : ""}${r.code}`),
      el("small", { class: "rr-s" }, state),
      // Le regole in breve, per scegliere la stanza prima di entrare: punti per vincere e tempo.
      el("span", { class: "rr-tags", "aria-hidden": "true" },
        el("i", {}, `${r.win} punti`), el("i", {}, r.time ? timeShort(r.time) : "Senza limite"))),
    el("span", { class: "rr-n" },
      r.locked ? el("span", { class: "rr-lock", title: "Privata: serve la password" }, svgNode(LOCK_SVG)) : null,
      el("span", { class: "rr-c" }, `${r.players}/${r.max}`)));
}

/** Nessun nome nel profilo: lo si chiede prima di entrare in una stanza pubblica. */
function askNameThenJoin(/** @type {string} */ code) {
  let bg;
  const close = () => closeSheet(bg);
  const nameIn = el("input", { type: "text", maxlength: String(PLAYER_NAME_MAX), placeholder: "Il tuo nome", "aria-label": "Il tuo nome" });
  const msg = el("p", { class: "hidden-msg err" });
  const go = () => { const nm = nameIn.value.trim(); if (!nm) { msg.textContent = "Scrivi il tuo nome."; return; } close(); startJoin(code, nm, "", "rooms"); };
  nameIn.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });
  bg = openSheet({ title: "Come ti chiami?", body: [nameIn, msg], actions: [cancelBtn(close), primaryBtn("Entra", go)] });
  setTimeout(() => nameIn.focus(), 60);
}

let roomQuery = "";
function showRooms() {
  initNet();
  stopRoomList();
  /** @type {any[]|null} */ let rows = null;
  let failed = "";
  const list = el("div", { class: "rooms-list", "aria-live": "polite" });
  const paint = () => {
    if (failed) { list.replaceChildren(el("p", { class: "hidden-msg err" }, failed)); return; }
    if (!rows) { list.replaceChildren(el("p", { class: "hidden-msg" }, "Cerco le stanze…")); return; }
    const shown = filterRooms(rows, roomQuery);
    if (!shown.length) {
      list.replaceChildren(el("p", { class: "hidden-msg" }, rows.length ? "Nessuna stanza corrisponde alla ricerca." : "Nessuna stanza al momento. Creane una dalla schermata Online: comparirà qui."));
      return;
    }
    list.replaceChildren(...shown.map(roomRow));
  };
  const search = el("input", { type: "search", class: "rl-search", placeholder: "Cerca per codice, nome o ospite", "aria-label": "Cerca una stanza", value: roomQuery, autocomplete: "off",
    oninput: (e) => { roomQuery = e.target.value; paint(); } });
  app.replaceChildren(el("section", { class: "subscreen" }, subHead("Stanze", "online"),
    el("div", { class: "panel" },
      search,
      el("p", { class: "hidden-msg" }, "Le stanze pubbliche si aprono con un tocco; quelle con il lucchetto vogliono la password. Si entra solo finché la partita non è iniziata."),
      list)));
  paint();
  if (!fbDb) { failed = "Online non disponibile su questo telefono."; paint(); return; }
  try {
    roomListRef = fbDb.ref(LOBBY_PATH);
    roomListRef.on("value", (snap) => { rows = cleanLobby(snap.val()); failed = ""; paint(); },
      () => { failed = "L'elenco delle stanze non è disponibile. Puoi comunque entrare con il codice."; paint(); });
  } catch { failed = "L'elenco delle stanze non è disponibile."; paint(); }
}

/** Scelta pubblica/privata (con la password): per la stanza che si sta per creare e, in sala d'attesa, per quella aperta. */
function visibilityBox(/** @type {"public"|"private"} */ vis, /** @type {string} */ pw, /** @type {(v: "public"|"private") => void} */ onVis, /** @type {(p: string) => void} */ onPw, ph = "Password", /** @type {((p: string) => void)|null} */ onPwCommit = null) {
  const seg = [["Pubblica", "public"], ["Privata", "private"]].map(([label, v]) => el("button", {
    type: "button", "aria-pressed": String(vis === v), onclick: () => onVis(/** @type {any} */ (v)) }, label));
  const pwIn = vis === "private" ? el("input", { type: "text", maxlength: String(ROOM_PW_MAX), placeholder: ph, "aria-label": "Password della stanza", value: pw, autocomplete: "off", autocapitalize: "off", spellcheck: "false",
    oninput: (e) => onPw(e.target.value), onchange: (e) => onPwCommit?.(e.target.value.trim()) }) : null;
  return el("div", { class: "vis-box" },
    el("div", { class: "seg" }, seg),
    pwIn,
    el("p", { class: "hidden-msg" }, vis === "private"
      ? "Appare nell'elenco con il lucchetto: entra solo chi conosce la password. È una chiusura da stanza tra amici, non una cassaforte."
      : "Appare nell'elenco: chiunque può entrare finché la partita non è iniziata. Chi dà fastidio si può espellere."));
}

/** La riga "Amici" (con le richieste da guardare): apre il foglio Amici. Sta nel profilo e nella schermata Online. */
function friendsEntry(/** @type {() => void} */ before = () => {}) {
  const nFr = Object.keys(getFriends().friends).length, nReq = pendingRequests();
  const sub = nReq ? `${nReq} ${nReq === 1 ? "richiesta" : "richieste"} da guardare` : nFr ? `${nFr} ${nFr === 1 ? "amico" : "amici"}` : "Aggiungi chi gioca con te";
  return el("button", { type: "button", class: "friends-btn", onclick: () => { before(); openFriends(); } },
    el("span", { class: "fb-text" }, el("b", {}, "Amici"), el("small", {}, sub)),
    el("span", { class: "fr-badge" + (nReq ? " on" : "") }, String(nReq)),
    el("span", { class: "fr-chev", "aria-hidden": "true" }, "›"));
}

function onlinePanel() {
  const nameIn = el("input", { type: "text", maxlength: String(PLAYER_NAME_MAX), placeholder: "Il tuo nome", "aria-label": "Il tuo nome", value: currentOnlineName(),
    oninput: (e) => { onlineName = e.target.value; onlineNameFor = loadProfile().name; } });
  const codeIn = el("input", { type: "text", maxlength: "4", placeholder: "Codice", "aria-label": "Codice stanza",
    style: "text-transform:uppercase", oninput: (e) => { e.target.value = e.target.value.toUpperCase(); } });
  const vis = visibilityBox(newRoomVis, newRoomPw,
    (v) => { newRoomVis = v; try { localStorage.setItem(LOBBY_VIS_KEY, v); } catch { /* resta per questa volta */ } onlineName = nameIn.value; onlineNameFor = loadProfile().name; setup(); },
    (p) => { newRoomPw = p; });
  const createBtn = el("button", { type: "button", class: "primary", onclick: () => {
    const pw = newRoomPw.trim();
    if (newRoomVis === "private" && !pwOk(pw)) { nudge(createBtn, PW_RULE); return; }
    onlineError = ""; rememberOnlineName(nameIn.value.trim());
    toast("Mi collego al server…", "net");
    createRoom(onlineName, { visibility: newRoomVis, pw }).catch((err) => { onlineError = err.message; onlineMenu(); });
  } }, "Crea una stanza");
  return el("div", { class: "panel" },
    el("span", { class: "label" }, "Il tuo nome"),
    nameIn,
    el("span", { class: "label" }, "Nuova stanza"),
    vis,
    createBtn,
    el("span", { class: "label" }, "Stanze degli altri"),
    el("button", { type: "button", onclick: () => { onlineError = ""; rememberOnlineName(nameIn.value.trim()); homeTab = "rooms"; setup(); } }, "Stanze pubbliche e private"),
    el("span", { class: "label" }, "Amici"),
    friendsEntry(),
    el("span", { class: "label" }, "Entra con un codice"),
    el("div", { class: "nrow" }, codeIn,
      el("button", { type: "button", onclick: () => {
        onlineError = ""; rememberOnlineName(nameIn.value.trim());
        startJoin(codeIn.value.trim().toUpperCase(), onlineName, "", "online");
      } }, "Entra")),
    onlineError ? el("p", { class: "hidden-msg err" }, onlineError) : null);
}

function onlineMenu() {
  homeTab = "online";
  setup();
}

// Tenere premuta una carta della mano: la mostra ingrandita, con il testo intero.
// Pressione prolungata: dopo 380 ms apre "fn". Si annulla se il dito si muove (scorrimento) prima.
// Alla fine della pressione, ovunque si rilasci, chiama "release" (per chiudere l'ingrandimento).
function attachHold(node, fn, flag = null, release = null) {
  let t = null, sx = 0, sy = 0, open = false;
  const end = () => {
    clearTimeout(t);
    document.removeEventListener("pointerup", end, true);
    document.removeEventListener("pointercancel", end, true);
    if (open) { open = false; release?.(); }
  };
  node.addEventListener("pointerdown", (e) => {
    if (flag) flag.v = false;
    sx = e.clientX; sy = e.clientY;
    clearTimeout(t);
    document.addEventListener("pointerup", end, true);
    document.addEventListener("pointercancel", end, true);
    t = setTimeout(() => { open = true; fn(); }, 650);
  });
  node.addEventListener("pointermove", (e) => {
    if (!open && Math.hypot(e.clientX - sx, e.clientY - sy) > 10) clearTimeout(t);
  });
  node.addEventListener("pointerleave", () => { if (!open) clearTimeout(t); });
  node.addEventListener("contextmenu", (e) => e.preventDefault());
}

// File orizzontali che scorrono (giocatori, mano, combinazioni): arrivano fino ai bordi dello schermo (niente sfumature che
// appannano le carte) e la classe .fade-x dice che scorrono davvero. Sotto la mano una barretta mostra a che punto sei.
// Le classi si aggiornano allo scorrimento e al cambio di dimensione.
const FADE_ROWS = ".board, .rail, .combo-row";
const RAIL_IND_W = 44;   // larghezza della barretta (px), come in .rail-ind
/** @param {Element} r */
function updateFade(r) {
  const max = r.scrollWidth - r.clientWidth;
  const scrollsX = max > 2 && getComputedStyle(r).overflowX !== "hidden";
  r.classList.toggle("fade-x", scrollsX);
  r.classList.toggle("more-l", scrollsX && r.scrollLeft > 2);
  r.classList.toggle("more-r", scrollsX && r.scrollLeft < max - 2);
  if (r.classList.contains("rail")) updateRailInd(r, scrollsX, max);
}
/**
 * La barretta di posizione della mano: la parte arancione è la fetta di mano in vista, e si sposta mentre si scorre.
 * @param {Element} r la mano  @param {boolean} scrollsX  @param {number} max quanto si può scorrere
 */
function updateRailInd(r, scrollsX, max) {
  const host = r.parentElement;
  if (!host) return;
  /** @type {HTMLElement | null} */
  let ind = host.querySelector(":scope > .rail-ind");
  if (!scrollsX) { ind?.classList.remove("on"); return; }
  if (!ind) { ind = el("div", { class: "rail-ind", "aria-hidden": "true" }, el("i")); host.append(ind); }
  const tw = Math.max(14, Math.round(RAIL_IND_W * r.clientWidth / r.scrollWidth));
  const x = max > 0 ? Math.min(1, Math.max(0, r.scrollLeft / max)) * (RAIL_IND_W - tw) : 0;
  ind.style.setProperty("--tw", `${tw}px`);
  ind.style.setProperty("--tx", `${x.toFixed(1)}px`);
  ind.classList.add("on");
}
/** @param {ParentNode} [root] */
function refreshFades(root = document) {
  root.querySelectorAll(FADE_ROWS).forEach(updateFade);
}
window.addEventListener("resize", () => refreshFades());
document.addEventListener("scroll", (e) => {
  const r = e.target;
  if (r instanceof Element && r.matches(FADE_ROWS)) updateFade(r);
}, true);

// Il volto di un avatar come immagine (da mostrare in un cerchio). L'indice può essere fuori misura: si riporta nell'elenco.
function avatarAt(index) {
  const n = AVATARS.length;
  return n ? AVATARS[((Math.floor(Number(index)) || 0) % n + n) % n] : null;
}
function faceNode(index, cls) {
  const a = avatarAt(index);
  return a && a.face ? el("img", { class: cls, src: a.face, alt: "", draggable: "false" }) : el("span", { class: cls });
}
// L'avatar di un giocatore della partita: online lo manda la stanza, in locale lo si è assegnato all'inizio.
function playerAvatar(p) {
  return typeof p.avatar === "number" ? p.avatar : (localAvatars[p.id] ?? 0);
}

// Fila dei giocatori: se non stanno tutti in vista scorre (fino al bordo dello schermo).
function boardWrap(board) {
  return el("div", { class: "board-wrap" }, board);
}

// Con molti giocatori la fila scorre: chi ha appena vinto il turno, chi deve giocare e il Re restano in vista.
/** @param {boolean} [instant] subito, senza scorrimento animato (serve prima di misurare il volo della carta) */
function keepSeatsInView(instant = false) {
  const board = app.querySelector(".board");
  if (!board || board.scrollWidth <= board.clientWidth) return;
  const target = board.querySelector(".seat.won") || board.querySelector(".seat.now") || board.querySelector(".seat.turn") || board.querySelector(".seat.judge");
  if (!target) return;
  const b = board.getBoundingClientRect(), t = target.getBoundingClientRect();
  if (t.left < b.left + 24 || t.right > b.right - 24) {
    board.scrollTo({ left: board.scrollLeft + (t.left + t.width / 2) - (b.left + b.width / 2), behavior: instant || !motionOn() ? "auto" : "smooth" });
  }
}

// Scatto a ogni carta che scorre nelle file orizzontali (mano, tavolo, elenchi).
const railStep = new WeakMap();
document.addEventListener("scroll", (e) => {
  const r = e.target;
  if (!(r instanceof Element) || !(r.classList.contains("rail") || r.classList.contains("board"))) return;
  const kids = r.children;
  if (kids.length < 2) return;
  const unit = kids[1].getBoundingClientRect().left - kids[0].getBoundingClientRect().left;
  if (unit <= 0) return;
  const idx = Math.round(r.scrollLeft / unit);
  const prev = railStep.get(r);
  if (prev !== undefined && prev !== idx) Sound.play("tick");
  railStep.set(r, idx);
}, true);

// Intestazione della stanza: "← Home" come nelle altre schermate (esce dalla stanza).
function lobbyHead() {
  return el("div", { class: "subhead" },
    el("button", { type: "button", class: "ghost back", onclick: () => { homeTab = "home"; leaveOnline(); } }, "← Home"),
    el("h2", { class: "display" }, "Stanza"));
}

// L'ospite espelle una persona dalla sala d'attesa: il suo posto si libera e da quel telefono non rientra più.
function askKick(/** @type {{id: string, name: string}} */ p) {
  let bg;
  const close = () => closeSheet(bg);
  bg = openSheet({ title: `Espellere ${p.name}?`,
    body: [el("p", { class: "hidden-msg" }, "Perde il posto e non può rientrare in questa stanza.")],
    actions: [cancelBtn(close), el("button", { type: "button", class: "primary", onclick: () => { close(); netSend({ type: "kick", id: p.id }); bumpStat("kx"); } }, "Espelli")] });
}
// Come sopra, ma a partita in corso: dice che cosa succede alle carte e al turno.
function askKickInGame(/** @type {any} */ p, /** @type {any} */ s) {
  const alive = (s?.players ?? []).length;
  const tooFew = alive - 1 < 3;
  const isRe = s?.judgeId === p.id;
  const lines = [
    p.isBot ? "Il bot esce dalla partita." : "Perde il posto, non può rientrare in questa stanza e le sue carte tornano nel mazzo.",
    tooFew ? "Restano meno di 3 giocatori: la partita si interrompe e si torna alla sala d'attesa." : null,
    !tooFew && isRe && s?.phase !== "roundEnd" ? "È il Re di questo turno: il turno salta e ricomincia con il Re dopo di lui." : null,
    !tooFew && s?.phase === "roundEnd" ? "Esce all'inizio del turno dopo." : null,
  ].filter(Boolean);
  let bg;
  const close = () => closeSheet(bg);
  bg = openSheet({ title: p.isBot ? `Togliere ${p.name}?` : `Espellere ${p.name}?`,
    body: lines.map((t) => el("p", { class: "hidden-msg" }, t)),
    actions: [cancelBtn(close), el("button", { type: "button", class: "primary", onclick: () => { close(); netSend({ type: "kick", id: p.id }); if (!p.isBot) bumpStat("kx"); } }, p.isBot ? "Togli" : "Espelli")] });
}
// "Espelli un giocatore…" dal menu della partita: l'elenco di chi è al tavolo (tranne l'ospite).
function pickKickInGame() {
  const s = online?.state?.game;
  if (!s) return;
  const others = s.players.filter((x) => x.id !== online.you);
  openMenu("Chi vuoi espellere?", others.map((x) => ({ label: x.isBot ? `${x.name} (bot)` : x.name, danger: true, run: () => askKickInGame(x, s) })));
}
// Nome della stanza (lo scrive l'ospite, vale per chi entra dopo) e password della stanza privata: due piccoli fogli con un solo campo.
function askRoomName(/** @type {any} */ st) {
  const hostName = st.players.find((x) => x.id === st.hostId)?.name ?? "";
  const input = el("input", { type: "text", maxlength: String(ROOM_TITLE_MAX), placeholder: `Stanza di ${hostName}`, "aria-label": "Nome della stanza", value: st.title ?? "" });
  let bg;
  const close = () => closeSheet(bg);
  const save = () => { close(); netSend({ type: "setVisibility", title: input.value.trim() }); };
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") save(); });
  bg = openSheet({ title: "Nome della stanza", body: [input, el("p", { class: "hidden-msg" }, "Compare nell'elenco delle stanze e in cima alla sala. Lascialo vuoto per usare il tuo nome.")],
    actions: [cancelBtn(close), primaryBtn("Salva", save)] });
  input.focus({ preventScroll: true });
}
function askHostPassword(/** @type {any} */ st) {
  const input = el("input", { type: "text", maxlength: String(ROOM_PW_MAX), placeholder: "Password", "aria-label": "Password della stanza", value: hostPwPlain, autocomplete: "off", autocapitalize: "off", spellcheck: "false" });
  let bg;
  const close = () => closeSheet(bg);
  const save = () => {
    const pw = input.value.trim();
    if (!pwOk(pw)) { toast(PW_RULE, "warn"); return; }
    hostPwPlain = pw;
    close();
    netSend({ type: "setVisibility", visibility: "private", pw: roomPwHash(st.code, pw) });
  };
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") save(); });
  bg = openSheet({ title: "Password della stanza", body: [input, el("p", { class: "hidden-msg" }, "Entra solo chi la conosce. Appare nell'elenco con il lucchetto: è una chiusura da stanza tra amici, non una cassaforte.")],
    actions: [cancelBtn(close), primaryBtn("Imposta", save)] });
  input.focus({ preventScroll: true });
}

// ---- Sala d'attesa: le regole della stanza sono una carta nera da completare -----------------------------------------------------
// Gli stessi pezzi della partita: in alto i giocatori (le schede con il volto), al centro la carta nera con la frase delle regole (le parole arancioni si
// cambiano), in basso le carte bianche con le scelte possibili per la parola attiva. Tutti vedono la stessa frase, aggiornata dal vivo; la cambia l'ospite.
// La logica della frase (le parole, l'ordine, i testi) è in lobby.js.
const timeHint = (/** @type {number} */ s) => (s
  ? `Chi non risponde entro ${timeShort(s)} gioca una carta a caso; se il Re non sceglie in tempo, decide la sorte.`
  : "Nessuno ha fretta: il turno aspetta tutti. Se qualcuno sparisce, l'ospite può interrompere la partita.");
const jollyHint = (/** @type {boolean} */ on) => (on ? "Il Re che finisce il Memory prima che tutti abbiano risposto vince il jolly: una carta su cui si scrive quello che si vuole."
  : "Niente jolly: il Memory del Re non assegna nulla.");
const LOBBY_ICON = (/** @type {string} */ inner) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
const I_TROPHY = LOBBY_ICON('<path d="M8 4h8v5a4 4 0 0 1-8 0V4z"/><path d="M8 6H4.5v1A3.5 3.5 0 0 0 8 10.5M16 6h3.5v1a3.5 3.5 0 0 1-3.5 3.5"/><path d="M12 13v4M8 20h8M9.5 17h5"/>');
const I_CLOCK = LOBBY_ICON('<circle cx="12" cy="13.5" r="7.5"/><path d="M12 9.5v4l2.6 1.6M9.5 3h5"/>');
const I_STAR = LOBBY_ICON('<path d="m12 3.2 2.7 5.5 6 .9-4.4 4.2 1 6-5.3-2.8-5.3 2.8 1-6L3.3 9.6l6-.9z"/>');
const I_SHUFFLE = LOBBY_ICON('<path d="M8 3 4 7l4 4"/><path d="M4 7h16"/><path d="m16 21 4-4-4-4"/><path d="M20 17H4"/>');
const I_SPARK = LOBBY_ICON('<path d="M11 3c.6 4.6 2.9 6.9 7.5 7.5C13.9 11.1 11.6 13.4 11 18c-.6-4.6-2.9-6.9-7.5-7.5C8.1 9.9 10.4 7.6 11 3z"/><path d="M19 15v5M16.5 17.5h5"/>');
const I_DECKS = LOBBY_ICON('<rect x="8" y="4" width="12" height="16" rx="2.5"/><path d="M4.5 8v10A2.5 2.5 0 0 0 7 20.5"/>');
const I_GLOBE = LOBBY_ICON('<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c3.2 3.4 3.2 13.6 0 17M12 3.5c-3.2 3.4-3.2 13.6 0 17"/>');
const I_LOCK = LOBBY_ICON('<rect x="5" y="11" width="14" height="10" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>');
const I_PEN = LOBBY_ICON('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>');
const I_COPY = LOBBY_ICON('<rect x="8.5" y="8.5" width="11" height="11" rx="2.5"/><path d="M15.5 8.5V6A2.5 2.5 0 0 0 13 3.5H6A2.5 2.5 0 0 0 3.5 6v7A2.5 2.5 0 0 0 6 15.5h2.5"/>');
const I_PREV = LOBBY_ICON('<path d="m14.5 6-6 6 6 6"/>');
const I_BACK = LOBBY_ICON('<path d="M19.5 12h-14M11 5.8 4.8 12l6.2 6.2"/>');
const I_NEXT = LOBBY_ICON('<path d="m9.5 6 6 6-6 6"/>');
const LOBBY_ICONS = { win: I_TROPHY, time: I_CLOCK, jolly: I_STAR, reshuffle: I_SHUFFLE, twists: I_SPARK, kinds: I_SPARK, decks: I_DECKS, room: I_GLOBE };
let lobbySel = "win";                                  // la parola attiva: di quella si vedono le carte in basso
let lobbySeen = /** @type {Record<string, string>} */ ({});   // l'ultimo testo di ogni parola, per far brillare quelle che cambiano
let lobbyFor = "";                                     // la stanza a cui si riferiscono le due cose sopra (in un'altra stanza si riparte da capo)
let decksSent = "";    // l'ultima fotografia dei mazzi mandata alla stanza (per non ripeterla)

/** I mazzi scelti dall'ospite in numeri (quanti, carte bianche e nere): la stanza li passa a tutti per il riepilogo. */
function sendDecksInfo(/** @type {any} */ st) {
  if (!hostRoom) return;
  const t = deckTotals();
  const mine = { n: t.decks, w: t.w, b: t.b };
  const sig = `${st.code}:${mine.n}:${mine.w}:${mine.b}`;
  if (sig === decksSent || (st.decks && st.decks.n === mine.n && st.decks.w === mine.w && st.decks.b === mine.b)) { decksSent = sig; return; }
  decksSent = sig;
  netSend({ type: "setDecks", ...mine });
}

/** I round speciali accesi, scritti per la frase («tutti e 4», «solo lampo», «punto doppio o lampo»). */
const lobbyKindsText = (/** @type {any} */ st) => lobbyKindsWords(normalizeTwistKinds(st.twistKinds).map((k) => TWIST_INFO[k].phrase), TWISTS.length);

/** Una riga che spiega la parola attiva: sta in mezzo ai due tondi (2 righe al massimo) e la leggono anche gli altri, toccando una parola. */
function lobbyHint(/** @type {string} */ key, /** @type {any} */ st, isHost) {
  const win = ROOM_WINS.includes(st.win) ? st.win : 5, t = Number(st.turnSeconds) || 0;
  const rs = st.reshuffles ?? 3, tw = st.twists ?? 1, priv = st.visibility === "private";
  switch (key) {
    case "win": return `Vince chi arriva per primo a ${win} punti.`;
    case "time": return t ? `Chi non risponde in ${timeShort(t)} gioca una carta a caso.` : "Nessuno ha fretta: il turno aspetta tutti.";
    case "jolly": return st.jolly !== false ? "Il Re che finisce il Memory per primo vince il jolly." : "Il Memory del Re non assegna nulla.";
    case "reshuffle": return rs === 0 ? "Le carte in mano restano quelle che escono." : rs >= 99 ? "Una volta per turno si cambia tutta la mano." : `Si cambia tutta la mano ${rs} volte a partita, una per turno.`;
    case "twists": return tw === 0 ? "Tutti i turni seguono le regole di sempre." : "Un'icona sopra la mano dice quale regola vale.";
    case "kinds": return `Possono uscire: ${twistList(st.twistKinds)}.`;
    case "decks": {
      if (isHost) { const t2 = deckTotals(); return deckProblem(t2) ?? `In partita: ${t2.decks} ${t2.decks === 1 ? "mazzo" : "mazzi"} · ${nBianche(t2.w)} · ${nNere(t2.b)}.`; }
      const d = st.decks && Number.isFinite(st.decks.n) ? st.decks : null;
      return d ? `${nBianche(d.w)} · ${nNere(d.b)}. Li sceglie l'ospite.` : "I mazzi li sceglie l'ospite.";
    }
    default: return priv ? "Serve la password per entrare." : "Chiunque può entrare finché la partita non è iniziata.";
  }
}

/** @typedef {{big?: string|Node, label: string, sub?: string[], on: boolean, run: () => void}} LobbyOption */
/** Le carte bianche della parola attiva: una per scelta (le scelte multiple, come mazzi e round speciali, si accendono una per una). */
function lobbyOptions(/** @type {string} */ key, /** @type {any} */ st, /** @type {() => void} */ afterDecks) {
  const win = ROOM_WINS.includes(st.win) ? st.win : 5, t = Number(st.turnSeconds) || 0;
  const rs = st.reshuffles ?? 3, tw = st.twists ?? 1, priv = st.visibility === "private";
  /** @type {LobbyOption[]} */
  let out = [];
  if (key === "win") out = ROOM_WINS.map((n) => ({ big: String(n), label: "punti", on: win === n, run: () => netSend({ type: "setWin", winScore: n }) }));
  else if (key === "time") out = TIME_CHOICES.map(([, v]) => ({ big: v === 0 ? "∞" : v >= 120 ? String(Math.round(v / 60)) : String(v), label: v === 0 ? "nessun limite" : v >= 120 ? "minuti" : "secondi",
    on: t === v, run: () => netSend({ type: "setTime", seconds: v }) }));
  else if (key === "jolly") out = [{ big: svgNode(I_STAR), label: "Con il jolly", on: st.jolly !== false, run: () => netSend({ type: "setJolly", jolly: true }) },
    { big: svgNode(LOBBY_ICON('<path d="m5.5 5.5 13 13M18.5 5.5l-13 13"/>')), label: "Senza jolly", on: st.jolly === false, run: () => netSend({ type: "setJolly", jolly: false }) }];
  else if (key === "reshuffle") out = RESHUFFLE_CHOICES.map(([, v0]) => {
    const v = Number(v0);
    return { big: v === 0 ? "0" : v >= 99 ? "∞" : String(v), label: v === 0 ? "nessun cambio" : v >= 99 ? "a ogni turno" : "a testa",
      on: rs === v, run: () => netSend({ type: "setReshuffles", reshuffles: v }) };
  });
  else if (key === "twists") out = TWIST_CHOICES.map(([label, v]) => ({ label: String(label), on: tw === v, run: () => netSend({ type: "setTwists", twists: v }) }));
  else if (key === "kinds") {
    const on = new Set(normalizeTwistKinds(st.twistKinds));
    out = TWISTS.map((k) => {
      const t0 = TWIST_INFO[k];
      return { big: t0.svg ? svgNode(t0.svg) : t0.glyph, label: t0.name, on: on.has(k), run: () => {
        const next = new Set(on);
        if (next.has(k)) next.delete(k); else next.add(k);
        if (!next.size) { toast("Ne serve almeno uno. Per non averne scegli Mai.", "warn"); return; }
        netSend({ type: "setTwistKinds", kinds: TWISTS.filter((x) => next.has(x)) });
      } };
    });
  } else if (key === "decks") {
    const { orig, mine } = allCards();
    out = decksList().map((dk) => {
      const cs = deckPool(dk, orig, mine);
      const w = cs.filter((c) => c.color === "w").length, b = cs.filter((c) => c.color === "b").length;
      return { label: dk.name, sub: w + b ? [nBianche(w), nNere(b)] : ["Mazzo vuoto"], on: !!dk.use, run: () => toggleDeck(dk.id, afterDecks) };
    });
    out.push({ big: svgNode(I_GLOBE), label: "Condividi i mazzi", sub: [st.share ? "Acceso" : "Spento"], on: !!st.share, run: () => setShare(!st.share) });
  } else out = [
    { big: svgNode(I_GLOBE), label: "Pubblica", on: !priv, run: () => { if (priv) { hostPwPlain = ""; netSend({ type: "setVisibility", visibility: "public" }); } } },
    { big: svgNode(I_LOCK), label: "Privata", on: priv, run: () => { if (!priv && pwOk(hostPwPlain)) netSend({ type: "setVisibility", visibility: "private", pw: roomPwHash(st.code, hostPwPlain) }); else askHostPassword(st); } },
    { big: svgNode(I_PEN), label: "Nome", sub: [st.title || "Senza nome"], on: false, run: () => askRoomName(st) },
  ];
  return out;
}

/** La scheda di un giocatore nella fila in alto: volto, nome e, per l'ospite, la corona. Si tocca per la sua scheda o per toglierlo. */
function lobbySeat(/** @type {any} */ p, /** @type {any} */ st, isHost) {
  const isMe = p.id === online.you, isHostSeat = p.id === st.hostId;
  const uid = !p.isBot && !isMe && p.uid ? String(p.uid) : "";
  const card = () => openUserCard(uid, { name: p.name, avatar: p.avatar, stats: p.stats });
  const items = [
    uid && isHost ? { label: `Scheda di ${p.name}`, run: card } : null,
    isHost && p.isBot ? { label: `Togli ${p.name}`, danger: true, run: () => netSend({ type: "removeBot", id: p.id }) }
      : isHost && !isMe ? { label: `Espelli ${p.name}`, danger: true, run: () => askKick(p) } : null,
  ].filter(Boolean);
  /** @type {(() => void)|null} */
  const open = uid && !items.length ? card : items.length ? () => openMenu(p.name, items) : null;
  const friend = uid && getFriends().friends[uid] ? ", amico" : "";
  return el("div", {
    class: ["seat", "lb-seat", isMe ? "turn" : "", p.ready && !p.isBot ? "played" : "", open ? "tappable" : "", p.connected === false ? "off" : ""].join(" "),
    role: open ? "button" : "group",
    ...(open ? { tabindex: "0", onclick: () => { Sound.play("tap"); open(); }, onkeydown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } } } : {}),
    "aria-label": `${p.name}${isHostSeat ? ", ospite" : ""}${isMe ? ", tu" : ""}${p.isBot ? ", bot" : ""}${friend}${p.ready && !p.isBot ? ", pronto" : ""}${p.connected === false ? ", non collegato" : ""}`,
  },
    faceNode(p.avatar, "av"),
    el("div", { class: "who" },
      el("div", { class: "name" }, p.name),
      isHostSeat ? el("div", { class: "pts gv", role: "img", "aria-label": "Ospite" }, svgNode(CROWN_SVG)) : null));
}

function renderLobby() {
  dropStrayFocus();
  document.body.classList.remove("in-game");   // dopo una partita interrotta o finita si è in sala d'attesa: niente finestra "Partita in corso"
  still("lobby");
  const st = online.state;
  if (!st) {
    app.replaceChildren(el("section", { class: "setup" }, lobbyHead(),
      el("p", { class: "hidden-msg" }, online.offline ? "Riconnessione in corso…" : "Mi collego alla stanza…")));
    return;
  }
  if (lobbyFor !== st.code) { lobbyFor = st.code; lobbySel = "win"; lobbySeen = {}; }
  const isHost = st.hostId === online.you;
  const me = st.players.find((p) => p.id === online.you);
  const total = st.players.length;
  const ok = total >= 3;
  const hostName = st.players.find((x) => x.id === st.hostId)?.name ?? "";
  // Mazzi: li sceglie l'ospite con le stesse tessere del locale. Il Base, se spento, viaggia nel messaggio di avvio.
  const problemNow = () => (!ok ? `Servono almeno 3 giocatori (ora ${total})` : deckProblemShort());
  const startBtn = el("button", { type: "button", class: "primary", "aria-live": "polite",
    onclick: () => { const why = problemNow(); if (why) nudge(startBtn, why); else { deckGameStart(); netSend({ type: "start", winScore: ROOM_WINS.includes(st.win) ? st.win : 5, custom: customPayload(), base: !!loadCustom().baseUse }); } } }, "Avvia partita");
  setBlocked(startBtn, !!problemNow());
  // Fuori dal ridisegno (la risposta della stanza ne farebbe partire un altro a metà di questo): appena dopo.
  if (isHost) setTimeout(() => { const cur = online?.state; if (cur && hostRoom) sendDecksInfo(cur); }, 0);

  // La frase: testo fisso e parole. L'ospite le tocca (quella attiva è piena d'arancione); gli altri la leggono e, toccando una parola, ne leggono la regola.
  const keys = lobbyKeys(st);
  if (!keys.includes(lobbySel)) lobbySel = keys[0];
  const parts = lobbyParts(st, { kindsText: lobbyKindsText(st), decks: isHost ? deckTotals().decks : undefined });
  const words = parts.map((p) => {
    if (p.t === "text") return p.v;
    const changed = lobbySeen[p.key] !== undefined && lobbySeen[p.key] !== p.v;
    lobbySeen[p.key] = p.v;
    const on = isHost && p.key === lobbySel;
    const pick = () => { if (!isHost) { toast(lobbyHint(p.key, st, false), "info"); return; } lobbySel = p.key; Sound.play("tap"); render(); };
    return el("span", { class: "rb" + (on ? " on" : "") + (isHost ? "" : " ro") + (changed ? " fresh" : ""), "data-key": p.key,
      ...(isHost ? { role: "button", tabindex: "0", "aria-pressed": String(on), "aria-label": `${LOBBY_NAMES[p.key]}: ${p.v}`,
        onkeydown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } } } : {}),
      onclick: pick }, p.v);
  });
  const sentence = el("div", { class: "black-wrap" },
    el("div", { class: "black lb-black", role: "group", "aria-label": "Le regole della stanza" },
      el("div", { class: "text" }, ...words),
      el("div", { class: "foot" }, catIcon("3 risposte", "cat-ico"),
        el("span", {}, isHost ? "Tocca le parole" : "Le regole dell'ospite"),
        el("span", { class: "turn-no" }, `${total} ${total === 1 ? "giocatore" : "giocatori"}`))));

  // In alto: indietro, il nome della stanza e il suo codice (una piccola carta nera che si tocca per copiarlo), poi i giocatori come in partita.
  const leave = () => { homeTab = "home"; leaveOnline(); };
  const seats = st.players.map((p) => lobbySeat(p, st, isHost));
  if (isHost && total < 10) {
    const addOpen = () => openMenu("Aggiungi un giocatore", [
      { label: "Un bot", run: () => pickBot(new Set(st.players.map((p) => p.avatar)), (avatar) => netSend({ type: "addBot", avatar })) },
      { label: "Un amico", run: openInvitePicker },
    ]);
    seats.push(el("div", { class: "seat lb-seat add tappable", role: "button", tabindex: "0", "aria-label": "Aggiungi un giocatore",
      onclick: () => { Sound.play("tap"); addOpen(); }, onkeydown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); addOpen(); } } },
      el("span", { class: "av plus", "aria-hidden": "true" }, "+"),
      el("div", { class: "who" }, el("div", { class: "name" }, total <= 5 ? "Aggiungi" : "Nuovo"))));
  }
  const top = el("div", { class: "lb-top" },
    el("button", { type: "button", class: "lb-step quiet", "aria-label": isHost ? "Chiudi la stanza" : "Esci dalla stanza", onclick: leave }, svgNode(I_BACK)),
    el("div", { class: "lb-title" }, el("b", { class: "display" }, st.title || "Stanza"), el("small", {}, isHost ? "Sei l'ospite" : `Ospite: ${hostName}`)),
    el("button", { type: "button", class: "lb-code", "aria-label": `Codice ${st.code}: tocca per copiarlo`, onclick: () => {
      navigator.clipboard?.writeText(st.code).catch(() => {});
      toast("Codice copiato", "ok");
    } }, el("span", {}, st.code), svgNode(I_COPY)));

  // In basso. L'ospite: avanti e indietro tra le parole, le carte della parola attiva, una riga che la spiega e «Avvia partita».
  // Gli altri: la regola dei mazzi condivisi (se ci sono) e «Sono pronto».
  const oldRail = app.querySelector(".lb-rail");
  const keepLeft = oldRail && oldRail.getAttribute("data-key") === lobbySel ? oldRail.scrollLeft : null;
  /** @type {Node[]} */
  const dock = [];
  /** @type {HTMLElement|null} */
  let rail = null;
  if (isHost) {
    const stepBy = (/** @type {number} */ by) => { lobbySel = lobbyStep(keys, lobbySel, by); Sound.play("tap"); render(); };
    const afterDecks = () => { setBlocked(startBtn, !!problemNow()); sendDecksInfo(online?.state ?? st); syncShare(); render(); };
    const opts = lobbyOptions(lobbySel, st, afterDecks);
    dock.push(el("div", { class: "rail-tools lb-nav" },
      el("button", { type: "button", class: "lb-step", "aria-label": "Parola precedente", onclick: () => stepBy(-1) }, svgNode(I_PREV)),
      el("div", { class: "lb-now", "aria-live": "polite" },
        el("span", { class: "lb-now-t" }, svgNode(LOBBY_ICONS[lobbySel]), el("b", {}, LOBBY_NAMES[lobbySel]), el("span", { class: "lb-count", "aria-hidden": "true" }, `${keys.indexOf(lobbySel) + 1}/${keys.length}`)),
        el("p", { class: "lb-hint" }, lobbyHint(lobbySel, st, true))),
      el("button", { type: "button", class: "lb-step", "aria-label": "Parola successiva", onclick: () => stepBy(1) }, svgNode(I_NEXT))));
    rail = el("div", { class: "rail lb-rail", role: "group", "aria-label": `Scelte: ${LOBBY_NAMES[lobbySel]}`, "data-key": lobbySel },
      opts.map((o, i) => {
        const node = el("button", { type: "button", class: "card" + (o.on ? " sel" : ""), "aria-pressed": String(o.on), onclick: () => { Sound.play("pick"); o.run(); } },
          el("span", { class: "num", "aria-hidden": "true" }, "✓"),
          el("span", { class: "txt" },
            o.big !== undefined ? el("span", { class: "lb-big" }, o.big) : null,
            el("span", { class: "lb-lab" }, o.label),
            ...(o.sub ?? []).map((s) => el("span", { class: "lb-sub" }, s))));
        node.style.setProperty("--i", String(i));
        node.style.setProperty("--cat", "#7d7468");
        return node;
      }));
    dock.push(rail);
    dock.push(el("div", { class: "lb-actions" }, startBtn));
  } else {
    const shared = st.share?.decks?.length ? el("button", { type: "button", class: "ghost", onclick: () => {
      let bg;
      bg = openSheet({ title: "Mazzi condivisi", body: [sharedDecksBox(st)], actions: [cancelBtn(() => closeSheet(bg))] });
    } }, "Mazzi dell'ospite") : null;
    dock.push(el("div", { class: "lb-actions" }, shared,
      me ? el("button", { type: "button", class: me.ready ? "ghost" : "primary", onclick: () => netSend({ type: "ready" }) }, me.ready ? "Pronto: aspetto gli altri" : "Sono pronto") : null));
  }
  // Sotto la carta: perché non si può ancora partire (solo se manca qualcosa), o che si aspetta l'ospite.
  const note = !ok ? el("p", { class: "hidden-msg" }, isHost ? `Servono almeno 3 giocatori (ora ${total}): tocca + per aggiungere un bot.` : "Servono almeno 3 giocatori per iniziare.")
    : isHost ? null : el("p", { class: "hidden-msg" }, "In attesa che l'ospite avvii la partita…");

  requestAnimationFrame(() => {
    fitText(app); refreshFades(app); keepSeatsInView();
    const r = /** @type {HTMLElement|null} */ (app.querySelector(".lb-rail"));
    if (!r) return;
    if (keepLeft !== null) r.scrollLeft = keepLeft;
    else (r.querySelector(".card.sel") ?? r.firstElementChild)?.scrollIntoView({ inline: "center", block: "nearest", behavior: "auto" });
  });
  app.replaceChildren(
    el("div", { class: "game lobby-game" },
      el("header", { class: "hud" }, top, boardWrap(el("div", { class: "board", role: "group", "aria-label": "Giocatori" }, seats))),
      el("main", { class: "stage" }, sentence, note),
      el("footer", { class: "dock" }, ...dock)));
}

function boot() {
  const s = loadSession();
  initNet();
  // Se l'app era stata chiusa dentro una stanza si rientra da soli (a meno che non fossi uscito io: allora dalla Home).
  if (s && !s.left && fbDb) {
    online = { code: s.code, you: null, state: null, offline: true, winScore: onlineWin };
    render();
    resumeSaved();
    return;
  }
  setup();
}

document.head.append(el("style", {}, `
.err{color:var(--accent)}
`));

document.head.append(el("style", {}, `
#app:has(.home), #app:has(.subscreen) { max-width: 560px; }
#app:has(.home) { height: calc(100dvh - 44px); }
body:has(.home) { overflow: hidden; }
.home { height: 100%; display: flex; flex-direction: column; gap: 14px; }
/* Home: tre carte del gioco. La nera è la modalità principale. */
.hand { flex: 1 1 auto; min-height: 0; display: grid; grid-template-columns: 1fr 1fr; grid-template-rows: 1fr 1fr; gap: 12px; padding-bottom: 8px; }
.hcard { position: relative; display: flex; flex-direction: column; justify-content: flex-end; align-items: flex-start; gap: 6px; min-height: 0; padding: 16px; border: 2px solid #111; border-radius: 18px; text-align: left; cursor: pointer; box-shadow: 0 10px 22px -14px #000a; color: #111; background: #fbf8f0; font-family: inherit; min-height: 44px; }
.hcard:active { transform: scale(.98); }
.hcard .hc-title { font-size: 26px; font-weight: 800; line-height: 1; letter-spacing: -.01em; }
.hcard .hc-sub { font-size: 14px; line-height: 1.3; font-weight: 500; opacity: .85; }
.hc-arr { position: absolute; top: 14px; right: 16px; font-size: 22px; font-weight: 700; }
.hc-black { background: #111; color: #fbf8f0; border-color: #fbf8f0; }
.hc-stats { background: var(--tint, #2a221c); color: #fbf8f0; border-color: var(--tint, #2a221c); justify-content: flex-end; overflow: hidden; }
.hc-stats > * { position: relative; z-index: 1; }
.hc-stats .hc-title, .hc-stats .hc-num { text-shadow: 0 1px 6px #000c; }
.hc-art { position: absolute !important; z-index: 0 !important; top: 10px; left: 10px; width: 78%; }
.hc-avatar { display: block; width: 100%; height: auto; max-width: none; border: 0; }
.hc-nums { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 10px; width: 100%; margin-top: 6px; }
.hc-num { display: flex; flex-direction: column; gap: 2px; }
.hc-num .n { font-size: 22px; font-weight: 800; line-height: 1; }
.hc-num .l { font-size: 11px; letter-spacing: .05em; text-transform: uppercase; opacity: .7; }
.hc-white { background: #fbf8f0; color: #111; }
.hc-accent { background: var(--accent); color: #fff; border-color: #111; }
.hc-accent .hc-sub { color: #fff; }
.prof-av { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.prof-img { width: 150px; height: auto; object-fit: contain; }
.round { width: 46px; flex: 0 0 46px; padding: 0; font-size: 24px; }
.slist { display: flex; flex-direction: column; }
.srow { display: flex; justify-content: space-between; align-items: center; padding: 12px 0; border-bottom: 1px solid var(--line); }
.srow strong { font-size: 18px; }
.blank { display: inline-block; width: 4em; border-bottom: 3px solid var(--accent); margin: 0 .15em; vertical-align: baseline; }
.home-top { display: flex; align-items: center; justify-content: flex-end; }
.home-top .label { letter-spacing: .22em; }
.icon { padding: 6px 12px; font-size: 18px; border-radius: 999px; }
.poster { flex: 0 0 33vh; min-height: 0; display: flex; align-items: center; justify-content: center; }
.poster .logo.big { max-width: 100%; gap: 12px; }
.poster .logo.big svg { width: auto; height: 24vh; max-width: 30vw; aspect-ratio: 3 / 4; flex: 0 0 auto; }
.poster .logo.big .wordmark { font-size: clamp(22px, 7vw, 36px); hyphens: none; white-space: nowrap; }
.poster .logo.big .wordmark i { font-size: 12px; }
.subscreen { display: flex; flex-direction: column; gap: 16px; }
.subhead { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; }
.subhead .back { padding: 6px 0; border: 0; background: none; color: var(--muted); font-weight: 600; }
.subhead h2 { font-size: 34px; }
.subscreen input[type="url"] { font: inherit; color: inherit; background: var(--paper); border: 1px solid var(--line); border-radius: 12px; padding: 10px 12px; width: 100%; }
button { hyphens: none; -webkit-hyphens: none; }
.subscreen .nrow button { white-space: nowrap; }
.subscreen .panel { background: none; border: 0; padding: 0; box-shadow: none; display: flex; flex-direction: column; gap: 12px; width: 100%; text-align: left; }
.subscreen .names { display: flex; flex-direction: column; gap: 8px; }
.subscreen .nrow { display: flex; gap: 8px; }
.subscreen .seg { display: flex; gap: 8px; flex-wrap: wrap; }
`));
document.head.append(el("style", {}, `
#app:has(.cards-screen) { max-width: 600px; }
.head-row { display: flex; align-items: flex-end; justify-content: space-between; width: 100%; gap: 12px; }
.add { all: unset; box-sizing: border-box; min-height: 40px; display: inline-flex; align-items: center; cursor: pointer; font-weight: 700; color: var(--accent); font-size: 15px; }
.cards-screen .hidden-msg { font-size: 13px; }
/* Bordo per categoria, parole mai spezzate */
.card, .pcard { border-width: 3px; border-style: solid; border-color: var(--cat, #d6d0c2); }
.card, .pcard, .black, .black .text, .rail .card .txt { hyphens: none; -webkit-hyphens: none; }
html, body, p, button, input, textarea, h1, h2 { hyphens: none !important; -webkit-hyphens: none !important; }
.card .txt, .pcard .txt { overflow-wrap: break-word; word-break: normal; } /* a capo solo se una parola non entra proprio */
.legend { display: flex; gap: 12px; flex-wrap: wrap; }
.lg { display: inline-flex; align-items: center; gap: 6px; font-size: 11px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: var(--fg); }
.lg::before { content: ""; width: 10px; height: 10px; border-radius: 3px; background: var(--cat); }
.cat-list { display: flex; flex-direction: column; }
.cat-row { display: flex; flex-wrap: wrap; gap: 14px 18px; align-items: center; padding: 14px 0; border-bottom: 1px solid var(--line); }
.cat-row .bar { width: 6px; height: 36px; border-radius: 3px; background: var(--cat); }
.cat-name { display: flex; flex-direction: column; min-width: 0; }
.cat-name strong { font-family: "Bricolage Grotesque", sans-serif; font-size: 20px; font-weight: 800; }
.newcat { display: flex; gap: 10px; align-items: center; }
.newcat input { flex: 1; min-width: 0; }
.pack-row { display: flex; gap: 10px; }
.pack-text { width: 100%; box-sizing: border-box; min-height: 120px; padding: 12px 14px; font: inherit; font-size: 15px; line-height: 1.45; color: var(--fg); background: var(--paper); border: 1px solid var(--line); border-radius: 14px; resize: vertical; }
.pack-text::placeholder { color: var(--muted); }
.code-area { display: flex; flex-direction: column; gap: 10px; }
.code-big { font-size: 34px; font-weight: 800; letter-spacing: .22em; text-align: center; padding: 14px 10px 14px 20px; border: 2px dashed var(--line); border-radius: 14px; background: var(--paper); user-select: all; -webkit-user-select: all; }
.card-form input.code-input { font-size: 24px; font-weight: 700; letter-spacing: .25em; text-align: center; text-transform: uppercase; padding: 12px; }
.card-form .hidden-msg.err { color: var(--accent-ink, var(--accent)); }
.net-banner { position: fixed; z-index: 90; top: calc(env(safe-area-inset-top, 0px) + 10px); left: max(12px, env(safe-area-inset-left, 0px)); right: max(12px, env(safe-area-inset-right, 0px));
  padding: 10px 14px; border-radius: 14px; background: var(--accent); color: #1a130f; font-size: 14px; font-weight: 700; text-align: center; box-shadow: 0 10px 24px -12px #000c; animation: fade .2s both; }
.pack-text[readonly] { color: var(--fg); }
.pack-row button { flex: 1; }
.cards-screen textarea { font: inherit; color: inherit; background: var(--paper); border: 1px solid var(--line); border-radius: 12px; padding: 10px 12px; resize: vertical; width: 100%; }
`));
document.head.append(el("style", {}, `
.cards-btn { align-self: center; border-radius: 999px; padding: 9px 16px; font-size: 14px; }
.cards-screen { display: flex; flex-direction: column; gap: 14px; }
.cards-screen h2 { font-size: 30px; }
/* ===== Controlli: un aspetto per tipo, uguale in tutte le schermate ===== */
/* Scelta tra più opzioni: rettangoli della stessa larghezza, selezionato = pieno. */
.seg > button { flex: 1 1 0; min-width: 0; }
/* Filtri e interruttori: pillole. */
.chips { display: flex; gap: 8px; overflow-x: auto; padding: 2px 0 4px; scrollbar-width: none; }
.chip, .switch { min-height: 38px; padding: 0 14px; border-radius: 999px; font-size: 14px; font-weight: 600; white-space: nowrap; flex: 0 0 auto; }
.switch[aria-pressed="false"] { background: transparent; color: var(--muted); }
/* Linguette con sottolineatura (Bianche / Nere). */
.tabs { display: flex; gap: 20px; border-bottom: 1px solid var(--line); }
.tabs button { min-height: 40px; padding: 0 0 8px; margin-bottom: -1px; border: 0; border-radius: 0; background: none; color: var(--muted); font-size: 15px; }
.tabs button[aria-pressed="true"] { background: none; color: var(--fg); border-bottom: 2px solid var(--accent); }
/* Campo di ricerca: come un campo di testo, ma tondo. */
.card-search { width: 100%; box-sizing: border-box; min-height: 46px; padding: 0 16px; font: inherit; font-size: 15px; color: var(--fg); background: var(--paper); border: 1px solid var(--line); border-radius: 999px; }
.card-search:focus { outline: 2px solid var(--accent); outline-offset: 1px; }
/* Mazzi: righe-carta piatte, stessa famiglia della home. Il base in nero, i personali in crema. */
/* Gestione: schermata semplice. Barra superiore, ricerca, pillole, pulsante + in basso. */
.topbar { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.topbar .ghost { border: 0; background: none; padding: 6px 0; font-size: 15px; font-weight: 700; color: var(--muted); cursor: pointer; }
.topbar .ghost[aria-label] { color: var(--accent); }
.deck-title { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.deck-shell, .deck-body { display: flex; flex-direction: column; gap: 14px; }
.cards-screen { padding-bottom: 96px; }
.fab { position: fixed; right: max(18px, env(safe-area-inset-right, 0px)); bottom: calc(18px + env(safe-area-inset-bottom, 0px)); z-index: 20;
  width: 60px; height: 60px; padding: 0; border: 0; border-radius: 50%; display: grid; place-items: center; cursor: pointer;
  background: var(--accent); color: #fff; font-size: 32px; font-weight: 400; line-height: 1; box-shadow: 0 10px 24px -8px var(--accent); }
/* Gestione: una sola disposizione per ogni schermata e ogni foglio. */
.head-title { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.head-title .label { font-size: 12px; }
[hidden] { display: none !important; }
.deck-shell, .deck-body { display: flex; flex-direction: column; gap: 14px; }
.toolbar { display: flex; gap: 8px; align-items: center; }
.toolbar .card-search { flex: 1 1 auto; min-width: 0; }
.action-list { display: flex; flex-direction: column; gap: 8px; width: 100%; }
.action-list button { width: 100%; justify-content: flex-start; text-align: left; font: inherit; font-size: 16px; padding: 14px 16px; border-radius: 14px; border: 1px solid var(--line); background: var(--paper); color: var(--fg); cursor: pointer; }
.action-list button.danger { color: var(--accent); }
.cgrid { display: grid; grid-template-columns: repeat(var(--cols, 2), minmax(0, 1fr)); gap: calc(10px * max(var(--k, 1), .6)); touch-action: pan-y; background: var(--bg); min-height: 50dvh; align-content: start; } /* niente puntini del fondo tra le carte */
.pcard { position: relative; aspect-ratio: 5 / 7; border-radius: calc(11px * var(--k, 1)); padding: calc(9px * var(--k, 1)) calc(9px * var(--k, 1)) calc(10px * var(--k, 1)); text-align: left; display: flex; flex-direction: column; justify-content: flex-end;
  font-family: var(--card-font); font-weight: 600; font-size: calc(12px * var(--k, 1)); line-height: 1.28; hyphens: auto; -webkit-hyphens: auto; overflow: hidden; border: 1px solid #d6d0c2; box-shadow: 0 8px 16px -12px rgba(0,0,0,.5); }
.pcard.w { background: #fff; color: #111; }
.pcard.b { background: #111; color: #fff; border-color: #111; }
.pcard .txt { display: -webkit-box; -webkit-line-clamp: 6; -webkit-box-orient: vertical; overflow: hidden; }
.cgrid .pcard { border-width: calc(3px * var(--k, 1)); }
.pcard .txt { font-size: calc(12px * var(--k, 1) * var(--fit, 1)); }
.pcard .tag { position: absolute; top: calc(7px * var(--k, 1)); left: calc(8px * var(--k, 1)); font-size: calc(9.5px * var(--k, 1)); font-weight: 700; letter-spacing: .08em; text-transform: uppercase; opacity: .6; }
.pcard:active { transform: scale(.97); }
.card-form { display: flex; flex-direction: column; gap: 12px; }
.card-form textarea { font: inherit; color: inherit; background: var(--paper); border: 1px solid var(--line); border-radius: 12px; padding: 10px 12px; resize: vertical; width: 100%; }
.card-form input { width: 100%; }
.detail { display: flex; flex-direction: column; align-items: center; gap: 14px; }
.danger { color: var(--accent); }
`));

applySettings();
boot();
// Gli obiettivi sono retroattivi: chi aveva già giocato li trova sbloccati al primo avvio dopo l'aggiornamento.
setTimeout(() => { try { checkGoals(); } catch { /* pagina non pronta: si riprova alla prossima partita */ } }, 1000);

document.head.append(el("style", {}, `
/* Transizioni e feedback: brevi, con il rispetto dell'impostazione "Movimento". */
/* "backwards" e non "both": a fine animazione la schermata non deve restare con una trasformazione attiva, perché renderebbe
   "fisso" (il pulsante + e il cursore di scorrimento) relativo alla pagina intera invece che allo schermo. */
.enter { animation: screenIn var(--t-slow) var(--ease-out) backwards; }
@keyframes screenIn { from { opacity: 0; transform: translateY(18px); } to { opacity: 1; transform: none; } }
.no-motion .enter { animation: none; }
button { transition: transform var(--t-fast) ease, background-color var(--t-base) ease, opacity var(--t-base) ease, color var(--t-base) ease; }
button:active:not(:disabled) { transform: scale(.96); }
/* Mano: fila scorrevole di carte piccole, con spazio sopra (numero di scelta) e sotto. */
@media (orientation: portrait) {
  .dock .rail { padding: 22px 6px 30px; align-items: flex-end; }
}
/* Le combinazioni del Re valgono per ogni orientamento (prima stavano per sbaglio dentro la regola del verticale: girando il telefono la fila spariva). */
.rv-wrap { display: flex; flex-direction: column; gap: 6px; }
/* Spazio attorno alle carte: la carta scelta ingrandisce (scala fino a 1,08 e contorno) senza essere tagliata dal contenitore. */
.rv-strip { display: flex; gap: 10px; overflow-x: auto; padding: 16px 18px 20px; scrollbar-width: none; }
.rv-card { flex: 0 0 150px; min-height: 92px; border-radius: 14px; background: var(--paper); color: var(--fg); border: 1px solid var(--line); padding: 10px; font-size: 14px; line-height: 1.2; display: flex; flex-direction: column; justify-content: space-between; gap: 6px; transition: opacity var(--t-base); }
.rv-card.hidden { opacity: .35; }
.rv-card.picked { outline: 3px solid var(--accent); animation: rv-pop .5s ease-out; }
.rv-card.rv-new { animation: rv-in .45s ease-out both; }
.combo-row { width: 100%; min-width: 0; align-self: stretch; box-sizing: border-box; display: flex; align-items: center; gap: 12px; overflow-x: auto; scroll-snap-type: x mandatory; padding: 20px 16px 24px; scrollbar-width: none; }
.combo-row > .combo { flex: 0 0 86%; scroll-snap-align: center; opacity: .72; transition: opacity var(--t-base); cursor: pointer; }
.combo-row > .combo.sel { opacity: 1; }
/* Le combinazioni hanno la stessa grandezza della carta nera, anche se la riga è in uno spazio con contenitore a misura. */
/* Sulla scena la fila occupa lo spazio rimasto e le carte si misurano su di essa (cqw/cqh):
   entrano sempre intere, con o senza la mano sotto, a qualsiasi grandezza di carte e di schermo. */
.stage > .combo-row { flex: 1 1 auto; min-height: 0; container-type: size; }
.stage .combo-row > .combo { container-type: inline-size; width: auto; min-height: 0; flex: 0 0 min(78cqw, 100cqh * 5 / 7 * .9); }
.stage .combo-row .combo .black { width: 100%; height: auto; aspect-ratio: 5 / 7; }
.stage .combo-row .combo .black { line-height: 1.2; }
/* Con la fila sotto, la carta nera mantiene la sua grandezza: non si restringe per far posto. */
.stage:has(.combo-row) > .black-wrap { flex: 0 0 auto; container-type: normal; }
.stage:has(.combo-row) > .black-wrap .black { width: min(64vw, calc(34vh * 5 / 7)); height: auto; aspect-ratio: 5 / 7; }
.combo-row > .combo.unseen { opacity: .4; }
.combo-row > .combo.unseen .black { background: color-mix(in srgb, var(--ink) 55%, var(--paper)); }
.combo-row > .combo.rv-new .black .text { animation: rv-focus .6s cubic-bezier(.2,.8,.2,1) backwards; }
@keyframes rv-focus { from { opacity: 0; filter: blur(4px); } to { opacity: 1; filter: none; } }
@keyframes rv-in { from { opacity: 0; transform: translateY(10px) scale(.96); } to { opacity: 1; transform: none; } }
@keyframes rv-pop { 0% { transform: scale(1); } 45% { transform: scale(1.06); } 100% { transform: scale(1); } }
.rv-card .foot { font-size: 11px; color: var(--muted); }
@media (orientation: portrait) {
  .rail .card { width: calc(var(--ch) * 0.82 * 5 / 7); height: calc(var(--ch) * 0.82); container-type: inline-size; }
  .rail .card .txt { overflow-wrap: normal; word-break: normal; hyphens: none; font-size: 12.6cqi; }
}
.sheet-nav { display: flex; align-items: center; justify-content: space-between; gap: 8px; width: min(90vw, 420px); }
.sheet-nav .hidden-msg { margin: 0; }
.sheet-nav .icon { font-size: 26px; line-height: 1; padding: 4px 14px; }
.action-text { font-family: var(--card-font); font-size: 18px; line-height: 1.3; margin: 0; }
`));
document.head.append(el("style", {}, `
/* Scheda carta: pannello con sfondo, carta proporzionata, categorie e azioni sotto. */
.detail { display: flex; flex-direction: column; align-items: center; gap: 12px; width: min(92vw, 420px); max-height: 94dvh; overflow-y: auto;
  padding: 14px; border-radius: 22px; background: var(--bg); box-shadow: 0 30px 60px -20px rgba(0,0,0,.6); }
.detail .chips { justify-content: center; flex-wrap: wrap; }
.detail .actions { width: 100%; justify-content: space-between; }
.detail .sheet-nav { justify-content: space-between; }
`));
document.head.append(el("style", {}, `.detail .sheet-nav { width: 100%; } .detail .sheet-nav .icon { padding: 2px 10px; }`));

// Sfondo di partita: simboli appena visibili (violenza, ignoranza, sesso, volgarità).
{
  const SIMBOLI = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240"><g fill="#111" font-family="Bricolage Grotesque, sans-serif" font-weight="800">
    <text x="18" y="62" font-size="34" transform="rotate(-14 40 50)">☠</text>
    <text x="142" y="78" font-size="38">?</text>
    <text x="30" y="186" font-size="34" transform="rotate(10 40 180)">♥</text>
    <text x="150" y="200" font-size="30" transform="rotate(-8 160 190)">✖</text>
    <text x="96" y="128" font-size="22">@#!</text></g></svg>`;
  document.head.append(el("style", {}, `
body.in-game::before { content: ""; position: fixed; inset: 0; z-index: -1; pointer-events: none; opacity: .06;
  background-image: url("data:image/svg+xml,${encodeURIComponent(SIMBOLI)}"); background-size: 240px 240px; }
`));
}

// Il testo sta sempre dentro la carta. Si misura quanto il corpo base va ridotto (un rapporto, --fit, da 1 in giù) e il CSS lo applica:
// con un rapporto, e non con pixel fissi, il testo resta proporzionato quando la carta cambia grandezza (carta scelta, rotazione).
// Prima si rimpicciolisce senza spezzare le parole. Se così il corpo scenderebbe sotto FIT_READABLE_PX, si lasciano spezzare le parole
// più lunghe della carta (data-break) e si rimpicciolisce solo quanto serve. Sotto FIT_FLOOR_PX non si scende.
const FIT_READABLE_PX = 9;
const FIT_FLOOR_PX = 5.5;
// Sulle carte piccole (anteprime delle combinazioni) le soglie scalano con la larghezza: a 130 px valgono quelle sopra.
const fitLimit = (px, box) => Math.min(px, box.clientWidth * (px / 130));
/** Le misure sono di layout (offset, scroll), non rettangoli a schermo: non cambiano con rotazione e ingrandimento della carta.
 *  @param {HTMLElement} node */
function textFits(node) {
  const box = /** @type {HTMLElement|null} */ (node.closest(".black, .card, .pcard"));
  if (!box) return true;
  if (node.scrollWidth > node.clientWidth + 1) return false;                 // una parola più larga della carta
  // Il testo resta dentro i margini della carta (il padding), non sul bordo.
  const cs = getComputedStyle(box);
  const padL = parseFloat(cs.paddingLeft) || 0, padR = parseFloat(cs.paddingRight) || 0, padB = parseFloat(cs.paddingBottom) || 0;
  if (node.offsetLeft < padL - 1 || node.offsetLeft + node.offsetWidth > box.clientWidth - padR + 1) return false;
  if (box.matches(".black")) {
    // Carta nera: il testo sta sopra il piede ("2 risposte") e dentro il bordo alto.
    // Con i pulsanti X e V (risposta pronta) il testo si ferma sopra di loro.
    const foot = /** @type {HTMLElement|null} */ (box.querySelector(":scope > .foot"));
    const ctrl = /** @type {HTMLElement|null} */ (box.querySelector(":scope > .combo-ctrl"));
    const limit = Math.min(foot ? foot.offsetTop : box.clientHeight - padB, ctrl ? ctrl.offsetTop : Infinity) - 2;
    return node.offsetTop >= 0 && node.offsetTop + node.offsetHeight <= limit + 0.5;
  }
  // Carta bianca (mano, griglia): il testo parte sotto l'etichetta della categoria e finisce dentro la carta.
  const label = /** @type {HTMLElement|null} */ (box.querySelector(":scope > .kind, :scope > .tag"));
  const top = label ? label.offsetTop + label.offsetHeight + 3 : 0;
  return node.offsetTop >= top - 0.5 && node.offsetTop + node.offsetHeight <= box.clientHeight - padB + 0.5;
}
/** Il rapporto più grande (tra floor e 1) con cui il testo sta nella carta, oppure null se nemmeno al minimo.
 *  @param {HTMLElement} node @param {number} floor */
function bestFit(node, floor) {
  const set = (r) => node.style.setProperty("--fit", String(r));
  set(floor);
  if (!textFits(node)) return null;
  let lo = floor, hi = 1;
  for (let i = 0; i < 9; i++) {
    const mid = (lo + hi) / 2;
    set(mid);
    if (textFits(node)) lo = mid; else hi = mid;
  }
  set(lo);
  return lo;
}
/** @param {HTMLElement} node @returns {number} il rapporto applicato */
function fitNode(node) {
  const box = /** @type {HTMLElement} */ (node.closest(".black, .card, .pcard") || node);
  // Stessa misura e stesso testo di prima: niente da rifare (le rotazioni e i ridimensionamenti la cambiano).
  const sig = `${box.clientWidth}x${box.clientHeight}|${node.textContent}`;
  if (node.dataset.fitSig === sig) return parseFloat(node.style.getPropertyValue("--fit")) || 1;
  node.removeAttribute("data-break");
  node.style.setProperty("--fit", "1");
  let r = 1;
  if (!textFits(node)) {
    const base = parseFloat(getComputedStyle(node).fontSize) || 16;   // corpo con rapporto 1
    const floor = Math.min(1, fitLimit(FIT_FLOOR_PX, box) / base);
    const plain = bestFit(node, floor);
    if (plain !== null && base * plain >= fitLimit(FIT_READABLE_PX, box)) r = plain;
    else {
      node.setAttribute("data-break", "");
      const broken = bestFit(node, floor);
      // Si spezzano le parole solo se il corpo cresce davvero (almeno un quarto): per un testo normale non ne vale la pena.
      if (broken !== null && (plain === null || broken > plain * 1.25)) r = broken;
      else if (plain !== null) { node.removeAttribute("data-break"); r = plain; }
      else r = floor;   // nemmeno al minimo: resta il minimo, la carta taglia il resto
    }
  }
  // Un filo di margine (3%): la misura esatta è al limite e un arrotondamento o un carattere diverso la farebbe uscire di un pixel.
  if (r < 1) r *= 0.97;
  node.style.setProperty("--fit", String(r));
  node.dataset.fitSig = sig;
  return r;
}
/** @param {ParentNode} [root] */
function fitText(root = document) {
  /** @type {NodeListOf<HTMLElement>} */ (root.querySelectorAll(".black:not(.covered) .text, .rail .card .txt, .pcard .txt")).forEach(fitNode);
}
let fitTimer = 0;
// Rotazione o finestra che cambia: si ricalcola (solo dove la carta ha cambiato misura).
const refit = () => { clearTimeout(fitTimer); fitTimer = window.setTimeout(() => fitText(app), 120); };
window.addEventListener("resize", refit);
window.addEventListener("orientationchange", refit);
// I caratteri del gioco arrivano dalla rete dopo il primo disegno e cambiano le misure del testo: appena sono pronti si rifà tutto.
if (document.fonts) {
  const refitFonts = () => {
    app.querySelectorAll("[data-fit-sig]").forEach((n) => { delete (/** @type {HTMLElement} */ (n)).dataset.fitSig; });
    refit();
  };
  document.fonts.ready.then(refitFonts);
  document.fonts.addEventListener("loadingdone", refitFonts);
}
document.head.append(el("style", {}, `
/* Testi: niente trattini né parole spezzate, ovunque. */
*, *::before, *::after { hyphens: none !important; -webkit-hyphens: none !important; }
.black .text, .card .txt, .pcard .txt { overflow-wrap: normal !important; word-break: normal !important; }
.nw { white-space: nowrap; }
/* Mano: bordo del colore della categoria, etichetta piccola in alto a sinistra. */
.rail .card { border-width: 3px; border-style: solid; border-color: var(--cat, #9a9186); }
.rail .card.sel { border-color: var(--accent); }
.rail .card .kind { position: absolute; top: 7px; left: 8px; right: 26px; white-space: nowrap; font-size: 8px; font-weight: 800; letter-spacing: .05em; text-transform: uppercase; color: var(--cat); line-height: 1; }
.rail .card .num { top: 5px; right: 5px; }
.rail .card .txt { margin-top: 14px; }
/* Carte nere: filetto bianco di rifinitura. */
.black { box-shadow: inset 0 0 0 2px rgba(255,255,255,.92), 0 22px 40px -18px rgba(0,0,0,.6); }
.black.ready { position: relative; }
.combo.sel { position: relative; }
/* La combinazione scelta è la più grande che entra intera nella fila (larghezza e altezza). */
.stage .combo-row > .combo.sel { flex-basis: min(100cqw, 100cqh * 5 / 7); }
.stage .combo-row .combo.sel .black { width: 100%; line-height: 1.2; }
/* Jolly: carta bianca speciale, Memory e corona */
.card.jolly { background: var(--paper, #f3e9dc); color: #1a130f; }
.card.jolly { padding: 0; overflow: hidden; }
.jolly-img { width: 100%; height: 100%; object-fit: cover; display: block; }
.jolly-typed { color: var(--accent); border-bottom: 3px solid var(--accent); padding: 0 3px; min-width: 6ch; display: inline-block; white-space: pre-wrap; }
.jolly-typed.empty { min-width: 8ch; }
.typing .rail-block { display: none; }
.jolly-won { position: fixed; inset: 0; z-index: 70; display: flex; flex-direction: column; gap: 12px; align-items: center; justify-content: center; background: rgba(0,0,0,.65); cursor: pointer; }
.jolly-cap { margin: 0; max-width: min(86vw, 360px); font-size: 14px; line-height: 1.4; text-align: center; color: #fff; }
.jolly-cap b { color: var(--accent); }
.jolly-won img { width: min(72vw, calc((100svh - 230px) * 5 / 7)); aspect-ratio: 5 / 7; border-radius: 14px; }
.jolly-word { display: inline-block; }
.jolly-crown { display: inline-block; width: 1.1em; height: .7em; margin-right: 4px; vertical-align: .15em; }
.jolly-crown svg { width: 100%; height: 100%; display: block; }
.memory { display: flex; flex-direction: column; gap: 8px; width: 100%; min-width: 0; }
.jolly-reveal { display: block; width: min(60vw, calc((100svh - 330px) * 5 / 7)); aspect-ratio: 5 / 7; margin: 0 auto; border-radius: 12px; animation: jollyIn .7s cubic-bezier(.2,.8,.2,1) both; }
@keyframes jollyIn { from { transform: scale(.3) rotate(-8deg); opacity: 0; } to { transform: none; opacity: 1; } }
.expired { position: fixed; left: 50%; top: 42%; z-index: 60; padding: 12px 18px; border-radius: 10px; background: var(--accent); color: #1a130f; font-weight: 800; text-align: center; pointer-events: none; transform: translate(-50%, -50%); animation: expiredIn 2.4s ease both; }
@keyframes expiredIn { 0% { opacity: 0; transform: translate(-50%, -50%) scale(.6); } 12% { opacity: 1; transform: translate(-50%, -50%) scale(1.05); } 22% { transform: translate(-50%, -50%) rotate(-4deg); } 32% { transform: translate(-50%, -50%) rotate(4deg); } 42% { transform: translate(-50%, -50%) rotate(0); } 80% { opacity: 1; } 100% { opacity: 0; transform: translate(-50%, -50%) scale(.95); } }
.memory-hint { margin: 0; font-size: 13px; color: var(--muted, #888); text-align: center; }
.memgrid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; width: min(100%, calc((100svh - 210px) * 5 / 7)); margin: 0 auto; }
.mtile { all: unset; box-sizing: border-box; cursor: pointer; position: relative; aspect-ratio: 5 / 7; perspective: 600px; border-radius: 8px; }
.mtile .mface { position: absolute; inset: 0; border-radius: 8px; overflow: hidden; backface-visibility: hidden; -webkit-backface-visibility: hidden; transition: transform .45s cubic-bezier(.2,.8,.2,1); }
.mtile .mfront { transform: rotateY(180deg); background: hsl(var(--hue, 0deg) 40% 30%); }
.mtile .mfront img { width: 100%; height: 100%; object-fit: cover; display: block; }
.mtile .mback { background: #0f0b08; border: 2px solid #3a2b22; display: flex; align-items: center; justify-content: center; }
.mtile.up .mback, .mtile.done .mback { transform: rotateY(180deg); }
.mtile.up .mfront, .mtile.done .mfront { transform: rotateY(0deg); }
.mtile.done { visibility: hidden; }
.mlogo { display: block; text-align: left; font-weight: 800; line-height: .98; letter-spacing: -.02em; color: #f3e9dc; font-size: clamp(6px, 2vw, 9px); }
.mlogo b, .mlogo em { display: block; }
.mlogo em { color: #e8875a; font-style: normal; }
.combo-ctrl { position: absolute; bottom: 14px; right: 14px; display: flex; gap: 10px; z-index: 5; }
.combo-ctrl button { all: unset; box-sizing: border-box; width: 56px; height: 56px; border-radius: 50%; display: grid; place-items: center; background: var(--accent); color: #1a1410; font-size: 22px; font-weight: 800; box-shadow: 0 6px 16px -6px rgba(0,0,0,.6); cursor: pointer; }
.combo-ctrl button:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }

/* Respiro in alto, sotto la cornice dell'app. */
#app > .game { padding-top: 12px; box-sizing: border-box; }
`));
document.head.append(el("style", {}, `.switches { display: flex; gap: 8px; flex-wrap: wrap; }
.switches .switch { flex: 1 1 140px; }`));

// Quando si tocca un campo di testo, la pagina (o il foglio) si sposta in alto: la tastiera si apre sotto.
// Chiudo un foglio solo se il tocco è cominciato e finito sullo sfondo: se il campo di testo si sposta
// sotto il dito quando si apre la tastiera, il rilascio non deve chiudere la schermata.
let downTarget = null;
document.addEventListener("pointerdown", (e) => { downTarget = e.target; }, true);
// Chiusura dei fogli: scendono e sfumano, poi vengono tolti. Un solo passaggio per foglio.
function closeSheet(bg) {
  if (!bg || bg.dataset.closing) return;
  bg.dataset.closing = "1";
  if (bg.contains(document.activeElement)) dropFocus();   // il campo del foglio lascia la tastiera prima di sparire
  bg.style.pointerEvents = "none";
  if (!motionOn() || !bg.animate) { bg.remove(); return; }
  const sheet = bg.querySelector(".sheet");
  bg.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, easing: "ease-in", fill: "forwards" });
  if (sheet) sheet.animate([{ transform: "none", opacity: 1 }, { transform: "translateY(40px)", opacity: 0 }], { duration: 200, easing: "ease-in", fill: "forwards" });
  setTimeout(() => bg.remove(), 210);
}
// Tastiera: il foglio resta in basso e si accorcia dell'altezza della tastiera (--kb), senza saltare in alto.
function trackKeyboard() {
  const vv = window.visualViewport;
  if (!vv) return;
  const update = () => {
    const kb = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
    document.documentElement.style.setProperty("--kb", kb + "px");
  };
  vv.addEventListener("resize", update);
  vv.addEventListener("scroll", update);
  update();
}
trackKeyboard();
// Campi nei fogli: il campo attivo viene portato al centro del foglio, che scorre da solo.
// Fuori dai fogli la pagina non si sposta da sola, salvo un campo finito sotto la metà dello schermo.
document.addEventListener("focusin", (e) => {
  const t = e.target;
  if (!(t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement)) return;
  const sheet = t.closest(".sheet-bg");
  if (sheet) {
    // Una sola spostamento, e solo se il campo finisce coperto dalla tastiera.
    setTimeout(() => {
      const vv = window.visualViewport;
      const h = vv ? vv.height : window.innerHeight;
      const r = t.getBoundingClientRect();
      if (r.bottom > h - 12 || r.top < 80) t.scrollIntoView({ block: "nearest" });
    }, 300);
    return;
  }
  if (t.closest(".cards-screen")) return;
  if (t.getBoundingClientRect().bottom > window.innerHeight * 0.5) {
    setTimeout(() => t.scrollIntoView({ block: "center", behavior: "smooth" }), 350);
  }
});
// Il foglio resta in alto finché esiste: se tornasse giù al primo tocco fuori dal campo, il pulsante Salva cambierebbe posto.

// Design v2: strato finale di rifinitura (sorgente: tools/design-v2.css). Deve restare l'ultimo <style> aggiunto al head.
document.head.append(el("style", { id: "design-v2" }, `/*DESIGN_V2*/`));
