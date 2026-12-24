// Ruoli degli spazi (src/ruoli.js): che cosa chiede ogni «____» di una carta nera. I casi sono di due tipi: carte del mazzo, e carte che il mazzo non ha
// (il motore guarda le parole attorno allo spazio, non l'elenco delle carte), più un controllo contro le etichette fatte a mano (`fit`).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import "../tools/load_lexicon.mjs";
import { blackRoles, slotRoles, roleFits, RUOLI } from "../src/ruoli.js";

const cards = JSON.parse(readFileSync(new URL("../data/cards.json", import.meta.url), "utf8"));
const first = (text, i = 0) => blackRoles(text).slots[i];

test("tra virgolette lo spazio chiede una frase (e un'azione), qualunque sia la carta", () => {
  assert.equal(first("Il mio motto di vita: «____»").roles, "FA");
  assert.equal(first("Il cartello del bar dice: «____»").primary, "F");
  assert.equal(first("«____» disse il medico. «____» rispose il paziente.").primary, "F");
  assert.equal(blackRoles("«____» disse il medico. «____» rispose il paziente.").slots[1].primary, "F");
});

test("la domanda dice che cosa vuole: Chi → persona, Cosa → oggetto, Come → azione, Dove → luogo, Perché → situazione", () => {
  assert.equal(first("Chi ha rubato il mio panino? ____").primary, "P");
  assert.equal(first("Cosa ho portato dal Messico? ____").primary, "O");
  assert.equal(first("Cos'è questo suono? ____").primary, "O");
  assert.equal(first("Come faccio a mantenere la mia attuale relazione? ____").primary, "A");
  assert.equal(first("Dove andremo in vacanza quest'estate? ____").primary, "L");
  assert.equal(first("Perché non riesco a dormire? ____").primary, "S");
  assert.equal(first("Cosa faccio stasera? ____").primary, "A", "«Cosa faccio…?» chiede un'azione");
  assert.ok(first("Chi è il più emo? ____").sure);
});

test("«Quale… [nome]?» guarda il nome: persona, luogo, azione, oggetto", () => {
  assert.equal(first("Quale sarà la prossima coppia di supereroi? ____").primary, "P");
  assert.equal(first("Quale sarà il prossimo giocattolo dell'Happy Meal? ____").primary, "O");
  assert.equal(first("Qual è il mio hobby segreto? ____").primary, "A");
  assert.equal(first("Qual è il posto più brutto del mondo? ____").primary, "L");
});

test("il nome-guida dopo «è» o i due punti: hobby → azione, nome → oggetto, motivo → situazione, protagonista → persona", () => {
  assert.equal(first("Il mio hobby preferito è ____.").primary, "A");
  assert.equal(first("Il nome della mia band: ____.").primary, "O");
  assert.equal(first("Nel mio prossimo film il protagonista è ____.").primary, "P");
  assert.equal(first("Il vero motivo per cui ho smesso di seguirti: ____.").primary, "S");
  assert.equal(first("Il vincitore morale di Sanremo è ____.").primary, "P");
  // il nome dentro un complemento non conta: «di mia zia», «per il mio capo» non fanno dello spazio una persona
  assert.notEqual(first("Il sogno proibito di mia zia è ____.").primary, "P");
  assert.notEqual(first("Il regalo perfetto per il mio capo è ____.").primary, "P");
});

test("dopo un verbo che vuole l'infinito, lo spazio è un'azione; dopo un verbo di moto, un luogo; dopo «ho bevuto», un oggetto", () => {
  assert.equal(first("Ho tanta voglia di ____.").primary, "A");
  assert.equal(first("Ho smesso di ____.").primary, "A");
  assert.equal(first("Gennaio è durato così tanto che ho fatto in tempo a ____.").primary, "A");
  assert.equal(first("Domani vado a ____.").primary, "L");
  assert.equal(first("Da piccolo vivevo in ____.").primary, "L");
  assert.equal(first("Ho bevuto ____ fino all'ultima goccia.").primary, "O");
  assert.equal(first("Gli italiani all'estero non sopportano ____.").primary, "O");
  assert.equal(first("Ho comprato ____ al mercato.").primary, "O");
});

test("«per colpa di», «pensare a», «parla di»: motivo, ciò a cui si pensa, argomento", () => {
  assert.equal(first("Non ho dormito per colpa di ____.").primary, "S");
  assert.equal(first("Hai mai pensato a ____?").primary, "S");
  assert.equal(first("Il nuovo film parla di ____.").primary, "S");
  assert.ok(first("Il nuovo film parla di ____.").roles.includes("P"), "l'argomento può essere anche una persona");
  assert.equal(first("Ho paura di ____.").roles.includes("O"), true);
});

test("il soggetto della frase: se segue il verbo è chi o che cosa fa; per i divieti è un'azione", () => {
  assert.equal(first("Da oggi, sugli aerei, ____ è vietato.").primary, "A");
  assert.equal(first("____ è il modo in cui voglio morire!").primary, "A");
  assert.match(first("Quando sarò milionario, ____ verrà scolpito in una statua.").roles, /^P/);
  assert.match(first("Nel finale della serie: ____ e ____ compaiono insieme.").roles, /^P/);
});

test("negli elenchi gli spazi seguenti riprendono il ruolo del primo; dopo «con» no (compagnia o strumento)", () => {
  const b = blackRoles("Il maestro di kung fu ha tre armi segrete: ____, ____ e ____.");
  assert.equal(b.slots.length, 3);
  assert.equal(b.slots[1].roles, b.slots[0].roles);
  assert.equal(b.slots[2].roles, b.slots[0].roles);
  assert.equal(b.slots[1].cue, "elenco");
  const c = blackRoles("Domani vado a ____ con ____.");
  assert.equal(c.slots[0].primary, "L");
  assert.notEqual(c.slots[1].primary, "L", "«con» introduce un compagno o uno strumento, non un altro luogo");
  assert.equal(blackRoles("Il nuovo reality show: ____ contro ____, e vince chi resiste.").slots[1].cue, "elenco");
});

test("senza un indizio il motore accetta quasi tutto e lo dice (sure = false)", () => {
  const s = first("Il mio nuovo coinquilino è ____.");
  assert.equal(s.sure, false);
  assert.ok(s.roles.length >= 3);
  assert.equal(first("Mi sono perso tra ____.").sure, false);
});

test("roleFits: la categoria di una carta bianca sta in uno spazio se è tra i suoi ruoli", () => {
  const s = first("Domani vado a ____.");
  assert.equal(roleFits(s, "Luoghi"), true);
  assert.equal(roleFits(s, "Frasi"), false);
  const q = first("Il mio motto di vita: «____»");
  assert.equal(roleFits(q, "Frasi"), true);
  assert.equal(roleFits(q, "Oggetti"), false);
  assert.equal(roleFits(q, "Qualcosa di strano"), true, "categoria sconosciuta: non si esclude");
});

test("ogni carta del mazzo ha, per ogni spazio, ruoli noti e un primo ruolo; le carte senza spazio non hanno spazi", () => {
  for (const b of cards.black) {
    const r = blackRoles(b.text);
    assert.equal(r.slots.length, b.text.split("____").length - 1, b.id);
    for (const s of r.slots) {
      assert.ok(s.roles.length >= 1 && [...s.roles].every((c) => c in RUOLI), `${b.id}: ${s.roles}`);
      assert.equal(s.primary, s.roles[0]);
      assert.ok(s.why.length > 5);
    }
  }
  assert.deepEqual(blackRoles("Una carta senza spazi.").slots, []);
  assert.equal(slotRoles("Cosa? ____", 0).primary, "O");
});

test("il motore concorda con le etichette fatte a mano (fit): controllo contro le regressioni, non una verità", () => {
  const hand = cards.black.filter((b) => b.fit);
  let engineInHand = 0, handInEngine = 0;
  for (const b of hand) {
    const r = blackRoles(b.text);
    if (b.fit.includes(r.primary)) engineInHand++;
    if (r.all.includes(b.fit[0])) handInEngine++;
  }
  assert.ok(engineInHand / hand.length >= 0.85, `il primo ruolo del motore è tra quelli a mano solo per ${engineInHand} su ${hand.length}`);
  assert.ok(handInEngine / hand.length >= 0.95, `il primo ruolo a mano è tra quelli del motore solo per ${handInEngine} su ${hand.length}`);
});

test("il censimento torna: ogni carta è contata una volta sola per il suo primo ruolo", () => {
  const byFirst = {};
  for (const b of cards.black) { const p = blackRoles(b.text).primary; byFirst[p] = (byFirst[p] || 0) + 1; }
  assert.equal(Object.values(byFirst).reduce((a, n) => a + n, 0), cards.black.length);
  assert.ok(byFirst.F >= 20, "le carte con la citazione sono tutte «Frasi»");
  assert.ok(byFirst.O > byFirst.P && byFirst.O > byFirst.A, "gli oggetti sono il ruolo più richiesto");
});

test("la pagina li include: src/ruoli.js è nel file unico e la Prova frasi lo usa", () => {
  const build = readFileSync(new URL("../tools/build_web.py", import.meta.url), "utf8");
  assert.ok(build.includes('read("src/ruoli.js")'));
  const tester = readFileSync(new URL("../tools/tester.js", import.meta.url), "utf8");
  assert.ok(tester.includes("blackRoles(") && tester.includes("roleFits("));
});
