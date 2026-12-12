// Tutorial guidato: un giro dell'app e una partita di prova, fatti sulla schermata vera (non su un video).
// Un riflettore scurisce tutto tranne ciò di cui si parla e una scheda lo spiega. Alcuni passi vanno avanti con "Avanti"; altri aspettano
// che sia tu a fare il gesto (toccare Locale, scegliere una carta, confermare...) e lasciano passare i tocchi dentro il riflettore.
// Parte da solo alla prima apertura (flag TUT_KEY), si salta quando si vuole ("Salta", Indietro, Esc) e si rifà da Impostazioni.
// Il file sta prima di app.js nella pagina: usa i suoi nomi (game, viewer, homeTab, start, setup...) solo dentro le funzioni, a pagina già pronta.

const TUT_KEY = "cah-tutorial";   // "done" o "skipped": c'è, e il tutorial non riparte da solo
let practice = false;             // la partita in corso è quella di prova del tutorial: non conta nelle statistiche e non tocca le scelte salvate
/** @type {null | {i: number, steps: any[], ui: any, timer: any, scrolled: number, lostSince: number}} */
let tut = null;

const tutorialSeen = () => { try { return !!localStorage.getItem(TUT_KEY); } catch { return true; } };   // se non si può leggere, non si insiste
/** @param {string} v */
const tutorialMark = (v) => { try { localStorage.setItem(TUT_KEY, v); } catch { /* memoria piena o bloccata: pazienza */ } };

// La partita di prova: tu e due bot, a 3 punti, cambi mano a testa; il primo Re è un bot (l'ultimo), il secondo turno tocca a te.
function tutorialStartGame() {
  start({ names: [loadProfile().name || "Tu"], bots: ["", ""], winScore: 3, reshuffles: 3, twists: 0, firstJudge: 2 });
  return !!game;
}
const tutorialHumanRe = () => !!game && game.judge?.id === "h0" && game.phase === "judging";

// I passi. title/text: la scheda. target: ciò che resta illuminato (selettore CSS); senza target la scheda sta al centro.
// ok: etichetta del pulsante (senza ok il passo aspetta until). pass: i tocchi nel riflettore arrivano all'app (il passo è "fai tu").
// done: eseguito premendo il pulsante (false = non avanzare). enter/tick: si eseguono all'ingresso e a ogni controllo.
function tutorialSteps() {
  return [
    { title: "Benvenuto!", ok: "Iniziamo",
      text: "Ti faccio fare un giro dell'app e una partita di prova: bastano due minuti. Puoi saltare quando vuoi e rifarlo da Impostazioni." },
    { title: "Come si gioca", ok: "Avanti",
      text: "A ogni turno c'è un Re. Legge una carta nera con degli spazi vuoti; gli altri rispondono con una carta bianca della loro mano. Il Re sceglie la combinazione più divertente e chi l'ha giocata prende un punto. Vince il primo che arriva al punteggio deciso a inizio partita." },
    { title: "Locale", target: ".hcard.hc-black", ok: "Avanti",
      text: "Su un solo telefono: da solo contro dei bot, oppure con amici che se lo passano a ogni turno." },
    { title: "Online", target: ".hcard.hc-white", ok: "Avanti",
      text: "Una stanza con un codice: ognuno gioca dal proprio telefono, fino a 10 giocatori. Chi crea la stanza decide le regole." },
    { title: "Le carte", target: ".hcard.hc-accent", ok: "Avanti",
      text: "Sfogli i mazzi, aggiungi carte tue scegliendo che umorismo hanno e, con il filtro, controlli se il mazzo è equilibrato." },
    { title: "Il tuo profilo", target: ".hcard.hc-stats", ok: "Avanti",
      text: "Nome, personaggio e statistiche. Toccala per cambiarli: il nome lo scegli una volta sola e vale in locale e online." },
    { title: "Impostazioni", target: ".home-settings", ok: "Avanti",
      text: "Tema, musica, effetti e vibrazione. Da qui puoi anche rifare questo tutorial quando vuoi." },
    { title: "Proviamo!", target: ".hcard.hc-black", pass: true, hint: "Tocca la carta «Locale»",
      text: "Prepariamo una partita: tocca «Locale».",
      until: () => homeTab === "local" && !!document.querySelector(".subscreen .panel") },
    { title: "Giocatori e bot", target: ".panel .names", ok: "Avanti",
      text: "Qui ci sei tu. Puoi aggiungere amici, che si passano il telefono, e dei bot: ognuno ha un personaggio e un suo tipo di umorismo. Servono almeno 3 giocatori in tutto." },
    { title: "Punti, cambia mano, mazzi", target: ".panel .seg", ok: "Avanti",
      text: "Qui decidi a quanti punti si vince e, più sotto, quante volte a testa si può cambiare tutta la mano. In fondo scegli i mazzi con cui giocare." },
    { title: "Si parte!", target: ".panel > button.primary", ok: "Avanti",
      text: "Per la prova ho preparato io una partita facile: tu e due bot, si vince a 3 punti. Premi «Avanti» e comincia.",
      done: () => tutorialStartGame() },
    { title: "I giocatori", target: ".board", ok: "Avanti",
      text: "La tua scheda è arancione. Il martelletto nel tondo dei punti indica il Re di questo turno: lui non risponde e, mentre giudica, non fa punti. Un cerchio verde attorno al volto vuol dire che ha già risposto." },
    { title: "La carta nera", target: ".black-wrap", ok: "Avanti",
      text: "Gli spazi vuoti vanno riempiti con le tue carte. In basso vedi quante risposte servono e a che turno siamo." },
    { title: "Le tue carte", target: ".rail", ok: "Avanti",
      text: "Queste sono le tue carte bianche: scorri di lato per vederle tutte. In alto a sinistra di ognuna c'è la categoria (Soggetto, Luogo, Azione…)." },
    { title: "Cambia mano", target: ".reshuffle", ok: "Avanti",
      text: "Se le carte non ti convincono, questo tondo le scarta tutte e ne pesca di nuove. Il numerino dice quanti cambi ti restano (∞ se si può a ogni turno); quando diventa grigio non si può più." },
    { title: "Scegli una carta", target: ".rail", pass: true, hint: "Tocca una carta bianca",
      text: "Tocca una carta: finisce nello spazio della frase. Se la carta nera chiede più risposte, scegline altre.",
      until: () => !!document.querySelector(".cc-v") },
    { title: "Conferma", target: ".combo-ctrl", pass: true, hint: "Tocca la V per confermare",
      text: "Con la V confermi la risposta, con la X cambi idea. Dopo la V non si torna indietro.",
      until: () => !!game && game.submissions.has("h0") },
    { title: "Tocca agli altri", target: ".stage", pass: true, hint: "Un attimo…",
      text: "I bot rispondono e poi il Re, che è un bot, legge le combinazioni: nessuno sa chi ha giocato cosa. Aspetta qualche secondo.",
      until: () => !!game && game.phase === "roundEnd" },
    { title: "Il punto", target: ".board", ok: "Avanti",
      text: "Il Re ha scelto: chi ha giocato la combinazione vincente prende un punto, e la carta vola sul suo volto. Poi parte un nuovo turno e il Re passa al giocatore dopo." },
    { title: "Il turno dopo", target: ".board", pass: true, hint: "Un attimo…",
      text: "Stavolta il Re sei tu! Aspetta che i bot rispondano, poi tocca a te scegliere.",
      until: () => tutorialHumanRe() },
    { title: "Leggi le combinazioni", target: ".judge-nav", pass: true, hint: "Tocca «Successiva», poi «Vedi tutte»",
      text: "Sfoglia le risposte una alla volta con «Successiva»: non sai chi le ha giocate. All'ultima premi «Vedi tutte».",
      until: () => judgeMode === "compare" },
    { title: "Scegli la migliore", target: ".combo-row", pass: true, hint: "Tocca la combinazione e poi la V",
      text: "Tocca la combinazione che ti fa ridere di più, poi conferma con la V: chi l'ha giocata prende il punto.",
      until: () => !!game && game.phase === "roundEnd" },
    { title: "Come si esce", target: ".action-list .danger", pass: true, hint: "Tocca «Esci dalla partita»",
      text: "In qualsiasi momento premi Indietro (o scorri dal bordo sinistro verso destra): compare «Partita in corso», con le impostazioni e l'uscita. Provaci: tocca «Esci dalla partita».",
      enter: () => setTimeout(() => { if (inGame() && !openSheets().length) openGameMenu(); }, 500),
      tick: () => { if (inGame() && !openSheets().length && !document.querySelector(".sheet-bg")) openGameMenu(); },
      until: () => !inGame() },
    { title: "Tutto qui!", ok: "Fine",
      text: "Ora sai giocare. Per rivedere questo giro: Impostazioni → Avvia tutorial. Buon divertimento!" },
  ];
}

// ------------------------------------------------------------------ avvio e fine

function startTutorial() {
  if (tut) return;
  if (online) { toast("Esci prima dalla stanza online.", "warn"); return; }
  if (inGame()) { toast("Esci prima dalla partita.", "warn"); return; }
  for (const s of openSheets()) closeSheet(s);
  if (homeTab !== "home") { homeTab = "home"; setup(); }
  const steps = tutorialSteps();
  tut = { i: -1, steps, ui: tutorialUi(), timer: setInterval(tutorialTick, 140), scrolled: -1, lostSince: 0 };
  tutorialGo(0);
}

/** @param {"done"|"skipped"} how */
function tutorialEnd(how) {
  const t = tut;
  if (!t) return;
  clearInterval(t.timer);
  t.ui.root.remove();
  tut = null;
  tutorialMark(how);
  for (const s of openSheets()) closeSheet(s);
  if (inGame()) { homeTab = "home"; exitGame(); }          // saltato in mezzo alla partita di prova: si torna alla home
  else if (homeTab !== "home") { homeTab = "home"; setup(); }   // saltato mentre si guardava la schermata Locale
}

// All'avvio dell'app (una volta sola): se non l'hai mai visto, parte dopo l'apertura del logo.
function maybeAutoTutorial() {
  if (tut || tutorialSeen() || online || inGame() || homeTab !== "home") return;
  if (document.querySelector(".intro")) { setTimeout(maybeAutoTutorial, 400); return; }
  startTutorial();
}

// ------------------------------------------------------------------ interfaccia

function tutorialUi() {
  const root = el("div", { class: "tut" });
  const blocks = [0, 1, 2, 3, 4].map(() => el("div", { class: "tut-block" }));   // quattro attorno al riflettore, uno sopra (passi senza "fai tu")
  const hole = el("div", { class: "tut-hole" });
  const count = el("span", { class: "tut-count" });
  const bar = el("i");
  const title = el("h3", { class: "tut-title display" });
  const text = el("p", { class: "tut-text" });
  const hint = el("p", { class: "tut-hint" });
  const skip = el("button", { type: "button", class: "ghost tut-skip", onclick: () => tutorialEnd("skipped") }, "Salta");
  const next = el("button", { type: "button", class: "primary tut-next", onclick: () => tutorialNext() }, "Avanti");
  const card = el("div", { class: "tut-card", role: "dialog", "aria-label": "Tutorial" },
    count, el("span", { class: "tut-bar", "aria-hidden": "true" }, bar), title, text, hint, el("div", { class: "tut-actions" }, skip, next));
  root.append(...blocks, hole, card);
  document.body.append(root);
  return { root, blocks, hole, card, count, bar, title, text, hint, skip, next };
}

function tutorialNext() {
  const t = tut;
  if (!t) return;
  const st = t.steps[t.i];
  if (st.done && st.done() === false) { tutorialEnd("skipped"); return; }   // la partita di prova non è partita (mazzi senza carte): meglio chiudere che restare appesi
  tutorialGo(t.i + 1);
}

/** @param {number} i */
function tutorialGo(i) {
  const t = tut;
  if (!t) return;
  if (i >= t.steps.length) { tutorialEnd("done"); return; }
  t.i = i;
  t.scrolled = -1;
  t.lostSince = 0;
  const st = t.steps[i], ui = t.ui;
  ui.count.textContent = `${i + 1} di ${t.steps.length}`;
  ui.bar.style.width = `${Math.round(((i + 1) / t.steps.length) * 100)}%`;
  ui.title.textContent = st.title;
  ui.text.textContent = st.text;
  ui.hint.textContent = st.hint ?? "";
  ui.hint.hidden = !st.hint;
  ui.next.hidden = !st.ok;
  ui.next.textContent = st.ok ?? "Avanti";
  ui.skip.hidden = i === t.steps.length - 1;   // all'ultimo passo c'è solo "Fine"
  ui.hole.classList.toggle("pulse", !!st.pass);
  if (st.enter) st.enter();
  tutorialLayout();
  if (st.ok) ui.next.focus({ preventScroll: true });
}

function tutorialTick() {
  const t = tut;
  if (!t) return;
  const st = t.steps[t.i];
  if (st.tick) st.tick();
  if (st.until && st.until()) { tutorialGo(t.i + 1); return; }
  tutorialLayout();
}

// Riflettore, quattro blocchi (che fermano i tocchi fuori dal riflettore) e posizione della scheda: sopra o sotto, dove c'è più posto.
function tutorialLayout() {
  const t = tut;
  if (!t) return;
  const st = t.steps[t.i], ui = t.ui;
  const vw = window.innerWidth, vh = window.innerHeight;
  const node = st.target ? document.querySelector(st.target) : null;
  let box = node ? node.getBoundingClientRect() : null;
  if (box && (box.width < 2 || box.height < 2)) box = null;
  if (st.target && !box) { if (!t.lostSince) t.lostSince = Date.now(); } else t.lostSince = 0;
  // Un bersaglio che non c'è più (si è ridisegnato, lo schermo è cambiato) non lascia la schermata scura e bloccata: dopo un attimo resta la sola scheda.
  const lost = !!st.target && !box && Date.now() - t.lostSince > 1200;
  if (node && box && t.scrolled !== t.i) {
    t.scrolled = t.i;
    const out = box.top < 70 || box.bottom > vh - 20;
    if (out && node.scrollIntoView) node.scrollIntoView({ block: "center", behavior: motionOn() ? "smooth" : "auto" });
  }
  const pad = st.pad ?? 8;
  /** @type {{x:number,y:number,w:number,h:number}|null} */
  let r = null;
  if (box) {
    const x = Math.max(4, box.left - pad), y = Math.max(4, box.top - pad);
    r = { x, y, w: Math.min(vw - 4, box.right + pad) - x, h: Math.min(vh - 4, box.bottom + pad) - y };
  }
  const setBlock = (b, x, y, w, h) => { b.style.cssText = `left:${x}px;top:${y}px;width:${Math.max(0, w)}px;height:${Math.max(0, h)}px`; };
  const hasHole = !!r;
  ui.root.classList.toggle("dim", !hasHole && !(st.pass && lost));
  ui.hole.style.display = hasHole ? "block" : "none";
  if (r) {
    const rad = node ? parseFloat(getComputedStyle(node).borderTopLeftRadius) || 0 : 0;
    ui.hole.style.cssText = `display:block;left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px;border-radius:${Math.min(28, rad + pad)}px`;
    setBlock(ui.blocks[0], 0, 0, vw, r.y);
    setBlock(ui.blocks[1], 0, r.y + r.h, vw, vh - r.y - r.h);
    setBlock(ui.blocks[2], 0, r.y, r.x, r.h);
    setBlock(ui.blocks[3], r.x + r.w, r.y, vw - r.x - r.w, r.h);
    if (st.pass) setBlock(ui.blocks[4], 0, 0, 0, 0); else setBlock(ui.blocks[4], r.x, r.y, r.w, r.h);
  } else {
    // Passo "fai tu" il cui bersaglio è sparito: non si blocca nulla, altrimenti non si potrebbe fare il gesto.
    for (const b of ui.blocks) setBlock(b, 0, 0, 0, 0);
    if (!(st.pass && lost)) setBlock(ui.blocks[0], 0, 0, vw, vh);
  }
  // La scheda: larghezza fissa, al centro; in verticale sopra o sotto il riflettore (dove c'è più spazio), al centro se non c'è riflettore.
  const w = Math.min(380, vw - 24);
  ui.card.style.width = `${w}px`;
  ui.card.style.left = `${Math.round((vw - w) / 2)}px`;
  const h = ui.card.offsetHeight;
  let top;
  if (!r) top = Math.round((vh - h) / 2);
  else {
    const below = vh - (r.y + r.h), above = r.y;
    if (below >= h + 16) top = r.y + r.h + 12;
    else if (above >= h + 16) top = r.y - h - 12;
    else top = below >= above ? vh - h - 12 : 12;   // il bersaglio è grande: la scheda sta sopra il bordo più libero
  }
  ui.card.style.top = `${Math.max(8, Math.min(vh - h - 8, Math.round(top)))}px`;
}

window.addEventListener("resize", () => tutorialLayout());
