// Firebase rifiuta ogni valore con `undefined` dentro ("push failed: value argument contains undefined in property ...").
// È già successo: entrando in una stanza pubblica il messaggio "join" portava `pw: undefined` e nessuno riusciva a entrare.
// Regola: ogni scrittura con dati variabili passa da `fbPlain` (toglie le chiavi senza valore). Restano fuori solo le righe
// con valori fissi e sempre presenti, elencate qui: se ne aggiungi una nuova, passala da fbPlain.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const SRC = readFileSync(new URL("../tools/app.js", import.meta.url), "utf8");

/** Righe di scrittura con soli valori fissi (null, booleani, nome di funzione che restituisce sempre un valore). */
const VALORI_FISSI = [
  "ref.onDisconnect().update({ on: false, t: awayStamp() });",
  "ref.onDisconnect().update({ hostAway: awayStamp() });",
  "await ref.set({ host: netId(), created: Date.now() });",
  "ref.update({ host: netId(), hostAway: null });",
  "me.set(true);",
];

test("ogni scrittura su Firebase con dati variabili passa da fbPlain", () => {
  const scritture = SRC.split("\n")
    .map((riga, i) => ({ riga: riga.trim(), n: i + 1 }))
    .filter(({ riga }) => /(fbDb\.ref\(.*\)|\bref|\bme|\bbase)\.(push|set|update)\(|onDisconnect\(\)\.update\(/.test(riga));
  assert.ok(scritture.length >= 8, "il controllo deve trovare le scritture: " + scritture.length);
  const fuori = scritture.filter(({ riga }) => !riga.includes("fbPlain(") && !VALORI_FISSI.some((v) => riga.includes(v)));
  assert.deepEqual(fuori.map(({ n, riga }) => `riga ${n}: ${riga}`), []);
});

test("fbPlain toglie gli undefined e lascia il resto", () => {
  const m = SRC.match(/const fbPlain = (\(v\) => JSON\.parse\(JSON\.stringify\(v\)\));/);
  assert.ok(m, "fbPlain deve restare un giro JSON");
  const fbPlain = eval(m[1]); // eslint-disable-line no-eval
  const join = { type: "join", code: "ABCD", name: "Anna", pw: undefined, stats: { games: 3, x: undefined } };
  const pulito = fbPlain(join);
  assert.deepEqual(pulito, { type: "join", code: "ABCD", name: "Anna", stats: { games: 3 } });
  assert.ok(!("pw" in pulito) && !("x" in pulito.stats));
  assert.deepEqual(fbPlain({ t: { ".sv": "timestamp" } }), { t: { ".sv": "timestamp" } }); // il segnaposto dell'ora del server sopravvive
});

test("l'ingresso in una stanza non manda pw se non c'è una password", () => {
  const riga = SRC.split("\n").find((r) => r.includes('netSend({ type: "join"'));
  assert.ok(riga, "messaggio join trovato");
  assert.ok(!/undefined/.test(riga), riga.trim());
});
