import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Game, seededRng, segments, TWISTS, normalizeTwistKinds, FAST_BONUS } from "../src/game.js";
const TWISTS_FOR_TEST = TWISTS;

const cards = JSON.parse(readFileSync(new URL("../data/cards.json", import.meta.url), "utf8"));

function newGame(n = 4, opts = {}) {
  const players = Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `G${i}`, isBot: false }));
  return new Game(players, { white: cards.white, black: cards.black }, { rng: seededRng(42), ...opts });
}

test("servono almeno 3 giocatori", () => {
  assert.throws(() => newGame(2), /almeno 3/);
});

test("start: ogni giocatore ha 10 carte e un Re viene scelto", () => {
  const g = newGame(4);
  g.start();
  for (const p of g.players) assert.equal(p.hand.length, 10);
  assert.ok(g.judge);
  assert.equal(g.phase, "playing");
  assert.equal(g.round, 1);
});

test("nessuna carta duplicata tra mani e mazzi", () => {
  const g = newGame(5);
  g.start();
  const all = [...g.players.flatMap((p) => p.hand), ...g.deck, ...g.discard];
  assert.equal(new Set(all).size, all.length);
  assert.equal(all.length, cards.white.length);
});

test("il Re non può giocare carte bianche", () => {
  const g = newGame(4);
  g.start();
  assert.throws(() => g.play(g.judge.id, [g.judge.hand[0]]), /Re delle Carte/);
});

test("il numero di carte deve corrispondere agli spazi della nera", () => {
  const g = newGame(4);
  g.start();
  const p = g.players.find((x) => x.id !== g.judge.id);
  const n = g.currentBlack.blanks;
  assert.throws(() => g.play(p.id, p.hand.slice(0, n + 1)), /Servono/);
});

test("non si può giocare due volte nello stesso round", () => {
  const g = newGame(4);
  g.start();
  const p = g.players.find((x) => x.id !== g.judge.id);
  g.play(p.id, p.hand.slice(0, g.currentBlack.blanks));
  assert.throws(() => g.play(p.id, p.hand.slice(0, g.currentBlack.blanks)), /Hai già giocato/);
});

test("le carte giocate escono dalla mano e la fase passa a judging", () => {
  const g = newGame(4);
  g.start();
  const others = g.players.filter((x) => x.id !== g.judge.id);
  for (const p of others) {
    const before = p.hand.length;
    g.play(p.id, p.hand.slice(0, g.currentBlack.blanks));
    assert.equal(p.hand.length, before - g.currentBlack.blanks);
  }
  assert.equal(g.phase, "judging");
  assert.equal(g.reveal().length, others.length);
});

test("le risposte rivelate non espongono chi le ha giocate", () => {
  const g = newGame(4);
  g.start();
  for (const p of g.players.filter((x) => x.id !== g.judge.id)) g.play(p.id, p.hand.slice(0, g.currentBlack.blanks));
  const reveal = g.reveal();
  for (const r of reveal) assert.equal("playerId" in r, false);
});

test("il giudice sceglie: il vincitore prende un punto e il Re ruota", () => {
  const g = newGame(4);
  g.start();
  const firstJudge = g.judge.id;
  for (const p of g.players.filter((x) => x.id !== g.judge.id)) g.play(p.id, p.hand.slice(0, g.currentBlack.blanks));
  const winnerId = g.revealOrder[0];
  g.pick(firstJudge, 0);
  assert.equal(g.player(winnerId).score, 1);
  assert.equal(g.phase, "roundEnd");
  g.nextRound();
  assert.notEqual(g.judge.id, firstJudge);
  assert.equal(g.round, 2);
});

test("solo il Re può scegliere", () => {
  const g = newGame(4);
  g.start();
  for (const p of g.players.filter((x) => x.id !== g.judge.id)) g.play(p.id, p.hand.slice(0, g.currentBlack.blanks));
  const notJudge = g.players.find((x) => x.id !== g.judge.id);
  assert.throws(() => g.pick(notJudge.id, 0), /Solo il Re/);
});

test("dopo ogni round tutti tornano a 10 carte", () => {
  const g = newGame(4);
  g.start();
  for (let round = 0; round < 5; round++) {
    const others = g.players.filter((x) => x.id !== g.judge.id);
    for (const p of others) {
      const k = g.currentBlack.blanks;
      g.play(p.id, p.hand.slice(0, k));
    }
    g.pick(g.judge.id, 0);
    g.nextRound();
    for (const p of g.players) assert.equal(p.hand.length, 10);
  }
});

test("carte a due spazi: l'ordine giocato è quello conservato", () => {
  const g = newGame(4, { winScore: null });
  g.start();
  // Forza una nera a due spazi.
  g.currentBlack = cards.black.find((b) => b.blanks === 2);
  const p = g.players.find((x) => x.id !== g.judge.id);
  const [a, b] = [p.hand[0], p.hand[1]];
  g.play(p.id, [b, a]);
  assert.deepEqual(g.submissions.get(p.id), [b, a]);
});

test("timeout: autoPlay sceglie carte casuali valide", () => {
  const g = newGame(4);
  g.start();
  const p = g.players.find((x) => x.id !== g.judge.id);
  const before = p.hand.length;
  g.autoPlay(p.id);
  assert.equal(p.hand.length, before - g.currentBlack.blanks);
  assert.ok(g.submissions.has(p.id));
});

test("timeout: autoPick sceglie una risposta valida", () => {
  const g = newGame(3);
  g.start();
  for (const p of g.players.filter((x) => x.id !== g.judge.id)) g.autoPlay(p.id);
  g.autoPick();
  assert.equal(g.phase, "roundEnd");
  assert.equal(g.players.reduce((s, p) => s + p.score, 0), 1);
});

test("fine partita quando qualcuno raggiunge winScore", () => {
  const players = [
    { id: "a", name: "A", isBot: true },
    { id: "b", name: "B", isBot: true },
    { id: "c", name: "C", isBot: true },
  ];
  const g = new Game(players, { white: cards.white, black: cards.black }, { rng: seededRng(3), winScore: 2 });
  g.start();
  for (let i = 0; i < 500 && g.phase !== "over"; i++) {
    if (g.phase === "playing") g.playBots();
    else if (g.phase === "judging") g.advanceBotJudge();
    else if (g.phase === "roundEnd") g.nextRound();
  }
  assert.equal(g.phase, "over");
  assert.ok(g.winner);
});

test("partita completa con soli bot termina", () => {
  const players = [
    { id: "a", name: "A", isBot: true },
    { id: "b", name: "B", isBot: true },
    { id: "c", name: "C", isBot: true },
    { id: "d", name: "D", isBot: true },
  ];
  const g = new Game(players, { white: cards.white, black: cards.black }, { rng: seededRng(7), winScore: 5 });
  g.start();
  for (let i = 0; i < 2000 && g.phase !== "over"; i++) {
    if (g.phase === "playing") g.playBots();
    else if (g.phase === "judging") g.advanceBotJudge();
    else if (g.phase === "roundEnd") g.nextRound();
  }
  assert.equal(g.phase, "over");
  assert.ok(Math.max(...g.players.map((p) => p.score)) >= 5);
});

test("publicState non mostra la mano degli altri", () => {
  const g = newGame(4);
  g.start();
  const s = g.publicState("p0");
  for (const p of s.players) {
    if (p.id === "p0") assert.equal(p.hand.length, 10);
    else assert.equal(p.hand, undefined);
  }
});

test("segments: spazi come segmenti separati", () => {
  const seg = segments("Si, ho ucciso ____ Ti domandi come? ____");
  const blanks = seg.filter((s) => s.type === "blank");
  assert.equal(blanks.length, 2);
  assert.deepEqual(blanks.map((b) => b.index), [0, 1]);
});

import { sanitizeCustom, mergeCustom } from "../src/game.js";

test("carte personali: nere con spazi corretti, limiti e id separati", () => {
  const c = sanitizeCustom({
    white: [{ text: "  Un   gatto " }, { text: "" }, null],
    black: [{ text: "Ieri ____ e oggi ____" }, { text: "Senza spazi" }, { text: "____ ____ ____ ____" }],
  });
  assert.deepEqual(c.white, [{ id: "u0", text: "Un gatto", cat: "Altro" }]);
  assert.equal(c.black.length, 2, "quattro spazi scartati");
  assert.equal(c.black[0].blanks, 2);
  assert.equal(c.black[1].text, "Senza spazi ____");
  assert.equal(c.black[1].blanks, 1);
});

test("mazzo unito: originali più personali, senza collisioni di id", () => {
  const base = { white: [{ id: "w001", text: "a" }], black: [{ id: "b001", text: "x ____", blanks: 1 }] };
  const m = mergeCustom(base, { white: [{ text: "nuova" }], black: [] });
  assert.equal(m.white.length, 2);
  assert.equal(new Set(m.white.map((c) => c.id)).size, 2);
  assert.equal(mergeCustom(base, undefined).white.length, 1);
});

test("categorie: ogni carta personale porta la sua categoria fino in mano", () => {
  const c = sanitizeCustom({ white: [{ text: "Un gatto", cat: "Soggetti" }], black: [{ text: "Qui ____", cat: "Luoghi" }] });
  assert.equal(c.white[0].cat, "Soggetti");
  assert.equal(c.black[0].cat, "Luoghi");
  const g = new Game(
    [{ id: "a", name: "A" }, { id: "b", name: "B" }, { id: "c", name: "C" }],
    mergeCustom({ white: [{ id: "w1", text: "x" }], black: [{ id: "b1", text: "y ____", blanks: 1 }] }, { white: [{ text: "Un gatto", cat: "Soggetti" }] }),
    { rng: () => 0.5 },
  );
  g.start();
  const hand = g.publicState("a").players.find((p) => p.id === "a").hand;
  assert.ok(hand.every((card) => typeof card.cat === "string"));
});

test("durante il giudizio chi non è il Re vede solo le combinazioni già sfogliate", () => {
  const g = newGame(4);
  g.start();
  for (const p of g.players.filter((x) => x.id !== g.judge.id)) g.play(p.id, p.hand.slice(0, g.currentBlack.blanks));
  assert.equal(g.phase, "judging");
  g.peekTo(g.judge.id, 1);
  const other = g.players.find((x) => x.id !== g.judge.id).id;
  const seen = g.publicState(other).reveal;
  assert.ok(seen[0].cards && seen[1].cards);
  assert.equal(seen[2].cards, null);
  assert.ok(g.publicState(g.judge.id).reveal.every((r) => r.cards));
  g.compareAll(g.judge.id);
  assert.ok(g.publicState(other).reveal.every((r) => r.cards));
});

test("mazzo senza carte nere: errore chiaro all'inizio, non un crash più avanti", () => {
  const cards = { white: Array.from({ length: 60 }, (_, i) => ({ id: "w" + i, text: "bianca " + i })), black: [] };
  const players = [{ id: "a", name: "A" }, { id: "b", name: "B" }, { id: "c", name: "C" }];
  const g = new Game(players, cards, { rng: seededRng(1) });
  assert.throws(() => g.start(), /Nessuna carta nera disponibile/);
});

test("carta personale bianca con lo spazio ____ (o ___): diventa nera, anche online", async () => {
  const { sanitizeCustom } = await import("../src/game.js");
  const out = sanitizeCustom({
    white: [{ text: "Nonna", cat: "Soggetti" }, { text: "La mamma mi ha detto di non accettare caramelle da ___.", cat: "Soggetti" }],
    black: [{ text: "Perché ____?" }],
  });
  assert.deepEqual(out.white.map((c) => c.text), ["Nonna"]);
  assert.deepEqual(out.black.map((c) => c.text), ["Perché ____?", "La mamma mi ha detto di non accettare caramelle da ____."]);
  assert.equal(out.black[1].blanks, 1);
});

test("firstJudge fissa il primo Re (e poi il turno passa al giocatore dopo)", () => {
  const ps = [{ id: "a", name: "A" }, { id: "b", name: "B" }, { id: "c", name: "C" }];
  const white = Array.from({ length: 120 }, (_, i) => ({ id: `w${i}`, text: `Carta ${i}.` }));
  const black = Array.from({ length: 30 }, (_, i) => ({ id: `b${i}`, text: `Nera ${i} ____.`, blanks: 1 }));
  for (const [first, then] of [[0, 1], [1, 2], [2, 0]]) {
    const game = new Game(ps, { white, black }, { firstJudge: first, winScore: 99 });
    game.start();
    assert.equal(game.judge.id, ps[first].id, `primo Re: ${first}`);
    for (const p of game.players) if (p.id !== game.judge.id) game.play(p.id, [p.hand[0]]);
    game.pick(game.judge.id, 0);
    game.nextRound();
    assert.equal(game.judge.id, ps[then].id, `secondo Re dopo ${first}`);
  }
  // Valori che non servono (fuori misura, non interi, assenti): si torna al caso.
  for (const bad of [-1, 3, 1.5, "1", null, undefined]) {
    const game = new Game(ps, { white, black }, { firstJudge: bad, winScore: 99 });
    game.start();
    assert.ok(game.judge && ps.some((p) => p.id === game.judge.id), `firstJudge ${String(bad)} ignorato`);
  }
});

test("winnerCards: la combinazione vincente resta visibile a fine turno e a partita finita (si può condividere)", () => {
  const ps = [{ id: "a", name: "A" }, { id: "b", name: "B" }, { id: "c", name: "C" }];
  const white = Array.from({ length: 120 }, (_, i) => ({ id: `w${i}`, text: `Carta ${i}` }));
  const black = Array.from({ length: 30 }, (_, i) => ({ id: `b${i}`, text: `Nera ${i} ____.`, blanks: 1 }));
  const game = new Game(ps, { white, black }, { winScore: 1, firstJudge: 0 });
  game.start();
  assert.deepEqual(game.publicState("a").winnerCards, [], "durante il turno non c'è nessun vincitore");
  for (const p of game.players) if (p.id !== game.judge.id) game.play(p.id, [p.hand[0]]);
  game.pick(game.judge.id, 0);
  // Il primo punto chiude la partita (winScore 1): da "roundEnd" si passa subito a "over".
  assert.equal(game.phase, "over");
  const s = game.publicState("b");
  assert.equal(s.winnerCards.length, 1, "la combinazione che ha chiuso la partita è ancora lì");
  assert.match(s.winnerCards[0], /^Carta \d+$/);
  assert.ok(s.black && /^Nera \d+ ____\.$/.test(s.black.text), "e la carta nera con cui si è giocato");
});

// ---- round speciali (twists) ----

function twistGame(opts = {}, seed = 7) {
  const ps = [{ id: "a", name: "A" }, { id: "b", name: "B" }, { id: "c", name: "C" }, { id: "d", name: "D" }];
  const white = Array.from({ length: 400 }, (_, i) => ({ id: `w${i}`, text: `Carta ${i}`, hum: ["f", "i", "n"][i % 3] }));
  const black = Array.from({ length: 80 }, (_, i) => ({ id: `b${i}`, text: `Nera ${i} ____.`, blanks: 1 }));
  const game = new Game(ps, { white, black }, { winScore: 9999, rng: seededRng(seed), ...opts });
  game.start();
  game.testCards = { white, black };   // per le prove che ripartono da una fotografia
  return game;
}
// Un turno intero: tutti rispondono, il Re sceglie la risposta in posizione `index`. Restituisce i punteggi prima e dopo.
function twistRound(game, index = 0) {
  const before = Object.fromEntries(game.players.map((p) => [p.id, p.score]));
  for (const p of game.players) if (p.id !== game.judge.id) game.play(p.id, [p.hand[0]]);
  game.pick(game.judge.id, index);
  const after = Object.fromEntries(game.players.map((p) => [p.id, p.score]));
  return { before, after, winner: game.lastWinner, twist: game.twist };
}

test("round speciali: con twists 0 (o assente) non ce n'è mai e il motore non tira nessun dado in più", () => {
  const a = twistGame({}), b = twistGame({ twists: 0 });
  for (let i = 0; i < 12; i++) {
    assert.equal(a.twist, null); assert.equal(b.twist, null);
    assert.equal(a.publicState("a").twist, null);
    assert.equal(a.currentBlack.id, b.currentBlack.id, "stesse carte nere");
    assert.deepEqual(a.players.map((p) => p.hand), b.players.map((p) => p.hand), "stesse mani");
    twistRound(a); twistRound(b);
    a.nextRound(); b.nextRound();
  }
});

test("round speciali: mai al primo turno, mai lo stesso due volte di fila, e tutti e quattro escono", () => {
  const game = twistGame({ twists: 2 });
  assert.equal(game.twist, null, "il primo turno è normale");
  const seen = new Set(); let prev = null;
  for (let i = 0; i < 150; i++) {
    const t = twistRound(game);
    if (t.twist) { seen.add(t.twist); assert.notEqual(t.twist, prev, "mai uguale al turno prima"); assert.ok(TWISTS_FOR_TEST.includes(t.twist)); }
    prev = t.twist;
    game.nextRound();
  }
  assert.deepEqual([...seen].sort(), [...TWISTS_FOR_TEST].sort(), "con 150 turni sono usciti tutti");
});

test("round speciali: escono spesso — in una partita da 6 turni quasi sempre qualcuno, e di più con «spesso»", () => {
  const conta = (twists) => {
    let tot = 0, senza = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const g = twistGame({ twists }, seed);
      let n = 0;
      for (let i = 1; i < 6; i++) { twistRound(g); g.nextRound(); if (g.twist) n++; }
      tot += n; if (!n) senza++;
    }
    return { media: tot / 200, senza };
  };
  const a = conta(1), b = conta(2);
  assert.ok(a.media >= 2, `ogni tanto: ${a.media.toFixed(2)} round speciali a partita`);
  assert.ok(b.media >= 3.2, `spesso: ${b.media.toFixed(2)} round speciali a partita`);
  assert.ok(b.media > a.media, "spesso ne porta di più");
  assert.equal(a.senza, 0, "con «ogni tanto» non passano partite intere senza nessun round speciale");
  assert.equal(b.senza, 0);
});

test("round speciali: più turni normali di fila, più è probabile il prossimo; il contatore sopravvive alla fotografia della partita", () => {
  const g = twistGame({ twists: 1 }, 3);
  g.round = 3;
  g.rng = () => 0.8;                       // sempre sopra la probabilità base (0.4): non esce, e il contatore sale
  assert.equal(g.pickTwist(), null); assert.equal(g.twistDry, 1);
  assert.equal(g.pickTwist(), null); assert.equal(g.twistDry, 2);
  // Dopo due turni a secco la probabilità è 0.4 + 2 × 0.15 = 0.7: con 0.8 ancora no, con 0.69 sì.
  g.twistDry = 2;
  assert.equal(g.pickTwist(), null);
  g.twistDry = 2; g.rng = () => 0.69;
  assert.ok(g.pickTwist(), "con due turni a secco 0.69 basta");
  assert.equal(g.twistDry, 0, "uscito un round speciale il contatore riparte");
  g.twistDry = 4;
  const snap = g.snapshot();
  assert.equal(snap.twistDry, 4);
});

test("round speciali: punteggi — doppio +2, ruba punto +1 al vincitore e −1 a chi era più avanti, gli altri +1", () => {
  const game = twistGame({ twists: 2 }, 11);
  const found = new Set();
  for (let i = 0; i < 400 && !(found.has("double") && found.has("steal") && found.has("fast")); i++) {
    const r = twistRound(game, i % 3);
    const delta = (id) => r.after[id] - r.before[id];
    const others = game.players.filter((p) => p.id !== r.winner);
    if (r.twist === "double") { found.add("double"); assert.equal(delta(r.winner), 2); assert.ok(others.every((p) => delta(p.id) === 0)); }
    else if (r.twist === "steal") {
      found.add("steal");
      const s = game.publicState("a").steal;
      if (s) {
        assert.equal(s.toId, r.winner);
        assert.equal(delta(r.winner), 2); assert.equal(delta(s.fromId), -1);
        const topBefore = Math.max(...others.map((p) => r.before[p.id]));
        assert.equal(r.before[s.fromId], topBefore, "il punto si prende a chi era più avanti tra gli altri");
        assert.ok(others.filter((p) => p.id !== s.fromId).every((p) => delta(p.id) === 0));
      } else {
        assert.equal(delta(r.winner), 1, "nessuno aveva punti: solo il punto normale");
      }
    } else if (r.twist === "fast") {
      found.add("fast");
      // Lampo: chi ha risposto per primo (qui il primo che non è il Re), se vince, prende 2; chi vince senza esserlo, 1.
      assert.equal(delta(r.winner), game.lastFast?.won ? 2 : 1);
      assert.ok(others.every((p) => delta(p.id) === 0));
    } else { assert.equal(delta(r.winner), 1); assert.ok(others.every((p) => delta(p.id) === 0)); if (r.twist) found.add(r.twist); }
    game.nextRound();
  }
  assert.ok(found.has("double") && found.has("steal"), "provati sia doppio che ruba punto");
});

test("round speciali: ruba punto non si estrae se nessuno ha punti; i punti non scendono sotto zero", () => {
  const game = twistGame({ twists: 2 }, 5);
  // Il primo turno non è mai speciale e assegna un punto: da lì in poi qualcuno ne ha, e 'steal' può uscire.
  twistRound(game); game.nextRound();
  for (let i = 0; i < 120; i++) { twistRound(game); assert.ok(game.players.every((p) => p.score >= 0)); game.nextRound(); }
  const fresh = twistGame({ twists: 2 }, 5);
  assert.ok(fresh.players.every((p) => p.score === 0));
  fresh.round = 1;   // il turno 2 non può essere 'steal' se nessuno ha punti
  for (let i = 0; i < 300; i++) assert.notEqual(fresh.pickTwist(), "steal");
});

test("round speciali: nessuna variante inverte più il gusto del Re bot (la «peggiore» non esiste)", () => {
  const ps = [{ id: "a", name: "A", isBot: true, humor: "forbito" }, { id: "b", name: "B" }, { id: "c", name: "C" }];
  const white = Array.from({ length: 120 }, (_, i) => ({ id: `w${i}`, text: `Carta ${i}`, hum: ["f", "i", "n"][i % 3] }));
  const black = Array.from({ length: 30 }, (_, i) => ({ id: `b${i}`, text: `Nera ${i} ____.`, blanks: 1 }));
  const game = new Game(ps, { white, black }, { firstJudge: 0, winScore: 99, rng: seededRng(3) });
  game.start();
  game.player("b").hand[0] = "w0";   // "f": piace al Re forbito
  game.player("c").hand[0] = "w1";   // "i": non gli piace
  game.play("b", ["w0"]); game.play("c", ["w1"]);
  game.rng = () => 0.5;              // lo stesso caso per tutti: decide solo il gusto
  for (const twist of [null, "double", "fast", "steal", "blind", "worst"]) {
    game.twist = twist;
    assert.equal(game.revealOrder[game.botChoice()], "b", `con ${twist}: sempre la risposta che gli piace`);
  }
});

test("Lampo (round speciale): il primo che risponde, se poi vince, prende 2; se non vince niente; chi vince senza essere il primo, 1", () => {
  const g = twistGame({ twists: 0 }, 31);
  g.twist = "fast";
  const [p1, p2, p3] = g.players.filter((p) => p.id !== g.judge.id);
  g.play(p2.id, [p2.hand[0]]); g.play(p1.id, [p1.hand[0]]); g.play(p3.id, [p3.hand[0]]);
  assert.equal(g.fastId, p2.id);
  g.pick(g.judge.id, g.revealOrder.indexOf(p2.id));
  assert.equal(p2.score, 1 + FAST_BONUS);
  assert.deepEqual(g.lastFast, { id: p2.id, won: true });
  g.nextRound();
  assert.equal(g.fastId, null, "nel turno nuovo nessuno è ancora il più veloce");
  g.twist = "fast";
  const [q1, q2, q3] = g.players.filter((p) => p.id !== g.judge.id);
  const before = Object.fromEntries(g.players.map((p) => [p.id, p.score]));
  g.play(q1.id, [q1.hand[0]]); g.play(q2.id, [q2.hand[0]]); g.play(q3.id, [q3.hand[0]]);
  g.pick(g.judge.id, g.revealOrder.indexOf(q3.id));
  assert.equal(q3.score - before[q3.id], 1, "vince senza essere il più veloce: un punto");
  assert.equal(q1.score - before[q1.id], 0, "il più veloce non ha vinto: niente");
  assert.deepEqual(g.lastFast, { id: q1.id, won: false });
});

test("Lampo (round speciale): fuori dal Lampo non si tiene traccia del più veloce; a tempo scaduto la giocata del motore non conta", () => {
  const g = twistGame({ twists: 0 }, 32);
  const [p1] = g.players.filter((p) => p.id !== g.judge.id);
  g.twist = "double";
  g.play(p1.id, [p1.hand[0]]);
  assert.equal(g.fastId, null, "con un altro round speciale (o nessuno) il Lampo non c'è");
  assert.equal(g.publicState(p1.id).fast, false);
  const h = twistGame({ twists: 0 }, 34);
  h.twist = "fast";
  const [q1, q2] = h.players.filter((p) => p.id !== h.judge.id);
  h.autoPlay(q1.id, true);
  assert.equal(h.fastId, null, "scaduto: nessuno è stato veloce");
  h.play(q2.id, [q2.hand[0]]);
  assert.equal(h.fastId, null, "chi risponde dopo non è «il primo»");
});

test("Lampo (round speciale): lo stato non svela il più veloce al Re; lo sa chi lo è, e tutti a fine turno; la fotografia lo conserva", () => {
  const g = twistGame({ twists: 0 }, 33);
  g.twist = "fast";
  const [p1, p2, p3] = g.players.filter((p) => p.id !== g.judge.id);
  g.play(p1.id, [p1.hand[0]]);
  assert.equal(g.publicState(p1.id).fastMine, true, "chi ha risposto per primo lo sa");
  assert.equal(g.publicState(p2.id).fastMine, false);
  const back = Game.restore(JSON.parse(JSON.stringify(g.snapshot())), g.testCards);
  assert.equal(back.fastId, p1.id, "la fotografia conserva il più veloce");
  assert.equal(back.twist, "fast");
  g.play(p2.id, [p2.hand[0]]); g.play(p3.id, [p3.hand[0]]);
  const judging = g.publicState(g.judge.id);
  assert.equal(judging.fast, true);
  assert.equal(judging.fastMine, false);
  assert.equal(judging.fastResult, null, "durante la scelta nessuno sa chi era il più veloce");
  assert.ok(!JSON.stringify(judging).includes('"fastId"'), "l'id non viaggia nello stato pubblico");
  g.pick(g.judge.id, g.revealOrder.indexOf(p1.id));
  assert.deepEqual(g.publicState(p3.id).fastResult, { id: p1.id, won: true }, "a turno concluso lo sanno tutti");
  assert.equal(g.publicState(p1.id).fastMine, false);
});

test("Lampo (round speciale): esce solo se c'è una persona che può farlo (non solo il Re); «worst» di vecchi salvataggi diventa Lampo", () => {
  const mk = (ps, kinds = ["fast"]) => {
    const white = Array.from({ length: 200 }, (_, i) => ({ id: `w${i}`, text: `Carta ${i}` }));
    const black = Array.from({ length: 40 }, (_, i) => ({ id: `b${i}`, text: `Nera ${i} ____.`, blanks: 1 }));
    const game = new Game(ps, { white, black }, { winScore: 99, rng: seededRng(5), twists: 2, twistKinds: kinds, firstJudge: 0 });
    game.start();
    game.round = 3;
    game.testCards = { white, black };
    return game;
  };
  // Il Re è l'unico umano: rispondono solo bot, il Lampo non avrebbe senso.
  const onlyKing = mk([{ id: "h", name: "H" }, { id: "x", name: "X", isBot: true }, { id: "y", name: "Y", isBot: true }]);
  for (let i = 0; i < 200; i++) assert.equal(onlyKing.pickTwist(), null, "il Lampo è l'unico acceso e non può uscire");
  // Una persona che risponde c'è: può uscire.
  const race = mk([{ id: "x", name: "X", isBot: true }, { id: "h", name: "H" }, { id: "y", name: "Y", isBot: true }]);
  const seen = new Set();
  for (let i = 0; i < 200; i++) { const t = race.pickTwist(); if (t) seen.add(t); race.twist = null; }
  assert.deepEqual([...seen], ["fast"]);
  assert.deepEqual(normalizeTwistKinds(["worst", "double"]), ["double", "fast"], "chi aveva «vince la peggiore» trova il Lampo");
  assert.ok(!TWISTS.includes("worst"));
  const snap = JSON.parse(JSON.stringify(race.snapshot()));
  snap.twist = "worst";
  assert.equal(Game.restore(snap, race.testCards).twist, null, "un round «peggiore» salvato non riparte");
});

// ---- round speciali scelti uno per uno (twistKinds) ----

test("round speciali scelti: normalizeTwistKinds — tutti se manca, ordine fisso, nomi sconosciuti scartati", () => {
  assert.deepEqual(normalizeTwistKinds(undefined), [...TWISTS]);
  assert.deepEqual(normalizeTwistKinds(null), [...TWISTS]);
  assert.deepEqual(normalizeTwistKinds("double"), [...TWISTS], "se non è un elenco vale come niente scelto: tutti");
  assert.deepEqual(normalizeTwistKinds(["blind", "double", "pippo", "double"]), ["double", "blind"]);
  assert.deepEqual(normalizeTwistKinds([]), [], "un elenco vuoto resta vuoto: nessuna variante");
});

test("round speciali scelti: con tutte accese il motore estrae come prima (stesso seme, stessi turni)", () => {
  const a = twistGame({ twists: 2 }, 21), b = twistGame({ twists: 2, twistKinds: [...TWISTS] }, 21), c = twistGame({ twists: 2, twistKinds: null }, 21);
  for (let i = 0; i < 80; i++) {
    const ta = twistRound(a).twist, tb = twistRound(b).twist, tc = twistRound(c).twist;
    assert.equal(ta, tb); assert.equal(ta, tc);
    a.nextRound(); b.nextRound(); c.nextRound();
  }
});

test("round speciali scelti: escono solo quelli accesi", () => {
  for (const kinds of [["double"], ["blind", "fast"], ["steal", "double", "fast"]]) {
    const game = twistGame({ twists: 2, twistKinds: kinds }, 9);
    const seen = new Set();
    for (let i = 0; i < 150; i++) { const t = twistRound(game).twist; if (t) seen.add(t); game.nextRound(); }
    assert.ok([...seen].every((t) => kinds.includes(t)), `solo ${kinds}: usciti ${[...seen]}`);
    assert.deepEqual([...seen].sort(), [...kinds].sort(), `escono tutti quelli accesi (${kinds})`);
  }
});

test("round speciali scelti: una sola accesa può ripetersi, due si alternano; elenco vuoto o solo 'ruba' senza punti = niente", () => {
  const one = twistGame({ twists: 2, twistKinds: ["double"] }, 4);
  let run = 0, best = 0;
  for (let i = 0; i < 100; i++) { run = twistRound(one).twist ? run + 1 : 0; best = Math.max(best, run); one.nextRound(); }
  assert.ok(best >= 2, "con una variante sola può uscire due turni di fila");
  const two = twistGame({ twists: 2, twistKinds: ["double", "fast"] }, 4);
  let prev = null;
  for (let i = 0; i < 100; i++) { const t = twistRound(two).twist; if (t) assert.notEqual(t, prev); prev = t; two.nextRound(); }
  const none = twistGame({ twists: 2, twistKinds: [] }, 4);
  for (let i = 0; i < 60; i++) { assert.equal(twistRound(none).twist, null); none.nextRound(); }
  const steal = twistGame({ twists: 2, twistKinds: ["steal"] }, 4);
  steal.round = 1;
  for (let i = 0; i < 100; i++) assert.equal(steal.pickTwist(), null, "nessuno ha punti: ruba punto non può uscire");
});
