// Partite complete a caso: molti semi, da 3 a 10 giocatori tra persone e bot di ogni umorismo, con carte personali etichettate.
// Cerca eccezioni e invarianti rotte (mani da 10, nessuna carta in due mani, punteggi coerenti, una vittoria alla fine).
import "../tools/load_lexicon.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Game, seededRng, mergeCustom, JOLLY } from "../src/game.js";
import { HUMOR_CODES, PERSONAS } from "../src/humor.js";

const cards = JSON.parse(readFileSync(new URL("../data/cards.json", import.meta.url), "utf8"));
const TYPES = Object.keys(HUMOR_CODES);
const custom = {
  white: [
    ...Array.from({ length: 30 }, (_, i) => ({ text: `Una cosa strana numero ${i}.`, cat: "Situazioni", hum: ["a", "x", "t", "n", "ia", "", undefined][i % 7] })),
    { text: "Hasta la vista!", cat: "Frasi", hum: "n" },
  ],
  black: [{ text: "Ieri sera ho scoperto ____.", cat: "1 risposta" }, { text: "____ e ____: la mia nuova band.", cat: "2 risposte" }],
};

function mkPlayers(rng, n) {
  return Array.from({ length: n }, (_, i) => {
    const bot = rng() < 0.6;
    return { id: `p${i}`, name: `P${i}`, isBot: bot, humor: bot ? PERSONAS[Math.floor(rng() * PERSONAS.length)].humor : undefined };
  });
}

test("200 partite a caso arrivano alla vittoria senza errori e con le mani sempre a posto", () => {
  let finished = 0, rounds = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const rng = seededRng(seed * 7919);
    const n = 3 + Math.floor(rng() * 8);
    const players = mkPlayers(rng, n);
    const deck = mergeCustom(cards, custom);
    const game = new Game(players, deck, { rng, winScore: 3, jolly: false, reshuffles: [0, 3, 99][seed % 3] });
    game.start();
    for (let guard = 0; guard < 400 && game.phase !== "over"; guard++) {
      const seen = new Map();
      const see = (id, where) => { if (id === JOLLY) return; assert.ok(!seen.has(id), `seme ${seed}: ${id} in ${seen.get(id)} e in ${where}`); seen.set(id, where); };
      for (const p of game.players) { for (const id of p.hand) see(id, `mano ${p.id}`); }
      for (const id of game.deck) see(id, "mazzo");
      const re = game.judge;
      // Le persone giocano a caso (a volte cambiano mano), i bot secondo il loro umorismo.
      for (const p of game.players) {
        if (p.id === re.id || p.isBot || game.submissions.has(p.id)) continue;
        if (rng() < 0.15 && game.canReshuffle(p.id)) game.reshuffleHand(p.id);
        game.autoPlay(p.id);
      }
      game.playBots();
      assert.equal(game.phase, "judging", `seme ${seed}: tutti hanno giocato`);
      for (const [pid, ids] of game.submissions) assert.equal(ids.length, game.currentBlack.blanks, `${pid} ha giocato il numero giusto di carte`);
      if (re.isBot) {
        while (game.phase === "judging") game.advanceBotJudge();
      } else {
        game.pick(re.id, Math.floor(rng() * game.revealOrder.length));
      }
      rounds++;
      if (game.phase === "over") break;
      assert.equal(game.phase, "roundEnd");
      game.nextRound();
      for (const p of game.players) assert.equal(p.hand.length, game.opts.handSize, `seme ${seed}: ${p.id} torna a ${game.opts.handSize} carte`);
    }
    assert.equal(game.phase, "over", `seme ${seed}: finita`);
    assert.ok(game.winner, "c'è un vincitore");
    assert.ok(game.player(game.winner).score >= 3);
    assert.ok(Math.max(...game.players.map((p) => p.score)) === 3 || game.players.some((p) => p.score >= 3));
    finished++;
  }
  assert.equal(finished, 200);
  assert.ok(rounds > 200 * 3, `turni giocati: ${rounds}`);
});

test("tutti gli otto umorismi giocano una partita da soli contro di sé", () => {
  const players = [...TYPES.map((t) => ({ id: t, name: t, isBot: true, humor: t })), { id: "h", name: "H" }];
  const game = new Game(players, mergeCustom(cards, custom), { rng: seededRng(31), winScore: 2, jolly: false });
  game.start();
  let guard = 0;
  while (game.phase !== "over" && guard++ < 200) {
    const re = game.judge;
    if (re.id !== "h") game.autoPlay("h");
    game.playBots();
    if (re.isBot) while (game.phase === "judging") game.advanceBotJudge(); else game.pick(re.id, 0);
    if (game.phase === "over") break;
    game.nextRound();
  }
  assert.equal(game.phase, "over");
});
