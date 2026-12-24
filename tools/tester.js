// «Prova frasi» (nei Mazzi): si sceglie o si scrive una carta nera e le bianche, e si vede la frase come la compone il gioco,
// con i controlli automatici di src/check.js (genere cambiato, articolo davanti a un nome proprio, maiuscole perse, «con» senza articolo, …).
// Serve a trovare da soli i casi strani senza giocare una partita. La logica dei controlli è in src/check.js (provata da test/frasi_particolari.test.js).

const FRASI_FAMIGLIE = { NOME_NUDO: "nome senza articolo", NOME_DETERMINATO: "nome con articolo", NUMERO_NOME: "numero e nome", INFINITO: "azione (infinito)", FRASE: "frase", CITAZIONE: "citazione", PREPOSIZIONALE: "con preposizione" };
const FRASI_GRADI = { errore: "Errore", controlla: "Da guardare", nota: "Nota" };
const FRASI_MOSTRATE = 60;   // righe dell'elenco di scelta (le altre si trovano scrivendo per cercare)

/** @typedef {{id: string, text: string, color: string, cat: string, mine: boolean}} FrasiCarta */
/** @type {{black: string, blackCard: FrasiCarta|null, whites: string[], cards: (FrasiCarta|null)[], sweep: any}} */
const frasiState = { black: "", blackCard: null, whites: [""], cards: [null], sweep: null };

/** Quanti spazi ha il testo della carta nera. @param {string} t */
const frasiBlanks = (t) => (t.match(/____/g) || []).length;

/** Tutte le carte, di tutti i mazzi (anche spenti): la prova non dipende da quali mazzi usi in partita. */
function frasiPool() {
  const { orig, mine } = allCards();
  const all = [...orig, ...mine];
  return { white: all.filter((c) => c.color === "w"), black: all.filter((c) => c.color === "b") };
}

/** La famiglia che il gioco darebbe a questa bianca: quella dei dati per le ufficiali non toccate, altrimenti la calcola dal testo. @param {string} text @param {FrasiCarta|null} card */
function frasiFamiglia(text, card) {
  if (card && !card.mine) {
    const o = CARDS.white.find((x) => x.id === card.id);
    if (o && o.text === text) return o.family;
  }
  if (card && card.cat === "Frasi") return "CITAZIONE";
  return familyOf(text);
}

const frasiNome = (/** @type {string} */ f) => /** @type {Record<string,string>} */ (FRASI_FAMIGLIE)[f] ?? f;

/** Una carta nera a caso, con le bianche che il gioco ci metterebbe. */
function frasiCasuale() {
  const pool = frasiPool();
  const neri = pool.black.filter((c) => { const k = frasiBlanks(c.text); return k >= 1 && k <= 3; });
  if (!neri.length) return;
  const b = neri[Math.floor(Math.random() * neri.length)];
  const k = frasiBlanks(b.text);
  const acc = blankAccepts(b.text);
  const cards = [];
  for (let i = 0; i < k; i++) {
    const fit = pool.white.filter((c) => (!acc[i] || acc[i].includes(frasiFamiglia(c.text, c))) && !cards.includes(c));
    cards.push(fit.length ? fit[Math.floor(Math.random() * fit.length)] : null);
  }
  Object.assign(frasiState, { black: b.text, blackCard: b, whites: cards.map((c) => c?.text ?? ""), cards, sweep: null });
}

/** Foglio di scelta di una carta (nera, o bianca per lo spazio `slot`), con ricerca. @param {"b"|"w"} color @param {number} slot @param {(c: FrasiCarta) => void} done */
function frasiScegli(color, slot, done) {
  const pool = frasiPool()[color === "b" ? "black" : "white"];
  const acc = color === "w" ? blankAccepts(frasiState.black)[slot] : null;
  let soloFit = !!acc;
  let q = "";
  let spazi = 0;   // nelle nere: quante risposte (0 = tutte)
  /** @type {HTMLElement} */
  let bg;
  const lista = el("div", { class: "tf-pick" });
  const ricerca = el("input", { type: "search", class: "card-search", placeholder: "Cerca una carta", "aria-label": "Cerca una carta", autocomplete: "off",
    oninput: (/** @type {any} */ e) => { q = e.target.value.trim().toLowerCase(); paint(); } });
  const solo = acc ? el("button", { type: "button", class: "chip", "aria-pressed": "true", onclick: (/** @type {any} */ e) => {
    soloFit = !soloFit; e.currentTarget.setAttribute("aria-pressed", String(soloFit)); paint();
  } }, "Solo quelle adatte a questo spazio") : null;
  const filtroSpazi = color === "b" ? el("div", { class: "tf-chips", role: "group", "aria-label": "Numero di risposte" }, el("span", {}, "Risposte:"),
    [[0, "Tutte"], [1, "1"], [2, "2"], [3, "3"]].map(([n, nome]) => el("button", { type: "button", class: "chip", "data-n": String(n), "aria-pressed": String(n === spazi), "aria-label": n ? `${n} ${n === 1 ? "risposta" : "risposte"}` : "Tutte",
      onclick: () => { spazi = /** @type {number} */ (n); filtroSpazi.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.n) === spazi))); paint(); } }, nome))) : null;
  const paint = () => {
    const items = pool.filter((c) => (!q || c.text.toLowerCase().includes(q)) && (!spazi || frasiBlanks(c.text) === spazi) && (!soloFit || !acc || acc.includes(frasiFamiglia(c.text, c))));
    lista.replaceChildren(...[
      ...items.slice(0, FRASI_MOSTRATE).map((c) => el("button", { type: "button", class: "tf-pick-row " + color, onclick: () => { closeSheet(bg); done(c); } },
        el("span", { class: "tf-pick-t" }, c.text),
        el("span", { class: "tf-pick-c" }, catIcon(c.cat, "cat-ico"), color === "b" ? `${frasiBlanks(c.text)} ${frasiBlanks(c.text) === 1 ? "risposta" : "risposte"}` : c.cat))),
      items.length > FRASI_MOSTRATE ? el("p", { class: "hidden-msg" }, `Altre ${items.length - FRASI_MOSTRATE}: scrivi per cercare.`) : null,
      items.length ? null : el("p", { class: "hidden-msg" }, "Nessuna carta.")].filter(Boolean));
  };
  bg = openSheet({ title: color === "b" ? "Scegli la carta nera" : `Scegli la risposta ${slot + 1}`, body: [ricerca, solo, filtroSpazi, lista], actions: [cancelBtn(() => closeSheet(bg))] });
  paint();
}

/** Il titolo di un controllo, come si legge nell'elenco e nelle segnalazioni. @param {{level: string, rule: string, msg: string}} f */
const frasiControllo = (f) => `${/** @type {any} */ (FRASI_GRADI)[f.level]} · ${/** @type {any} */ (CHECK_RULES)[f.rule]?.title ?? f.rule}: ${f.msg}`;

/** L'id con cui una carta entra in una segnalazione: quello del mazzo se il testo è rimasto com'è, altrimenti il testo scritto a mano. @param {FrasiCarta|null} c @param {string} t */
const frasiId = (c, t) => (c && c.text === t ? String(c.id) : "testo:" + t);

/** La combinazione di adesso come segnalazione, con i controlli (null se la frase non è completa). */
function frasiRep() {
  const st = frasiState;
  const k = frasiBlanks(st.black);
  const w = st.whites.slice(0, k);
  if (!st.black.trim() || !k || w.some((x) => !x.trim())) return null;
  const trovati = checkSentence(st.black, w, w.map((x, i) => frasiFamiglia(x, st.cards[i])));
  return {
    trovati,
    rep: { blackId: frasiId(st.blackCard, st.black), whiteIds: w.map((x, i) => frasiId(st.cards[i], x)), renderedText: sentencePlain(st.black, w),
      black: st.black, whites: w, checks: trovati.filter((f) => f.level !== "nota").map(frasiControllo), source: "Prova frasi" },
  };
}

/** Condivide un testo: menu di Android, condivisione del browser o, in mancanza, appunti. @param {string} testo */
function frasiCondividi(testo) {
  const bridge = window.AndroidBridge;
  if (bridge && typeof bridge.shareText === "function") { bridge.shareText(testo); return; }
  if (typeof navigator.share === "function") { navigator.share({ text: testo }).catch(() => { /* annullato */ }); return; }
  copyText(testo, "Testo copiato: incollalo dove vuoi");
}

/** Foglio «Segnala questa frase»: la frase, che cosa ne dicono i controlli e una nota tua (facoltativa). @param {NonNullable<ReturnType<typeof frasiRep>>} r @param {() => void} fatto */
function frasiSegnala(r, fatto) {
  const prima = reportsLoad().find((x) => reportKey(x) === reportKey(r.rep));
  /** @type {HTMLElement} */
  let bg;
  const nota = el("textarea", { rows: "3", class: "tf-note", placeholder: "Che cosa non va? Per esempio: ci vuole «la», non «il» (facoltativo)", "aria-label": "Nota sulla frase" });
  nota.value = prima?.note ?? "";
  bg = openSheet({ title: prima ? "Frase già salvata" : "Segnala questa frase",
    body: [el("div", { class: "tf-plain" }, r.rep.renderedText),
      r.rep.checks.length ? el("div", { class: "tf-sec" }, el("span", { class: "label" }, "Che cosa dicono i controlli"), ...r.rep.checks.map((c) => el("p", { class: "tf-cap" }, c))) : el("p", { class: "tf-cap" }, "I controlli automatici non trovano niente: la nota è importante."),
      nota],
    actions: [cancelBtn(() => closeSheet(bg)), primaryBtn(prima ? "Aggiorna" : "Salva", () => {
      const res = reportSave({ ...r.rep, note: nota.value });
      closeSheet(bg);
      toast(res.added ? `Frase salvata (${res.total})` : "Frase aggiornata", "ok");
      fatto();
    })] });
}

/** Le carte di una segnalazione, se si ritrovano: la nera, le bianche e le carte vere (per la famiglia). @param {SentenceReport} r */
function frasiRisolvi(r) {
  const { orig, mine } = allCards();
  const tutte = [...orig, ...mine];
  const mano = (/** @type {string} */ id) => (/^(testo|jolly):/.test(id) ? id.replace(/^(testo|jolly):/, "") : null);
  const carta = (/** @type {string} */ id, /** @type {string} */ colore) => (mano(id) !== null ? null : tutte.find((c) => String(c.id) === id && c.color === colore) ?? null);
  const nera = carta(r.blackId, "b");
  const black = typeof r.black === "string" ? r.black : mano(r.blackId) ?? nera?.text;
  const bianche = r.whiteIds.map((id) => carta(id, "w"));
  const whites = r.whiteIds.map((id, i) => (Array.isArray(r.whites) && typeof r.whites[i] === "string" ? r.whites[i] : mano(id) ?? bianche[i]?.text));
  if (typeof black !== "string" || whites.some((x) => typeof x !== "string")) return null;
  return { black, blackCard: nera && nera.text === black ? nera : null, whites, cards: bianche.map((c, i) => (c && c.text === whites[i] ? c : null)) };
}

/**
 * Elenco delle frasi salvate: aprirle nella prova, eliminarle, copiarle o condividerle tutte.
 * @param {{prima?: () => void, apri?: boolean, cambiato?: () => void}} [opt] `prima`: eseguita prima di aprire una frase (chiude un foglio sotto); `apri`: false se non si può lasciare la schermata (in partita); `cambiato`: dopo aver tolto frasi
 */
function frasiSalvate(opt = {}) {
  const { prima = () => {}, apri = true, cambiato = () => {} } = opt;
  /** @type {HTMLElement} */
  let bg;
  const corpo = el("div", { class: "tf-sec" });
  const condividi = primaryBtn("Condividi", () => frasiCondividi(reportsReadable()));
  const paint = () => {
    const list = reportsLoad();
    const n = list.length;
    const titolo = bg?.querySelector(".label");
    if (titolo) titolo.textContent = `Frasi salvate · ${n}`;
    condividi.disabled = n === 0;
    corpo.replaceChildren(
      n === 0 ? el("p", { class: "hidden-msg" }, "Nessuna frase salvata. «Segnala» nella Prova frasi, o la bandierina sulla frase del Re in partita, la salva qui.") : el("div", { class: "tf-tools" },
        el("button", { type: "button", class: "tf-pill sm", onclick: () => copyText(reportsReadable(), `${n} ${n === 1 ? "frase copiata" : "frasi copiate"}`) }, frasiIcona("copia"), el("span", {}, "Copia tutte")),
        el("button", { type: "button", class: "tf-pill sm", onclick: () => askConfirm(n === 1 ? "Svuotare la frase salvata?" : `Svuotare le ${n} frasi salvate?`, () => { reportsClear(); toast("Elenco svuotato", "ok"); paint(); cambiato(); }, "Svuota") }, el("span", {}, "Svuota"))),
      n === 0 ? null : el("div", { class: "tf-saved" }, [...list].reverse().map((r) => {
        const c = frasiRisolvi(r);
        return el("div", { class: "tf-sv" },
          el("div", { class: "tf-sv-t" }, r.renderedText),
          r.note ? el("div", { class: "tf-sv-n" }, "Nota: " + r.note) : null,
          Array.isArray(r.checks) && r.checks.length ? el("div", { class: "tf-sv-m" }, r.checks.join(" · ")) : null,
          el("div", { class: "tf-sv-a" },
            c && apri ? el("button", { type: "button", class: "ghost sm", onclick: () => {
              Object.assign(frasiState, { black: c.black, blackCard: c.blackCard, whites: c.whites, cards: c.cards, sweep: null });
              closeSheet(bg); prima(); frasiScreen();
            } }, "Apri nella prova") : null,
            el("button", { type: "button", class: "ghost sm danger", onclick: () => { reportRemove(r); paint(); cambiato(); } }, "Elimina")));
      })));
  };
  bg = openSheet({ title: "Frasi salvate", body: [corpo], actions: [el("button", { type: "button", class: "ghost", onclick: () => closeSheet(bg) }, "Chiudi"), condividi] });
  paint();
}

/** Salva in blocco le frasi della rassegna, con i controlli che le hanno fatte segnalare. @param {{hits: {card: FrasiCarta, findings: any[]}[]}} r @param {() => void} fatto */
function frasiSalvaRassegna(r, fatto) {
  const st = frasiState;
  let nuove = 0;
  for (const h of r.hits) {
    const res = reportSave({ blackId: frasiId(st.blackCard, st.black), whiteIds: [frasiId(h.card, h.card.text)], renderedText: sentencePlain(st.black, [h.card.text]),
      black: st.black, whites: [h.card.text], checks: h.findings.map(frasiControllo), source: "Rassegna" });
    if (res.added) nuove++;
  }
  toast(nuove ? `${nuove} ${nuove === 1 ? "frase salvata" : "frasi salvate"}` : "Erano già tutte salvate", "ok");
  fatto();
}

/** Icone della schermata (tratto come le altre del gioco). */
const FRASI_ICONE = {
  dado: '<rect x="4" y="4" width="16" height="16" rx="3.5"/><circle cx="9" cy="9" r="1.1" fill="currentColor" stroke="none"/><circle cx="15" cy="9" r="1.1" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.1" fill="currentColor" stroke="none"/><circle cx="9" cy="15" r="1.1" fill="currentColor" stroke="none"/><circle cx="15" cy="15" r="1.1" fill="currentColor" stroke="none"/>',
  copia: '<rect x="9" y="9" width="11" height="11" rx="2.5"/><path d="M5 15V6.5A2.5 2.5 0 0 1 7.5 4H15"/>',
  elenco: '<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"/>',
  lente: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
  bandiera: '<path d="M5 21V4"/><path d="M5 4h11l-2 4 2 4H5"/>',
  segnalibro: '<path d="M7 4h10a1 1 0 0 1 1 1v15l-6-3.8L6 20V5a1 1 0 0 1 1-1z"/>',
};
/** @param {keyof typeof FRASI_ICONE} k */
function frasiIcona(k) { const n = svgNode(`<svg ${CAT_ICON_ATTRS}>${FRASI_ICONE[k]}</svg>`); n.setAttribute("class", "tf-ico"); return n; }

/** La schermata: in alto il pannello con la frase (resta visibile mentre scrivi), sotto la carta nera e una riga per ogni risposta. */
function frasiScreen() {
  game = null;
  still("frasi");
  document.body.classList.remove("in-game");
  dropGameOverlays();
  clearTimeout(botTimer); clearTimeout(judgeTimer); clearTimeout(roundTimer); roundTimer = null;
  window.scrollTo(0, 0);
  const st = frasiState;
  if (!st.black) frasiCasuale();

  const pannello = el("div", { class: "tf-panel" });
  const problemi = el("div", { class: "tf-finds" });
  const nota = el("p", { class: "tf-cap" }, "Metti ____ dove va la risposta.");
  const rispBox = el("div", { class: "tf-sec" });
  const rassegna = el("div", { class: "tf-sec" });
  /** @type {HTMLElement[]} */
  let didascalie = [];

  const segnalaBtn = el("button", { type: "button", class: "tf-pill", "aria-pressed": "false", onclick: () => {
    const r = frasiRep();
    if (!r) { toast("Completa prima la frase: nera e risposte", "info"); return; }
    frasiSegnala(r, aggiornaStrumenti);
  } }, frasiIcona("bandiera"), el("span", {}, "Segnala"));
  const salvateN = el("span", { class: "tf-n" });
  const salvateBtn = el("button", { type: "button", class: "tf-pill", onclick: () => frasiSalvate({ cambiato: aggiornaStrumenti }) }, frasiIcona("segnalibro"), el("span", {}, "Salvate"), salvateN);
  // «Segnala» si accende se questa combinazione è già salvata; «Salvate» dice quante sono.
  const aggiornaStrumenti = () => {
    const r = frasiRep();
    const gia = !!r && reportHas(r.rep);
    segnalaBtn.classList.toggle("on", gia);
    segnalaBtn.setAttribute("aria-pressed", String(gia));
    segnalaBtn.querySelector("span").textContent = gia ? "Salvata" : "Segnala";
    const n = reportsCount();
    salvateN.textContent = String(n);
    salvateN.hidden = n === 0;
  };
  const blackIn = el("textarea", { rows: "2", class: "tf-black", placeholder: "Scrivi la carta nera, con ____ dove va la risposta", "aria-label": "Testo della carta nera", spellcheck: "false" });
  const ricarica = () => { blackIn.value = st.black; righe(); aggiorna(); };
  const scelgoNera = el("button", { type: "button", class: "tf-inbtn", title: "Scegli dall'elenco", "aria-label": "Scegli la carta nera dall'elenco",
    onclick: () => frasiScegli("b", 0, (c) => { st.black = c.text; st.blackCard = c; st.sweep = null; ricarica(); }) }, frasiIcona("elenco"));
  const sweepBtn = el("button", { type: "button", class: "tf-wide", onclick: () => { st.sweep = frasiRassegna(); aggiorna(); rassegna.scrollIntoView({ block: "nearest", behavior: motionOn() ? "smooth" : "auto" }); } },
    frasiIcona("lente"), el("span", {}, "Prova tutte le bianche in questo spazio"));

  // Una riga per ogni spazio della carta nera: numero, campo (si scrive o si sceglie dall'elenco) e, sotto, che cosa ne pensa il gioco.
  const righe = () => {
    const k = Math.max(1, frasiBlanks(st.black));
    while (st.whites.length < k) { st.whites.push(""); st.cards.push(null); }
    st.whites.length = k; st.cards.length = k;
    didascalie = [];
    rispBox.replaceChildren(el("span", { class: "label" }, k === 1 ? "Risposta" : "Risposte"),
      ...st.whites.map((w, i) => {
        const campo = el("input", { type: "text", placeholder: "Scrivi o scegli una risposta", "aria-label": `Risposta ${i + 1}`, autocomplete: "off", spellcheck: "false",
          oninput: (/** @type {any} */ e) => { st.whites[i] = e.target.value; st.cards[i] = null; st.sweep = null; aggiorna(); } });
        campo.value = w;
        const cap = el("span", { class: "tf-cap" });
        didascalie.push(cap);
        return el("div", { class: "tf-slot" },
          k > 1 ? el("span", { class: "tf-num", "aria-hidden": "true" }, String(i + 1)) : null,
          el("div", { class: "tf-slotbody" },
            el("div", { class: "tf-field" }, campo,
              el("button", { type: "button", class: "tf-inbtn", title: "Scegli dall'elenco", "aria-label": `Scegli la risposta ${i + 1} dall'elenco`,
                onclick: () => frasiScegli("w", i, (c) => { st.whites[i] = c.text; st.cards[i] = c; st.sweep = null; campo.value = c.text; aggiorna(); }) }, frasiIcona("elenco"))),
            cap));
      }));
    sweepBtn.hidden = frasiBlanks(st.black) !== 1 || !st.whites[0];
  };

  // Il pannello (la frase), i controlli e la rassegna: si ridisegna a ogni tasto.
  const aggiorna = () => {
    const k = frasiBlanks(st.black);
    nota.classList.toggle("warn", !!st.black.trim() && !k);
    sweepBtn.hidden = k !== 1;
    aggiornaStrumenti();
    if (!st.black.trim()) {
      pannello.replaceChildren(el("p", { class: "tf-empty" }, "Scegli o scrivi una carta nera per cominciare."));
      problemi.replaceChildren(); rassegna.replaceChildren();
      return;
    }
    const w = st.whites.slice(0, k);
    const primoVuoto = w.findIndex((x) => !x.trim());
    const pronte = k > 0 && primoVuoto === -1;
    const usate = pronte ? w : w.slice(0, Math.max(0, primoVuoto));
    const fam = w.map((x, i) => frasiFamiglia(x, st.cards[i]));
    const acc = blankAccepts(st.black);
    const trovati = pronte ? checkSentence(st.black, w, fam) : [];
    const errori = trovati.filter((f) => f.level === "errore").length;
    const guardare = trovati.filter((f) => f.level === "controlla").length;
    const note = trovati.length - errori - guardare;
    let tono = "wait", verdetto;
    if (!k) { tono = "warn"; verdetto = "Manca ____ nella carta nera"; }
    else if (!pronte) verdetto = k === 1 ? "Scrivi o scegli la risposta" : `Scrivi o scegli la risposta ${primoVuoto + 1}`;
    else if (errori) { tono = "bad"; verdetto = `${errori === 1 ? "1 errore" : errori + " errori"}${guardare ? ` · ${guardare} da guardare` : ""}`; }
    else if (guardare) { tono = "warn"; verdetto = `${guardare} da guardare`; }
    else { tono = "ok"; verdetto = note ? `Tutto a posto · ${note === 1 ? "1 nota" : note + " note"}` : "Tutto a posto"; }
    pannello.replaceChildren(el("div", { class: "tf-card " + tono }, blackCard({ black: { text: st.black, blanks: Math.max(1, k) } }, usate, { label: verdetto })));
    // Sotto ogni risposta: la famiglia che il gioco le dà e se lo spazio la accetta.
    const ruoli = blackRoles(st.black).slots;
    didascalie.forEach((c, i) => {
      const x = (w[i] ?? "").trim();
      const fuori = !!x && !!acc[i] && !acc[i].includes(fam[i]);
      c.classList.toggle("warn", fuori);
      // Che cosa chiede lo spazio (src/ruoli.js); se la risposta è una carta del mazzo con un'altra categoria e l'indizio è netto, lo dice.
      const r = ruoli[i];
      const chiede = r ? `lo spazio chiede ${[...r.roles].map((k) => /** @type {Record<string,string>} */ (RUOLI)[k].toLowerCase()).join(", ")}${r.sure ? "" : " (a occhio)"}` : "";
      const cat = st.cards[i]?.cat;
      const altra = !!x && !!r && r.sure && !!cat && !roleFits(r, cat);
      c.textContent = !x ? (chiede ? chiede.charAt(0).toUpperCase() + chiede.slice(1) : "")
        : `${frasiNome(fam[i])}${fuori ? " · qui nel gioco questa carta non uscirebbe" : ""}${chiede ? " · " + chiede : ""}${altra ? ` · di solito qui non vanno le ${cat.toLowerCase()}` : ""}`;
    });
    problemi.replaceChildren(...trovati.map((f) => el("div", { class: "tf-find " + f.level },
      el("b", {}, `${FRASI_GRADI[f.level]} · ${/** @type {any} */ (CHECK_RULES)[f.rule]?.title ?? f.rule}`),
      el("span", {}, `${f.slot != null && k > 1 ? `Risposta ${f.slot + 1}: ` : ""}${f.msg}`))));
    rassegna.replaceChildren(...(st.sweep ? [frasiRassegnaNodo(st.sweep, (carta) => { st.whites[0] = carta.text; st.cards[0] = carta; st.sweep = null; righe(); aggiorna(); },
      () => frasiSalvaRassegna(/** @type {any} */ (st.sweep), aggiornaStrumenti))] : []));
  };

  blackIn.value = st.black;
  blackIn.addEventListener("input", () => { st.black = blackIn.value; st.blackCard = null; st.sweep = null; righe(); aggiorna(); });
  righe();
  aggiorna();
  app.replaceChildren(el("section", { class: "cards-screen frasi-screen" },
    el("div", { class: "subhead" }, el("button", { type: "button", class: "ghost back", onclick: () => { cardsView.deck = null; cardsScreen(); } }, "← Mazzi")),
    el("div", { class: "tf-head" },
      el("h2", { class: "display" }, "Prova frasi"),
      el("div", { class: "tf-tools" },
        el("button", { type: "button", class: "tf-pill", onclick: () => { frasiCasuale(); ricarica(); } }, frasiIcona("dado"), el("span", {}, "A caso")),
        segnalaBtn,
        salvateBtn)),
    pannello,
    problemi,
    el("div", { class: "tf-sec" }, el("span", { class: "label" }, "Carta nera"), el("div", { class: "tf-field area" }, blackIn, scelgoNera), nota),
    rispBox,
    sweepBtn,
    rassegna));
}

/** Passa la carta nera con tutte le bianche compatibili (solo con uno spazio) e raccoglie quelle da guardare, le peggiori prima. */
function frasiRassegna() {
  const pool = frasiPool().white.map((c) => ({ id: c.id, text: c.text, family: frasiFamiglia(c.text, c), card: c }));
  const r = sweepBlack(frasiState.black, pool, { onlyCompatible: true });
  const peso = (/** @type {any[]} */ f) => Math.min(...f.map((x) => ["errore", "controlla", "nota"].indexOf(x.level)));
  const hits = r.hits.map((h) => ({ card: /** @type {any} */ (h.white).card, findings: h.findings })).sort((a, b) => peso(a.findings) - peso(b.findings));
  return { checked: r.checked, hits };
}

/** L'elenco della rassegna: toccando una riga quella bianca va nello spazio. @param {{checked: number, hits: {card: FrasiCarta, findings: any[]}[]}} r @param {(c: FrasiCarta) => void} load @param {() => void} salva */
function frasiRassegnaNodo(r, load, salva) {
  return el("div", { class: "tf-sec tf-sweep" },
    el("span", { class: "label" }, `Provate ${nCarte(r.checked)} bianche: ${r.hits.length ? `${r.hits.length} da guardare` : "nessuna da guardare"}`),
    r.hits.length ? el("button", { type: "button", class: "tf-wide", onclick: salva }, frasiIcona("bandiera"), el("span", {}, r.hits.length === 1 ? "Salva questa frase" : `Salva tutte e ${r.hits.length} le frasi`)) : null,
    ...r.hits.slice(0, 40).map((h) => el("button", { type: "button", class: "tf-hit " + h.findings[0].level, onclick: () => load(h.card) },
      el("b", {}, h.card.text),
      el("span", {}, `${FRASI_GRADI[/** @type {keyof typeof FRASI_GRADI} */ (h.findings[0].level)]}: ${h.findings[0].msg}`))),
    r.hits.length > 40 ? el("p", { class: "hidden-msg" }, `Altre ${r.hits.length - 40} non mostrate.`) : null);
}
