// Controllo delle frasi: guarda la frase che il motore (src/agreement.js) ha composto e segnala ciò che probabilmente non va.
// Non corregge nulla e non cambia la frase: serve a trovare in fretta i difetti, sia a mano (la «Prova frasi» nei Mazzi) sia in massa
// (tools/frasi_scan.mjs, e i test che passano in rassegna tutto il mazzo).
//
// Tre gradi: «errore» (quasi certamente sbagliato), «controlla» (può essere voluto: guardalo tu), «nota» (informazione).
// Dove il lessico non conosce la parola il controllo tace: meglio un difetto non visto che un falso allarme.
import { fillSentence, sentencePlain, blankAccepts, familyOf, isProperName, isBareName, wordReadings, isMassNoun, isVerbForm } from "./agreement.js";

/** @typedef {{rule: string, level: "errore"|"controlla"|"nota", slot: number|null, msg: string}} Finding */

/** Le regole, con il nome che si vede nell'elenco. */
export const CHECK_RULES = {
  "genere-cambiato": { level: "errore", title: "Il genere della carta è cambiato" },
  "articolo-nome-proprio": { level: "errore", title: "Articolo davanti a un nome proprio" },
  "maiuscola-persa": { level: "errore", title: "Maiuscola persa in un nome proprio" },
  "maiuscola-abbassata": { level: "controlla", title: "Maiuscola abbassata" },
  "parola-persa": { level: "errore", title: "Una parola della carta è scomparsa" },
  "articolo-forma": { level: "errore", title: "Forma dell'articolo sbagliata (il/lo, un/uno, i/gli)" },
  "articolo-nome": { level: "errore", title: "Articolo e nome non concordano" },
  "elisione": { level: "errore", title: "Manca o è di troppo l'apostrofo (l', un')" },
  "preposizione-separata": { level: "errore", title: "Preposizione e articolo non uniti (di il → del)" },
  "articolo-doppio": { level: "errore", title: "Due articoli di fila" },
  "preposizione-articolo-doppio": { level: "errore", title: "Preposizione articolata e poi un altro articolo" },
  "parola-ripetuta": { level: "controlla", title: "Stessa parola due volte di fila" },
  "con-senza-articolo": { level: "controlla", title: "«con» + nome senza articolo" },
  "punteggiatura": { level: "controlla", title: "Spazi o punteggiatura strani" },
  "maiuscola-dopo-punto": { level: "controlla", title: "Minuscola dopo il punto" },
  "famiglia-non-prevista": { level: "nota", title: "Carta non prevista per questo spazio" },
};
/** Ordine dei gradi: prima i più gravi. */
export const CHECK_LEVELS = ["errore", "controlla", "nota"];

// Genere e numero degli articoli (anche contratti). "l'" non dice il genere.
const CK_ART_GN = {
  il: "ms", lo: "ms", "l'": "?s", la: "fs", i: "mp", gli: "mp", le: "fp",
  un: "ms", uno: "ms", "un'": "fs", una: "fs",
  del: "ms", dello: "ms", "dell'": "?s", della: "fs", dei: "mp", degli: "mp", delle: "fp",
  al: "ms", allo: "ms", "all'": "?s", alla: "fs", ai: "mp", agli: "mp", alle: "fp",
  dal: "ms", dallo: "ms", "dall'": "?s", dalla: "fs", dai: "mp", dagli: "mp", dalle: "fp",
  nel: "ms", nello: "ms", "nell'": "?s", nella: "fs", nei: "mp", negli: "mp", nelle: "fp",
  sul: "ms", sullo: "ms", "sull'": "?s", sulla: "fs", sui: "mp", sugli: "mp", sulle: "fp",
  col: "ms", coi: "mp",
};
const CK_ART_RE = "(?:il|lo|la|l'|i|gli|le|un|uno|una|un'|del|dello|della|dell'|dei|degli|delle|al|allo|alla|all'|ai|agli|alle|dal|dallo|dalla|dall'|dai|dagli|dalle|nel|nello|nella|nell'|nei|negli|nelle|sul|sullo|sulla|sull'|sui|sugli|sulle|col|coi)";
/** Nomi con una sola forma per i due generi: il lessico spesso ne conosce uno solo ("la supplente"). */
const CK_COMMON_GENDER = /(ista|ante|ente|cida|iatra|ota|ita|ex)$/;
const CK_FUNCTION_WORDS = new Set("il lo la l i gli le un uno una di a da in con su per tra fra e ed o ma che non del dello della dell dei degli delle al allo alla all ai agli alle dal dallo dalla dall dai dagli dalle nel nello nella nell nei negli nelle sul sullo sulla sull sui sugli sulle col coi si se ne mi ti ci vi è sono ha ho hai ogni più poi già ancora".split(" "));
const CK_VOWEL = /^[aeiouàèéìòù]/i;
const CK_IMPURE = /^(s[^aeiouàèéìòù\s]|z|gn|ps|pn|x|y|i[aeouàèéìòù])/i;

const ckStripEnd = (/** @type {string} */ s) => s.trim().replace(/[.!?]+$/, "");
/** Parole di un testo, senza punteggiatura (l'apostrofo resta attaccato alla parola che lo precede: «l'», «un'»). @param {string} s */
const ckWords = (s) => s.match(/[\p{L}\p{N}]+(?:[-'’][\p{L}\p{N}]+)*/gu) ?? [];
/** Articolo (anche contratto) all'inizio di un testo: { art, gn } oppure null. @param {string} s */
function ckLeadingArticle(s) {
  const m = s.trim().toLowerCase().match(new RegExp(`^(${CK_ART_RE})(?=\\s|'|’|$)`));
  if (!m) return null;
  return { art: m[1], gn: CK_ART_GN[/** @type {keyof typeof CK_ART_GN} */ (m[1])] };
}
/** Ultimo articolo prima della fine di `s` (dopo una preposizione o da solo), per quando il nero lo lascia prima dello spazio. @param {string} s */
function ckTrailingArticle(s) {
  const m = s.toLowerCase().match(new RegExp(`(?:^|[\\s(«“"])(${CK_ART_RE})\\s*$`));
  return m ? { art: m[1], gn: CK_ART_GN[/** @type {keyof typeof CK_ART_GN} */ (m[1])] } : null;
}
/** Il nome è a genere comune («supplente», «cantante»)? @param {string} w */
const ckCommonGender = (w) => CK_COMMON_GENDER.test(w.toLowerCase()) && w.length > 4;

/**
 * I controlli sul testo della frase finita, senza sapere come è stata composta: forme degli articoli, apostrofi, preposizioni, punteggiatura.
 * Quello che sta già nei testi di partenza (`inputs`: carta nera e carte bianche) non si segnala: l'ha scritto chi ha fatto la carta.
 * @param {string} plain la frase finita @param {string} [inputs] i testi di partenza, uniti
 * @returns {Finding[]}
 */
export function lintText(plain, inputs = "") {
  /** @type {Finding[]} */
  const out = [];
  const add = (/** @type {string} */ rule, /** @type {number|null} */ slot, /** @type {string} */ msg) =>
    out.push({ rule, level: /** @type {any} */ (CHECK_RULES)[rule].level, slot, msg });
  inputs = inputs.toLowerCase();
  // Le virgolette contengono battute scritte dal giocatore: dentro non si controlla nulla.
  const text = plain.replace(/«[^»]*»|“[^”]*”/g, "Q");
  const had = (/** @type {string} */ s) => inputs.includes(s.toLowerCase());
  const toks = [...text.matchAll(/[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*['’]?/gu)].map((m) => ({ t: m[0], low: m[0].toLowerCase().replace(/’/g, "'"), at: m.index ?? 0 }));

  for (let k = 0; k < toks.length - 1; k++) {
    const a = toks[k], b = toks[k + 1];
    // Un articolo vero è seguito dalla sua parola: «numero uno:» o «l'uno.» non lo sono.
    const gap = text.slice(a.at + a.t.length, b.at);
    if (!/^\s*$/.test(gap) && !(a.low.endsWith("'") && gap === "")) continue;
    const pair = `${a.low} ${b.low}`.replace("' ", "'");
    // Preposizione semplice + articolo: «di il» dev'essere «del».
    if (/^(di|a|da|in|su)$/.test(a.low) && a.t === a.low && /^(il|lo|la|i|gli|le)$/.test(b.low) && !had(pair)) {
      add("preposizione-separata", null, `«${a.t} ${b.t}» dev'essere una parola sola (preposizione articolata).`);
    }
    // Due articoli di fila.
    if (/^(il|lo|la|i|gli|le|un|uno|una)$/.test(a.low) && /^(il|lo|la|i|gli|le|un|uno|una)$/.test(b.low) && !had(pair)) {
      add("articolo-doppio", null, `«${a.t} ${b.t}»: due articoli di fila.`);
    }
    // Preposizione articolata e poi un altro articolo o partitivo: «alle delle iniezioni», «al del tetano», «nel il».
    if (/^(al|allo|alla|all'|ai|agli|alle|del|dello|della|dell'|dei|degli|delle|dal|dallo|dalla|dall'|dai|dagli|dalle|nel|nello|nella|nell'|nei|negli|nelle|sul|sullo|sulla|sull'|sui|sugli|sulle|col|coi)$/.test(a.low)
      && /^(il|lo|la|i|gli|le|un|uno|una|del|dello|della|dell'|dei|degli|delle)$/.test(b.low) && !had(pair)) {
      add("preposizione-articolo-doppio", null, `«${a.t} ${b.t}»: la preposizione ha già l'articolo, ne segue un altro.`);
    }
    // Stessa parola due volte («con con», «di di»).
    if (a.low === b.low && a.low.length > 1 && !/^\d/.test(a.low) && !had(pair) && !/^(ha|ah|no|si|sì|ma|mai|bla|la|na|ta|ci|pa)$/.test(a.low)) {
      add("parola-ripetuta", null, `«${a.t} ${b.t}»: la stessa parola due volte.`);
    }
    // Forma dell'articolo davanti alla parola dopo.
    const nextWord = b.low;
    if (/^[a-zàèéìòù]/.test(nextWord) && !had(pair)) {
      const nr = wordReadings(nextWord, "N");
      const knownNoun = nr.length > 0;
      const plural = knownNoun && nr.every((x) => x[1] === "p");
      const bad = (/** @type {string} */ want) => add("articolo-forma", null, `«${a.t} ${b.t}»: davanti a «${b.t}» ci vuole «${want}».`);
      const startsSpecial = CK_IMPURE.test(nextWord);
      const startsVowel = CK_VOWEL.test(nextWord) && !startsSpecial;
      if (a.low === "il" && (startsSpecial || startsVowel)) bad(startsVowel ? "l'" : "lo");
      else if (a.low === "lo" && !startsSpecial && !startsVowel && /^[a-zàèéìòù]/.test(nextWord) && knownNoun && !isVerbForm(nextWord)) bad("il");
      else if (a.low === "un" && startsSpecial) bad("uno");
      else if (a.low === "uno" && !startsSpecial && knownNoun && !isVerbForm(nextWord)) bad("un");
      else if (a.low === "i" && plural && (startsSpecial || startsVowel)) bad("gli");
      else if (a.low === "gli" && plural && !startsSpecial && !startsVowel) bad("i");
      else if ((a.low === "la" || a.low === "una") && startsVowel && !/^(ex|i[aeou])/.test(nextWord) && knownNoun) bad(a.low === "la" ? "l'" : "un'");
    }
    // Articolo e nome: genere e numero devono coincidere.
    const gn = CK_ART_GN[/** @type {keyof typeof CK_ART_GN} */ (a.low)];
    if (gn && gn[0] !== "?" && !had(pair) && /^[a-zàèéìòù]/.test(b.low) && !CK_FUNCTION_WORDS.has(b.low)) {
      const nr = wordReadings(b.low, "N"), ar = wordReadings(b.low, "A");
      const elided = a.low === "un" && CK_VOWEL.test(b.low) && nr.every((x) => x[0] === "f");   // lo dice già «elisione»
      if (nr.length && !ar.length && !ckCommonGender(b.low) && !nr.includes(gn) && !elided && !isVerbForm(b.low)) {
        // «un'» + maschile, «un» + femminile davanti a vocale, e simili: se il nome ha solo l'altro genere, è un errore.
        const gender = [...new Set(nr.map((x) => x[0]))];
        if (!gender.includes(gn[0]) || !nr.some((x) => x[1] === gn[1])) add("articolo-nome", null, `«${a.t} ${b.t}»: l'articolo è ${gn[0] === "f" ? "femminile" : "maschile"}${gn[1] === "p" ? " plurale" : ""}, il nome no.`);
      }
    }
    // «con» + nome singolare senza articolo.
    if (a.low === "con" && /^[a-zàèéìòù]+$/.test(b.low) && !CK_FUNCTION_WORDS.has(b.low) && !had(`con ${b.low}`)) {
      const nr = wordReadings(b.low, "N"), ar = wordReadings(b.low, "A");
      if (nr.length && !ar.length && nr.every((x) => x[1] === "s") && !isMassNoun(b.low) && !/^\p{Lu}/u.test(b.t)) {
        add("con-senza-articolo", null, `«con ${b.t}»: nome singolare senza articolo. Va bene solo se è voluto.`);
      }
    }
  }
  // Apostrofo: «la amica», «un amica», «un'amico».
  for (const m of text.matchAll(/(^|[\s(])(la|una|un|un'|lo)\s?'?\s*([a-zàèéìòù][\p{L}]*)/giu)) {
    const glued = m[0].includes("'");
    const art = glued && m[2].toLowerCase() === "un" ? "un'" : m[2].toLowerCase(), nxt = m[3].toLowerCase();
    if (had(`${art} ${nxt}`) || had(`${art}${nxt}`)) continue;
    const nr = wordReadings(nxt, "N");
    if (!glued && CK_VOWEL.test(nxt) && !/^(ex|i[aeou])/.test(nxt) && (art === "la" || art === "una" || art === "lo") && nr.length) {
      add("elisione", null, `«${art} ${nxt}»: davanti a vocale ci vuole «${art === "una" ? "un'" : "l'"}».`);
    } else if (!glued && art === "un" && CK_VOWEL.test(nxt) && nr.length && nr.every((x) => x[0] === "f")) {
      add("elisione", null, `«un ${nxt}»: è femminile, ci vuole «un'${nxt}».`);
    } else if (glued && art === "un'" && nr.length && nr.every((x) => x[0] === "m") && !ckCommonGender(nxt)) {
      add("elisione", null, `«un'${nxt}»: «${nxt}» è maschile, ci vuole «un ${nxt}».`);
    }
  }
  // Punteggiatura e spazi.
  if (/ {2,}/.test(plain) && !had("  ")) add("punteggiatura", null, "Due spazi di fila.");
  if (/\s[,;:!?]/.test(text) && !had(" ,") && !had(" !") && !had(" ?")) add("punteggiatura", null, "Spazio prima di una virgola o di un segno di punteggiatura.");
  if (/[,;:](?=\p{L})/u.test(text)) add("punteggiatura", null, "Manca lo spazio dopo la virgola.");
  if (/([,;:])\1|\.{4,}/.test(text) && !had(",,")) add("punteggiatura", null, "Punteggiatura doppia.");
  for (const m of text.matchAll(/([.!?])\s+(\p{Ll}\p{L}*)/gu)) {
    const before = text.slice(0, m.index);
    const lastWord = (before.match(/[\p{L}.]+$/u) || [""])[0];
    if (/^(prof|dott|dr|sig|sigg|ing|avv|es|ecc|etc|n|cap|pag|art|ca|s\.r\.l|s\.p\.a)$/i.test(lastWord.replace(/\.$/, "")) || /^\p{Lu}(\.\p{Lu})+$/u.test(lastWord)) continue;
    if (/\.\p{L}\.$/u.test(lastWord)) continue;
    add("maiuscola-dopo-punto", null, `Dopo «${m[1]}» la frase continua con «${m[2]}» minuscolo.`);
  }
  return out;
}

/**
 * Controlla la frase composta da una carta nera e dalle carte bianche.
 * @param {string} blackText il testo della carta nera, con gli spazi `____`
 * @param {(string|null|undefined)[]} whites i testi delle carte bianche, uno per spazio
 * @param {(string|null|undefined)[]} [families] la famiglia di ogni carta bianca, se la si conosce (altrimenti si calcola dal testo)
 * @returns {Finding[]}
 */
export function checkSentence(blackText, whites, families = []) {
  /** @type {Finding[]} */
  const out = [];
  const add = (/** @type {string} */ rule, /** @type {number|null} */ slot, /** @type {string} */ msg) =>
    out.push({ rule, level: /** @type {any} */ (CHECK_RULES)[rule].level, slot, msg });
  const segs = fillSentence(blackText, whites);
  const plain = sentencePlain(blackText, whites);
  const inputs = [blackText, ...whites.map((w) => w ?? "")].join(" \n ").toLowerCase();
  const accepts = blankAccepts(blackText);

  whites.forEach((w, i) => {
    if (w == null || !String(w).trim()) return;
    const raw = ckStripEnd(String(w));
    const wordSeg = segs.find((x) => x.t === "word" && x.i === i);
    if (!wordSeg || wordSeg.t !== "word") return;
    const idx = segs.indexOf(wordSeg);
    const prev = segs[idx - 1];
    const before = prev && prev.t === "text" ? prev.v : "";
    const phrase = wordSeg.v;
    const rawWords = ckWords(raw);
    // Un nome proprio vero: una persona o un'entità in elenco, oppure poche parole tutte maiuscole («Lady Gaga»). Una frase che comincia con una
    // parola maiuscola ma continua in minuscolo («Post-it passivi aggressivi») è un nome comune.
    const capsOnly = rawWords.length <= 4 && rawWords.every((t) => /^\p{Lu}|^\d/u.test(t) || CK_FUNCTION_WORDS.has(t.toLowerCase()));
    const proper = isBareName(raw) || (isProperName(raw) && capsOnly);
    const cardArt = ckLeadingArticle(raw);

    // Famiglia: la carta bianca entra in questo spazio nel gioco?
    const fam = families[i] ?? familyOf(String(w));
    if (accepts[i] && fam && !accepts[i].includes(fam)) add("famiglia-non-prevista", i, `«${raw}» è una carta «${fam}»: nel gioco non uscirebbe in questo spazio.`);

    // Articolo che la frase mette davanti alla risposta: il suo o quello rimasto nel testo della carta nera.
    const outArt = ckLeadingArticle(phrase) ?? ckTrailingArticle(before);

    // Il genere della carta è cambiato?
    if (cardArt && outArt && cardArt.gn[0] !== "?" && outArt.gn[0] !== "?" && cardArt.gn[0] !== outArt.gn[0]) {
      add("genere-cambiato", i, `La carta dice «${cardArt.art}», la frase «${outArt.art}»: il motore ha cambiato il genere.`);
    }

    // Un nome proprio non vuole l'articolo.
    if (proper && !cardArt && outArt && outArt.gn) {
      add("articolo-nome-proprio", i, `«${raw}» sembra un nome proprio, ma davanti c'è «${outArt.art}».`);
    }

    // Le maiuscole dei nomi restano com'erano; nessuna parola sparisce.
    const nextSeg = segs[idx + 1];
    const outTokens = ckWords(phrase + " " + (nextSeg && nextSeg.t === "text" ? nextSeg.v : ""));
    // «l'amico» vale anche come «amico»: l'elisione non toglie la parola.
    const outAll = outTokens.flatMap((t) => (/['’]/.test(t) ? [t, ...t.split(/['’]/).filter(Boolean)] : [t]));
    const outSet = new Set(outAll);
    const outLow = new Set(outAll.map((t) => t.toLowerCase()));
    // «L'ex» vale «ex»: l'articolo elisso non è una parola della carta.
    const rawTokens = rawWords.flatMap((t) => (/['’]/.test(t) ? t.split(/['’]/).filter(Boolean).filter((x) => x.length > 1) : [t]));
    rawTokens.forEach((t, k) => {
      const low = t.toLowerCase();
      if (/^\d/.test(t) || CK_FUNCTION_WORDS.has(low.replace(/['’]$/, ""))) return;
      const capital = /^\p{Lu}/u.test(t) && !/^\p{Lu}+$/u.test(t);
      if (capital && (k > 0 || proper)) {
        if (outSet.has(t)) return;
        if (outLow.has(low)) add(proper ? "maiuscola-persa" : "maiuscola-abbassata", i, `«${t}» ha perso la maiuscola (nella frase: «${outAll.find((x) => x.toLowerCase() === low)}»).`);
        else if (![...outLow].some((o) => o.startsWith(low.slice(0, Math.max(3, low.length - 2))))) add("parola-persa", i, `«${t}» non c'è più nella frase.`);
        else add(proper ? "maiuscola-persa" : "maiuscola-abbassata", i, `«${t}» è stata cambiata (nella frase: «${[...outLow].find((o) => o.startsWith(low.slice(0, Math.max(3, low.length - 2))))}»).`);
        return;
      }
      if (low.length < 4 || outLow.has(low)) return;
      const stem = low.slice(0, Math.max(3, low.length - 2));
      if (![...outLow].some((o) => o.startsWith(stem))) add("parola-persa", i, `«${t}» non c'è più nella frase.`);
    });
  });

  out.push(...lintText(plain, inputs));
  // Una voce per regola e testo: niente doppioni.
  const seen = new Set();
  return out.filter((f) => { const key = `${f.rule}|${f.slot}|${f.msg}`; if (seen.has(key)) return false; seen.add(key); return true; })
    .sort((x, y) => CHECK_LEVELS.indexOf(x.level) - CHECK_LEVELS.indexOf(y.level));
}

/** Compone la frase e la controlla in un colpo solo: quello che serve a chi la mostra. @param {string} blackText @param {(string|null|undefined)[]} whites */
export function analyzeSentence(blackText, whites, families = []) {
  const segs = fillSentence(blackText, whites);
  return { segs, plain: sentencePlain(blackText, whites), findings: checkSentence(blackText, whites, families) };
}

/**
 * Passa in rassegna una carta nera con molte carte bianche (tutte le combinazioni con uno spazio, o a campione per quelle con più spazi).
 * @param {string} blackText @param {{id?: string, text: string, family?: string}[]} whitePool
 * @param {{onlyCompatible?: boolean, limit?: number}} [opts] onlyCompatible: solo le bianche che il gioco potrebbe davvero mettere in quello spazio
 * @returns {{checked: number, hits: {white: {id?: string, text: string}, findings: Finding[]}[]}}
 */
export function sweepBlack(blackText, whitePool, { onlyCompatible = true, limit = 0 } = {}) {
  const k = blackText.split("____").length - 1;
  const acc = blankAccepts(blackText);
  const hits = [];
  let checked = 0;
  for (const w of whitePool) {
    if (k !== 1) break;
    const fam = w.family ?? familyOf(w.text);
    if (onlyCompatible && acc[0] && !acc[0].includes(fam)) continue;
    checked++;
    const f = checkSentence(blackText, [w.text], [fam]).filter((x) => x.level !== "nota");
    if (f.length) { hits.push({ white: w, findings: f }); if (limit && hits.length >= limit) break; }
  }
  return { checked, hits };
}
