// Umorismo dei bot: le carte hanno un'etichetta, i bot pescano, giocano e premiano secondo il loro tipo di umorismo.
import "../tools/load_lexicon.mjs";   // il lessico serve per la famiglia delle carte personali
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Game, seededRng, mergeCustom, sanitizeCustom } from "../src/game.js";
import { HUMOR_CODES, HUMORS, PERSONAS, affinity, cardHumor, cleanHum, guessHumor, personaFor, uniqueName } from "../src/humor.js";

const cards = JSON.parse(readFileSync(new URL("../data/cards.json", import.meta.url), "utf8"));
const TYPES = Object.keys(HUMOR_CODES);
const likedBy = (humor, hum) => affinity(humor, hum) > 0;

test("le carte del mazzo base hanno un'etichetta valida e ogni tipo ha abbastanza carte", () => {
  const withHum = cards.white.filter((c) => c.hum);
  assert.ok(withHum.length > 400, `carte etichettate: ${withHum.length}`);
  for (const c of withHum) assert.match(c.hum, /^[ifscaxtn]{1,4}$/, `${c.id}: ${c.hum}`);
  for (const t of TYPES) {
    const n = cards.white.filter((c) => c.hum?.[0] === HUMOR_CODES[t]).length;
    assert.ok(n >= 15, `${t}: ${n} carte principali`);
    assert.ok(cards.white.filter((c) => c.hum?.includes(HUMOR_CODES[t])).length >= 25, `${t}: carte in tutto`);
  }
  assert.ok(cards.white.every((c) => typeof c.hum === "string"), "ogni carta del mazzo base ha una scelta esplicita (anche vuota)");
});

test("i personaggi: uno per avatar, ogni tipo di umorismo ne ha uno, tutto descritto", () => {
  assert.equal(PERSONAS.length, 8);
  assert.equal(TYPES.length, 8, "otto tipi di umorismo");
  for (const p of PERSONAS) { assert.ok(HUMORS[p.humor], p.nome); assert.ok(p.nome && p.testo.length > 40); }
  for (const t of TYPES) { assert.equal(PERSONAS.filter((p) => p.humor === t).length, 1, `${t}: un personaggio`); assert.ok(HUMORS[t].gusti && HUMORS[t].storce && HUMORS[t].nome); }
  assert.equal(personaFor(8).nome, PERSONAS[0].nome, "l'indice fuori elenco si riporta dentro");
  assert.equal(personaFor(-1).nome, PERSONAS[7].nome);
});

test("affinità: principale 1, secondario più basso, antipatia negativa, altro 0", () => {
  assert.equal(affinity("sessuale", "s"), 1);
  assert.equal(affinity("sessuale", "is"), 0.55);
  assert.equal(affinity("sessuale", "i"), 0);
  assert.ok(affinity("forbito", "i") < 0 && affinity("ignorante", "f") < 0);
  assert.equal(affinity("cupo", "s"), 0);
  assert.equal(affinity("cupo", ""), 0);
  assert.equal(affinity(null, "c"), 0);
});

test("carte senza etichetta (scritte a mano): si indovina dalle parole", () => {
  assert.equal(guessHumor("Una serata di sesso sfrenato.")[0], "s");
  assert.equal(guessHumor("Il cancro e la morte.")[0], "c");
  assert.equal(guessHumor("Una cacca gigante.")[0], "i");
  assert.equal(guessHumor("La filosofia di Nietzsche.")[0], "f");
  assert.equal(guessHumor("Una scoreggia nel silenzio.")[0], "i");
  assert.equal(guessHumor("Un cappello."), "");
  assert.equal(cardHumor({ text: "Il sesso.", hum: "f" }), "f", "l'etichetta del mazzo vince sull'indovinare");
});

// Un bot per ogni tipo di umorismo (l'id è il tipo) e una persona.
const mkPlayers = () => [...TYPES.map((t) => ({ id: t, name: t, isBot: true, humor: t })), { id: "h", name: "Umano" }];
const BIG = new Set(["ignorante", "forbito", "sessuale", "cupo"]);   // i tipi con molte carte nel mazzo base
const humOf = (game, id) => game.humById.get(id) ?? "";

test("un umorismo per volta: un giocatore umano non ne ha, e un umorismo strano non conta", () => {
  const g = new Game([{ id: "a", name: "A", humor: "cupo" }, { id: "b", name: "B", isBot: true, humor: "boh" }, { id: "c", name: "C", isBot: true }], cards, { rng: seededRng(1) });
  assert.deepEqual(g.players.map((p) => p.humor), [null, null, null], "solo i bot validi hanno un umorismo");
  assert.deepEqual(g.publicState("a").players.map((p) => p.humor), [null, null, null]);
});

test("la mano dei bot è piena delle carte del loro umorismo, più di quella degli altri", () => {
  const share = Object.fromEntries(TYPES.map((t) => [t, []]));
  const human = [];
  for (let seed = 1; seed <= 40; seed++) {
    const game = new Game(mkPlayers(), cards, { rng: seededRng(seed), winScore: 99 });
    game.start();
    for (const p of game.players) {
      const hands = p.hand.map((id) => humOf(game, id));
      if (p.isBot) share[p.humor].push(hands.filter((h) => likedBy(p.humor, h)).length / hands.length);
      else human.push(...TYPES.map((t) => hands.filter((h) => likedBy(t, h)).length / hands.length));
    }
  }
  const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  for (const t of TYPES) {
    assert.ok(avg(share[t]) >= (BIG.has(t) ? 0.55 : 0.3), `${t}: ${avg(share[t]).toFixed(2)} delle carte in mano sono del suo tipo`);
    assert.ok(avg(share[t]) > avg(human) + 0.1, `${t} (${avg(share[t]).toFixed(2)}) contro una mano a caso (${avg(human).toFixed(2)})`);
  }
});

test("i bot giocano le carte del loro umorismo, e il Re bot premia le risposte che gli somigliano", () => {
  const played = Object.fromEntries(TYPES.map((t) => [t, { liked: 0, all: 0 }]));
  const judge = { good: 0, total: 0 };
  // 150 partite (circa 500 giudizi confrontabili): con poche decine di partite la quota oscilla di qualche punto a ogni carta aggiunta al mazzo,
  // anche se il Re bot non cambia (misurata su 370 partite: 0,72 col mazzo di prima, 0,72 con quello di ora).
  for (let seed = 1; seed <= 150; seed++) {
    const game = new Game(mkPlayers(), cards, { rng: seededRng(100 + seed), winScore: 99 });
    game.start();
    for (let round = 0; round < 12; round++) {
      // L'umano gioca a caso; i bot secondo il loro gusto.
      const re = game.judge;
      if (re.id !== "h") game.autoPlay("h");
      game.playBots();
      for (const p of game.players) {
        if (!p.isBot || p.id === re.id) continue;
        for (const id of game.submissions.get(p.id)) {
          played[p.humor].all++;
          if (likedBy(p.humor, humOf(game, id))) played[p.humor].liked++;
        }
      }
      assert.equal(game.phase, "judging");
      if (re.isBot) {
        // Le risposte in gara: se ce n'è almeno una che gli piace e almeno una che non gli piace, deve scegliere una che gli piace.
        const taste = game.revealOrder.map((pid) => game.submissions.get(pid).reduce((s, id) => s + affinity(re.humor, humOf(game, id)), 0));
        const best = Math.max(...taste);
        const idx = game.botChoice();
        if (best >= 1 && Math.min(...taste) < best) { judge.total++; if (taste[idx] >= 1) judge.good++; }
        game.pick(re.id, idx);
      } else {
        game.pick(re.id, 0);
      }
      if (game.phase === "over") break;
      game.nextRound();
    }
  }
  for (const t of TYPES) assert.ok(played[t].liked / played[t].all >= (BIG.has(t) ? 0.6 : 0.4), `${t}: gioca carte del suo tipo ${played[t].liked}/${played[t].all}`);
  assert.ok(judge.total >= 100, `giudizi confrontabili: ${judge.total}`);
  assert.ok(judge.good / judge.total >= 0.65, `il Re bot premia ciò che gli piace: ${judge.good}/${judge.total}`);
});

test("le giocate dei bot restano valide: il numero di carte e la grammatica (famiglie) non cambiano", () => {
  const game = new Game(mkPlayers(), cards, { rng: seededRng(7), winScore: 99 });
  game.start();
  for (let round = 0; round < 15; round++) {
    const re = game.judge;
    if (re.id !== "h") game.autoPlay("h");
    game.playBots();
    for (const p of game.players) {
      if (p.id === re.id) continue;
      assert.equal(game.submissions.get(p.id).length, game.currentBlack.blanks);
    }
    game.pick(re.id, re.isBot ? game.botChoice() : 0);
    if (game.phase === "over") break;
    game.nextRound();
    for (const p of game.players) assert.equal(p.hand.length, 10, "la mano torna a 10 carte");
  }
});

test("etichette scelte dai giocatori: pulite, fino a quattro, la prima conta di più", () => {
  assert.equal(cleanHum("Si"), "si");
  assert.equal(cleanHum("ffxsc"), "fxsc");
  assert.equal(cleanHum("ifscaxtn"), "ifsc", "al massimo quattro: contano i primi");
  assert.equal(cleanHum("zzq"), "");
  assert.equal(cleanHum("ifsc!"), "ifsc");
  assert.equal(cleanHum("nxta"), "nxta", "i nuovi tipi: nerd, scorretto, satirico, assurdo");
  assert.equal(cleanHum(null), "");
  assert.equal(affinity("cupo", "fsc"), 0.55, "un tipo tra gli altri vale meno del principale");
  assert.equal(affinity("forbito", "fsc"), 1);
  const c = sanitizeCustom({ white: [{ text: "Una serata", cat: "Situazioni", hum: "Sc" }, { text: "Un'altra", cat: "Situazioni", hum: 5 }, { text: "Nessuna", cat: "Situazioni", hum: "" }], black: [] });
  assert.deepEqual(c.white.map((w) => w.hum), ["sc", undefined, ""], "stringa pulita, valore strano ignorato (si indovina), vuoto = nessuno");
  assert.equal(cardHumor(c.white[2]), "", "una carta senza umorismo scelto di proposito non si indovina");
  assert.ok(c.white.every((w) => w.family), "le carte personali hanno la famiglia dalla forma del testo");
});

test("le carte tue con un umorismo vanno ai bot di quel tipo, e le giocano", () => {
  const mine = { white: [
    ...Array.from({ length: 40 }, (_, i) => ({ text: `Una cosa maliziosa numero ${i}.`, cat: "Situazioni", hum: "s" })),
    ...Array.from({ length: 40 }, (_, i) => ({ text: `Una tragedia numero ${i}.`, cat: "Situazioni", hum: "c" })),
  ], black: [] };
  const deck = mergeCustom({ white: cards.white, black: cards.black }, mine);
  let sexyInSexy = 0, sexyInDark = 0, playedBySexy = 0, playedByDark = 0;
  const isMine = (id, humor) => id.startsWith("u") && deck.white.find((c) => c.id === id).hum === HUMOR_CODES[humor];
  for (let seed = 1; seed <= 40; seed++) {
    const game = new Game(mkPlayers(), deck, { rng: seededRng(300 + seed), winScore: 99 });
    game.start();
    for (const p of game.players) {
      if (p.id === "sessuale") sexyInSexy += p.hand.filter((id) => isMine(id, "sessuale")).length;
      if (p.id === "cupo") sexyInDark += p.hand.filter((id) => isMine(id, "sessuale")).length;
    }
    for (let round = 0; round < 6; round++) {
      const re = game.judge;
      if (re.id !== "h") game.autoPlay("h");
      game.playBots();
      for (const id of game.submissions.get("sessuale") ?? []) if (isMine(id, "sessuale")) playedBySexy++;
      for (const id of game.submissions.get("cupo") ?? []) if (isMine(id, "cupo")) playedByDark++;
      game.pick(re.id, re.isBot ? game.botChoice() : 0);
      if (game.phase === "over") break;
      game.nextRound();
    }
  }
  assert.ok(sexyInSexy > sexyInDark * 2, `le carte tue "sessuali" vanno al bot sessuale (${sexyInSexy}) più che a quello nero (${sexyInDark})`);
  assert.ok(playedBySexy >= 20 && playedByDark >= 20, `i bot le giocano: sessuale ${playedBySexy}, nero ${playedByDark}`);
});

test("ogni mano è diversa: nessuna carta in due mani, né tra mani, mazzo, giocate e scarti", () => {
  const mine = { white: Array.from({ length: 60 }, (_, i) => ({ text: `Una cosa ${i}.`, cat: "Situazioni", hum: ["i", "f", "s", "c", "if", ""][i % 6] })), black: [] };
  const deck = mergeCustom({ white: cards.white, black: cards.black }, mine);
  for (let seed = 1; seed <= 25; seed++) {
    const game = new Game(mkPlayers(), deck, { rng: seededRng(500 + seed), winScore: 99 });
    game.start();
    for (let round = 0; round < 8; round++) {
      const re = game.judge;
      if (re.id !== "h") game.autoPlay("h");
      game.playBots();
      const seen = new Map();
      const see = (id, where) => { if (id === "JOLLY") return; assert.ok(!seen.has(id), `seme ${seed} turno ${round}: ${id} è sia in ${seen.get(id)} sia in ${where}`); seen.set(id, where); };
      for (const p of game.players) for (const id of p.hand) see(id, `mano di ${p.name}`);
      for (const id of game.deck) see(id, "mazzo");
      // Le carte giocate stanno già tra gli scarti (escono dalla mano appena giocate): scarti e giocate sono lo stesso gruppo.
      const out = new Set(game.discard);
      for (const [pid, ids] of game.submissions) for (const id of ids) assert.ok(out.has(id), `${id} giocata da ${game.player(pid).name} è tra gli scarti`);
      for (const id of out) see(id, "scarti");
      game.pick(re.id, re.isBot ? game.botChoice() : 0);
      if (game.phase === "over") break;
      game.nextRound();
    }
  }
});

test("si dà prima alle persone, poi ai bot: la mano di una persona non è svuotata dai bot", () => {
  const game = new Game([{ id: "b1", name: "B1", isBot: true, humor: "nerd" }, { id: "h1", name: "H1" }, { id: "b2", name: "B2", isBot: true, humor: "forbito" }, { id: "h2", name: "H2" }], cards, { rng: seededRng(3) });
  assert.deepEqual(game.dealOrder().map((p) => p.id), ["h1", "h2", "b1", "b2"]);
  // Una persona riceve una mano di tipi vari, vicina a quella di un mazzo senza bot (qui: almeno 4 tipi diversi sulle 10 carte).
  let varied = 0;
  for (let seed = 1; seed <= 30; seed++) {
    const g = new Game(mkPlayers(), cards, { rng: seededRng(900 + seed), winScore: 99 });
    g.start();
    const kinds = new Set(g.player("h").hand.map((id) => (g.humById.get(id) ?? "")[0] ?? "-"));
    if (kinds.size >= 4) varied++;
  }
  assert.ok(varied >= 24, `mani varie per la persona: ${varied}/30`);
});

test("nomi unici anche a 16 lettere: il numero non fa mai ripetere il nome (niente giri infiniti)", () => {
  const long = "A".repeat(16);
  assert.equal(uniqueName("Micio", new Set()), "Micio");
  assert.equal(uniqueName("Micio", new Set(["Micio"])), "Micio 2");
  assert.equal(uniqueName("Micio", new Set(["Micio", "Micio 2"])), "Micio 3");
  const taken = new Set([long]);
  const n2 = uniqueName(long, taken);
  assert.ok(!taken.has(n2) && n2.length <= 16 && n2.endsWith(" 2"), n2);
  taken.add(n2);
  const n3 = uniqueName(long, taken);
  assert.ok(!taken.has(n3) && n3.length <= 16 && n3.endsWith(" 3"), n3);
});
