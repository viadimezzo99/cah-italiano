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

/** Il testo da copiare per segnalare una frase: nera, bianche, frase e controlli. */
function frasiRiga() {
  const st = frasiState;
  const k = frasiBlanks(st.black);
  const bianche = st.whites.slice(0, k);
  const tutte = bianche.length === k && bianche.every((w) => w.trim());
  const frase = tutte ? sentencePlain(st.black, bianche) : "";
  const fam = bianche.map((w, i) => frasiFamiglia(w, st.cards[i]));
  const trovati = tutte ? checkSentence(st.black, bianche, fam).map((f) => `[${FRASI_GRADI[f.level]}] ${f.msg}`) : [];
  return [`Nera: ${st.black}`, ...bianche.map((w, i) => `Bianca ${i + 1}: ${w}`), `Frase: ${frase}`, ...trovati].join("\n");
}

/** Icone della schermata (tratto come le altre del gioco). */
const FRASI_ICONE = {
  dado: '<rect x="4" y="4" width="16" height="16" rx="3.5"/><circle cx="9" cy="9" r="1.1" fill="currentColor" stroke="none"/><circle cx="15" cy="9" r="1.1" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.1" fill="currentColor" stroke="none"/><circle cx="9" cy="15" r="1.1" fill="currentColor" stroke="none"/><circle cx="15" cy="15" r="1.1" fill="currentColor" stroke="none"/>',
  copia: '<rect x="9" y="9" width="11" height="11" rx="2.5"/><path d="M5 15V6.5A2.5 2.5 0 0 1 7.5 4H15"/>',
  elenco: '<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"/>',
  lente: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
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
    didascalie.forEach((c, i) => {
      const x = (w[i] ?? "").trim();
      const fuori = !!x && !!acc[i] && !acc[i].includes(fam[i]);
      c.classList.toggle("warn", fuori);
      c.textContent = !x ? "" : `${frasiNome(fam[i])}${fuori ? " · qui nel gioco questa carta non uscirebbe" : ""}`;
    });
    problemi.replaceChildren(...trovati.map((f) => el("div", { class: "tf-find " + f.level },
      el("b", {}, `${FRASI_GRADI[f.level]} · ${/** @type {any} */ (CHECK_RULES)[f.rule]?.title ?? f.rule}`),
      el("span", {}, `${f.slot != null && k > 1 ? `Risposta ${f.slot + 1}: ` : ""}${f.msg}`))));
    rassegna.replaceChildren(...(st.sweep ? [frasiRassegnaNodo(st.sweep, (carta) => { st.whites[0] = carta.text; st.cards[0] = carta; st.sweep = null; righe(); aggiorna(); })] : []));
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
        el("button", { type: "button", class: "tf-pill", onclick: () => copyText(frasiRiga(), "Copiato: incollalo dove vuoi") }, frasiIcona("copia"), el("span", {}, "Copia")))),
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

/** L'elenco della rassegna: toccando una riga quella bianca va nello spazio. @param {{checked: number, hits: {card: FrasiCarta, findings: any[]}[]}} r @param {(c: FrasiCarta) => void} load */
function frasiRassegnaNodo(r, load) {
  return el("div", { class: "tf-sec tf-sweep" },
    el("span", { class: "label" }, `Provate ${nCarte(r.checked)} bianche: ${r.hits.length ? `${r.hits.length} da guardare` : "nessuna da guardare"}`),
    ...r.hits.slice(0, 40).map((h) => el("button", { type: "button", class: "tf-hit " + h.findings[0].level, onclick: () => load(h.card) },
      el("b", {}, h.card.text),
      el("span", {}, `${FRASI_GRADI[/** @type {keyof typeof FRASI_GRADI} */ (h.findings[0].level)]}: ${h.findings[0].msg}`))),
    r.hits.length > 40 ? el("p", { class: "hidden-msg" }, `Altre ${r.hits.length - 40} non mostrate.`) : null);
}
