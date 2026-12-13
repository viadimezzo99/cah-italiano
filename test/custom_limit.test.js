// Tetto delle carte personali in una stanza: 2000 in tutto (1500 bianche + 500 nere), in locale e online.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { webcrypto } from "node:crypto";
import vm from "node:vm";

if (!globalThis.crypto) globalThis.crypto = webcrypto;
const root = new URL("../", import.meta.url);
const { sanitizeCustom, CUSTOM_MAX_WHITE, CUSTOM_MAX_BLACK } = await import("../src/game.js");
const appSrc = readFileSync(new URL("tools/app.js", root), "utf8");
const code = ["src/agreement.js", "src/humor.js", "src/game.js", "tools/room.js"]
  .map((f) => readFileSync(new URL(f, root), "utf8").replace(/^export /gm, "").replace(/^import .*$/gm, ""))
  .join("\n");
const cards = JSON.parse(readFileSync(new URL("data/cards.json", root), "utf8"));
vm.runInThisContext(code + "\nglobalThis.__createRoomHostLimit = createRoomHost;");

const many = (nw, nb) => ({
  white: Array.from({ length: nw }, (_, i) => ({ text: `Risposta numero ${i} con un po' di testo per allungare la riga`, cat: "Soggetti" })),
  black: Array.from({ length: nb }, (_, i) => ({ text: `Domanda numero ${i} con qualche parola ____`, cat: "1 risposta" })),
});

test("il tetto è 2000 carte: 1500 bianche e 500 nere", () => {
  assert.equal(CUSTOM_MAX_WHITE, 1500);
  assert.equal(CUSTOM_MAX_BLACK, 500);
  assert.equal(CUSTOM_MAX_WHITE + CUSTOM_MAX_BLACK, 2000);
});

test("il motore tiene fino al tetto e scarta il resto, in ordine", () => {
  const c = sanitizeCustom(many(1700, 650));
  assert.equal(c.white.length, 1500);
  assert.equal(c.black.length, 500);
  assert.equal(c.white[1499].text.startsWith("Risposta numero 1499 "), true);
  assert.equal(c.black[499].text.startsWith("Domanda numero 499 "), true);
  // Sotto il tetto non si perde niente.
  const small = sanitizeCustom(many(1000, 300));
  assert.equal(small.white.length, 1000);
  assert.equal(small.black.length, 300);
});

test("una stanza con 1500 bianche e 500 nere personali parte e ha la fotografia di dimensione ragionevole", () => {
  const host = __createRoomHostLimit({ cards, turnSeconds: 0 });
  const inbox = [];
  const mk = (n) => host.connection(n, (raw) => inbox.push(JSON.parse(raw)));
  const a = mk("a"), b = mk("b"), c = mk("c");
  host.handle(a, { type: "create", name: "A", code: "LIMA" });
  host.handle(b, { type: "join", code: "LIMA", name: "B" });
  host.handle(c, { type: "join", code: "LIMA", name: "C" });
  host.handle(a, { type: "start", winScore: 3, custom: many(1700, 650), base: false });
  assert.equal(inbox.find((m) => m.type === "error"), undefined);
  const room = host.rooms.get("LIMA");
  assert.ok(room.game, "la partita parte");
  // Nel mazzo della partita entrano tutte le carte personali fino al tetto (e nessuna oltre).
  assert.equal(room.game.whiteById.size, 1500);
  assert.equal(room.custom.white.length, 1700, "la stanza conserva quel che le arriva: è il motore a tagliare");
  // La fotografia salvata sul telefono (localStorage, ~5 MB in tutto) resta ben sotto il limite.
  const size = new TextEncoder().encode(JSON.stringify(host.snapshot("LIMA"))).length;
  assert.ok(size > 100 * 1024 && size < 1024 * 1024, `fotografia da ${size} byte`);
});

test("l'app non taglia più per dimensione e avvisa quando le carte oltre il tetto restano fuori", () => {
  assert.ok(!/CUSTOM_BUDGET/.test(appSrc), "niente più budget di byte");
  const pay = appSrc.slice(appSrc.indexOf("function customPayload()"), appSrc.indexOf("function allCards()"));
  assert.match(pay, /a\.white\.slice\(0, CUSTOM_MAX_WHITE\)/);
  assert.match(pay, /a\.black\.slice\(0, CUSTOM_MAX_BLACK\)/);
  assert.match(pay, /warnCustomCut\(a\)/);
  assert.match(pay, /restano fuori/);
  assert.match(appSrc, /const DECK_SHARE_MAX = CUSTOM_MAX_WHITE \+ CUSTOM_MAX_BLACK;/);
  // Anche l'avvio in locale avvisa.
  assert.match(appSrc, /warnCustomCut\(activeCustom\(\)\);\s*\n\s*localGameSeq\+\+;/);
});
