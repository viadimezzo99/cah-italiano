import { test } from "node:test";
import assert from "node:assert/strict";
import { Game, seededRng } from "../src/game.js";

function setup(seed = 3, winScore = 2) {
  const white = Array.from({ length: 80 }, (_, i) => ({ id: "w" + i, text: "Carta " + i }));
  const black = Array.from({ length: 30 }, (_, i) => ({ id: "b" + i, text: "Nera ____ " + i, blanks: 1 }));
  const players = ["A", "B", "C"].map((n, i) => ({ id: "p" + i, name: n }));
  const g = new Game(players, { white, black }, { rng: seededRng(seed), winScore, jolly: false });
  g.start();
  return g;
}

// Gioca turni finché qualcuno vince; il Re sceglie sempre la prima risposta.
function playToEnd(g) {
  for (let guard = 0; guard < 40 && g.phase !== "over"; guard++) {
    for (const p of g.players.filter((x) => x.id !== g.judge.id)) g.play(p.id, [p.hand[0]]);
    g.pick(g.judge.id, 0);
    if (g.phase === "roundEnd") g.nextRound();
  }
  assert.equal(g.phase, "over");
}

test("la frase di vittoria: il numero a caso c'è solo a partita finita", () => {
  const g = setup();
  assert.equal(g.publicState("p0").winnerSeed, null);
  playToEnd(g);
  const seed = g.publicState("p0").winnerSeed;
  assert.equal(typeof seed, "number");
  assert.ok(seed >= 0 && seed < 1);
});

test("la frase di vittoria: tutti i giocatori ricevono lo stesso numero", () => {
  const g = setup(11);
  playToEnd(g);
  const seeds = g.players.map((p) => g.publicState(p.id).winnerSeed);
  assert.equal(new Set(seeds).size, 1);
  assert.equal(g.publicState(null).winnerSeed, seeds[0]);
});

test("la frase di vittoria: partite diverse estraggono numeri diversi", () => {
  const seeds = new Set();
  for (let k = 1; k <= 12; k++) { const g = setup(k * 7); playToEnd(g); seeds.add(g.publicState("p0").winnerSeed); }
  assert.ok(seeds.size > 6, `solo ${seeds.size} numeri diversi su 12 partite`);
});

test("la frase di vittoria: si conserva nel salvataggio e nel ripristino", () => {
  const g = setup(5);
  playToEnd(g);
  const cards = { white: [...g.whiteById.values()], black: [...g.blackById.values()] };
  const back = Game.restore(JSON.parse(JSON.stringify(g.snapshot())), cards);
  assert.equal(back.publicState("p1").winnerSeed, g.publicState("p1").winnerSeed);
  assert.equal(back.winner, g.winner);
});
