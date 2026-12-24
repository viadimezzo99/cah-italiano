// Casi particolari della composizione delle frasi, trovati provando carte vere: il genere scritto sulla carta che il motore cambiava,
// i nomi propri che prendevano l'articolo o perdevano la maiuscola, e il controllore automatico (src/check.js) che li cerca da solo.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import "../tools/load_lexicon.mjs";
import { sentencePlain, isBareName, isProperName, blankAccepts, familyOf } from "../src/agreement.js";
import { checkSentence, lintText, sweepBlack, CHECK_RULES, CHECK_LEVELS } from "../src/check.js";

const cards = JSON.parse(readFileSync(new URL("../data/cards.json", import.meta.url), "utf8"));
const fill = (black, ...whites) => sentencePlain(black, whites);

// ---- il genere scritto sulla carta -----------------------------------------------------------------------------------------------------
test("«La supplente precaria» resta femminile: il lessico conosce «supplente» solo al maschile, ma la carta ha il suo articolo", () => {
  assert.equal(fill("Nel finale della serie: ____ e ____ compaiono insieme.", "La supplente precaria.", "Una Fiesta Ferrero schiacciata."),
    "Nel finale della serie: la supplente precaria e una Fiesta Ferrero schiacciata compaiono insieme.");
  assert.equal(fill("Ho parlato con ____.", "La supplente precaria."), "Ho parlato con la supplente precaria.");
  assert.equal(fill("Il mio segreto è ____.", "Un supplente precario."), "Il mio segreto è un supplente precario.");
  // Il plurale segue la frase, il genere resta quello della carta.
  assert.equal(fill("Non sopporto ____.", "Le supplenti precarie."), "Non sopporto le supplenti precarie.");
});

test("«Un concorrente…» dopo una preposizione resta com'è: il genere e l'articolo della carta non cambiano («a un», «a una»)", () => {
  assert.equal(fill("Penso a ____.", "Un concorrente del Grande Fratello che bestemmia in diretta."), "Penso a un concorrente del Grande Fratello che bestemmia in diretta.");
  assert.equal(fill("Penso a ____.", "Un francese arrabbiato per il caro vita."), "Penso a un francese arrabbiato per il caro vita.");
  assert.equal(fill("La colpa è di ____.", "Un concorrente fuori sede."), "La colpa è di un concorrente fuori sede.");
  assert.equal(fill("Penso a ____.", "Una concorrente fuori sede."), "Penso a una concorrente fuori sede.");
  // «uno che…» non è un nome: la preposizione resta semplice.
  assert.equal(fill("Penso a ____.", "Uno che va a protestare in piazza."), "Penso a uno che va a protestare in piazza.");
  // Nelle insegne («Da ____») la forma unita resta, e il genere è quello della carta.
  assert.equal(fill("Ristorante: «Da ____».", "Un concorrente fuori sede."), "Ristorante: «Dal concorrente fuori sede».");
  assert.equal(fill("Ristorante: «Da ____».", "Una concorrente fuori sede."), "Ristorante: «Dalla concorrente fuori sede».");
});

// ---- nomi di persona ------------------------------------------------------------------------------------------------------------------
const NAMES = ["Barbara Palombelli", "Barbara D'Urso", "Eros Ramazzotti", "Cristiano Ronaldo", "Marco Pantani", "Massimo Boldi", "Lino Banfi", "Romano Prodi",
  "Franco Battiato", "Han Solo", "Mister Bean", "Mastro Ciliegia", "Sfera Ebbasta", "Leonardo da Vinci", "Maria De Filippi", "Di Maio", "De Niro", "Del Piero",
  "Al Bano", "Al Pacino", "Babbo Natale", "Papa Francesco", "Chiara Ferragni", "Sarah Palin", "Natalie Portman", "Rosy Bindi", "Chiara Appendino"];
const FRAMES = ["Ho parlato con ____.", "Ieri ____ ha vinto.", "Il mio idolo è ____.", "Mi sono innamorato di ____.", "Ho scritto a ____.", "Tutti parlano di ____."];

test("una persona scritta con le maiuscole non prende articolo e tiene il suo nome com'è, in ogni tipo di frase", () => {
  for (const name of NAMES) {
    for (const frame of FRAMES) {
      const out = fill(frame, name + ".");
      assert.ok(out.includes(name), `«${name}» in «${frame}» → «${out}»`);
      const [pre] = frame.split("____");
      const before = out.slice(0, out.indexOf(name));
      assert.ok(!/\b(il|lo|la|l'|i|gli|le|un|uno|una|un'|del|della|dello|al|alla|allo|dal|dalla|nel|nella)\s*$/i.test(before) || pre === "" , `articolo prima di «${name}»: «${out}»`);
    }
  }
});

test("nomi di battesimo che il lessico conosce come parole comuni («barbara», «romano», «marco») non diventano nomi comuni", () => {
  assert.equal(fill("Ho parlato con ____.", "Barbara Palombelli che a Forum giudica la tua cronologia di Pornhub."), "Ho parlato con Barbara Palombelli che a Forum giudica la tua cronologia di Pornhub.");
  assert.equal(fill("Ieri ____ ha vinto.", "Romano Prodi."), "Ieri Romano Prodi ha vinto.");
  assert.equal(fill("Ho scritto a ____.", "Al Bano."), "Ho scritto ad Al Bano.");
  assert.equal(fill("Ho parlato con ____.", "Di Maio."), "Ho parlato con Di Maio.");
  assert.ok(isBareName("Eros Ramazzotti") && isBareName("Marco Pantani") && isBareName("Babbo Natale"));
  assert.ok(!isBareName("Molle Slinky attorcigliate"), "un nome comune seguito da un marchio non è una persona");
  assert.ok(!isBareName("Scuole Superiori"));
});

test("il genere di una persona lo dice il nome: il participio e il verbo concordano", () => {
  assert.equal(fill("Vietata ____.", "Chiara Ferragni."), "Vietata Chiara Ferragni.");
  assert.equal(fill("____ è sconsigliato.", "Kim Jong-il."), "Kim Jong-il è sconsigliato.");
});

test("titoli di parentela e professioni restano minuscoli, il nome dopo il titolo resta com'è", () => {
  assert.equal(fill("Ho parlato con ____.", "Zia Franca."), "Ho parlato con zia Franca.");
  assert.equal(fill("Ho parlato con ____.", "Dottor House."), "Ho parlato con dottor House.");
  assert.equal(fill("Ho parlato con ____.", "Professor Verdi."), "Ho parlato con professor Verdi.");
});

// ---- nomi propri a più parole e marchi ------------------------------------------------------------------------------------------------
test("nomi propri che vogliono l'articolo lo prendono e tengono le maiuscole", () => {
  assert.equal(fill("Ho parlato con ____.", "Stati Uniti."), "Ho parlato con gli Stati Uniti.");
  assert.equal(fill("Ho parlato con ____.", "Regno Unito."), "Ho parlato con il Regno Unito.");
  assert.equal(fill("Penso a ____.", "Paesi Bassi."), "Penso ai Paesi Bassi.");
  assert.equal(fill("Ho parlato con ____.", "Partito Democratico."), "Ho parlato con il Partito Democratico.");
  assert.equal(fill("Ho parlato con ____.", "Mulino Bianco."), "Ho parlato con il Mulino Bianco.");
  assert.equal(fill("Ho parlato con ____.", "Vaticano."), "Ho parlato con il Vaticano.");
  assert.equal(fill("Ho parlato con ____.", "Agenzia delle Entrate."), "Ho parlato con l'Agenzia delle Entrate.");
  // Se la carta ha già l'articolo non se ne aggiunge un altro.
  assert.equal(fill("Ho parlato con ____.", "Gli Stati Uniti."), "Ho parlato con gli Stati Uniti.");
});

test("un'istituzione scritta con le maiuscole prende il determinativo, non l'indeterminativo", () => {
  assert.equal(fill("Ho parlato con ____.", "Guardia di Finanza."), "Ho parlato con la Guardia di Finanza.");
  assert.equal(fill("Ho parlato con ____.", "Camera dei Deputati."), "Ho parlato con la Camera dei Deputati.");
  assert.equal(fill("Ho parlato con ____.", "Popolo delle Libertà."), "Ho parlato con il Popolo delle Libertà.");
});

test("nomi senza articolo che il lessico non riconosce: programmi, partiti, marchi con la maiuscola interna", () => {
  assert.equal(fill("Ho parlato con ____.", "Forza Italia."), "Ho parlato con Forza Italia.");
  assert.equal(fill("Ho parlato con ____.", "Game of Thrones."), "Ho parlato con Game of Thrones.");
  assert.equal(fill("Ho parlato con ____.", "Striscia la Notizia."), "Ho parlato con Striscia la Notizia.");
  assert.equal(fill("Ho parlato con ____.", "WhatsApp."), "Ho parlato con WhatsApp.");
  assert.equal(fill("Ho parlato con ____.", "SpongeBob."), "Ho parlato con SpongeBob.");
  assert.equal(fill("Ho parlato con ____.", "Dante."), "Ho parlato con Dante.");
  assert.ok(isProperName("WhatsApp"));
});

// ---- il controllore ---------------------------------------------------------------------------------------------------------------------
test("ogni regola del controllore si accende su una frase sbagliata costruita apposta", () => {
  const rules = (t, inputs = "") => lintText(t, inputs).map((f) => f.rule);
  assert.ok(rules("Ho parlato di il gatto.").includes("preposizione-separata"));
  assert.ok(rules("Ho visto il studente.").includes("articolo-forma"));
  assert.ok(rules("Ho visto lo gatto.").includes("articolo-forma"));
  assert.ok(rules("Ho visto un studente.").includes("articolo-forma"));
  assert.ok(rules("Ho visto i amici.").includes("articolo-forma"));
  assert.ok(rules("Ho visto la amica.").includes("elisione"));
  assert.ok(rules("Ho visto un amica.").includes("elisione"));
  assert.ok(rules("Ho visto un'amico.").includes("elisione"));
  assert.ok(rules("Ho visto il il gatto.").includes("articolo-doppio"));
  assert.ok(rules("Ho parlato con con lei.").includes("parola-ripetuta"));
  assert.ok(rules("Ho parlato con gatto.").includes("con-senza-articolo"));
  assert.ok(rules("Ciao ,mondo.").includes("punteggiatura"));
  assert.ok(rules("Finito. poi è tornato.").includes("maiuscola-dopo-punto"));
  // Frasi giuste: nessun allarme.
  for (const ok of ["Ho visto lo studente.", "Ho visto l'amica.", "Ho visto un'amica.", "Ho visto gli amici.", "Ho visto la iena.", "Ho parlato con la nonna.", "Ho parlato con affetto.",
    "Prof. mi dispiace, non ho finito.", "Indizio numero uno: il gatto. Indizio numero due: la lepre.", "La Serie A le ha vietate."]) {
    assert.deepEqual(rules(ok), [], ok);
  }
  // Quello che era già nei testi di partenza lo ha scritto chi ha fatto la carta: non si segnala.
  assert.deepEqual(rules("Ho visto il studente.", "il studente"), []);
});

test("il controllore ritrova da solo i difetti di prima, e tace sulle frasi giuste", () => {
  const has = (f, rule) => f.some((x) => x.rule === rule);
  // Una frase giusta: nessuna segnalazione.
  assert.deepEqual(checkSentence("Nel finale della serie: ____ e ____ compaiono insieme.", ["La supplente precaria", "Una Fiesta Ferrero schiacciata"]), []);
  assert.deepEqual(checkSentence("Ho parlato con ____.", ["Barbara Palombelli che a Forum giudica la tua cronologia di Pornhub"]).filter((f) => f.level === "errore"), []);
  // Una carta che non entrerebbe nello spazio: solo una nota.
  const longText = "Barbara Palombelli che a Forum giudica la tua cronologia di Pornhub";
  const note = checkSentence("Ieri ____ ha vinto.", [longText], [familyOf(longText)]);
  assert.ok(has(note, "famiglia-non-prevista"));
  // Le regole hanno un grado e un nome.
  for (const [rule, r] of Object.entries(CHECK_RULES)) assert.ok(CHECK_LEVELS.includes(r.level) && r.title.length > 5, rule);
});

test("sweepBlack passa in rassegna una nera con tutte le bianche compatibili", () => {
  const black = "Ho parlato con ____.";
  const r = sweepBlack(black, cards.white, { onlyCompatible: true });
  const acc = blankAccepts(black)[0];
  assert.equal(r.checked, cards.white.filter((w) => acc.includes(w.family ?? familyOf(w.text))).length);
  assert.equal(r.hits.filter((h) => h.findings.some((f) => f.level === "errore")).length, 0);
});

test("tutto il mazzo ufficiale: nessuna combinazione ha un errore per il controllore (una bianca ogni tre, tutte le nere)", () => {
  let checked = 0;
  /** @type {string[]} */
  const bad = [];
  for (const b of cards.black) {
    const k = b.text.split("____").length - 1;
    const acc = blankAccepts(b.text);
    const pool = cards.white.filter((_, i) => i % 3 === 0);
    for (let i = 0; i < pool.length; i += 1) {
      const ws = k === 1 ? [pool[i]] : Array.from({ length: k }, (_, j) => pool[(i * 7 + j * 13) % pool.length]);
      if (ws.some((w, j) => acc[j] && !acc[j].includes(w.family))) continue;
      checked++;
      for (const f of checkSentence(b.text, ws.map((w) => w.text), ws.map((w) => w.family))) {
        if (f.level === "errore") bad.push(`${b.id}+${ws.map((w) => w.id)}: ${f.rule} ${f.msg}`);
      }
    }
  }
  assert.ok(checked > 20000, `frasi controllate: ${checked}`);
  assert.deepEqual(bad.slice(0, 10), []);
});

test("la pagina finale include il controllore e la schermata «Prova frasi», e l'entrata è nei Mazzi", () => {
  const build = readFileSync(new URL("../tools/build_web.py", import.meta.url), "utf8");
  assert.ok(build.includes('read("src/check.js")') && build.includes('read("tools/tester.js")'));
  const app = readFileSync(new URL("../tools/app.js", import.meta.url), "utf8");
  assert.ok(app.includes('"Prova frasi"') && app.includes("frasiScreen"));
  const web = readFileSync(new URL("../web/index.html", import.meta.url), "utf8");
  assert.ok(web.includes("function frasiScreen") && web.includes("export function checkSentence"), "la pagina compilata è aggiornata: rilancia python3 tools/build_web.py");
});

// ---- articoli e verbi: il determinativo dopo «gestire», il soggetto dopo «arriva», «un» dopo la preposizione, i parenti ---------------------
test("«saper gestire ____»: i nomi di malattie e vizi vogliono il determinativo, non il partitivo", () => {
  const b = "Il concorso per diventare bidello chiede di saper gestire ____.";
  assert.equal(fill(b, "Tetano."), "Il concorso per diventare bidello chiede di saper gestire il tetano.");
  assert.equal(fill(b, "Alcolismo."), "Il concorso per diventare bidello chiede di saper gestire l'alcolismo.");
  assert.equal(fill(b, "Iniezioni ormonali."), "Il concorso per diventare bidello chiede di saper gestire le iniezioni ormonali.");
  assert.equal(fill("Affronto ____ ogni giorno.", "Pigrizia."), "Affronto la pigrizia ogni giorno.");
  assert.equal(fill("Il medico sa curare ____.", "Alcolismo."), "Il medico sa curare l'alcolismo.");
  // Con i verbi che indicano consumare, avere, dare resta il partitivo.
  assert.equal(fill("Ho bevuto ____.", "Tetano."), "Ho bevuto del tetano.");
});

test("«Quando arriva ____»: lo spazio è il soggetto, senza «a» e col verbo al numero della risposta", () => {
  const b = "Quando arriva ____, in ufficio scatta il silenzio.";
  assert.equal(fill(b, "Una password dimenticata."), "Quando arriva una password dimenticata, in ufficio scatta il silenzio.");
  assert.equal(fill(b, "Iniezioni ormonali."), "Quando arrivano le iniezioni ormonali, in ufficio scatta il silenzio.");
  assert.equal(fill(b, "I Batteri Mangia-Carne."), "Quando arrivano i Batteri Mangia-Carne, in ufficio scatta il silenzio.");
  assert.equal(fill(b, "Tetano."), "Quando arriva il tetano, in ufficio scatta il silenzio.");
  assert.equal(fill(b, "Barbara Palombelli."), "Quando arriva Barbara Palombelli, in ufficio scatta il silenzio.");
  assert.equal(fill("Ecco che parte ____!", "Le caccole."), "Ecco che partono le caccole!");
  assert.equal(fill("Se non arriva ____, chiamo.", "Una password dimenticata."), "Se non arriva una password dimenticata, chiamo.");
  // Con un altro soggetto davanti al verbo («Mio fratello arriva ____») lo spazio non è il soggetto: la preposizione del verbo resta.
  assert.equal(fill("Mio fratello arriva ____.", "Una password."), "Mio fratello arriva a una password.");
});

test("il soggetto dopo il verbo vale per ogni verbo simile e per i tempi composti, non solo per «arriva»", () => {
  assert.equal(fill("Quando esce ____, tutti applaudono.", "Iniezioni ormonali."), "Quando escono le iniezioni ormonali, tutti applaudono.");
  assert.equal(fill("Appena entra ____, il bar si svuota.", "Un cugino ubriaco."), "Appena entra un cugino ubriaco, il bar si svuota.");
  assert.equal(fill("Se scoppia ____, scappo.", "Una guerra."), "Se scoppia una guerra, scappo.");
  assert.equal(fill("Quando appare ____, scappo.", "Iniezioni ormonali."), "Quando appaiono le iniezioni ormonali, scappo.");
  assert.equal(fill("Quando esplode ____, scappo.", "Le caccole."), "Quando esplodono le caccole, scappo.");
  // Essere + participio: ausiliare e participio prendono numero e genere della risposta.
  assert.equal(fill("Quando è arrivato ____, ho chiamato.", "Iniezioni ormonali."), "Quando sono arrivate le iniezioni ormonali, ho chiamato.");
  assert.equal(fill("Quando sono arrivate ____, ho chiamato.", "Il tetano."), "Quando è arrivato il tetano, ho chiamato.");
  assert.equal(fill("Quando è arrivata ____, ho chiamato.", "Un cane."), "Quando è arrivato un cane, ho chiamato.");
  assert.equal(fill("Quando è finalmente arrivato ____, ho chiamato.", "Una password dimenticata."), "Quando è finalmente arrivata una password dimenticata, ho chiamato.");
  assert.equal(fill("Quando è nato ____, ero in ospedale.", "Una bambina."), "Quando è nata una bambina, ero in ospedale.");
});

test("preposizione richiesta dal verbo + nome nudo: niente «alle delle» («Penso ____» → «penso alle caccole»)", () => {
  assert.equal(fill("Penso ____.", "Caccole."), "Penso alle caccole.");
  assert.equal(fill("Penso ____.", "Tetano."), "Penso al tetano.");
  assert.equal(fill("Rinuncio ____.", "Iniezioni ormonali."), "Rinuncio alle iniezioni ormonali.");
  assert.equal(fill("Penso ____.", "I fantasmi."), "Penso ai fantasmi.");
  assert.equal(fill("Penso ____.", "Un cane."), "Penso a un cane.");
});

test("parenti e titoli: «un cugino ubriaco» ha il suo articolo, «nonna Pina» no", () => {
  assert.equal(fill("Penso a ____.", "Un cugino imprenditore digitale."), "Penso a un cugino imprenditore digitale.");
  assert.equal(fill("Parlo di ____.", "Un nonno ubriaco."), "Parlo di un nonno ubriaco.");
  assert.equal(fill("Penso a ____.", "Una suocera invadente."), "Penso a una suocera invadente.");
  assert.equal(fill("Penso a ____.", "Nonna Pina."), "Penso a nonna Pina.");
  assert.equal(fill("Penso a ____.", "Mia nonna."), "Penso a mia nonna.");
  assert.equal(fill("Penso a ____.", "Zio Mario."), "Penso a zio Mario.");
});

test("controllo: «alle delle», «al del» (preposizione articolata e poi un altro articolo) è un errore", () => {
  for (const frase of ["Quando arriva alle delle iniezioni ormonali, in ufficio scatta il silenzio.", "Penso al del tetano.", "Vado nel il bar."]) {
    assert.ok(lintText(frase).some((f) => f.rule === "preposizione-articolo-doppio"), frase);
  }
  assert.equal(lintText("Quando arrivano le iniezioni ormonali, in ufficio scatta il silenzio.").length, 0);
  assert.equal(lintText("Penso alle caccole e a un cane.").length, 0);
  // Quello che c'è già nei testi di partenza non si segnala.
  assert.equal(lintText("Dice che al del tetano non crede.", "Dice che al del tetano non crede.").some((f) => f.rule === "preposizione-articolo-doppio"), false);
});
