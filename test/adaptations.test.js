// «Magia del motore»: adaptationMarks dice quali parole della frase finale il motore ha adattato (articolo, preposizione, concordanza).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import "../tools/load_lexicon.mjs";
const { fillSentence, adaptationMarks, sentencePlain } = await import("../src/agreement.js");

const cards = JSON.parse(readFileSync(new URL("../data/cards.json", import.meta.url), "utf8"));

/** Le parole evidenziate come [testo, tipo], nell'ordine in cui compaiono nella frase. */
function marked(black, whites) {
  const segs = fillSentence(black, whites);
  return adaptationMarks(black, whites, segs).map((m) => [segs[m.seg].v.slice(m.start, m.end), m.kind]);
}

test("preposizione articolata: «a ____» + «Gatto» → «al gatto», si evidenzia «al»", () => {
  assert.deepEqual(marked("Ho scritto a ____.", ["Gatto."]), [["al", "preposizione"]]);
  assert.deepEqual(marked("Ho scritto a ____.", ["Il gatto."]), [["al", "preposizione"]]);
});

test("articolo e partitivo aggiunti dal motore", () => {
  assert.deepEqual(marked("Ho comprato ____.", ["Gatti."]), [["dei", "articolo"]]);
  assert.deepEqual(marked("Il mio idolo è ____.", ["Gatto."]), [["un", "articolo"]]);
});

test("accordo del verbo e del participio con il soggetto plurale/femminile", () => {
  assert.deepEqual(marked("____ è stato arrestato.", ["Le zie ubriache."]), [["sono", "concordanza"], ["state", "concordanza"], ["arrestate", "concordanza"]]);
  assert.deepEqual(marked("Vietato ____.", ["Le scuse."]), [["Vietate", "concordanza"]]);
});

test("elisione e «d» eufonica nel testo fisso o davanti alla risposta", () => {
  assert.deepEqual(marked("Ho visto una ____.", ["Oca."]), [["un'", "articolo"]]);
  assert.deepEqual(marked("____ e ____.", ["Ballare.", "Essere ricchi."]).map((x) => x[0]), ["ed"]);
});

test("niente da evidenziare quando il motore non cambia nulla: nomi propri, frasi già giuste, maiuscole e punteggiatura", () => {
  assert.deepEqual(marked("Ho scritto una lettera a ____.", ["Gerry Scotti."]), []);
  assert.deepEqual(marked("Il mio ex è ____.", ["Un ubriaco."]), [], "l'articolo c'era già: il motore lo lascia");
  assert.deepEqual(marked("____ mi ha rovinato la serata.", ["Il mio ex."]), []);
  assert.deepEqual(marked("Mi piace ____.", ["Il mare."]), []);
  assert.deepEqual(marked("Odio ____.", ["Ballare."]), []);
  assert.deepEqual(marked("Passo 1: ____. Passo 2: ____. Passo 3: Guadagno!", ["Selezione naturale.", "Spassarsela."]), []);
});

test("spazio non riempito: niente segnalazioni, e la sola carta nera non evidenzia nulla", () => {
  assert.deepEqual(marked("A ____ piace ____.", [null, null]), []);
  assert.deepEqual(marked("Una frase senza spazi.", []), []);
});

test("gli intervalli puntano davvero dentro i segmenti, in ordine, senza sovrapporsi", () => {
  for (const b of cards.black.filter((x) => x.blanks <= 2).slice(0, 60)) {
    for (const k of [0, 11, 23, 37]) {
      const ws = Array.from({ length: b.blanks }, (_, i) => cards.white[(k * 7 + i * 13 + 5) % cards.white.length].text);
      const segs = fillSentence(b.text, ws);
      const marks = adaptationMarks(b.text, ws, segs);
      let last = { seg: -1, end: 0 };
      for (const m of marks) {
        const v = segs[m.seg].v;
        assert.ok(["text", "word"].includes(segs[m.seg].t), `${b.id}: segmento sbagliato`);
        assert.ok(m.start >= 0 && m.end <= v.length && m.end > m.start, `${b.id}: intervallo fuori dal segmento (${m.start}-${m.end} su «${v}»)`);
        assert.ok(/^[\p{L}\p{N}]+['’]?$/u.test(v.slice(m.start, m.end)), `${b.id}: «${v.slice(m.start, m.end)}» non è una parola`);
        assert.ok(m.seg > last.seg || m.start >= last.end, `${b.id}: intervalli sovrapposti o fuori ordine`);
        last = m;
      }
    }
  }
});

test("calcolarli non cambia la frase: sentencePlain e segmenti restano quelli di prima", () => {
  const b = "Ho scritto a ____.";
  const before = sentencePlain(b, ["Gatto."]);
  const segs = fillSentence(b, ["Gatto."]);
  const copy = JSON.stringify(segs);
  adaptationMarks(b, ["Gatto."], segs);
  assert.equal(JSON.stringify(segs), copy);
  assert.equal(sentencePlain(b, ["Gatto."]), before);
});

test("senza passare i segmenti li calcola da sé", () => {
  assert.deepEqual(adaptationMarks("Ho scritto a ____.", ["Gatto."]).map((m) => m.kind), ["preposizione"]);
});
