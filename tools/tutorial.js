// Tutorial guidato: un giro dell'app e una partita di prova, fatti sulla schermata vera (non su un video).
// Un riflettore scurisce tutto tranne ciò di cui si parla e una scheda lo spiega. Alcuni passi vanno avanti con "Avanti"; altri aspettano
// che sia tu a fare il gesto (toccare Locale, scegliere una carta, confermare...) e lasciano passare i tocchi dentro il riflettore.
// Dopo la partita di prova il giro continua con le altre schermate, una per una: le carte (mazzi, filtro, opzioni), Online, il profilo (nome, ID, scheda,
// personalizzazione, obiettivi, amici) e le impostazioni.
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

// I fogli (profilo, amici, obiettivi, impostazioni...): si riconoscono dal titolo. `tutSheet` dà il foglio aperto con quel titolo, `tutDismiss` lo chiude
// come farebbe chi lo usa (con il suo pulsante principale, se c'è, così la schermata sotto si aggiorna: «Torna al profilo» riapre il profilo).
const tutSheet = (/** @type {string} */ title) => /** @type {HTMLElement|null} */ ([...document.querySelectorAll(".sheet-bg:not([data-closing]) .sheet")]
  .find((x) => x.getAttribute("aria-label") === title || x.querySelector(":scope > .label")?.textContent === title) ?? null);
const tutIn = (/** @type {string} */ title, /** @type {string} */ sel) => () => tutSheet(title)?.querySelector(sel) ?? null;
function tutDismiss(/** @type {string} */ title) {
  const sh = tutSheet(title);
  const btn = /** @type {HTMLElement|null} */ (sh?.querySelector(".actions .primary") ?? null);
  if (btn) btn.click();
  else { const bg = sh?.closest(".sheet-bg"); if (bg) closeSheet(bg); }
}

// I passi. title/text: la scheda. target: ciò che resta illuminato (selettore CSS); senza target la scheda sta al centro.
// ok: etichetta del pulsante (senza ok il passo aspetta until). pass: i tocchi nel riflettore arrivano all'app (il passo è "fai tu").
// done: eseguito premendo il pulsante (false = non avanzare). enter/tick: si eseguono all'ingresso e a ogni controllo.
function tutorialSteps() {
  return [
    { title: "Benvenuto!", ok: "Iniziamo",
      text: "Ti faccio fare un giro dell'app, una partita di prova e poi tutte le schermate, una alla volta: le carte, l'online, il profilo, le impostazioni. Ci vogliono pochi minuti. Puoi saltare quando vuoi e rifarlo da Impostazioni." },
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
    { title: "Round speciali", target: () => document.querySelectorAll(".panel .seg")[2] ?? null, ok: "Avanti",
      text: "Ogni tanto un turno cambia regola: punto doppio, vince la peggiore, ruba punto o carta al buio. Qui scegli quanto spesso (Mai, Ogni tanto, Spesso) e, se li accendi, quali. Un'icona sopra la mano avvisa tutti e, toccandola, si legge la regola." },
    { title: "Si parte!", target: ".panel > button.primary", ok: "Avanti",
      text: "Per la prova ho preparato io una partita facile: tu e due bot, si vince a 3 punti. Premi «Avanti» e comincia.",
      done: () => tutorialStartGame() },
    { title: "I giocatori", target: ".board", ok: "Avanti",
      text: "La tua scheda è arancione. Il martelletto nel tondo dei punti indica il Re di questo turno: lui non risponde e, mentre giudica, non fa punti. Un cerchio verde attorno al volto vuol dire che ha già risposto. Toccando un volto vedi la scheda: per un bot, chi è e che umorismo ha." },
    { title: "La carta nera", target: ".black-wrap", ok: "Avanti",
      text: "Gli spazi vuoti vanno riempiti con le tue carte. In basso vedi quante risposte servono e a che turno siamo." },
    { title: "Le tue carte", target: ".rail", ok: "Avanti",
      text: "Queste sono le tue carte bianche: scorri di lato per vederle tutte. In alto a sinistra di ognuna c'è la categoria (Soggetto, Luogo, Azione…). Tenendone una premuta la leggi ingrandita." },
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
    ...tutorialRest(),
    { title: "Tutto qui!", ok: "Fine",
      text: "Ora conosci tutto: la partita, le carte, l'online, il profilo con amici e obiettivi, le impostazioni. A fine partita puoi anche condividere la combinazione vincente come immagine. Per rivedere questo giro: Impostazioni → Avvia tutorial. Buon divertimento!" },
  ];
}

// Dopo la partita: il resto dell'app, una schermata alla volta. I passi «Tocca…» aspettano il gesto; negli altri «Avanti» chiude da solo il foglio aperto
// (così non resta niente in giro) o riporta alla home.
function tutorialRest() {
  const goHome = () => { cardsView.deck = null; homeTab = "home"; setup(); };
  const profile = "Il tuo profilo";
  return [
    { title: "Ora il resto dell'app", ok: "Andiamo",
      text: "Sai giocare. Adesso ti mostro tutto il resto, una schermata alla volta: le carte, l'online, il profilo con amici e obiettivi, le impostazioni. Dove c'è scritto «Tocca…» tocchi tu; altrimenti basta «Avanti». Puoi fermarti quando vuoi con «Salta»." },

    // ---- Le carte
    { title: "Le carte", target: ".hcard.hc-accent", pass: true, hint: "Tocca «Le carte»",
      text: "Cominciamo dai mazzi: tocca «Le carte».",
      enter: () => { cardsView.deck = null; },
      until: () => !!document.querySelector(".cards-screen .dpk-grid") },
    { title: "I mazzi", target: ".dpk-wrap.base", ok: "Avanti",
      text: "Ogni tessera è un mazzo, con quante carte bianche e nere ha. «Base» è quello ufficiale. La spunta in alto a destra decide se il mazzo entra nelle partite: spenta, le sue carte non escono." },
    { title: "Nuovo mazzo e Ricevi mazzo", target: () => [...document.querySelectorAll(".dpk-grid .dpk-wrap")].slice(-2), ok: "Avanti",
      text: "«Nuovo mazzo» ne crea uno tuo, da riempire con le tue carte. «Ricevi mazzo» ne importa uno che un amico ti ha passato con un codice di 6 caratteri." },
    { title: "Apri un mazzo", target: ".dpk-wrap.base .dpk", pass: true, hint: "Tocca il mazzo «Base»",
      text: "Vediamo cosa c'è dentro: tocca il mazzo «Base».",
      until: () => !!document.querySelector(".deck-shell") },
    { title: "Bianche e nere", target: [".deck-body .tabs", ".deck-body .chips"], ok: "Avanti",
      text: "Le carte bianche sono le risposte; le nere le domande, con gli spazi da riempire. Sotto ci sono le categorie: toccane una per vedere solo quelle." },
    { title: "Cerca e filtra", target: ".searchrow", ok: "Avanti",
      text: "Cerchi una carta scrivendo una parola. Il pulsante a destra apre il filtro: per ogni categoria e per ogni tipo di umorismo dice quante carte ci sono, così vedi subito se il mazzo è equilibrato." },
    { title: "Le carte del mazzo", target: ".deck-body .pcard", ok: "Avanti",
      text: "Tocca una carta per leggerla e modificarla: testo, categoria e umorismo. Tienila premuta per eliminarla (una carta ufficiale si nasconde, e la ripristini dalle Opzioni)." },
    { title: "Aggiungi una carta", target: ".fab", ok: "Avanti",
      text: "Il + in basso a destra aggiunge una carta. Scegli se è bianca o nera, la categoria e che umorismo ha: i bot giocano più volentieri le carte del loro tipo. Nelle nere ogni ____ è uno spazio da riempire." },
    { title: "Opzioni del mazzo", target: '[aria-label="Opzioni del mazzo"]', ok: "Avanti",
      text: "Qui rinomini o elimini un mazzo tuo e trovi «Condividi o importa»: crei un codice di 6 caratteri (vale 14 giorni) per passare il mazzo a un altro telefono, oppure copi e incolli le carte come testo, una per riga." },
    { title: "Tornare indietro", target: ".topbar .ghost", ok: "Avanti",
      text: "Per tornare indietro si usa «← Mazzi» in alto a sinistra e poi «← Home» (o Indietro del telefono). Ti riporto io alla home.",
      done: () => { goHome(); } },

    // ---- Online
    { title: "Online", target: ".hcard.hc-white", pass: true, hint: "Tocca «Online»",
      text: "Ora la parte online: tocca «Online».",
      until: () => homeTab === "online" && !!document.querySelector(".subscreen .panel") },
    { title: "Crea una stanza", target: ".panel .vis-box", ok: "Avanti",
      text: "Pubblica: la vedono tutti. Privata: serve la password che scegli tu. Poi «Crea una stanza» ti dà un codice di 4 lettere da dire agli altri." },
    { title: "Stanze degli altri", target: () => [...document.querySelectorAll(".panel > button")].find((b) => /^Stanze pubbliche/.test(b.textContent ?? "")) ?? null, ok: "Avanti",
      text: "L'elenco delle stanze aperte: quelle private hanno il lucchetto e chiedono la password. Quando la partita è già iniziata non si può più entrare." },
    { title: "Con un codice", target: () => [...document.querySelectorAll(".panel .nrow")].pop() ?? null, ok: "Avanti",
      text: "Se un amico ti ha dato il codice della sua stanza, scrivilo qui e premi «Entra»." },
    { title: "Amici", target: ".panel .friends-btn", ok: "Avanti",
      text: "Gli amici si aggiungono con il loro ID di 6 caratteri: li vedi in linea e puoi invitarli nella tua stanza. Lo guardiamo meglio nel profilo." },
    { title: "La sala d'attesa", ok: "Avanti",
      text: "Dentro la stanza (fino a 10 giocatori) chi l'ha creata è l'ospite e decide le regole: punti per vincere, cambia mano, round speciali, modalità Lampo (chi risponde per primo e vince fa 2 punti), tempo per rispondere e mazzi da usare, che può anche condividere con gli altri. Aggiunge bot ed espelle chi disturba. Online c'è anche il jolly: mentre aspetta, il Re gioca al Memory e, se lo finisce prima degli altri, vince una carta in cui scrive quello che vuole.",
      done: () => { goHome(); } },

    // ---- Il profilo
    { title: "Il tuo profilo", target: ".hcard.hc-stats", pass: true, hint: "Tocca la tua scheda",
      text: "Ora il profilo: tocca la tua scheda.",
      until: () => !!tutSheet(profile) },
    { title: "Il tuo nome", target: tutIn(profile, "input"), ok: "Avanti",
      text: "Il nome (al massimo 12 caratteri) lo scegli una volta sola e vale in locale e online. Lo cambi qui." },
    { title: "Il tuo ID", target: tutIn(profile, ".uid-box"), ok: "Avanti",
      text: "È il tuo ID di 6 caratteri: con questo gli amici ti trovano. «Copia» lo copia, «Condividi» lo manda con le app del telefono. Resta sempre lo stesso su questo telefono." },
    { title: "La tua scheda", target: tutIn(profile, ".me-box"), ok: "Avanti",
      text: "È la scheda che vedono gli altri: personaggio, nome, titolo e i tuoi numeri (partite, vittorie, round, Memory). Contano le partite locali e online giocate su questo telefono." },
    { title: "Cambia personaggio", target: tutIn(profile, ".me-btns .ghost:first-child"), ok: "Avanti",
      text: "Scegli il tuo personaggio: è il volto della tua scheda. Sono gli stessi che trovi come bot, ognuno con il suo nome e il suo tipo di umorismo." },
    { title: "Personalizza la scheda", target: tutIn(profile, ".me-btns .ghost:last-child"), pass: true, hint: "Tocca «Personalizza la scheda»",
      text: "Qui cambi l'aspetto della scheda: tocca «Personalizza la scheda».",
      until: () => !!tutSheet("Personalizza la scheda") },
    { title: "Sfondo, cornice e titolo", target: [".look-pre", ".look-groups"].map((q) => tutIn("Personalizza la scheda", q)), ok: "Avanti",
      text: "In alto l'anteprima; sotto scegli sfondo, cornice e titolo. Ci sono solo i premi che hai già sbloccato: gli altri si sbloccano con gli obiettivi.",
      done: () => { tutDismiss("Personalizza la scheda"); } },
    { title: "Obiettivi", target: tutIn(profile, ".goals-btn"), pass: true, hint: "Tocca «Obiettivi»",
      text: "Gli obiettivi: tocca la riga.",
      until: () => !!tutSheet("Obiettivi") },
    { title: "Gli obiettivi", target: tutIn("Obiettivi", ".goals-sum"), ok: "Avanti",
      text: `Sono ${GOALS.length} e contano anche le partite già giocate. Ogni obiettivo sbloccato regala un premio solo estetico per la tua scheda: un titolo, una cornice o uno sfondo.` },
    { title: "Si possono rifare", target: tutIn("Obiettivi", ".goal.again"), ok: "Avanti",
      text: "Quasi tutti si possono rifare: ogni volta il numero accanto (×2, ×3…) sale, ma il premio si prende solo la prima volta. L'ultimo, «Hai finito il gioco», si sblocca completando almeno una volta tutti gli altri.",
      done: () => { tutDismiss("Obiettivi"); } },
    { title: "Amici", target: tutIn(profile, ".friends-btn"), pass: true, hint: "Tocca «Amici»",
      text: "Ultima cosa del profilo: tocca «Amici».",
      until: () => !!tutSheet("Amici") },
    { title: "Aggiungi un amico", target: tutIn("Amici", ".fr-search"), ok: "Avanti",
      text: "Scrivi l'ID di un amico (6 caratteri) e premi «Cerca»: se lo trovi, mandi la richiesta; quando la accetta siete amici." },
    { title: "La lista degli amici", target: tutIn("Amici", ".fr-list"), ok: "Avanti",
      text: "Qui compaiono le richieste che ricevi (accetta o rifiuta), quelle che hai mandato e i tuoi amici, con il pallino verde se sono in linea. Toccandone uno vedi la sua scheda; dalla sala d'attesa di una stanza puoi invitarlo. Richieste e inviti arrivano solo quando l'altro ha l'app aperta.",
      done: () => { tutDismiss("Amici"); } },

    // ---- Impostazioni
    { title: "Impostazioni", target: ".home-settings", pass: true, hint: "Tocca l'ingranaggio",
      text: "Per finire le impostazioni: tocca l'ingranaggio in alto.",
      until: () => !!tutSheet("Impostazioni") },
    { title: "Tema, font e dimensioni", target: () => [...(tutSheet("Impostazioni")?.querySelectorAll(".group") ?? [])].slice(1, 4), ok: "Avanti",
      text: "Tema chiaro, scuro o quello del telefono; il font delle carte; la grandezza delle carte." },
    { title: "Audio", target: () => [...(tutSheet("Impostazioni")?.querySelectorAll(".group") ?? [])][4] ?? null, ok: "Avanti",
      text: "Musica di sottofondo (con il volume e «Prossimo brano»), effetti sonori, suoni dei tocchi e vibrazione: ognuno si accende e si spegne da solo." },
    { title: "Animazioni e aggiornamenti", target: () => [...(tutSheet("Impostazioni")?.querySelectorAll(".group") ?? [])].slice(5, 7), ok: "Avanti",
      text: "Le animazioni si possono spegnere. Più sotto vedi la versione dell'app e controlli se ce n'è una nuova." },
    { title: "Il tutorial", target: () => [...(tutSheet("Impostazioni")?.querySelectorAll(".group") ?? [])][0] ?? null, ok: "Avanti",
      text: "Per rivedere questo giro basta «Avvia tutorial», da qui, fuori da una partita o da una stanza.",
      done: () => { tutDismiss("Impostazioni"); } },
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

/**
 * Gli elementi di un bersaglio: un selettore CSS, una funzione che li trova al momento (per i fogli, che si aprono dopo), un elemento, o una lista di queste cose.
 * @param {any} target @returns {Element[]}
 */
function tutorialNodes(target) {
  const raw = typeof target === "function" ? target() : target;
  const list = Array.isArray(raw) ? raw : [raw];
  /** @type {Element[]} */
  const out = [];
  for (const x of list) {
    const n = typeof x === "string" ? document.querySelector(x) : typeof x === "function" ? x() : x;
    if (n instanceof Element) out.push(n);
  }
  return out;
}

// Riflettore, quattro blocchi (che fermano i tocchi fuori dal riflettore) e posizione della scheda: sopra o sotto, dove c'è più posto.
function tutorialLayout() {
  const t = tut;
  if (!t) return;
  const st = t.steps[t.i], ui = t.ui;
  const vw = window.innerWidth, vh = window.innerHeight;
  const nodes = tutorialNodes(st.target);
  const node = nodes[0] ?? null;
  // Più elementi: il riflettore è il rettangolo che li contiene tutti.
  /** @type {{left: number, top: number, right: number, bottom: number}|null} */
  let box = null;
  for (const n of nodes) {
    const r = n.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;
    box = box ? { left: Math.min(box.left, r.left), top: Math.min(box.top, r.top), right: Math.max(box.right, r.right), bottom: Math.max(box.bottom, r.bottom) }
      : { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
  }
  if (st.target && !box) { if (!t.lostSince) t.lostSince = Date.now(); } else t.lostSince = 0;
  // Un bersaglio che non c'è più (si è ridisegnato, lo schermo è cambiato) non lascia la schermata scura e bloccata: dopo un attimo resta la sola scheda.
  const lost = !!st.target && !box && Date.now() - t.lostSince > 1200;
  if (node && box && t.scrolled !== t.i) {
    t.scrolled = t.i;
    // Dentro un foglio i pulsanti fissi in basso («Chiudi», «Fatto») coprono il fondo: il bersaglio deve restare sopra.
    const sheet = node.closest(".sheet");
    const act = /** @type {HTMLElement|null|undefined} */ (sheet?.querySelector(":scope > .actions:last-child"));   // la barra fissa in fondo (non altre file di pulsanti dentro il foglio)
    const floor = Math.min(vh - 20, sheet && act && getComputedStyle(act).position === "sticky" ? Math.min(vh, sheet.getBoundingClientRect().bottom) - act.offsetHeight - 8 : vh);
    const out = box.top < 70 || box.bottom > floor;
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
