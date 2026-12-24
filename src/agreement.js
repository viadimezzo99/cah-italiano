// Anteprima della frase: inserisce la carta bianca nello spazio e aggiusta
// articoli e preposizioni articolate in base a genere e numero della risposta.
// Euristica per l'italiano: non è un parser. Dove non è sicura, lascia il testo com'è.


// Lessico (Morph-it!, LGPL) e tabella delle reggenze dei verbi (data/reggenze.json).
// In pagina sono variabili globali; nei test vengono caricate da file.
const LEX_DB = typeof LEX !== "undefined" ? LEX : (globalThis.LEX || {});
const UD_NOMI_DB = typeof UD_NOMI !== "undefined" ? UD_NOMI : (globalThis.UD_NOMI || {});
const REGGENZE_DB = typeof REGGENZE !== "undefined" ? REGGENZE : (globalThis.REGGENZE || {});
// Nomi propri che il lessico conosce come parole comuni: non prendono articolo.
// Verbi all'indicativo, terza persona: forma -> [lemma, modo, tempo, numero] (Morph-it!).
const VERBS3_DB = typeof VERBS3 !== "undefined" ? VERBS3 : (globalThis.VERBS3 || {});
/** @type {Map<string, string>|null} */
let VERB_INV = null;
// Stessa forma verbale (lemma, tempo) con il numero richiesto dal soggetto.
function verbAgree(word, num) {
  if (!VERB_INV) {
    const inv = new Map();
    for (const [form, list] of Object.entries(VERBS3_DB)) {
      for (const [lemma, , tense, n] of list) inv.set(`${lemma}|${tense}|${n}`, form);
    }
    VERB_INV = inv;
  }
  const low = word.toLowerCase();
  const e = (VERBS3_DB[low] || [])[0];
  if (!e) return null;
  const [lemma, , tense, cur] = e;
  if (cur === num) return null;
  const f = VERB_INV.get(`${lemma}|${tense}|${num}`);
  if (!f) return null;
  const form = f === "é" ? "è" : f;   // il lessico ha anche «é» (accento acuto): in italiano si scrive «è»
  return /^\p{Lu}/u.test(word) ? form.charAt(0).toUpperCase() + form.slice(1) : form;
}

// Flessione: lemma -> forme di nomi e aggettivi per genere e numero (Morph-it!).
const INFLECT_DB = typeof INFLECT !== "undefined" ? INFLECT : (globalThis.INFLECT || {});
/** Una forma del lessico: lemma, categoria (N/A), genere (m/f), numero (s/p). */
/** @typedef {{lemma:string, cat:string, g:string, n:string}} FormEntry */
/** @type {Map<string, FormEntry[]>|null} */
let FORM_INDEX = null;
/** @returns {Map<string, FormEntry[]>} */
function formIndex() {
  if (FORM_INDEX) return FORM_INDEX;
  /** @type {Map<string, FormEntry[]>} */
  const index = new Map();
  for (const [lemma, cats] of Object.entries(INFLECT_DB)) {
    for (const cat of ["N", "A"]) {
      const forms = cats[cat];
      if (!forms) continue;
      for (const [gn, list] of Object.entries(forms)) {
        for (const f of list) {
          let list2 = index.get(f);
          if (!list2) index.set(f, (list2 = []));
          list2.push({ lemma, cat, g: gn[0], n: gn[1] });
        }
      }
    }
  }
  FORM_INDEX = index;
  return index;
}
// Forma di un lemma per genere e numero, senza superlativi (-issimo/-issima).
function pickForm(lemma, cat, g, n) {
  const list = INFLECT_DB[lemma] && INFLECT_DB[lemma][cat] && INFLECT_DB[lemma][cat][g + n];
  if (!list || !list.length) return null;
  return list.find((f) => !/issim/.test(f)) ?? list[0];
}
const PROPER_OVERRIDE = new Set(["fortnite", "minecraft", "tetris", "dante", "petrarca", "boccaccio", "caravaggio", "raffaello", "michelangelo", "giotto", "botticelli", "battiato", "battisti", "naruto", "rambo", "bop", "babbo", "dio", "hitler", "maometto", "gandhi", "skeletor", "robocop", "scientology", "nickelback", "gengis", "obama", "reagan", "sean", "keanu", "tom", "lady", "natalie", "kim", "sarah", "michael", "barack", "shaquille", "britney", "stephen", "christopher", "nicolas", "martin", "arnold", "hulk", "darth", "mr", "totò", "dario", "gigi", "benny", "justin", "giorgio", "christian", "giuliano", "bruno", "diego", "winx", "batman", "platinette", "kitekat", "mosè", "messico", "francia", "spagna", "italia", "russia", "america", "cina", "giappone", "germania", "inghilterra", "egitto", "brasile", "india", "canada", "londra", "parigi", "roma",
  // Nomi propri che iniziano una carta e il lessico non conosce (le carte del gioco), più qualche nome noto per le carte personali.
  "auschwitz", "mac", "psyco", "schiaccianoci", "pacman", "oompaloompa", "makeawish", "euphoria", "hustle", "rufis", "trump", "biden", "putin", "zelensky", "meloni", "salvini", "renzi", "draghi", "mussolini", "napoleone",
  "garibaldi", "beyoncé", "rihanna", "eminem", "shakira", "ligabue", "jovanotti", "pausini", "fedez", "ferragni", "belen", "cristo", "allah", "buddha", "zeus", "satana", "lucifero",
  "topolino", "paperino", "pluto", "superman", "spiderman", "wolverine", "goku", "pikachu", "sonic", "zelda", "yoda", "chewbacca", "gandalf", "frodo", "voldemort", "dumbledore",
  "shrek", "simba", "lunchables", "eminflex", "world", "nutella", "kellogg's", "warcraft", "vodafone", "netflix", "google", "facebook", "instagram", "tiktok", "amazon", "ikea", "nokia", "samsung", "apple", "microsoft", "starbucks", "coca-cola", "pepsi"]);

// La h iniziale è muta in italiano: "l'herpes", "l'hotel", "un hobby".
// Nomi invariabili che, soli su una carta ("Gay."), sono plurali: "ai gay", non "al gay".
const PLURAL_BY_DEFAULT = new Set(["gay", "hutu", "tutsi", "amish", "hipster", "nerd", "boomer", "zoomer", "millennial", "scout", "vip"]);
const VOWEL = /^[aeiouàèéìòùh]/i;
// Parole che richiedono "lo/uno/gli" davanti (s+consonante, z, gn, ps, x, y, i+vocale).
const IMPURE = /^(s[^aeiouàèéìòù\s]|z|gn|ps|x|y|i[aeouàèéìòù])/i;
const SINGULAR_IN_I = new Set(["analisi", "crisi", "tesi", "ipotesi", "sintesi", "noi"]);
const INFINITIVE = /(are|ere|ire|arsi|ersi|irsi)$/i;
// Parole in -are/-ere/-ire che sono nomi, non verbi.
const NOUN_IN_ERE = new Set(["padre", "madre", "mare", "cenere", "sere"]);
// Una risposta che inizia con un infinito ("Essere ricco", "Covare un uovo") è un'azione, non un sintagma nominale.
// Infinito con i pronomi attaccati: "farsela" (far + sela), "spassarsela", "tirarlo", "pulirle", "cagarsene".
const CLITIC_TAIL = /^(.*?(?:ar|er|ir|or|ur))(sela|selo|seli|sele|sene|cela|celo|cele|celi|mela|melo|mele|meli|tela|telo|tele|teli|vela|velo|si|ci|mi|ti|vi|ne|lo|la|li|le|gli)$/;
// Infiniti troncati: "Far cadere", "Aver paura", "Dar fastidio".
const APOCOPATED = new Set(["far", "dar", "star", "dir", "por", "trar", "aver", "esser", "poter", "voler", "saper", "dover", "veder", "andar", "venir", "tener", "sentir", "dormir", "uscir", "morir"]);
/** @type {Set<string>|null} */
let VERB_LEMMAS = null;
const verbLemmas = () => {
  if (!VERB_LEMMAS) {
    VERB_LEMMAS = new Set();
    for (const list of Object.values(VERBS3_DB)) for (const e of list) VERB_LEMMAS.add(e[0]);
  }
  return VERB_LEMMAS;
};
/** Vero se la parola è un infinito, anche con i pronomi attaccati. @param {string} word */
export function isInfinitiveWord(word) {
  const w = word.toLowerCase().replace(/[^\p{L}']/gu, "");
  if (!w || NOUN_IN_ERE.has(w)) return false;
  if (INFINITIVE.test(w) || APOCOPATED.has(w)) return true;
  const m = w.match(CLITIC_TAIL);
  if (!m) return false;
  // "parti" non è "pare" + "ti": la base (con la -e) deve essere un verbo del lessico.
  const base = m[1] + "e";
  return verbLemmas().has(base) || /^(far|dar|star|dir|por|trar)$/.test(m[1]);
}
function isInfinitivePhrase(words) {
  return isInfinitiveWord(words[0]);
}

const ART = {
  il: { g: "m", n: "s" }, lo: { g: "m", n: "s" }, "l'": { g: "m", n: "s" }, la: { g: "f", n: "s" },
  i: { g: "m", n: "p" }, gli: { g: "m", n: "p" }, le: { g: "f", n: "p" },
  un: { g: "m", n: "s" }, uno: { g: "m", n: "s" }, "un'": { g: "f", n: "s" }, una: { g: "f", n: "s" },
};

// Preposizioni articolate: [preposizione, articolo] -> forma unita.
const CONTRACT = {
  di: { il: "del", lo: "dello", "l'": "dell'", la: "della", i: "dei", gli: "degli", le: "delle" },
  a: { il: "al", lo: "allo", "l'": "all'", la: "alla", i: "ai", gli: "agli", le: "alle" },
  da: { il: "dal", lo: "dallo", "l'": "dall'", la: "dalla", i: "dai", gli: "dagli", le: "dalle" },
  in: { il: "nel", lo: "nello", "l'": "nell'", la: "nella", i: "nei", gli: "negli", le: "nelle" },
  su: { il: "sul", lo: "sullo", "l'": "sull'", la: "sulla", i: "sui", gli: "sugli", le: "sulle" },
};
const UNCONTRACT = {};
for (const [prep, forms] of Object.entries(CONTRACT)) {
  for (const [art, joined] of Object.entries(forms)) UNCONTRACT[joined] = { prep, art };
}

// Genere e numero possibili di una forma come nome (cat "N") o aggettivo ("A"), dal lessico: insieme di "ms", "fp"...
/** @param {string} tok @param {"N"|"A"} cat */
function readings(tok, cat) {
  const key = normTok(tok);
  const set = baseReadings(key, cat);
  // Plurale di un nome che il lessico non ha, ma di cui conosce il singolare: "capre" (capra), "amiche" (amica).
  if (cat === "N" && !set.size && !(LEX_DB[key] || []).length && key.length >= 4) {
    const cands = [];
    if (key.endsWith("e")) cands.push([key.slice(0, -1) + "a", "f"]);
    if (key.endsWith("i")) cands.push([key.slice(0, -1) + "o", "m"], [key.slice(0, -1) + "e", ""]);
    if (key.endsWith("chi")) cands.push([key.slice(0, -3) + "co", "m"]);
    if (key.endsWith("ghi")) cands.push([key.slice(0, -3) + "go", "m"]);
    for (const [sg, g] of cands) {
      const hit = [...baseReadings(sg, "N")].find((c) => c[1] === "s" && (!g || c[0] === g));
      if (hit) { set.add(hit[0] + "p"); break; }
    }
  }
  // Participio regolare che il lessico non ha ("attorcigliate"): la desinenza dice genere e numero.
  if (cat === "A" && !set.size && !(LEX_DB[key] || []).length && /^\p{L}{3,}(at|it|ut)[aeio]$/u.test(key)) set.add(({ a: "fs", e: "fp", i: "mp", o: "ms" })[key.slice(-1)]);
  return set;
}
const NP_STOP = /^(di|a|da|in|su|con|per|tra|fra|che|e|ed|o|ma|come|se|quando|mentre|dopo|prima|senza|contro|sotto|sopra|davanti|dietro|durante|verso|del|dello|della|dell'|dei|degli|delle|al|allo|alla|all'|ai|agli|alle|nel|nella|nello|nei|negli|nelle)$/;
/** Letture di una forma nel lessico (INFLECT e LEX), senza indovinare. @param {string} key @param {"N"|"A"} cat */
function baseReadings(key, cat) {
  const set = new Set((formIndex().get(key) || []).filter((x) => x.cat === cat).map((x) => x.g + x.n));
  for (const c of LEX_DB[key] || []) if (c[0] === cat && c.length === 3) set.add(c[1] + c[2]);
  return set;
}
/** Genere e numero del sintagma nominale: il nome dà le possibilità, gli aggettivi che lo accompagnano le restringono
 *  ("molle ... attorcigliate": il nome è plurale femminile, non l'aggettivo singolare "molle").
 *  @param {string[]} tokens @returns {{g:string, n:string, hi:number}|null} */
function solveNounPhrase(tokens) {
  const hi = headIndex(tokens);
  if (hi < 0) return null;
  let cands = [...readings(tokens[hi], "N")];
  if (!cands.length) return null;
  for (let k = 0; k < tokens.length; k++) {
    if (k === hi) continue;
    const t = normTok(tokens[k]);
    if (!t) continue;
    if (k > hi && NP_STOP.test(t)) break;
    const ar = readings(t, "A");
    if (!ar.size || readings(t, "N").size) continue;   // vincolano solo gli aggettivi puri
    const inter = cands.filter((c) => ar.has(c));
    if (inter.length) cands = inter;
  }
  const sing = cands.filter((c) => c[1] === "s");
  const pool = sing.length ? sing : cands;
  const headLower = normTok(tokens[hi]);
  // Parole in -a e in -e con entrambi i generi (voce, chiave...): il femminile, salvo che un aggettivo dica maschile.
  const preferF = (headLower.endsWith("a") || headLower.endsWith("e")) && pool.some((c) => c[0] === "f");
  const pick = pool.find((c) => (preferF ? c[0] === "f" : c[0] === "m")) || pool[0];
  return { g: pick[0], n: pick[1], hi };
}

// Quantificatori, numerali e determinanti: dicono numero (e genere) della risposta prima ancora del nome.
const NUM_WORDS = /^(due|tre|quattro|cinque|sei|sette|otto|nove|dieci|undici|dodici|tredici|quindici|venti|trenta|quaranta|cinquanta|sessanta|settanta|ottanta|novanta|cento|duecento|mille)$/i;
const QUANT_MP = /^(alcuni|molti|tanti|pochi|troppi|parecchi|tutti|diversi|numerosi|vari|altri|certi|quanti)$/i;
const QUANT_FP = /^(alcune|molte|tante|poche|troppe|parecchie|tutte|diverse|numerose|varie|altre|certe|quante)$/i;
const QUANT_SG = /^(troppo|troppa|molto|molta|poco|poca|tanto|tanta|parecchio|parecchia|abbastanza)$/i;
const DET_FORMS = (() => {
  /** @type {Record<string, {g:string, n:string}>} */
  const t = {};
  const fams = [["questo", "questa", "questi", "queste"], ["quel", "quella", "quei", "quelle"], ["mio", "mia", "miei", "mie"], ["tuo", "tua", "tuoi", "tue"],
    ["suo", "sua", "suoi", "sue"], ["nostro", "nostra", "nostri", "nostre"], ["vostro", "vostra", "vostri", "vostre"]];
  for (const f of fams) { t[f[0]] = { g: "m", n: "s" }; t[f[1]] = { g: "f", n: "s" }; t[f[2]] = { g: "m", n: "p" }; t[f[3]] = { g: "f", n: "p" }; }
  Object.assign(t, { quello: { g: "m", n: "s" }, quegli: { g: "m", n: "p" }, nessuno: { g: "m", n: "s" }, nessun: { g: "m", n: "s" }, nessuna: { g: "f", n: "s" } });
  return t;
})();

// Genere e numero della risposta, dalla prima parola (articolo o nome).
export function whiteAgreement(text) {
  // Numero in cifre ("72 vergini", "141.078 anni di carcere"): le cifre non sono lettere, quindi si leggono prima di scartarle. Solo "1" è singolare.
  const digits = text.trim().match(/^(\d[\d.,]*)\s+(\p{L}.*)$/u);
  if (digits) return { g: nounOf(digits[2])?.g ?? "m", n: Number(digits[1].replace(/\./g, "").replace(",", ".")) === 1 ? "s" : "p" };
  const words = text.replace(/[^\p{L}'\s-]/gu, " ").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return null;
  const first = words[0].toLowerCase();
  // Parola singola nota come nome nei corpora annotati (solo train): la forma più frequente vince, anche se assomiglia a un infinito ("potere").
  if (words.length === 1 && PLURAL_BY_DEFAULT.has(first)) return { g: "m", n: "p" };
  if (words.length === 1 && UD_NOMI_DB[first]) {
    const best = Object.entries(UD_NOMI_DB[first]).sort((a, b) => b[1] - a[1])[0][0];
    return { g: best[0], n: best[1] };
  }
  if (isInfinitivePhrase(words)) return null;
  // "l'" non dice il genere: lo prendo dal nome che segue; "un'" è sempre femminile singolare.
  if (/^l'/.test(first)) { const info = nounOf(words[0].slice(2)); return info ? { g: info.g, n: info.n } : { g: "m", n: "s" }; }
  if (/^un'/.test(first)) return { g: "f", n: "s" };
  if (ART[first]) return { ...ART[first] };
  if (words.length > 1) {
    // Partitivo e determinanti: dicono genere e numero senza guardare il nome ("delle api", "due nani", "questi sandali").
    const rest = words.slice(1).join(" ");
    if (first === "dei" || first === "degli") return { g: "m", n: "p" };
    if (first === "delle") return { g: "f", n: "p" };
    if (first === "del" || first === "dello") return { g: "m", n: "s" };
    if (first === "della") return { g: "f", n: "s" };
    if (/^dell'/.test(first)) { const i2 = nounOf(first.slice(5)); return { g: i2?.g ?? "m", n: "s" }; }
    if (DET_FORMS[first]) return { ...DET_FORMS[first] };
    if (QUANT_MP.test(first)) return { g: "m", n: "p" };
    if (QUANT_FP.test(first)) return { g: "f", n: "p" };
    if (NUM_WORDS.test(first) || (/^\d+$/.test(first) && Number(first) > 1)) return { g: nounOf(rest)?.g ?? "m", n: "p" };
    if (/^(ogni|qualche)$/.test(first)) return { g: nounOf(rest)?.g ?? "m", n: "s" };
    if (QUANT_SG.test(first)) return { g: /a$/i.test(first) ? "f" : (nounOf(rest)?.g ?? "m"), n: "s" };
    // Il nome e i suoi aggettivi, insieme.
    const np = nounOf(text);
    if (np) return { g: np.g, n: np.n };
  }
  // Il lessico conosce numero e genere della parola: più affidabile di qualunque regola sulla desinenza.
  const lexN = (LEX_DB[first] || []).filter((c) => c.startsWith("N"));
  if (lexN.length) {
    const pool = lexN.filter((c) => c.endsWith("s")).length ? lexN.filter((c) => c.endsWith("s")) : lexN;
    const pick = (first.endsWith("a") && pool.find((c) => c[1] === "f")) || pool.find((c) => c[1] === "m") || pool[0];
    return { g: pick[1], n: pick[2] };
  }
  if (SINGULAR_IN_I.has(first)) return { g: null, n: "s" };
  if (/(zione|sione|tà|ù)$/.test(first) || /a$/.test(first)) return { g: "f", n: "s" };
  if (/o$/.test(first)) return { g: "m", n: "s" };
  if (/i$/.test(first)) return { g: null, n: "p" };
  if (/[^aeiouàèéìòù]$/.test(first)) return { g: "m", n: "s" }; // festival, sport, bar: quasi tutti maschili
  return null;
}

function defForm(g, n, next, prep) {
  const gender = g ?? "m";
  let form;
  if (n === "s" && gender === "m") form = VOWEL.test(next) ? "l'" : IMPURE.test(next) ? "lo" : "il";
  else if (n === "s") form = VOWEL.test(next) ? "l'" : "la";
  else if (gender === "f") form = "le";
  else form = VOWEL.test(next) || IMPURE.test(next) ? "gli" : "i";
  return prep ? CONTRACT[prep][form] : form;
}

function indefForm(g, n, next) {
  const gender = g ?? "m";
  if (n === "s") {
    if (gender === "f") return VOWEL.test(next) ? "un'" : "una";
    return IMPURE.test(next) ? "uno" : "un";
  }
  if (gender === "f") return "delle";
  return VOWEL.test(next) || IMPURE.test(next) ? "degli" : "dei";
}

function matchMirror(s, c) {
  return s[0] === s[0].toUpperCase() && s[0] !== s[0].toLowerCase() ? c[0].toUpperCase() + c.slice(1) : c;
}

/** Titoli religiosi che il nome proprio porta con la maiuscola e senza articolo: «a Papa Francesco», «è Madre Teresa», «con Don Matteo». */
const SACRED_TITLE = /^(papa|madre|padre|don|san|sant|santa|suor|frate|fra|monsignor)$/;

/** Parole che il lessico non conosce ma che nel mazzo sono nomi comuni (plurali), non persone. */
const COMMON_UNKNOWN = new Set(["skibidiboppi"]);

// ---------------------------------------------------------------------------------------------------------------
// Nomi di persona. Sulle carte la prima lettera è sempre maiuscola, quindi la maiuscola da sola non dice nulla: lo dicono un nome di battesimo
// o un titolo seguiti da un cognome in maiuscolo ("Barbara Palombelli", "Eros Ramazzotti", "Mister Bean", "Leonardo da Vinci", "Maria De Filippi").
// Una persona non prende articolo e tiene le sue maiuscole, anche quando il suo nome di battesimo
// è nel lessico come nome comune ("Barbara" = barbara, "Romano" = romano, "Marco" = marco, "Eros" = eros).
const FIRST_NAMES_F = new Set("adriana agnese alba alessandra alice amalia anna annalisa antonella aurora barbara beatrice bianca camilla carla carlotta carolina caterina cecilia chiara claudia clara cristina daniela debora delia diana donatella elena eleonora elisa elisabetta emanuela emma enrica erika eva fabiana federica filomena fiorella flavia francesca gabriella gemma giada gina gioia giorgia giovanna giulia giuliana gloria grazia graziella ilaria ilary irene isabella jessica katia laura lella letizia lia lidia liliana lina lisa loredana lorena luana lucia luciana ludovica luisa manuela mara margherita maria mariangela marina marisa marta martina maura melissa michela milena mirella monica nadia natalia nicoletta noemi olga orietta ornella paola patrizia pia raffaella rita roberta romina rosa rosalia rosanna rosaria rosella rosetta rosy sabrina samantha sandra sara serena silvia simona sofia sonia stefania stella susanna tania tiziana teresa valentina valeria vanessa vanna vera veronica viola virginia vittoria wanda wanna zaira angela angelina ariana britney beyoncé demi diane emily hannah hillary jennifer julia katy kendall khloé kylie lady lucy margaret marilyn mary meghan michelle miley natalie nicole oprah pamela rihanna sarah scarlett selena sharon shakira taylor uma kate belen cleopatra giada".split(/\s+/));
const FIRST_NAMES = new Set([...FIRST_NAMES_F, ..."alessandro andrea antonio angelo alberto aldo alfredo amedeo armando arturo attilio augusto beppe bruno carlo carmelo cesare christian ciro claudio corrado cosimo cristian cristiano damiano daniele dario davide diego dino domenico edoardo elio emanuele emilio enrico enzo eros ettore ezio fabio fabrizio federico felice ferdinando fernando filippo flavio francesco franco fulvio gabriele gaetano gennaro gerardo gianluca gianni gianfranco giacomo gigi gino giorgio giovanni giulio giuseppe giusto guido gustavo ignazio italo ivan jacopo lamberto leonardo leone lino lorenzo luca luciano lucio luigi manuel marcello marco mario marino mariano massimo matteo mattia mauro maurizio michele mirko nicola nicolò nino orazio oreste oscar osvaldo pasquale patrizio paolo piero pietro pino pio pippo raffaele renato renzo riccardo roberto rocco rodolfo romano romeo romolo rosario ruggero salvatore sandro santo saverio sebastiano sergio silvano silvio simone stefano tommaso tonino tullio ugo umberto valerio valentino vincenzo virgilio vito vittorio walter zeno al adolf adolfo albert alex alexander alan andy arnold ashton barack ben benjamin benny bill billie bob brad bruce bud cameron charles charlie chuck clint daniel david denzel donald dwayne eddie elon elvis eric freddie george harrison harry han hugh jack jackie james jason jeff jim joe john johnny jordan justin keanu kevin kanye larry lionel mark matt michael mick mike morgan neil nicolas noah orlando pablo patrick paul peter rafael ricky robert robin ronald rowan russell ryan sean silvester stanley stephen steve sylvester ted thomas tim tom tony vin vladimir walt will william winston woody zlatan wolfgang ludwig johann gesù totò mosè giosuè elia enea papà mamma".split(/\s+/)]);
const PERSON_TITLE = new Set("mister mr mrs miss sir lord mastro capitan capitano babbo don suor fra frate san sant santa padre madre papa monsignor mons".split(/\s+/));
/** Cognomi che cominciano con una particella ("Di Maio", "De Niro", "Del Piero", "Della Valle", "Al Bano"). */
const SURNAME_PARTICLE = /^(di|de|del|della|dello|dei|degli|dal|dalla|van|von|der|mc|mac)$/i;
/** Particella in minuscolo in mezzo al nome ("Leonardo da Vinci", "Fabrizio de André", "Ludwig van Beethoven"). */
const MID_PARTICLE = /^(da|de|di|del|della|dello|dei|degli|dal|dalla|van|von|der|den|el|bin|ibn)$/;
/** Posizione del cognome dopo il nome di battesimo o il titolo, saltando le particelle in minuscolo; -1 se non c'è. @param {string[]} words */
function surnameIndex(words) {
  let k = 1;
  while (k < words.length && k < 3 && MID_PARTICLE.test(words[k])) k++;
  const w = words[k] || "";
  return /^\p{Lu}/u.test(w) || /^d'\p{Lu}/u.test(w) ? k : -1;
}
/** Nomi propri a più parole che non prendono articolo e che le maiuscole da sole non fanno riconoscere (programmi, partiti, luoghi, marchi). */
const BARE_ENTITIES = new Set(["forza italia", "fratelli d'italia", "game of thrones", "striscia la notizia", "porta a porta", "quarto grado", "mattino cinque",
  "domenica in", "affari tuoi", "uomini e donne", "chi l'ha visto", "che tempo che fa", "palazzo chigi", "palazzo madama", "sfera ebbasta", "ape piaggio",
  "fiesta ferrero", "ferrero rocher", "kinder bueno", "coca cola", "red bull", "tik tok", "only fans", "super mario", "hello kitty", "peppa pig", "winnie pooh",
  "mickey mouse", "donald duck", "paperon de' paperoni", "zio paperone", "capitan uncino", "capitan america", "iron man", "spider man", "wonder woman", "harry potter",
  "sailor moon", "kung fu panda", "babbo natale", "santa claus", "gesù bambino", "madre natura", "cenerentola", "biancaneve", "pollicino"]);
/** La risposta comincia con il nome di una persona (nome di battesimo o titolo + cognome, oppure cognome con particella), o è un nome proprio in elenco?
 *  @param {string} text */
export function isBareName(text) {
  const words = text.trim().replace(/[.!?,;:]+$/, "").split(/\s+/);
  if (BARE_ENTITIES.has(words.join(" ").toLowerCase())) return true;
  const w0 = words[0] || "";
  if (words.length < 2 || !/^\p{Lu}/u.test(w0) || ART[w0.toLowerCase()] || /^(l'|un')/i.test(w0)) return false;
  const low0 = w0.replace(/[^\p{L}]/gu, "").toLowerCase();
  const k = surnameIndex(words);
  if (k < 0) return false;
  if (FIRST_NAMES.has(low0) || PERSON_TITLE.has(low0) || PROPER_OVERRIDE.has(low0)) return true;
  return k === 1 && SURNAME_PARTICLE.test(low0);
}

/** Marchio con maiuscola interna ("WhatsApp", "SpongeBob", "PlayStation", "iPhone"): resta com'è scritto e non prende articolo. @param {string} w */
const isCamelBrand = (w) => /^[\p{L}\d]*\p{Ll}\p{Lu}[\p{L}\d]*$/u.test(w.replace(/[.!?,;:]+$/, ""));

/** Nomi propri a più parole che vogliono l'articolo e che il lessico, da soli, abbasserebbero ("Stati Uniti" → «gli stati uniti»).
 *  Se la carta non lo ha già, lo aggiungo prima di ogni altra fase: il resto del motore lo tratta come un articolo scritto dalla carta. */
const ENTITY_ARTICLE = new Map(Object.entries({
  "stati uniti": "gli", "paesi bassi": "i", "regno unito": "il", "emirati arabi uniti": "gli", "emirati arabi": "gli", "nazioni unite": "le",
  "unione europea": "l'", "unione sovietica": "l'", "partito democratico": "il", "movimento 5 stelle": "il", "movimento cinque stelle": "il",
  "popolo delle libertà": "il", "mulino bianco": "il", "grande fratello": "il", "festival di sanremo": "il", "trono di spade": "il",
  "guardia di finanza": "la", "camera dei deputati": "la", "corte dei conti": "la", "corte costituzionale": "la", "agenzia delle entrate": "l'",
  "poste italiane": "le", "torre di pisa": "la", "torre eiffel": "la", "casa bianca": "la", "città del vaticano": "la", "santa sede": "la",
  "corea del nord": "la", "corea del sud": "la", "arabia saudita": "l'", "repubblica ceca": "la", "repubblica dominicana": "la", "nuova zelanda": "la",
  "sacra famiglia": "la", "ultima cena": "l'", "via lattea": "la", "mar mediterraneo": "il", "oceano atlantico": "l'", "mar rosso": "il",
  "serie a": "la", "champions league": "la", "coppa del mondo": "la", "formula 1": "la", "isola dei famosi": "l'",
  "vaticano": "il", "quirinale": "il", "senato": "il", "parlamento": "il", "governo": "il", "colosseo": "il", "campidoglio": "il", "viminale": "il", "parlamento europeo": "il",
  "consiglio dei ministri": "il", "consiglio di stato": "il", "fisco": "il", "sistema sanitario nazionale": "il",
}));
/** Aggiunge l'articolo ai nomi propri in elenco, se la carta non ce l'ha. @param {string} w */
function withEntityArticle(w) {
  const t = w.trim();
  const core = t.replace(/[.!?]+$/, "");
  const art = ENTITY_ARTICLE.get(core.toLowerCase());
  if (!art) return w;
  return art.charAt(0).toUpperCase() + art.slice(1) + (art.endsWith("'") ? "" : " ") + core + t.slice(core.length);
}

/** Parola sola con la maiuscola che il lessico non conosce affatto ("Totti", "Maradona", "Giuseppe"): è un nome proprio.
 *  Nelle bianche la prima lettera è sempre maiuscola, quindi da sola non dice nulla; lo dice la parola ignota (come per «il Grinch»).
 *  @param {string} word */
function isUnknownCapital(word) {
  const w = word.replace(/[.!?,;:]+$/, "");
  if (!/^\p{Lu}\p{Ll}{2,}$/u.test(w)) return false;
  const low = w.toLowerCase();
  if (LEX_DB[low] || UD_NOMI_DB[low] || VERBS3_DB[low] || formIndex().has(normTok(low))) return false;
  // Popoli e tribù già trattati come plurali ("Amish", "Hipster") e parole inventate che sono nomi comuni plurali ("Skibidiboppi").
  if (PLURAL_BY_DEFAULT.has(low) || COMMON_UNKNOWN.has(low)) return false;
  return !isInfinitiveWord(w) && !readings(low, "N").size && !readings(low, "A").size;
}

// Nome proprio: "Lady Gaga", "Pac-Man", "Bruno Vespa". Non prende articolo.
export function isProperName(text) {
  const words = text.trim().replace(/[.!?]+$/, "").split(/\s+/);
  const w0 = words[0] || "";
  if (ART[w0.toLowerCase()] || /^(l'|un')/i.test(w0)) return false;
  if (isInfinitiveWord(w0)) return false;
  if (isBareName(text)) return true;
  if (words.length === 1 && isCamelBrand(w0)) return true;
  if (words.length > 1 && /^\p{Lu}/u.test(w0) && /^\p{Lu}/u.test(words[1])) {
    const low0 = w0.replace(/[^\p{L}]/gu, "").toLowerCase();
    return PROPER_OVERRIDE.has(low0) || SACRED_TITLE.test(low0) || !readings(low0, "N").size;
  }
  if (/-/.test(w0) && /^\p{Lu}/u.test(w0)) return !isCommonHyphenated(w0);
  return PROPER_OVERRIDE.has(w0.replace(/[^\p{L}]/gu, "").toLowerCase()) || (words.length === 1 && isUnknownCapital(w0));
}

/** Marchi che il lessico conosce come parole comuni: dopo l'articolo tengono la maiuscola. */
const BRAND_AFTER_ARTICLE = new Set(["liquidator"]);

/** Dopo l'articolo la maiuscola non è di inizio frase: una parola che il lessico non conosce ("il Grinch", "i Rhapsody of Fire", "un Liquidator")
 *  è un nome proprio, e la tengo in mezzo alla frase. Un nome comune ("il Papa") torna minuscolo come sempre. @param {string} white */
function properAfterArticle(white) {
  const t = white.trim();
  const m = t.match(/^((?:il|lo|la|i|gli|le|uno|una|un)\s+|l'|un')/i);
  if (!m) return false;
  const w = t.slice(m[0].length).split(/\s+/)[0].replace(/[^\p{L}'-]/gu, "");
  if (!/^\p{Lu}/u.test(w) || /^\p{Lu}+$/u.test(w)) return false;
  const low = w.toLowerCase();
  if (BRAND_AFTER_ARTICLE.has(low)) return true;   // il lessico lo conosce come nome comune, ma sulla carta è un marchio
  return !readings(low, "N").size && !readings(low, "A").size && !VERBS3_DB[low] && !isInfinitiveWord(w);
}

// Riscrive l'articolo che precede lo spazio, in base alla risposta scelta.
export function fixArticle(before, white, cardGender = null) {
  const agr0 = whiteAgreement(white);
  // Se la carta ha il suo articolo, il genere lo dice lui ("Un concorrente" resta maschile anche se il lessico conosce solo «la concorrente»).
  const agr = agr0 && cardGender && agr0.g !== cardGender ? { ...agr0, g: cardGender } : agr0;
  const proper = isProperName(white) || TITLE_NAME.test(white.trim()) || isCounted(white);
  if (!agr && !proper) {
    // Risposta di cui non so il numero: un articolo indeterminativo sarebbe quasi sempre sbagliato, lo tolgo.
    const bare = before.match(/(^|[\s(])((?:di|a|da|in|su)\s+)?(un'|un|uno|una)(\s*)$/i);
    if (!bare) return { before, consumed: false };
    return { before: before.slice(0, before.length - bare[0].length) + bare[1] + (bare[2] ? bare[2].trim() + " " : ""), consumed: true };
  }
  const m = before.match(/(^|[\s(])((?:di|a|da|in|su)\s+)?(il|lo|la|l'|i|gli|le|un'|un|uno|una|del|dello|della|dell'|dei|degli|delle|al|allo|alla|all'|ai|agli|alle|dal|dallo|dalla|dall'|dai|dagli|dalle|nel|nello|nella|nell'|nei|negli|nelle|sul|sullo|sulla|sull'|sui|sugli|sulle)(\s*)$/i);
  if (!m) return { before, consumed: false };
  const head = before.slice(0, before.length - m[0].length);
  const lead = m[1];
  let prep = m[2] ? m[2].trim().toLowerCase() : null;
  let art = m[3].toLowerCase();
  if (UNCONTRACT[art]) { prep = UNCONTRACT[art].prep; art = UNCONTRACT[art].art; }
  const trail = m[4];
  if (proper) return { before: head + lead + (prep ? prep + " " : ""), consumed: true };
  // La parola che conta per l'articolo è quella dopo un eventuale articolo già presente nella risposta.
  const next = firstWord(white.replace(/^((?:il|lo|la|i|gli|le|uno|una|un)\s+|l'|un')/i, ""));
  const isDef = ["il", "lo", "l'", "la", "i", "gli", "le"].includes(art);
  let form;
  if (isDef) form = defForm(agr.g, agr.n, next, prep);
  else if (!prep) form = indefForm(agr.g, agr.n, next);
  else return { before: head + lead + prep + " ", consumed: false }; // "dei" + "un'antilope" -> "di un'antilope"
  // La preposizione (se c'era) è già dentro la forma: "a" + "il" diventa "al".
  form = matchMirror(m[3], form);
  // Dopo l'elisione ("all'") non c'è spazio: "all'alcolismo".
  const sep = form.endsWith("'") ? "" : trail;
  return { before: head + lead + form + sep, consumed: true };
}

function firstWord(text) {
  const w = text.replace(/[^\p{L}'\s-]/gu, " ").trim().split(/\s+/)[0] ?? "";
  return w;
}

// Togliere la maiuscola se la risposta va in mezzo alla frase, salvo i nomi propri.
// "Popolo delle Libertà", "Corte dei Conti": nome proprio fatto da un nome comune, una preposizione e un altro nome comune in maiuscolo.
// Con un nome di persona al posto del terzo ("Voce di Morgan Freeman") è invece un nome comune con un complemento.
const isInstitution = (/** @type {string[]} */ words) => words.length >= 3 && /^\p{Lu}/u.test(words[0]) && /^(di|del|della|dello|dei|degli|delle|dell')$/i.test(words[1]) && /^\p{Lu}/u.test(words[2])
  && readings(words[2], "N").size > 0 && !PROPER_OVERRIDE.has(words[2].toLowerCase()) && !FEMALE_NAMES.test(words[2]) && !(words[3] && /^\p{Lu}/u.test(words[3]));
/** Maiuscole da titolo sulla carta ("Scuole Superiori", "Stupro e Saccheggio", "eroina Messicana"): fuori dall'inizio della carta
 *  un aggettivo che accompagna un nome comune, o un nome dopo "e", torna minuscolo. I nomi propri restano com'erano. @param {string} text */
function lowerTitleCase(text) {
  if (isBareName(text) || TITLE_NAME.test(text.trim())) return text;   // "Babbo Natale", "Dottor House": il nome dopo il titolo non è un aggettivo da abbassare
  const parts = text.split(/(\s+)/);
  let prev = -1;
  for (let k = 0; k < parts.length; k += 2) {
    const core = parts[k].replace(/[^\p{L}'-]/gu, "");
    if (!core) continue;
    const nextCap = /^\p{Lu}/u.test((parts[k + 2] || "").replace(/[^\p{L}'-]/gu, ""));
    if (prev >= 0 && core.length > 2 && /^\p{Lu}/u.test(core) && !/^\p{Lu}+$/u.test(core) && !core.includes("-") && !nextCap && /[aeio]$/i.test(core)) {
      const low = core.toLowerCase();
      const pCore = parts[prev].replace(/[^\p{L}'-]/gu, "").toLowerCase();
      // «Padre Pio», «Madre Teresa»: il titolo religioso fa un nome proprio solo con ciò che segue, «Pio» non è l'aggettivo.
      if (prev === 0 && SACRED_TITLE.test(pCore) && /^\p{Lu}/u.test(parts[prev])) { prev = k; continue; }
      const pNoun = readings(pCore, "N");
      const pCommon = pNoun.size > 0 && (prev === 0 || /^\p{Ll}/u.test(parts[prev]));
      const ar = readings(low, "A"), nr = readings(low, "N");
      let lower = false;
      if (pCommon && ar.size && !nr.size && !VERBS3_DB[low]) lower = true;
      else if (pCommon && ar.size && nr.size) lower = [...ar].some((c) => pNoun.has(c));
      else if (/^(e|ed)$/.test(pCore) && prev >= 2 && nr.size && !PROPER_OVERRIDE.has(low)) {
        const lc = parts[prev - 2].replace(/[^\p{L}'-]/gu, "").toLowerCase();
        lower = readings(lc, "N").size > 0 && (prev - 2 === 0 || /^\p{Ll}/u.test(parts[prev - 2]));
      }
      if (lower) parts[k] = parts[k].replace(core, low);
    }
    prev = k;
  }
  return parts.join("");
}
/** "Lecca-Lecca": tutte le parti sono parole del lessico, quindi è un nome comune scritto con le maiuscole della carta. @param {string} w */
function isCommonHyphenated(w) {
  const parts = w.replace(/[^\p{L}'-]/gu, "").toLowerCase().split("-");
  return parts.length > 1 && parts.every((p) => p.length > 1 && ((LEX_DB[p] || []).length > 0 || formIndex().has(p) || !!VERBS3_DB[p]));
}
function lowerIfMidSentence(text) {
  const words = text.trim().split(/\s+/);
  if (isBareName(text)) return text;
  if (isCamelBrand(words[0])) return text;
  // Sigle e acronimi in maiuscolo (BATMAN!!!) restano così come sono.
  if (/^\p{Lu}{2,}[\p{Lu}\p{P}\d]*$/u.test(words[0].replace(/[.,!?]+$/, ""))) return text;
  // Infinito seguito da un nome proprio ("Imboccare Platinette"): è un verbo, non due maiuscole di un nome.
  if (isInfinitiveWord(words[0])) return text.charAt(0).toLowerCase() + text.slice(1);
  // Un articolo all'inizio non è un nome proprio: va in minuscolo anche se la parola dopo è maiuscola.
  const article = /^(Una|Un|Uno|Il|Lo|La|Gli|Le|I)$/.test(words[0]) || /^L'/.test(words[0]);
  if (!article && isInstitution(words)) return text;
  const twoCaps = !article && words.length > 1 && /^\p{Lu}/u.test(words[0]) && /^\p{Lu}/u.test(words[1]);
  if (twoCaps) return text;
  // Nomi propri riconosciuti anche a una parola, o con trattino ("Pac-Man"): restano con la maiuscola.
  if (PROPER_OVERRIDE.has(words[0].replace(/[^\p{L}]/gu, "").toLowerCase())) return text;
  if (words.length === 1 && isUnknownCapital(words[0])) return text;
  if (/-/.test(words[0]) && /^\p{Lu}/u.test(words[0]) && !isCommonHyphenated(words[0])) return text;
  const lowered = text.charAt(0).toLowerCase() + text.slice(1);
  // "Lecca-Lecca" -> "lecca-lecca": anche la parte dopo il trattino torna minuscola.
  return isCommonHyphenated(words[0]) ? lowered.replace(/^[^\s]+/, (w) => w.toLowerCase()) : lowered;
}

// "una" davanti a vocale diventa "un'" anche dopo la minuscola.
function elideUna(text) {
  return text.replace(/^una (?=[aeiouàèéìòùAEIOUÀÈÉÌÒÙ])/i, "un'");
}

// Per ogni spazio: testo prima, parola inserita, testo dopo.
// whites[i] = testo della risposta per lo spazio i, oppure null se non ancora scelta.
// Preposizione richiesta dal verbo che precede lo spazio, se la tabella la conosce.
export function governedPrep(before) {
  const words = before.replace(/[^\p{L}'\s-]/gu, " ").trim().split(/\s+/);
  const last = (words[words.length - 1] || "").toLowerCase();
  const codes = LEX_DB[last] || [];
  const verb = codes.find((c) => c.startsWith("V:"));
  if (!verb) return null;
  const preps = REGGENZE_DB[verb.slice(2)];
  return preps && preps.length ? preps[0] : null;
}

// Domande con preposizione: "A cosa ...?" vuole una risposta che comincia con "a" ("Ai ...", "Alle ...", "A Mazzini").
const QUESTION_PREP = /^\s*(a|di|da|in|con|su|per)\s+(cosa|chi|quale|quali)\b/i;

// "di" / "a" / "in"... prima dello spazio e "il/i/l'..." all'inizio della risposta: si uniscono.
function contractFromWhite(before, white) {
  const m = before.match(/(^|[\s(«“"])(di|a|da|in|su)\s+$/i);
  if (!m) return null;
  // Articolo con spazio ("la Lady") o con apostrofo ("l'odore"): mai la sillaba iniziale di una parola ("Lady").
  const a = white.trim().match(/^((?:il|lo|la|i|gli|le)\s+|l')/iu);
  if (!a) return null;
  const art = a[1].trim().toLowerCase();
  const j0 = CONTRACT[m[2].toLowerCase()][art];
  if (!j0) return null;
  const joined = /^\p{Lu}/u.test(m[2]) ? j0.charAt(0).toUpperCase() + j0.slice(1) : j0;   // «Da» → «Dal»
  const rest = white.trim().slice(a[0].length);
  const sep = joined.endsWith("'") ? "" : " ";
  return { before: before.slice(0, before.length - m[0].length) + m[1] + joined + sep, white: rest };
}

// Codici del lessico per il primo nome della risposta: { g, n } oppure null.
function nounOf(text) {
  const clean = text.trim().replace(/^\d+\s+/, "");
  // Parte da un articolo o da un'elisione: ha già la sua forma, la gestisce fixArticle.
  if (/^(il|lo|la|l'|i|gli|le|un|uno|una|un'|del|della|dell'|dei|degli|delle|al|alla|all'|ai|agli|alle)\b/i.test(clean) && !isBareName(clean)) return null;
  if (isCamelBrand(clean.split(/\s+/)[0]) && !/\s/.test(clean.replace(/[.!?]+$/, ""))) return null;   // "WhatsApp", "SpongeBob"
  if (isBareName(clean)) return null;   // "Barbara D'Urso", "Eros Ramazzotti", "Al Bano": una persona, non un nome comune
  const words = clean.replace(/[^\p{L}'\s-]/gu, " ").trim().split(/\s+/);
  if (PROPER_OVERRIDE.has(words[0].toLowerCase()) && /^\p{Lu}/u.test(words[0])) return null;   // "Dio", "Hulk": nomi propri
  if (words.length === 1 && isUnknownCapital(words[0])) return null;   // "Totti", "Maradona": parola ignota con la maiuscola
  if (words.length > 1 && /^\p{Lu}/u.test(words[0]) && /^\p{Lu}/u.test(words[1]) && SACRED_TITLE.test(words[0].toLowerCase())) return null;   // "Papa Francesco", "Madre Teresa"
  // Parola singola annotata come nome nei corpora ("potere"): è un nome anche se ha l'aspetto di un infinito.
  if (words.length === 1 && UD_NOMI_DB[words[0].toLowerCase()]) {
    const best = Object.entries(UD_NOMI_DB[words[0].toLowerCase()]).sort((a, b) => b[1] - a[1])[0][0];
    return { g: best[0], n: best[1] };
  }
  if (isInfinitivePhrase(words)) return null;
  const hi = headIndex(words);
  if (hi < 0) return null;
  const head = (words[hi] || "").toLowerCase();
  if (!head) return null;
  // Due parole maiuscole di fila, o una parola maiuscola che il lessico non conosce: nome proprio.
  // Ma se la prima parola è un nome comune del lessico ("Batteri Mangia-Carne") non è un nome proprio.
  const firstIsNoun = (LEX_DB[(words[0] || "").toLowerCase()] || []).some((c) => c.startsWith("N"));
  const twoCaps = words.length > 1 && /^\p{Lu}/u.test(words[0]) && /^\p{Lu}/u.test(words[1]) && !firstIsNoun;
  if (twoCaps || PROPER_OVERRIDE.has(head)) return null;
  const codes = (LEX_DB[head] || []).filter((c) => c.startsWith("N"));
  const guessed = !codes.length && !LEX_DB[head] && readings(head, "N").size > 0;
  if (!codes.length && !guessed) return null;
  if (/^\p{Lu}/u.test(words[0]) && !LEX_DB[head] && !guessed) return null;
  // Il nome e gli aggettivi che lo accompagnano decidono insieme genere e numero.
  const solved = solveNounPhrase(words);
  if (solved) return { g: solved.g, n: solved.n };
  // Tra più possibilità: singolare prima del plurale, maschile prima del femminile salvo le parole in -a.
  const sing = codes.filter((c) => c.endsWith("s"));
  const pool = sing.length ? sing : codes;
  // Parole in -a e in -e (voce, chiave...) con entrambi i generi: preferisco il femminile.
  const preferF = (head.endsWith("a") || head.endsWith("e")) && pool.some((c) => c[1] === "f");
  const pick = pool.find((c) => (preferF ? c[1] === "f" : c[1] === "m")) || pool[0];
  return { g: pick[1], n: pick[2] };
}

// Il sintagma nominale (nome + aggettivi che lo seguono) va al numero richiesto dalla frase.
// Restituisce il testo flesso, oppure null se il primo nome non è nel lessico.
const normTok = (w) => w.toLowerCase().replace(/[^\p{L}'-]/gu, "");
// Posizione del nome nel sintagma: il primo nome, anche dopo un aggettivo prenominale.
function headIndex(tokens) {
  for (let k = 0; k < Math.min(2, tokens.length); k++) {
    if (readings(tokens[k], "N").size) return k;
    if (!readings(tokens[k], "A").size) return -1;
  }
  return -1;
}
/** Nessuna parola del sintagma contraddice il genere dell'articolo: un aggettivo che nel lessico è solo dell'altro genere ("precario" dopo "la") lo smentirebbe. @param {string[]} words @param {string} headWord @param {string} g */
function agreeWithGender(words, headWord, g) {
  const other = g === "f" ? "m" : "f";
  for (const w of words) {
    if (w.toLowerCase() === headWord) continue;
    const rs = readings(w, "A");
    if (rs.size && [...rs].every((c) => c[0] === other)) return false;
  }
  return true;
}
/** Nomi che hanno una sola forma per i due generi ("il/la supplente", "il/la cantante", "il/la giornalista"): il lessico ne conosce spesso uno solo,
 *  ma se la carta ha l'articolo, o un aggettivo che dice il genere, è la carta a decidere. @param {string} head */
const isCommonGenderNoun = (head) => /(ist[aei]|ant[ei]|ent[ei]|cid[ai]|iatr[ai]|ot[ai]|it[ai])$/.test(head) && head.length > 5;

function inflectPhrase(text, nNeeded, gForced) {
  const endPunct = (text.match(/[.!?]+$/) || [""])[0];
  const tokens = text.trim().replace(/[.!?]+$/, "").split(/\s+/);
  const norm = normTok;
  const hi = headIndex(tokens);
  if (hi < 0) return null;
  const cands = (formIndex().get(norm(tokens[hi])) || []).filter((c) => c.cat === "N");
  const gs = [...new Set(cands.map((c) => c.g))];
  const headLower = norm(tokens[hi]);
  const commonG = !!gForced && !gs.includes(gForced) && isCommonGenderNoun(headLower);
  const g = gForced && (gs.includes(gForced) || commonG) ? gForced : gs.length === 1 ? gs[0] : headLower.endsWith("a") && gs.includes("f") ? "f" : gs.includes("m") ? "m" : gs[0];
  const base = cands.find((c) => c.g === g) ?? cands[0];
  if (!base) return null;
  const lemma = base.lemma;
  const n = nNeeded || base.n;
  // La parola già al numero giusto resta com'è ("cuore" non diventa la forma poetica "cuor").
  const sameForm = commonG ? cands.some((c) => c.n === n) : cands.some((c) => c.g === g && c.n === n);
  const head = (sameForm ? tokens[hi] : pickForm(lemma, "N", commonG ? base.g : g, n)) ?? tokens[hi];
  const out = [];
  for (let k = 0; k < hi; k++) {
    const ac = (formIndex().get(norm(tokens[k])) || []).filter((c) => c.cat === "A");
    const adj = ac.find((c) => c.g === g) || ac[0];
    const f = adj && pickForm(adj.lemma, "A", g, n);
    out.push(f ?? tokens[k]);
  }
  out.push(head);
  let i = hi + 1;
  for (; i < tokens.length; i++) {
    if (NP_STOP.test(norm(tokens[i]))) break;   // "cappuccino dopo una diavola": «dopo» apre un complemento, non è un aggettivo
    const ac = (formIndex().get(norm(tokens[i])) || []).filter((c) => c.cat === "A");
    if (!ac.length) break;
    const adj = ac.find((c) => c.g === g) || ac[0];
    const f = pickForm(adj.lemma, "A", g, n);
    if (!f) break;
    out.push(/^\p{Lu}/u.test(tokens[i]) ? f.charAt(0).toUpperCase() + f.slice(1) : f);
  }
  out.push(...tokens.slice(i));
  return out.join(" ") + endPunct;
}

// ---------------------------------------------------------------------------------------------------------------
// Tutto ciò che segue lo spazio e concorda con la risposta: verbo (anche composto), participio, aggettivo predicativo.
// Participi e aggettivi predicativi che concordano col soggetto: "vietato", "accolto", "scolpito", "sconsigliato".
// Parole che il lessico conosce anche come aggettivi ma qui sono avverbi, preposizioni o determinanti: non concordano ("fino all'ultima goccia").
// Parole che Morph-it ha solo come aggettivi ma sulle carte sono nomi ("Preadolescente.").
const FORCE_NOUN = new Map(/** @type {[string, string][]} */ ([
  ["preadolescente", "Nms"], ["adolescente", "Nms"], ["mutilato", "Nms"], ["mutilata", "Nfs"], ["mutilati", "Nmp"], ["mutilate", "Nfp"],
  ["ubriaco", "Nms"], ["sconosciuto", "Nms"], ["colpevole", "Nms"], ["innocente", "Nms"],
  ["montante", "Nms"], ["montanti", "Nmp"],   // gli elementi verticali di un infisso (e il gancio al mento): «Montanti.» è un nome
  ["addominale", "Nms"], ["addominali", "Nmp"],   // i muscoli: «Addominali spettacolari.» è un nome con il suo aggettivo
]));
// Il lessico ha queste parole solo come aggettivi: per le carte valgono anche come nomi.
for (const [w, code] of FORCE_NOUN) {
  const codes = LEX_DB[w] || (LEX_DB[w] = []);
  if (!codes.some((c) => c.startsWith("N"))) codes.push(code);
}
const NOT_PREDICATE = new Set(["fino", "tanto", "quanto", "tutto", "altro", "mezzo", "stesso", "primo", "ultimo", "secondo", "terzo", "dietro", "dentro", "fuori", "sopra", "sotto", "lungo", "contro", "oltre", "vicino", "lontano", "dopo", "prima", "circa", "meno", "tale", "certo", "vario", "diverso", "ogni", "quasi", "alto", "basso", "pari", "buono", "bello", "grande", "piccolo", "nuovo", "vecchio", "giusto", "solo", "unico", "intero", "medio"]);
// Aggettivi che davvero seguono un nome e lo qualificano senza verbo: "ripieno di", "con ____ incluso".
const POSTNOMINAL = new Set(["ripieno", "pieno", "incluso", "compreso", "escluso", "annesso", "allegato", "obbligatorio", "vietato", "gratuito", "incorporato", "integrato", "abbinato", "collegato", "farcito", "condito", "decorato", "firmato", "assicurato"]);
const AGR_SKIP = new Set(["non", "mai", "già", "ancora", "più", "sempre", "poi", "anche", "spesso", "proprio", "davvero", "quasi", "forse", "subito", "solo", "soltanto", "solamente", "soprattutto", "pure", "addirittura", "perfino", "persino", "ormai", "magari", "molto", "tanto", "troppo", "poco"]);
const CL_SKIP = new Set(["si", "ci", "mi", "ti", "vi", "ne", "lo", "la", "li", "le", "gli"]);
// Verbi che reggono un participio o un aggettivo concordato con il soggetto (passivo con essere, andare, venire; copulativi).
const PRED_LEMMAS = new Set(["essere", "andare", "venire", "stare", "restare", "rimanere", "diventare", "sembrare", "apparire", "risultare", "divenire"]);
const caseLike = (orig, f) => (/^\p{Lu}/u.test(orig) ? f.charAt(0).toUpperCase() + f.slice(1) : f);
// Participi regolari che il lessico non ha come aggettivi ("accolto", "scolpito", "ritirato"): la desinenza si accorda.
const PART_END = /(at|it|ut|lt|ost|tt|rt|nt|st|ss|rs)[oaie]$/iu;
/** @param {string} w @param {string} g @param {string} n */
function agreeEnding(w, g, n) {
  const v = n === "p" ? (g === "f" ? "e" : "i") : (g === "f" ? "a" : "o");
  return w.slice(0, -1) + v;
}
/** Forma di un aggettivo o participio per genere e numero ("vietato" + f,p = "vietate"); null se non è un aggettivo né un participio. */
function adjForm(word, g, n, strict = false) {
  const low = word.toLowerCase();
  const es = (formIndex().get(low) || []).filter((x) => x.cat === "A");
  // La stessa parola può appartenere a più lemmi: prendo il primo che ha la forma richiesta.
  for (const e of es) {
    const f = pickForm(e.lemma, "A", g, n);
    if (f) return caseLike(word, f);
  }
  if (!es.length && !readings(low, "N").size) {
    // Dopo essere/andare/venire basta la desinenza di un participio; subito dopo lo spazio solo -ato/-ito/-uto ("abbinato").
    if (!strict && PART_END.test(low)) return agreeEnding(word, g, n);
    if (strict && low.length >= 6 && /(at|it|ut)[oaie]$/.test(low)) return agreeEnding(word, g, n);
  }
  if (!es.length && strict && POSTNOMINAL.has(low) && /(at|it|ut)o$/.test(low)) {
    return agreeEnding(word, g, n);
  }
  return null;
}
// Il participio passato di "essere": "stato" ("è stata accolta").
const STATO = { ms: "stato", fs: "stata", mp: "stati", fp: "state" };
/** Porta al genere e numero `feat` il verbo, il participio o l'aggettivo che segue lo spazio. Il testo senza verbo (ellissi) resta com'è.
 *  @param {string} text testo fisso dopo lo spazio @param {{g:string|null, n:string}} feat */
function agreeFollowing(text, feat, directOnly = false) {
  const g = feat.g === "f" ? "f" : "m", n = feat.n === "p" ? "p" : "s";
  const lead = /** @type {RegExpMatchArray} */ (text.match(/^(\s*)(,\s*)?/));
  let out = lead[0];
  let rest = text.slice(lead[0].length);
  const next = () => rest.match(/^([\p{L}'’]+)(\s*)/u);
  // Aggettivo o participio subito dopo lo spazio, senza verbo: "____, abbinato a ____", "____ ripieno di ____", "____ obbligatorio".
  const direct = (/** @type {RegExpMatchArray} */ m) => {
    const lw = m[1].toLowerCase();
    if (VERBS3_DB[lw] || AGR_SKIP.has(lw) || CL_SKIP.has(lw) || ART[lw] || NP_STOP.test(lw) || NOT_PREDICATE.has(lw)) return false;
    // Se lo spazio non è il soggetto basta meno: solo participi in -ato/-ito/-uto e gli aggettivi della lista.
    if (/^\p{Lu}/u.test(m[1]) && !POSTNOMINAL.has(lw)) return false;   // "Passo 2:", un titolo, un nome
    if (directOnly && !POSTNOMINAL.has(lw) && !/^\p{L}{4,}(at|it|ut)[oaie]$/u.test(lw)) return false;
    if (!directOnly && !POSTNOMINAL.has(lw) && readings(lw, "N").size) return false;   // "passo" è anche un nome
    const af = adjForm(m[1], g, n, true);
    if (!af) return false;
    out += af + m[2];
    rest = rest.slice(m[0].length);
    return true;
  };
  let m = next();
  if (!m) return text;
  if (directOnly) return direct(m) ? out + rest : text;
  // Prefisso: negazione, avverbi, pronomi che precedono il verbo.
  let guard = 0;
  while (m && guard++ < 4) {
    const lw = m[1].toLowerCase();
    const isPre = AGR_SKIP.has(lw) || (CL_SKIP.has(lw) && !VERBS3_DB[lw]);
    if (!isPre) break;
    out += m[1] + m[2];
    rest = rest.slice(m[0].length);
    m = next();
  }
  if (!m) return out + rest;
  const lw = m[1].toLowerCase();
  const ventry = VERBS3_DB[lw];
  if (!ventry) {
    // Nessun verbo: forse un aggettivo o un participio che si riferisce alla risposta.
    if (direct(m)) return out + rest;
    return out + rest;
  }
  // Verbo finito: il numero della risposta.
  const lemma = ventry[0][0];
  const repl = verbAgree(m[1], n);
  out += (repl ?? m[1]) + m[2];
  rest = rest.slice(m[0].length);
  if (!PRED_LEMMAS.has(lemma)) return out + rest;
  // Dopo essere/andare/venire: "stato" e i participi o gli aggettivi concordano col soggetto ("è stata accolta", "vanno ritirati").
  let k = 0;
  while (k++ < 4) {
    const t = next();
    if (!t) break;
    const tl = t[1].toLowerCase();
    if (AGR_SKIP.has(tl)) { out += t[1] + t[2]; rest = rest.slice(t[0].length); continue; }
    if (tl === "stato" || tl === "stata" || tl === "stati" || tl === "state") {
      out += caseLike(t[1], STATO[g + n]) + t[2];
      rest = rest.slice(t[0].length);
      continue;
    }
    if (VERBS3_DB[tl] || ART[tl] || NP_STOP.test(tl) || CL_SKIP.has(tl)) break;
    const af = adjForm(t[1], g, n);
    if (!af) break;
    out += af + t[2];
    rest = rest.slice(t[0].length);
  }
  // "La lezione di oggi: ____ non è ____, è un'opinione": la seconda copula è ancora del soggetto.
  if (lemma === "essere" && n === "p") {
    const c2 = rest.match(/^(,\s*)(è|era|sarà)(?=\s)/i);
    if (c2) rest = c2[1] + caseLike(c2[2], verbAgree(c2[2], "p") ?? c2[2]) + rest.slice(c2[0].length);
  }
  return out + rest;
}

// Numero richiesto dalla frase nera nello spazio i: plurale o singolare, oppure null (resta quello della carta).
function numberCue(blackText, before) {
  const tail = (before.trim().split(/\s+/).pop() || "").toLowerCase();
  if (/^(i|gli|le|dei|degli|delle|tutti|tutte|alcuni|alcune|quali)$/.test(tail)) return "p";
  // "un/una" non dice il numero: lo decide la risposta, poi l'articolo si corregge da solo.
  if (/^(il|lo|la|l'|del|dello|della|dell'|nel|nello|nella|nell')$/.test(tail)) return "s";
  // Il verbo plurale conta solo se sta nella stessa frase dello spazio ("Noi siamo ____"), non se è nella domanda precedente ("Cosa mi stanno nascondendo…? ____").
  // Una seconda proposizione con un altro soggetto ("… e io monto l'albero con ____") è un'altra frase: il "ci sono" di prima non conta.
  const clause = before.split(/[.?!,;:]|\b(?:e|ma)\s+(?=(?:io|tu|lui|lei|noi|voi|loro)\b)/i).pop() || "";
  if (/\b(quali|siamo|tutti|tutte|quanti|quante|usano|mangiano|stanno|ci sono|quali sono)\b/i.test(clause)) return "p";
  return null;
}

// Soggetto comune senza articolo: l'articolo lo sceglie la frase.
// Singolare: indeterminativo (un/una). Plurale: determinativo (i/gli/le).
// Determinanti che cambiano con genere e numero della risposta: "questa" + "calze" -> "queste".
const DET_FAMILIES = [["questo", "questa", "questi", "queste"], ["quel", "quella", "quei", "quelle"], ["mio", "mia", "miei", "mie"],
  ["tuo", "tua", "tuoi", "tue"], ["suo", "sua", "suoi", "sue"], ["nostro", "nostra", "nostri", "nostre"], ["vostro", "vostra", "vostri", "vostre"]];
// Nomi di massa o astratti (niente "un" davanti): "il tetano", "lo smegma".
const MASS_NOUNS = new Set(["tetano", "smegma", "alcolismo", "allattamento", "creazionismo", "autocannibalismo", "petting",
  "eugenetica", "necrofilia", "scientology", "herpes", "flato", "invidia", "sexting", "viagra", "bukkake", "aids", "seppuku",
  "sovracompensazione", "razzismo", "sesso", "carisma", "violenza", "pubertà", "obesità", "scienza", "agricoltura", "lebbra",
  "incesto", "masturbazione", "repressione", "speranza", "seduzione", "lievito", "stupidità", "nudità", "selezione",
  "riscaldamento", "suffragio", "musica", "pulizia", "distruzione", "fuoco", "disgusto", "ascolto", "carne", "tensione", "sessismo",
  "nazismo", "fascismo", "bullismo", "odio", "rabbia",
  // Stati d'animo, vizi, qualità, malattie, sostanze, materie: con "un" suonano male, col partitivo no ("della pigrizia").
  "ansia", "pigrizia", "imbarazzo", "frustrazione", "tristezza", "noia", "depressione", "vergogna", "gelosia", "solitudine",
  "nostalgia", "malinconia", "ira", "panico", "stress", "entusiasmo", "euforia", "fiducia", "pazienza", "coraggio", "sfortuna",
  "pace", "amore", "rispetto", "ignoranza", "intelligenza", "bellezza", "cattiveria", "bontà", "onestà", "arroganza", "avidità",
  "lussuria", "gola", "superbia", "vanità", "umiltà", "ipocrisia", "corruzione", "burocrazia", "politica", "economia",
  "matematica", "religione", "filosofia", "letteratura", "tecnologia", "informatica", "fame", "sete", "sonno", "stanchezza",
  "fatica", "salute", "malattia", "raffreddore", "diabete", "tubercolosi", "anoressia", "bulimia", "insonnia", "sangue",
  "sudore", "sperma", "saliva", "urina", "piscio", "vomito", "diarrea", "pus", "muco", "forfora", "sporcizia", "polvere", "fango",
  "ruggine", "sabbia", "ghiaccio", "neve", "nebbia", "fumo", "smog", "inquinamento", "elettricità", "benzina", "petrolio",
  "plastica", "cemento", "colla", "glitter", "alcol", "cocaina", "eroina", "marijuana", "cannabis", "metanfetamina", "nicotina",
  "caffeina", "miele", "zucchero", "burro", "aceto", "ketchup", "parmesan"]);
// Parole in -ismo, -fobia, -filia, -itudine: quasi sempre astratte ("il cinismo", "la xenofobia"); le poche contabili sono escluse.
const MASS_SUFFIX = /^\p{L}{3,}(ismo|ofobia|filia|itudine)$/u;
const MASS_SUFFIX_EXCEPT = new Set(["organismo", "meccanismo", "aforismo", "battesimo", "sismo", "attitudine", "latitudine", "altitudine", "longitudine", "abitudine"]);
const isMassWord = (w) => MASS_NOUNS.has(w) || (MASS_SUFFIX.test(w) && !MASS_SUFFIX_EXCEPT.has(w));
// Nomi propri o rituali che con il partitivo suonano male ("della Scientology"): restano con il determinativo.
const MASS_DEFINITE_ONLY = new Set(["scientology", "seppuku", "aids", "herpes", "viagra"]);
// Risposta che inizia con un determinante ("quel tipo", "questa pizza", "due cani"): la preposizione non si contrae ("di quel tipo").
const DET_START = /^(questo|questa|questi|queste|quest'|quel|quello|quella|quei|quegli|quelle|mio|mia|miei|mie|tuo|tua|tuoi|tue|suo|sua|suoi|sue|nostro|nostra|nostri|nostre|vostro|vostra|vostri|vostre|loro|ogni|alcuni|alcune|qualche|nessun|nessuno|nessuna|molto|molti|molte|poco|pochi|poche|tanto|tanti|tante|troppo|troppi|troppe|parecchi|parecchie|due|tre|quattro|cinque|sei|sette|otto|nove|dieci)\s/iu;
function fixDeterminer(before, g, n) {
  const m = before.match(/(\p{L}+)(\s*)$/u);
  if (!m) return before;
  const low = m[1].toLowerCase();
  for (const fam of DET_FAMILIES) {
    const idx = fam.indexOf(low);
    if (idx < 0) continue;
    const pick = g === "f" ? (n === "p" ? fam[3] : fam[1]) : (n === "p" ? fam[2] : fam[0]);
    const cased = /^\p{Lu}/u.test(m[1]) ? pick.charAt(0).toUpperCase() + pick.slice(1) : pick;
    return before.slice(0, m.index) + cased + m[2];
  }
  return before;
}

// Aggettivo nella forma giusta per il numero richiesto, dal suo genere ("noioso" -> "noiosi").
function adjustAdj(word, n) {
  const c = (formIndex().get(word.toLowerCase()) || []).find((x) => x.cat === "A");
  if (!c) return null;
  return pickForm(c.lemma, "A", c.g, n);
}

function nounPhrase(text, atStart, opts = {}) {
  const info0 = nounOf(text) ?? (opts.group ? { g: opts.g ?? "m", n: "p" } : null);
  const info = info0 && opts.g ? { ...info0, g: opts.g } : info0;
  if (!info) return null;
  const n = opts.n || info.n;
  // Il punto finale è della carta, non del sintagma: lo riattacco alla fine.
  const endPunct = (text.match(/[.!?]+$/) || [""])[0];
  let noun = text.trim().replace(/[.!?]+$/, "");
  // Le sigle ("AIDS", "NASA") e le istituzioni restano com'erano; le altre carte vanno in minuscolo dentro la frase.
  if (!opts.keepCap && !isInstitution(noun.split(/\s+/)) && !/^\p{Lu}{2,}\b/u.test(noun)) {
    noun = noun.charAt(0).toLowerCase() + noun.slice(1);
    if (isCommonHyphenated(noun.split(/\s+/)[0])) noun = noun.replace(/^[^\s]+/, (w) => w.toLowerCase());
  }
  let out;
  if (opts.noArt) {
    out = noun;
  } else {
    const next = firstWord(noun.replace(/^\d+\s+/, ""));
    const kind = opts.kind || (n === "s" ? "indef" : "def");
    let art;
    if (kind === "def") art = defForm(info.g, n, next, null);
    else if (kind === "part" && n === "s") art = CONTRACT.di[defForm(info.g, "s", next, null)];
    else art = indefForm(info.g, n, next);
    out = (art.endsWith("'") ? art : art + " ") + noun;
  }
  if (atStart) out = out.charAt(0).toUpperCase() + out.slice(1);
  return out + endPunct;
}

// Genere del nome proprio di persona: dal nome ("Michelle", "Lady", i nomi in -a), altrimenti maschile.
const FEMALE_NAMES = /^(lady|michelle|natalie|sarah|britney|hannah|barbara|oriana|elisabetta|katrina|maria|anna|giulia|chiara|laura|sofia|emma|marta|sara|elena|francesca|paola|silvia|monica|valentina|alessandra|martina)$/i;
const MALE_IN_A = /^(luca|nicola|andrea|mosè|giosuè|elia|enea|gesù|totò)$/i;
function properGender(text) {
  const w = (text.trim().split(/\s+/)[0] || "").replace(/[^\p{L}]/gu, "");
  if (/-/.test(text.trim().split(/\s+/)[0])) return "m";
  if (FEMALE_NAMES.test(w) || FIRST_NAMES_F.has(w.toLowerCase())) return "f";
  if (MALE_IN_A.test(w)) return "m";
  return /a$/i.test(w) && !/^(dio|dalla)$/i.test(w) ? "f" : "m";
}
const CLAUSE_WORDS = /^(che|mentre|quando|perch[ée]|se|dove|cui)$/i;
const PREPS = /^(di|a|da|in|su|con|per|tra|fra)$/i;
/** Due o più nomi senza preposizione né frase in mezzo ("Stupro e Saccheggio", "il gatto e la volpe"): una coordinazione al plurale.
 *  Restituisce i due pezzi, oppure null. @param {string} text @returns {[string, string]|null} */
function nominalCoordination(text) {
  const t = text.trim().replace(/[.!?]+$/, "");
  const m = t.match(/^(.+?)\s+(e|ed)\s+(.+)$/);
  if (!m) return null;
  const left = m[1].split(/\s+/);
  if (left.some((w) => PREPS.test(w) || CLAUSE_WORDS.test(w)) || isInfinitiveWord(left[0]) || isInfinitiveWord(m[3].split(/\s+/)[0])) return null;
  // Entrambi i lati devono essere sintagmi nominali: un articolo, un nome del lessico, un nome proprio.
  const nominal = (/** @type {string} */ x) => {
    const w0 = x.split(/\s+/)[0].toLowerCase();
    return !!ART[w0] || /^l'|^un'/.test(w0) || !!whiteAgreement(x) || isProperName(x);
  };
  return nominal(m[1]) && nominal(m[3]) ? [m[1], m[3]] : null;
}
/** Genere e numero con cui la risposta si comporta come soggetto (verbo, participio, pronome che la riprendono): sempre un valore.
 *  Un infinito o una frase è maschile singolare; due nomi coordinati sono plurali. @param {string} text @returns {{g:string, n:string}} */
export function subjectFeatures(text) {
  // "Lo Schiaccianoci: la danza della Fata Confetto": il soggetto è quello che sta dopo i due punti.
  const t = text.trim().replace(/[.!?]+$/, "").replace(/^.*:\s+(?=\S)/, "");
  const words = t.replace(/[^\p{L}'\s-]/gu, " ").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return { g: "m", n: "s" };
  if (isInfinitivePhrase(words)) return { g: "m", n: "s" };
  const co = nominalCoordination(t);
  if (co) {
    const a = subjectFeatures(co[0]), b = subjectFeatures(co[1]);
    return { g: a.g === "f" && b.g === "f" ? "f" : "m", n: "p" };
  }
  if (words.length === 1 && PLURAL_BY_DEFAULT.has(words[0].toLowerCase())) return { g: "m", n: "p" };
  // Un nome proprio, a meno che il lessico riconosca un nome comune con i suoi aggettivi ("Post-it passivi aggressivi").
  if (isProperName(t) && !nounOf(t)) return { g: properGender(t), n: "s" };
  const a = whiteAgreement(t);
  if (a) return { g: a.g ?? "m", n: a.n };
  return { g: "m", n: "s" };
}

// Copula prima dello spazio: se la risposta è plurale il verbo è plurale, anche con un soggetto singolare
// ("la mia unica richiesta sono i miei demoni", non "è i miei demoni").
const COPULA = /^(è|sono|era|erano|sarà|saranno|fu|furono|sarebbe|sarebbero|resta|restano|rimane|rimangono|diventa|diventano|sembra|sembrano)$/i;
/** @param {string} text @param {string} white @param {{g:string, n:string}} [feat] */
function agreeCopula(text, white, feat) {
  const m = text.match(/(\p{L}+)(\s*)$/u);
  if (!m || !COPULA.test(m[1]) || (/^\d/.test(white.trim()) && !isCounted(white))) return null;
  const n = (feat ?? subjectFeatures(white)).n;
  if (n !== "p") return null;
  const repl = verbAgree(m[1], "p");
  if (!repl) return null;
  return text.slice(0, m.index) + caseLike(m[1], repl) + m[2];
}

// Pronomi, participi e dimostrativi del testo fisso che riprendono la risposta ("lo ha vietato", "soltanto uno", "Testato, approvato").
const THIS = { ms: "questo", fs: "questa", mp: "questi", fp: "queste" };
const ANAPHORA = [
  { re: /\bne desideri soltanto uno\b/g, make: (/** @type {{g:string,n:string}} */ f) => `ne desideri soltanto ${f.g === "f" ? "una" : "uno"}` },
  { re: /\bsoltanto questo\b/g, make: (f) => `soltanto ${THIS[f.g + f.n]}` },
  { re: /\bTestato dai bambini, approvato dalle madri\b/g, make: (f) => `${adjForm("Testato", f.g, f.n) ?? "Testato"} dai bambini, ${adjForm("approvato", f.g, f.n) ?? "approvato"} dalle madri` },
  { re: /\bla Serie A lo ha vietato\b/g, make: (f) => {
    const part = adjForm("vietato", f.g, f.n) ?? "vietato";
    if (f.n === "p") return `la Serie A ${f.g === "f" ? "le" : "li"} ha ${part}`;
    return f.g === "f" ? `la Serie A l'ha ${part}` : "la Serie A lo ha vietato";
  } },
  // "se l'è portato via": con più soggetti si portano via in tanti.
  { re: /\bse l'è portato via\b/g, make: (f) => (f.n === "p" ? "se lo sono portato via" : "se l'è portato via") },
];
/** @param {string} text @param {{g:string, n:string}} feat */
function adaptAnaphora(text, feat) {
  let out = text;
  for (const r of ANAPHORA) out = out.replace(r.re, () => r.make(feat));
  return out;
}

// Una carta nera con uno o più spazi: ogni spazio attraversa le stesse fasi, nello stesso ordine.
export function fillSentence(blackText, whitesIn) {
  const parts = blackText.split("____");
  // Dentro le virgolette la risposta resta com'è scritta (maiuscole, punteggiatura): è una battuta, non un nome da accordare.
  const whites = whitesIn.map((w, i) => (w == null ? w : isQuoteSlot(parts[i] ?? "") ? w : lowerTitleCase(withEntityArticle(w))));
  /** Segmenti della frase: testo fisso, spazio vuoto o parola inserita. */
  /** @type {({t:"text", v:string} | {t:"slot", i:number} | {t:"word", v:string, i:number})[]} */
  const segs = [];
  const st = { blackText, whites, parts, segs, prevKept: false, keptPunct: false, chain: /** @type {{g:string, n:string}[]} */ ([]), chainOpen: false, subjFeat: /** @type {{g:string, n:string}|null} */ (null) };
  for (let i = 0; i < parts.length; i++) {
    if (i === parts.length - 1) {
      st.segs.push({ t: "text", v: parts[i] });
      break;
    }
    fillSlot(st, i);
  }
  // Anche nel testo fisso della carta nera: "una" davanti a vocale diventa "un'".
  return st.segs.map((x) => (x.t === "text" ? { ...x, v: x.v.replace(/ +([.,;:!?])/g, "$1").replace(/\buna (?=[aeiouàèéìòùAEIOUÀÈÉÌÒÙ])/gi, (m) => (m[0] === "U" ? "Un'" : "un'")) } : x));
}

// Uno spazio: le fasi in ordine. Lo stato dello spazio è in `sl`, quello della frase in `st`.
function fillSlot(st, i) {
  const orig = st.whites[i];
  // Citazione: nessuna fase grammaticale, solo la prima lettera maiuscola.
  if (orig != null && isQuoteSlot(st.parts[i])) {
    st.chain = []; st.chainOpen = false;
    const q = orig.replace(/\s+/g, " ").trim();
    st.segs.push({ t: "text", v: st.parts[i] }, { t: "word", v: q.charAt(0).toUpperCase() + q.slice(1), i });
    return;
  }
  // Genere e numero si leggono dalla carta com'è, prima che le fasi la trasformino (articolo, partitivo, preposizione).
  const sl = { i, before: st.parts[i], white: orig, fusedPrep: false, subjNum: null, feat: orig == null ? null : subjectFeatures(orig), isSubj: false, postSubj: postverbalSubject(st.parts[i]) };
  phasePrepareWhite(st, sl);
  // Lo spazio è il soggetto della frase: il verbo che segue deve concordare con la risposta.
  // Due spazi uniti da "," o "e" sono un soggetto solo, plurale ("____ e ____ vanno ritirati").
  const connector = /^\s*(,|e|ed)\s*$/.test(st.parts[i]);
  sl.isSubj = connector ? st.chainOpen : /(^\s*$|^\s*(questo|questa|questi|queste|quel|quella|quei|quelle|mio|mia|miei|mie|tuo|tua|tuoi|tue|suo|sua|suoi|sue|nostro|nostra|nostri|nostre|vostro|vostra|vostri|vostre|ogni|tutto|tutta|tutti|tutte)\s+$|[,;:(]\s*$|\b(che|quando|mentre|se|e|ma|perché|poiché|dove)\s*$)/i.test(st.parts[i]);
  if (sl.white == null) {
    st.chain = []; st.chainOpen = false;
    st.segs.push({ t: "text", v: sl.before }, { t: "slot", i });
    return;
  }
  if (sl.isSubj) { st.chain = connector && st.chainOpen ? [...st.chain, sl.feat] : [sl.feat]; st.chainOpen = true; }
  else { st.chain = []; st.chainOpen = false; }
  phaseStructure(st, sl);
  phaseFusePreposition(st, sl);
  phaseArticleAndAdjective(st, sl);
  phaseNounAgreement(st, sl);
  phasePostverbalVerb(st, sl);
  if (sl.isSubj) phaseSubjectVerb(st, sl);
  phaseAnaphora(st, sl);
  phaseGovernPreposition(st, sl);
  phaseEmit(st, sl);
}

/** Il testo dopo lo spazio comincia con un verbo finito (saltando negazione, avverbi, pronomi)? @param {string} text */
function startsWithVerb(text) {
  let rest = text.replace(/^(\s*)(,\s*)?/, "");
  for (let k = 0; k < 4; k++) {
    const m = rest.match(/^([\p{L}'’]+)\s*/u);
    if (!m) return false;
    const lw = m[1].toLowerCase();
    if (AGR_SKIP.has(lw) || (CL_SKIP.has(lw) && !VERBS3_DB[lw])) { rest = rest.slice(m[0].length); continue; }
    return !!VERBS3_DB[lw];
  }
  return false;
}

/** Il soggetto sta dopo il verbo («Quando arriva ____»): il verbo prende il numero della risposta, e con essere + participio anche il genere. */
function phasePostverbalVerb(st, sl) {
  if (!sl.postSubj || !sl.feat) return;
  const g = sl.feat.g === "f" ? "f" : "m", n = sl.feat.n === "p" ? "p" : "s";
  if (sl.postSubj.kind === "simple") {
    const m = sl.before.match(/([\p{L}']+)(\s*)$/u);
    const v = m ? verbAgree(m[1], n) : null;
    if (m && v) { sl.before = sl.before.slice(0, m.index) + v + m[2]; st.parts[sl.i] = sl.before; }
    return;
  }
  const tail = sl.before.match(new RegExp(`(^|[\\s(«“"])(${POSTVERBAL_AUX_SRC})((?:\\s+(?:${POSTVERBAL_SKIP_SRC}))*)(\\s+)([\\p{L}]+)(\\s*)$`, "iu"));
  if (!tail || tail.index === undefined) return;
  const [, lead, aux, adv, gap, part, end] = tail;
  const aux2 = verbAgree(aux, n) ?? aux;
  const part2 = adjForm(part, g, n) ?? (POSTVERBAL_PARTICIPLE.test(part) ? agreeEnding(part, g, n) : part);
  sl.before = sl.before.slice(0, tail.index) + lead + aux2 + adv + gap + part2 + end;
  st.parts[sl.i] = sl.before;
}

// Il testo fisso dopo lo spazio che riprende la risposta ("lo ha vietato", "soltanto questo") ne prende genere e numero.
// Se lo spazio non è il soggetto, concorda solo un aggettivo o participio che lo segue subito ("ripieno di", "incluso").
function phaseAnaphora(st, sl) {
  if (!sl.feat || st.parts[sl.i + 1] === undefined) return;
  st.parts[sl.i + 1] = adaptAnaphora(st.parts[sl.i + 1], sl.feat);
  if (sl.isSubj) { st.subjFeat = sl.feat; return; }
  st.parts[sl.i + 1] = agreeFollowing(st.parts[sl.i + 1], sl.feat, true);
  // "____ non è ____, è un'opinione": la copula dopo la virgola ha ancora il soggetto di prima.
  const c2 = st.subjFeat && st.parts[sl.i + 1].match(/^(\s*,\s*)(è|era|sarà|sono|erano|saranno)(?=\s)/i);
  if (c2 && st.subjFeat) {
    const v = verbAgree(c2[2], st.subjFeat.n);
    if (v) st.parts[sl.i + 1] = c2[1] + caseLike(c2[2], v) + st.parts[sl.i + 1].slice(c2[0].length);
  }
}

// Risposta che comincia con l'articolo contratto ("Dei serpenti") e la preposizione prima dello spazio lo fornisce già: l'articolo si toglie.
function phasePrepareWhite(st, sl) {
  const { blackText, parts } = st;
  const i = sl.i;
  if (sl.white == null) return;
  const cPrep = (sl.before.match(/(^|\s)(di|a|da|in|su)\s*$/i) ?? [])[2] ?? (i === 0 && QUESTION_PREP.test(blackText) ? blackText.match(QUESTION_PREP)[1] : null);
  const cm = isBareName(sl.white) ? null : sl.white.trim().match(/^(dei|degli|delle|del|della|dello|dell'|dal|dalla|dallo|dai|dagli|dalle|al|allo|alla|ai|agli|alle|nel|nella|nei|negli|nelle|sul|sulla|sui|sugli|sulle|sullo)(?=\s)/i);
  const contrBase = cm ? ({ dei: "di", degli: "di", delle: "di", del: "di", della: "di", dello: "di", dal: "da", dalla: "da", dallo: "da", dai: "da", dagli: "da", dalle: "da", al: "a", allo: "a", alla: "a", ai: "a", agli: "a", alle: "a", nel: "in", nella: "in", nei: "in", negli: "in", nelle: "in", sul: "su", sulla: "su", sui: "su", sugli: "su", sulle: "su", sullo: "su" })[cm[1].toLowerCase()] : null;
  if (cPrep && contrBase && cPrep.toLowerCase() === contrBase) sl.white = sl.white.trim().slice(cm[0].length).trimStart();
  const cop = agreeCopula(sl.before, sl.white, sl.feat ?? undefined);
  if (cop !== null) { parts[i] = cop; sl.before = cop; }
}

// Dati della risposta che servono alle fasi successive: inizio di frase, numero richiesto, articolo, nome senza articolo.
function phaseStructure(st, sl) {
  const { parts } = st;
  const i = sl.i;
  const { before, white } = sl;
  sl.atEnd = parts[i + 1].trim() === "" && i === parts.length - 2;
  // Inizio di frase: solo all'inizio della carta o dopo un punto, non dopo un altro spazio nel mezzo.
  sl.atStart = (before.trim() === "" && (i === 0 || st.prevKept || /[.!?]\s*$/.test(parts[i - 1] ?? ""))) || /[.!?]\s*$/.test(before);
  // Carta bianca con nome comune: la porto al numero della frase, poi metto l'articolo.
  sl.cue = numberCue(st.blackText, parts[i] ?? "");
  sl.artRe = /^((?:il|lo|la|i|gli|le|uno|una|un)\s+|l'|un')/i;
  sl.stripped = sl.artRe.test(white.trim()) && !/\s\p{Lu}/u.test(white.trim().replace(sl.artRe, "")) ? white.trim().replace(sl.artRe, "") : white.trim();
  sl.hasArt = sl.stripped !== white.trim();
  // Genere dell'articolo scritto sulla carta (nessuno per «l'»): lo rispettano anche le fasi che rileggono la risposta senza articolo.
  const cardArt = white.trim().match(/^(il|lo|la|i|gli|le|uno|una|un'|un)(?=\s|')/i);
  sl.cardG = cardArt ? ({ il: "m", lo: "m", i: "m", gli: "m", un: "m", uno: "m", la: "f", le: "f", una: "f", "un'": "f" })[cardArt[1].toLowerCase()] ?? null : null;
  // Due nomi coordinati senza articolo ("Sole e arcobaleni"): restano nudi, senza articolo davanti al primo soltanto.
  sl.coord = !sl.hasArt && !!nominalCoordination(white);
  sl.noCapsInside = !/\s\p{Lu}/u.test(white.trim());
  // «72 vergini», «Otto abbonamenti», «Tutti gli ex»: il numero fa da determinante, la risposta resta com'è e non vuole articolo né partitivo.
  sl.counted = isCounted(white);
}

// Preposizione unita al nome: "di pane" → "del pane"; "pensare a un genocidio" → "pensare al genocidio"; "ad abbuffarsi" davanti a vocale.
function phaseFusePreposition(st, sl) {
  const { parts } = st;
  const i = sl.i;
  const pp = isBareName(sl.white) ? null : sl.white.trim().match(/^(di|a|da|in|su)\s+(\p{L}[\p{L}\s'-]*?)([.!?]*)$/iu);   // «Di Maio» è un cognome, non «di» + nome
  if (pp && !sl.hasArt) {
    const info = whiteAgreement(pp[2]);
    const artF = info ? defForm(info.g, info.n, firstWord(pp[2]), null) : null;
    const joined = artF ? CONTRACT[pp[1].toLowerCase()][artF] : null;
    if (joined) {
      sl.before = sl.before.replace(/\s*$/, " ") + joined + (joined.endsWith("'") ? "" : " ");
      parts[i] = sl.before;
      sl.white = pp[2] + pp[3];
      sl.fusedPrep = true;
    }
  }
  if (sl.fusedPrep) return;
  // La preposizione può aprire una citazione: «Da ____». Se è maiuscola, anche la forma unita ("Dal") lo resta.
  const tp = sl.before.match(/(^|[\s«“"(])(a|di|da|in|su)\s*$/i);
  const wt = sl.white.trim();
  const ind = wt.match(/^(un|uno|una)\s+(\p{L}[\p{L}\s'-]*?)([.!?]*)$/iu);
  const preWord = ((sl.before.replace(/\s*(a|di|da|in|su)\s*$/i, "").match(/[\p{L}']+\s*$/u) || [""])[0] ?? "").trim();
  if (tp && ind && tp[2].toLowerCase() === "in" && TRANSFORM_VERB.test(preWord)) {
    // "si è trasformato in un metodo": l'articolo indeterminativo resta com'è.
  } else if (tp && ind && !/^\p{Lu}/u.test(tp[2])) {
    // «per colpa di un robusto mongoloide», «penso a una password»: la carta ha il suo articolo indeterminativo e se lo tiene (non diventa «del», «alla»).
  } else if (tp && ind && CONTRACT[tp[2].toLowerCase()]) {
    // Solo se la preposizione è maiuscola, cioè apre un'insegna o una citazione («Da ____»: «Dal cane»), la carta ne prende la forma unita.
    const prep = tp[2].toLowerCase();
    // Genere e numero li dice l'articolo della carta ("Un concorrente" resta maschile anche se il lessico ha solo «la concorrente»).
    const restInfo = whiteAgreement(ind[2]);   // «uno che va a…» non è un nome: lì la preposizione resta semplice
    const info = restInfo ? whiteAgreement(wt) ?? restInfo : null;
    const artF = info ? defForm(info.g, info.n, firstWord(ind[2]), null) : null;
    const joined = artF ? CONTRACT[prep][artF] : null;
    if (joined) {
      const jf = /^\p{Lu}/u.test(tp[2]) ? joined.charAt(0).toUpperCase() + joined.slice(1) : joined;
      sl.before = sl.before.replace(/(^|[\s«“"(])(a|di|da|in|su)\s*$/i, (m, sp) => sp + jf + (jf.endsWith("'") ? "" : " "));
      parts[i] = sl.before;
      sl.white = ind[2] + ind[3];
      sl.fusedPrep = true;
    }
  } else if (tp && tp[2].toLowerCase() === "a" && /^[aà]/i.test(wt) && !/^(uno|una|un|l'|il|i)\b/i.test(wt)) {
    // La "d" eufonica solo davanti alla stessa vocale ("ad andare", "ad Anna"), non davanti a "e", "i", "o", "u" ("a emozioni", "a oche").
    sl.before = sl.before.replace(/(^|[\s«“"(])a\s*$/i, (m, sp) => sp + "ad ");
    parts[i] = sl.before;
    if (!isProperName(wt) && !/^\p{Lu}{2,}\b/u.test(wt)) sl.white = wt.charAt(0).toLowerCase() + wt.slice(1);
    sl.fusedPrep = true;
  }
}

// Verbo di apertura, aggettivo dopo una copula: niente articolo, e l'aggettivo si accorda.
function phaseArticleAndAdjective(st, sl) {
  const { before } = sl;
  sl.firstW = (sl.white.trim().split(/\s+/)[0] || "").toLowerCase().replace(/[^\p{L}']/gu, "");
  // Verbo di apertura ("balla il tango"): se la parola seguente è un articolo o un pronome, è un verbo anche se il lessico conosce un nome uguale.
  const second = (sl.white.trim().split(/\s+/)[1] || "").toLowerCase();
  sl.verbFirst = !!VERBS3_DB[sl.firstW] && (/^(il|lo|la|i|gli|le|un|una|uno|sempre|troppo|molto|tanto|poco|ogni|mai)$/.test(second) || !(LEX_DB[sl.firstW] || []).some((c) => c.startsWith("N")));
  // Aggettivo dopo una copula ("è noioso"): niente articolo.
  sl.adjAfterCopula = /(^|\s)(è|sono|era|erano|sarà|saranno|sembra|sembrano|diventa|diventano|resta|restano|rimane|rimangono)\s*$/i.test(before) && (LEX_DB[sl.firstW] || []).some((c) => c.startsWith("A")) && !(LEX_DB[sl.firstW] || []).some((c) => c.startsWith("N")) && !FORCE_NOUN.has(sl.firstW);
  if (sl.adjAfterCopula) {
    const cop = (before.trim().split(/\s+/).pop() || "").toLowerCase();
    const plural = /^(sono|erano|saranno|sembrano|diventano|restano|rimangono)$/.test(cop);
    const core = sl.white.trim().replace(/[.!?]+$/, "");
    const adjN = adjustAdj(core, plural ? "p" : "s");
    if (adjN) sl.white = adjN + sl.white.trim().slice(core.length);
  }
}

// Nome comune nella risposta: numero, articolo e determinante. Le risposte con verbo o aggettivo restano come sono.
function phaseNounAgreement(st, sl) {
  const { parts, blackText, whites } = st;
  const i = sl.i;
  if (sl.coord) return;
  // «Vietato ____»: il participio prende genere e numero della risposta, anche se la risposta resta com'è ("Vietata la cronologia di ChatGPT").
  const signed = SIGN_PARTICIPLE.exec(sl.before);
  if (signed) {
    const f = subjectFeatures(sl.white);
    sl.before = sl.before.slice(0, signed.index) + signed[1] + signed[2] + agreeEnding(signed[2] + "o", f.g, f.n).slice(-1) + signed[4];
  }
  if (sl.counted) return;
  if (!((!sl.hasArt || sl.noCapsInside) && !sl.verbFirst && !sl.fusedPrep && !sl.adjAfterCopula)) return;
  // Il numero lo dice la risposta ("calze" è plurale), non la sola desinenza.
  const own0 = nounOf(sl.stripped);
  const wa = whiteAgreement(sl.stripped);
  // "Gay", "Amish", "Nerd": la risposta è già al plurale anche se il lessico non li conosce come nomi ("i gay sono stati...").
  const groupWord = wa && PLURAL_BY_DEFAULT.has(sl.stripped.trim().replace(/[.!?]+$/, "").toLowerCase());
  const own = own0 && wa ? { ...own0, n: wa.n, g: wa.g } : groupWord ? { g: wa.g, n: wa.n } : own0;
  if (!own) return;
  const { cue, stripped, hasArt, artRe } = sl;
  // Un nome con due generi ("il vocale" = messaggio, "la vocale" = lettera): se la carta ha già l'articolo, decide quello.
  if (hasArt) {
    const a0 = sl.white.trim().match(artRe)[1].trim().toLowerCase();
    const ag = a0 === "un'" ? "f" : (ART[a0]?.g ?? null);
    if (ag && ag !== own.g) {
      const ws = stripped.replace(/[^\p{L}'\s-]/gu, " ").trim().split(/\s+/);
      const hw = ws[headIndex(ws)];
      if (hw && (readings(hw, "N").has(ag + own.n) || (isCommonGenderNoun(hw) && agreeWithGender(ws, hw, ag)))) own.g = ag;
    }
  }
  // Parentela o titolo + nome proprio ("Zia Franca", "Dottor Rossi"): è un nome proprio, quindi nessun articolo davanti, solo la preposizione ("con zia Franca", "a zia Franca").
  // Il nome dopo il titolo non si accorda ("dottor Rossi", non "dottor Rosso").
  const titled = !hasArt && (TITLE_NAME.test(stripped) || SACRED_NAME.test(stripped));
  const flexed = titled ? stripped : inflectPhrase(stripped, cue ?? own.n, own.g ?? undefined) ?? stripped;
  const artWord = hasArt ? sl.white.trim().match(artRe)[1].trim().toLowerCase() : "";
  const kind = hasArt ? (/^(il|lo|la|l'|i|gli|le)$/.test(artWord) ? "def" : "indef") : null;
  const det = /(^|\s)(quante|quanti|quanta|quanto|tante|tanti|tanta|tanto|poche|pochi|poca|poco|troppe|troppi|troppa|troppo|parecchi|parecchie|due|tre|quattro|cinque|sei|sette|otto|nove|dieci|questo|questa|quest'|quel|quella|ogni|mio|mia|tuo|tua|suo|sua|nostro|nostra|vostro|vostra|loro|alcuni|alcune|qualche|nessun|nessuna|molto|molti|molte|poco|tanto|troppo|ogni)\s*$/i.test(sl.before);
  if (det) sl.before = fixDeterminer(sl.before, own.g, cue ?? own.n);
  // La preposizione può essere già nel nero o richiesta dal verbo che sta davanti («Penso ____» → «a ____», messa dopo): in tutti e due i casi la risposta
  // non prende il partitivo («penso alle caccole», non «alle delle caccole»).
  const verbGoverned = !sl.postSubj && !!governedPrep(sl.before) && !/sogn\p{L}*\s*$/iu.test(sl.before);
  const afterPrep = /(^|\s)(di|a|da|in|su|con|per|tra|fra|senza|contro|dopo|verso|sotto|sopra|oltre|durante|presso|lungo|entro)\s*$/i.test(sl.before) || (i === 0 && QUESTION_PREP.test(blackText)) || verbGoverned;
  const blackArt = /(^|\s)(un|uno|una|un'|il|lo|la|l'|i|gli|le)\s*$/i.test(sl.before);
  // Nomi di massa o astratti: senza articolo nella carta prendono il determinativo ("il tetano"), non "un tetano".
  const massNoun = !hasArt && !det && isMassWord(firstWord(stripped).toLowerCase());
  // Soggetto plurale davanti al verbo ("i batteri sono vietati"): articolo determinativo, non il partitivo ("dei batteri sono vietati").
  // Anche con più soggetti uniti da "e" / virgola prima del verbo: "____ e ____ sono vietati".
  const subjectBeforeVerb = () => {
    for (let j = i + 1; j < parts.length; j++) {
      if (startsWithVerb(parts[j] ?? "")) return true;
      if (!/^\s*[,;]?\s*(e|ed|o|oppure)?\s*$/i.test(parts[j] ?? "")) return false;
    }
    return false;
  };
  const preverbal = sl.isSubj && subjectBeforeVerb();
  // Risposta a "Qual è ...?", "Chi è ...?": dopo la copula la risposta ha il determinativo ("I mutilati", "Il razzismo"), non il partitivo.
  // Lo stesso quando "Cosa" è il soggetto del verbo ("Cosa piace ai neri? Il tetano.") o la domanda è "Perché ...?".
  const answerDef = /(^|[.!?]\s+)(qual[ei]?|chi|che cos['’]è|cos['’]è|perch[eé])(?![\p{L}])[^?]*\?\s*$/iu.test(sl.before)
    || /(^|[.!?]\s+)(che\s+)?cosa\s+(non\s+)?((mi|ti|ci|vi|si|le|gli)\s+)?(non\s+)?(piace|piacciono|migliora|peggiora|fece|fa|fanno|permette|permetterebbe|crea|aiuta|aiuterebbe|rende|causa|succede|accade|fallisce|sarà|è|era|rovina|salva|uccide|serve|servirebbe)(?![\p{L}])[^?]*\?\s*$/iu.test(sl.before);
  // Nomi di massa: partitivo ("del razzismo", come "dei mutilati" al plurale); determinativo per soggetto, dopo preposizione e nelle risposte.
  // Dopo la copula ("è la speranza", non "è della speranza": quello vorrebbe dire "appartiene") e davanti a "contro" ("il sexting contro lo sniffare colla").
  const afterCopula = /(^|\s)(è|era|fu|sarà|sarebbe|sembra|diventa|resta|rimane|sono|erano|furono|saranno|sarebbero|sembrano|diventano|restano|rimangono)\s*$/i.test(sl.before);
  const versus = /^\s*(contro|vs\.?)\s/i.test(parts[i + 1] ?? "");
  // Dopo una negazione nella stessa frase il partitivo suona male ("non sopporta della pigrizia"): vuole il determinativo.
  const negated = /(^|[.!?;:]\s*|\s)non\s[^.,;:?!]*$/i.test(sl.before);
  const objDef = afterDefiniteVerb(sl.before);
  const massDef = !!signed || preverbal || objDef || sl.postSubj || afterPrep || blackArt || afterCopula || versus || answerDef || negated || /\bcome\s+si\s+(fa|fanno)\s*$/i.test(sl.before) || /^\s*,?\s*(soltanto|solo|proprio)\s+quest[oa]\b/i.test(parts[i + 1] ?? "") || MASS_DEFINITE_ONLY.has(firstWord(stripped).toLowerCase());
  // Un'istituzione con il nome in maiuscolo ("Guardia di Finanza", "Agenzia delle Entrate") è una sola e vuole il determinativo.
  const institution = !hasArt && isInstitution(stripped.replace(/[.!?]+$/, "").split(/\s+/));
  const kindNow = massNoun ? (massDef ? "def" : "part") : (kind ?? (institution ? "def" : signed ? "def" : (cue ?? own.n) === "p" && !afterPrep && !blackArt ? (preverbal || answerDef || negated || objDef || sl.postSubj ? "def" : "indef") : undefined));
  // Elenco di passi ("Passo 2: ____"): il nome di massa o plurale sta senza articolo, come un titolo ("Passo 2: selezione naturale"), non col partitivo.
  const stepLabel = /\bPass[oi]\s+\d+\s*:\s*$/i.test(sl.before) && !hasArt && (kindNow === "part" || ((cue ?? own.n) === "p" && kindNow === "indef"));
  // Dopo una preposizione semplice il nome nudo non prende "uno/un": ci pensa la contrazione ("allo stupro").
  const bareAfterPrep = !hasArt && (/(^|[\s«“"(])(a|di|da|in|su)\s*$/i.test(sl.before) || (i === 0 && QUESTION_PREP.test(blackText)));
  // Con la domanda prima ("Di cosa ...? ") la risposta resta minuscola: la preposizione della domanda la introduce.
  const bare = nounPhrase(flexed, sl.atStart && !(i === 0 && QUESTION_PREP.test(blackText)), { n: cue ?? own.n, kind: kindNow, noArt: det || bareAfterPrep || stepLabel || titled || QUANT_SG.test(firstWord(stripped)), g: artWord === "un'" ? "f" : (own.g ?? undefined), group: !!groupWord, keepCap: hasArt && properAfterArticle(sl.white) });
  if (bare) sl.white = bare;
  // Due risposte nella stessa carta: se la prima chiude con "con il ...", la seconda, se è un nome nudo e la domanda è "come?", riprende "con" ("ti domandi come? con dei fantasmi").
  const rawW = (whites[i] ?? "").trim();
  if (i > 0 && /\bcome\?/i.test(blackText) && /\bcon\s+(il|lo|la|l'|i|gli|le)\b[^,;:!?]*\.?\s*$/i.test(whites[i - 1] ?? "") && !hasArt && !/^(il|lo|la|l'|i|gli|le|un|una|uno|un'|dei|degli|delle|con|di|a|da|in|su|per)\s/i.test(rawW)) {
    const wb = isProperName(flexed) ? flexed : flexed.charAt(0).toLowerCase() + flexed.slice(1);
    const artC = indefForm(own.g, cue ?? own.n, firstWord(flexed));
    sl.before = sl.before.replace(/\s*$/, " ") + ((/\.\s*$/.test(sl.before) || /\.\s*$/.test(whites[i - 1] ?? "")) && !/\?/.test(parts[i] ?? "") ? "Con " : "con ");
    sl.white = artC + " " + wb;
  }
  sl.subjNum = cue ?? own.n;
  // I tratti della risposta come appare nella frase: gli stessi li vedranno il verbo, i participi e i pronomi che la riprendono.
  if (!nominalCoordination(whites[i] ?? "")) {
    sl.feat = { g: own.g ?? own0?.g ?? sl.feat?.g ?? "m", n: cue ?? own.n };
    if (sl.isSubj && st.chain.length) st.chain[st.chain.length - 1] = sl.feat;
  }
}

// Il verbo (o il participio, l'aggettivo) dopo lo spazio concorda con il soggetto: la risposta, o tutte le risposte unite da "e".
function phaseSubjectVerb(st, sl) {
  const i = sl.i;
  if (sl.white == null || st.parts[i + 1] === undefined || !st.chain.length) return;
  const chain = st.chain;
  const plural = chain.length > 1 || chain.some((f) => f.n === "p");
  const gender = chain.length > 1 ? (chain.every((f) => f.g === "f") ? "f" : "m") : chain[0].g;
  st.parts[i + 1] = agreeFollowing(st.parts[i + 1], { g: gender, n: plural ? "p" : "s" });
}

// Verbi dopo i quali un nome astratto (una malattia, un vizio, un problema) è l'oggetto di cui si parla, non una quantità:
// «saper gestire il tetano», non «gestire del tetano» (il partitivo vale per consumare, avere, dare: «ho bevuto del vino»).
const DEFINITE_OBJECT_VERB = /^(gest(?:ir|isc|ì|it|iv)\p{L}*|affront\p{L}*|combatt\p{L}*|cur(?:are|ar|a|ano|ava|avano|erà|erebbe|ato|i|iamo)|evit\p{L}*|preven(?:ir|g|ut|iv)\p{L}*|super(?:are|ar|a|ano|iamo|erà|erebbe|ato|i)|sconfigg\p{L}*|sconfitt\p{L}*|tem(?:ere|e|ono|iamo|evo|eva|uto)|odi(?:are|a|ano|amo|o)|studi\p{L}*|conosc\p{L}*|capir\p{L}*|capisc\p{L}*|spieg\p{L}*|insegn\p{L}*|vietar\p{L}*|aboli\p{L}*|elimin\p{L}*|risolv\p{L}*|risolt\p{L}*|ignor\p{L}*|difend\p{L}*|difes\p{L}*|sopport\p{L}*|accett\p{L}*|rispett\p{L}*|denunci\p{L}*|critic\p{L}*|giustific\p{L}*|festegg\p{L}*|celebr\p{L}*|legalizz\p{L}*|sfrutt\p{L}*|domin\p{L}*|controll\p{L}*|amministr\p{L}*|organizz\p{L}*|pianific\p{L}*|monitor\p{L}*|riconosc\p{L}*|diagnostic\p{L}*|trattar\p{L}*|cancell\p{L}*|rimuov\p{L}*|rimoss\p{L}*|debell\p{L}*|contrast\p{L}*|reprim\p{L}*|tollera\p{L}*|apprezz\p{L}*|detest\p{L}*)$/iu;
/** L'ultima parola prima dello spazio è uno di quei verbi. @param {string} before */
const afterDefiniteVerb = (before) => DEFINITE_OBJECT_VERB.test((before.match(/([\p{L}]+)\s*$/u) || [])[1] ?? "");

// Verbi che si mettono davanti al loro soggetto: «Quando arriva ____», «Ecco che parte ____», «Quando è arrivata ____». Lo spazio è il soggetto:
// niente preposizione («arrivare a»), articolo determinativo, e il verbo (terza persona, anche con essere + participio) prende genere e numero della risposta:
// «arrivano le iniezioni», «sono arrivate le iniezioni».
const POSTVERBAL_VERBS = new Set(("arrivare partire entrare uscire cominciare iniziare finire continuare morire tornare ritornare scappare fuggire scoppiare nascere cadere venire succedere accadere capitare mancare esistere "
  + "apparire comparire sparire scomparire esplodere crollare scattare spuntare sbucare giungere scendere salire passare risuonare suonare squillare").split(" "));
// I participi di quei verbi, senza la desinenza (regolari e irregolari): «arrivat» + o/a/i/e.
const POSTVERBAL_PARTICIPLE = /^(arrivat|partit|entrat|uscit|cominciat|iniziat|finit|continuat|mort|tornat|ritornat|scappat|fuggit|scoppiat|nat|cadut|venut|success|accadut|capitat|mancat|esistit|appars|compars|sparit|scompars|esplos|crollat|scattat|spuntat|sbucat|giunt|sces|salit|passat|risuonat|suonat|squillat)[oaie]$/iu;
const POSTVERBAL_AUX_SRC = "è|era|fu|sarà|sarebbe|sono|erano|furono|saranno|sarebbero";
const POSTVERBAL_LEAD = /^(quando|se|appena|finché|finche|mentre|ecco|ma|e|ed|poi|come|dove|che|ora|adesso|quindi|allora|perché|siccome|sennò|altrimenti)$/i;
const POSTVERBAL_SKIP_SRC = "non|mai|sempre|già|ancora|finalmente|subito|improvvisamente|ormai|presto|tardi";
const POSTVERBAL_SKIP = new RegExp(`^(${POSTVERBAL_SKIP_SRC})$`, "i");
/** @param {string} before il testo prima dello spazio @returns {{kind: "simple"|"compound"}|null} */
function postverbalSubject(before) {
  const words = before.trim().split(/\s+/);
  const last = (words.pop() ?? "").replace(/[^\p{L}']/gu, "").toLowerCase();
  /** @type {"simple"|"compound"} */
  let kind = "simple";
  const e = (VERBS3_DB[last] || [])[0];
  if (!(e && POSTVERBAL_VERBS.has(e[0]))) {
    // «è arrivata», «sono finalmente arrivate»: ausiliare + participio.
    if (!POSTVERBAL_PARTICIPLE.test(last)) return null;
    while (words.length && POSTVERBAL_SKIP.test(words[words.length - 1])) words.pop();
    if (!new RegExp(`^(${POSTVERBAL_AUX_SRC})$`, "i").test((words.pop() ?? "").replace(/[^\p{L}]/gu, ""))) return null;
    kind = "compound";
  }
  // Prima del verbo: niente, una punteggiatura, o una congiunzione («quando», «se», «ecco che»): non un altro soggetto («mio fratello arriva …»).
  while (words.length && POSTVERBAL_SKIP.test(words[words.length - 1])) words.pop();
  const lead = words[words.length - 1];
  return !lead || /[,;:.!?«“"(]$/.test(lead) || POSTVERBAL_LEAD.test(lead.replace(/[^\p{L}]/gu, "")) ? { kind } : null;
}

// Preposizione richiesta dal verbo o già nel nero ("partecipino a ____"), o preposizione della domanda ("A cosa ...?").
const TRANSFORM_VERB = /(trasform|cambi|convert|divent|riduc|sciogli|trasfigur)\p{L}*$/iu;
// Nomi e aggettivi dopo i quali "di" introduce il contenuto o la quantità, senza articolo: "pieno di", "un pizzico di".
const BARE_DI_HEAD = /^(ripien[oaie]|pien[oaie]|pizzico|po'|poco|mare|sacco|mucchio|tipo|genere|specie|tanto|troppo|abbastanza|colm[oaie]|caric[oaie]|ricc[oaie]|priv[oaie]|vuot[oaie]|pezzo|fetta|bicchiere|tazza|cumulo|montagna|valanga|gocci[ao]|goccia|strato|nuvola|dose|spruzzat[ae]|manciata|spolverata|filo|fiotto|rivolo|pugno|cucchiaio|cucchiaino|litro|chilo|etto|grammo|porzione|boccata|sorso|goccio)$/iu;
// Misure e porzioni: "un pizzico di", "una manciata di", "un sorso di" + contenuto senza articolo.
const MEASURE_DI_HEAD = /^(pizzico|spruzzat[ae]|manciata|spolverata|goccia|gocci[ao]|goccio|sorso|filo|fiotto|rivolo|cucchiaio|cucchiaino|litro|chilo|etto|grammo|porzione|boccata|dose|strato|bicchiere|tazza|mucchio|sacco|cumulo|montagna|valanga|nuvola)$/iu;
// Cartello: «Vietato ____», «Proibita ____»: il participio davanti alla risposta ne prende genere e numero, e la risposta vuole il determinativo.
/** Titolo o grado di parentela seguito da un nome con la maiuscola («Zia Maria», «Dottor House»): non «un cugino ubriaco». */
const TITLE_NAME = { test: (/** @type {string} */ t) => TITLE_WORD.test(t) && /^\S+\s+\p{Lu}/u.test(t) };
const TITLE_WORD = /^(zia|zio|nonna|nonno|cugin[oa]|suocer[oa]|cognat[oa]|maestr[oa]|professor(?:e|essa)?|dottor(?:e|essa)?|signor(?:a|ina)?|prof\.?|dott\.?|ing\.?|avv\.?|commissario|ingegnere|avvocato)\s+\p{L}+/iu;
/** Titolo religioso con la maiuscola + nome ("Padre Pio", "Madre Teresa", "San Francesco"): nome proprio intero, non si accorda nulla ("Pio" non è l'aggettivo). */
const SACRED_NAME = /^(?:Papa|Madre|Padre|Don|San|Sant|Santa|Suor|Frate|Fra|Monsignor)\s+\p{Lu}\p{L}+/u;
const SIGN_PARTICIPLE = /(^|[\s«“"(])(vietat|proibit|consentit|permess|ammess)([oaie])(\s*)$/i;
const POSSESSIVE_OR_DEMONSTRATIVE = /^(mi[oa]|mie|miei|tu[oa]|tue|tuoi|su[oa]|sue|suoi|nostr[oaie]|vostr[oaie]|loro|quest[oaie]|quell[oaie]|quegli|quei|quel|quello|codest[oaie])$/iu;
function phaseGovernPreposition(st, sl) {
  const { blackText } = st;
  const i = sl.i;
  const { white } = sl;
  let before = sl.before;
  const gov = sl.postSubj || (/sogn\p{L}*\s*$/iu.test(before) && whiteAgreement(white.trim()) !== null) ? null : governedPrep(before);
  sl.prefixed = false;
  sl.pre = null;
  // Preposizione (richiesta dal verbo, oppure già nel nero: "partecipino a ____") + nome senza articolo: si unisce all'articolo giusto ("ai Ditalini", "alle caccole").
  const govWord = (white.trim().split(/\s+/)[0] || "").toLowerCase().replace(/[^\p{L}']/gu, "");
  const trailPrep = !gov ? before.match(/(^|[\s«“"(])(a|di|da|in|su)\s*$/i) : null;
  const prepKey = gov ?? (trailPrep ? trailPrep[2].toLowerCase() : null);
  const barePlain = !sl.counted && !sl.hasArt && !sl.verbFirst && !sl.adjAfterCopula && !sl.fusedPrep && !DET_START.test(white.trim()) && !/^(del|dello|della|dell'|dei|degli|delle)(\s|(?<=')(?=\p{L}))/iu.test(white.trim()) && !isProperName(white) && !TITLE_NAME.test(white.trim()) && !ART[govWord] && !/^(l'|un')/i.test(white.trim()) && !((LEX_DB[govWord] || []).some((c) => c.startsWith("A")) && !(LEX_DB[govWord] || []).some((c) => c.startsWith("N")));
  // Il sostantivo in -e (pane, latte) non ha desinenza che dica il genere: lo tratto come singolare maschile.
  const barInfo = barePlain ? (whiteAgreement(white.trim()) ?? nounOf(white.trim()) ?? (/^\p{Ll}+e[.!?]*$/u.test(white.trim()) && !/(ole|ile|ule|ate|ose)[.!?]*$/.test(white.trim()) ? { g: "m", n: "s" } : null)) : null;
  // "ripiena di caccole", "un pizzico di sale", "si è trasformata in caccole": qui il nome resta nudo.
  const wordBefore = ((before.replace(/\s*(a|di|da|in|su)\s*$/i, "").match(/[\p{L}']+\s*$/u) || [])[0] ?? "").trim().toLowerCase();
  // "una spruzzata di selezione naturale", non "della selezione naturale": dopo una misura il contenuto non ha l'articolo
  // (resta con possessivi e dimostrativi: "un pizzico del mio rispetto", "una dose di questa roba").
  if (prepKey === "di" && !sl.coord && MEASURE_DI_HEAD.test(wordBefore)) {
    const t = sl.white.trim();
    const art = t.match(/^(?:(?:il|lo|la|i|gli|le)\s+|l')(?=\p{L})/iu);
    if (art && !POSSESSIVE_OR_DEMONSTRATIVE.test(t.slice(art[0].length).split(/\s+/)[0])) sl.white = t.slice(art[0].length);
  }
  const keepBare = sl.coord || (prepKey === "di" && BARE_DI_HEAD.test(wordBefore)) || (prepKey === "in" && TRANSFORM_VERB.test(wordBefore));
  const govBare = !!prepKey && !!CONTRACT[prepKey] && !!barInfo && !keepBare;
  if (keepBare && !sl.coord && prepKey === "in" && trailPrep && barInfo && barInfo.n === "s") {
    // "si è trasformato in un metodo": l'articolo va nella risposta, perché dopo la preposizione fixArticle lo toglierebbe.
    const art = indefForm(barInfo.g, "s", govWord);
    sl.white = art + (art.endsWith("'") ? "" : " ") + sl.white;
  } else if (govBare) {
    const info = barInfo;
    const j0 = CONTRACT[prepKey][defForm(info.g, info.n, govWord, null)];
    const joined = trailPrep && /^\p{Lu}/u.test(trailPrep[2]) ? j0.charAt(0).toUpperCase() + j0.slice(1) : j0;   // «Da» → «Dal»
    const sep = joined.endsWith("'") ? "" : " ";
    if (trailPrep) before = before.replace(/(^|[\s«“"(])(a|di|da|in|su)\s*$/i, (m, sp) => sp + joined + sep);
    else before = before.replace(/\s*$/, " ") + joined + sep;
  } else if (gov) before = before.replace(/\s*$/, " ") + gov + " ";
  else if (i === 0 && QUESTION_PREP.test(blackText)) {
    // La risposta alla domanda prende la preposizione della domanda, unita all'articolo se c'è.
    const prep = blackText.match(QUESTION_PREP)[1].toLowerCase();
    // Il partitivo della carta ("Delle scuse") cede il posto alla preposizione della domanda: "A cosa rinuncio? Alle scuse".
    let qWhite = white;
    const part = prep !== "di" ? white.trim().match(/^(dell'|(?:del|dello|della|dei|degli|delle)\s+)/i) : null;
    if (part) {
      const art = ({ "dell'": "l'", del: "il", dello: "lo", della: "la", dei: "i", degli: "gli", delle: "le" })[part[1].trim().toLowerCase()];
      qWhite = art + (art.endsWith("'") ? "" : " ") + white.trim().slice(part[0].length);
    }
    sl.pre = contractFromWhite(prep + " ", qWhite);
    // Nome comune senza articolo ("A cosa ...? Ditalini"): la preposizione si unisce all'articolo giusto ("Ai Ditalini").
    // Non con determinanti e negazione ("Di sua altezza", "Di quella cosa", "Di non fregarsene"): lì la preposizione resta semplice.
    const qWord = (white.trim().split(/\s+/)[0] || "").toLowerCase().replace(/[^\p{L}']/gu, "");
    const qFunc = sl.counted || /^\d/.test(white.trim()) || POSSESSIVE_OR_DEMONSTRATIVE.test(qWord) || /^(non|ogni|qualche|alcun[ei]|alcune|molt[ie]|tant[ie]|poch[ie]|tutt[ie]|nessun[oa]?)$/.test(qWord);
    const qInfo = !sl.pre && CONTRACT[prep] && !sl.hasArt && !sl.verbFirst && !qFunc && !isProperName(white) && !TITLE_NAME.test(white.trim()) && !ART[qWord] && !/^(l'|un')/i.test(white.trim()) ? whiteAgreement(white.trim()) : null;
    const qJoined = qInfo ? CONTRACT[prep][defForm(qInfo.g, qInfo.n, qWord, null)] : null;
    if (qJoined) sl.pre = { before: qJoined.endsWith("'") ? qJoined : qJoined + " ", white };
    sl.prefixed = true;
    // "A cosa rinuncio? Ad avere...": davanti a un'altra "a" la preposizione diventa "ad", come nel resto della carta.
    const qPrep = prep === "a" && !sl.pre && /^[aà]/i.test(qWhite.trim()) ? "ad" : prep;
    before = before.replace(/\s*$/, " ") + (sl.pre ? sl.pre.before : qPrep + " ");
  }
  sl.before = before;
}

// Il pezzo finale: contrazione, articolo da togliere, punteggiatura, maiuscole, e il segmento della risposta.
function phaseEmit(st, sl) {
  const { parts } = st;
  const i = sl.i;
  const { white, atStart, atEnd } = sl;
  let before = sl.before;
  const contracted = sl.pre ? { before: "", white: sl.pre.white } : contractFromWhite(before, white);
  const fixed = contracted && !sl.pre ? { before: contracted.before, consumed: true }
    : sl.prefixed ? { before, consumed: false }
    : fixArticle(before, white, sl.cardG);
  let w = contracted ? contracted.white.trim() : white.trim();
  // Se l'articolo è stato riscritto, togli quello della risposta per non averne due.
  if (fixed.consumed && /^(il|lo|la|i|gli|le|un|uno|una)\s+/i.test(w)) {
    w = w.replace(/^\S+\s+/, "");
  } else if (fixed.consumed && /^(l'|un')(?=\p{L})/iu.test(w)) {
    w = w.replace(/^\S+?'/u, "");
  }
  // Il punto della risposta si toglie, a meno che la prossima cosa sia un altro spazio: allora chiude una frase.
  const nextIsBlank = i + 2 < parts.length && parts[i + 1].trim() === "";
  st.keptPunct = !atEnd && nextIsBlank && /[.!?]+$/.test(w);
  if (!atEnd && !st.keptPunct) w = w.replace(/[.!?]+$/, "");
  // Nome proprio dopo l'articolo ("il Messico"): mantiene la maiuscola. La maiuscola dopo l'articolo resta solo per i nomi propri, non per "il Papa".
  const wTrim = white.trim();
  const artMatch = wTrim.match(sl.artRe);
  const restW = artMatch ? wTrim.slice(artMatch[0].length) : wTrim;
  const keepCase = isProperName(restW);
  // Anche quando l'articolo si è fuso con la preposizione ("al Grinch a Monza") e non è più davanti al nome, la maiuscola resta.
  const capAfterArt = properAfterArticle(st.whites?.[i] ?? white) || properAfterArticle(white);
  // La risposta con la preposizione della domanda ("Di cosa ...? Di essere ...") sta in mezzo alla frase, non all'inizio.
  // L'articolo rimasto davanti al nome ("Lo Schiaccianoci: ...") va comunque in minuscolo in mezzo alla frase.
  if (!atStart || sl.prefixed) w = (keepCase || capAfterArt) && !sl.artRe.test(w) ? w : elideUna(lowerIfMidSentence(w));
  else if (w && /^\p{Ll}/u.test(w) && /(^\s*|[.!?]\s*)$/.test(fixed.before)) w = w.charAt(0).toUpperCase() + w.slice(1);
  // Il prefisso aggiunto prima della risposta ("dei ", "di ") apre la frase: anche lui vuole la maiuscola dopo il punto, l'esclamativo e l'interrogativo.
  const fbCap = atStart ? fixed.before.replace(/([.!?]\s+)(\p{Ll})([^.!?]*)$/u, (m, p, c, t) => p + c.toUpperCase() + t) : fixed.before;
  // Un infinito dopo "su", "in", "con", "contro", "da", "tra", "fra" vuole l'articolo: "sul fare", "contro il bere", "sull'essere".
  let fb2 = fbCap;
  if (!sl.hasArt && isInfinitiveWord(w.split(/\s+/)[0] || "")) {
    const np = fb2.match(/(^|\s)(su|in|con|contro|da|tra|fra)\s*$/i);
    if (np) {
      const prep = np[2].toLowerCase();
      const form = defForm("m", "s", firstWord(w), null);
      const joined = CONTRACT[prep] ? CONTRACT[prep][form] : `${prep} ${form}`;
      fb2 = fb2.slice(0, fb2.length - np[0].length) + np[1] + joined + (joined.endsWith("'") ? "" : " ");
    }
  }
  // La "d" eufonica davanti alla stessa vocale, come nel resto del motore: "a, b ed essere ricco", "o oche" → "od oche".
  const eu = fb2.match(/(^|[\s,;:(«“"])(e|o)\s+$/i);
  if (eu && (eu[2].toLowerCase() === "e" ? /^[eéèEÉÈ]/ : /^[oòOÒ]/).test(w)) fb2 = fb2.slice(0, fb2.length - eu[0].length) + eu[1] + eu[2] + "d ";
  st.segs.push({ t: "text", v: fb2 }, { t: "word", v: w, i });
  st.prevKept = st.keptPunct;
}

export function sentencePlain(blackText, whites) {
  const out = fillSentence(blackText, whites).map((s) => (s.t === "slot" ? "____" : s.v)).join("");
  // Una frase che inizia con la risposta è una frase: la maiuscola va alla prima lettera (come "il labrador" → "Il labrador").
  return out.replace(/^(\s*)(\p{Ll})/u, (m, sp, c) => sp + c.toUpperCase());
}

// Che cosa ha cambiato il motore: si confronta la frase finale con quella "grezza" (carta nera e risposte come sono scritte).
// Ogni parola della frase finale che nella grezza non c'era (articolo, preposizione articolata, "dei", verbo o aggettivo concordato...)
// è un adattamento. Maiuscole e punteggiatura non contano; una parola tolta (l'articolo che si fonde con la preposizione) non si evidenzia.
const ADAPT_TOKEN = /[\p{L}\p{N}]+['’]?/gu;
const ADAPT_ARTICLES = new Set("il lo la i gli le l' un uno una un' del dello della dell' dei degli delle".split(" "));
const ADAPT_PREPOSITIONS = new Set("a ad al allo alla all' ai agli alle da dal dallo dalla dall' dai dagli dalle di in nel nello nella nell' nei negli nelle su sul sullo sulla sull' sui sugli sulle con col coi per tra fra".split(" "));
/** @param {string} s */
function adaptTokens(s) {
  return [...s.matchAll(ADAPT_TOKEN)].map((m) => ({ t: m[0].toLowerCase().replace(/’/g, "'"), start: m.index ?? 0, end: (m.index ?? 0) + m[0].length }));
}
/**
 * Le parole della frase finale che il motore ha adattato, come intervalli dentro i segmenti di `fillSentence` (indice del segmento, inizio e fine in `v`).
 * `kind`: articolo, preposizione (anche articolata) o concordanza (verbo, aggettivo, participio).
 * @param {string} blackText @param {(string|null|undefined)[]} whitesIn @param {{t:string, v?:string}[]} [segs] i segmenti già calcolati, se ci sono
 * @returns {{seg: number, start: number, end: number, kind: "articolo"|"preposizione"|"concordanza"}[]}
 */
export function adaptationMarks(blackText, whitesIn, segs = fillSentence(blackText, whitesIn)) {
  const parts = blackText.split("____");
  /** @type {string[]} */
  const raw = [];
  parts.forEach((p, i) => {
    for (const x of adaptTokens(p)) raw.push(x.t);
    const w = whitesIn[i];
    if (i < parts.length - 1 && w != null) for (const x of adaptTokens(w)) raw.push(x.t);
  });
  const out = [];
  /** @type {{t:string, seg:number, start:number, end:number}[]} */
  const fin = [];
  segs.forEach((x, seg) => { if ((x.t === "text" || x.t === "word") && x.v) for (const k of adaptTokens(x.v)) fin.push({ ...k, seg }); });
  // Sottosequenza comune più lunga: le parole della frase finale che ne fanno parte erano già nella grezza.
  const n = raw.length, m = fin.length;
  const lcs = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) lcs[i][j] = raw[i] === fin[j].t ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
  const same = new Set();
  for (let i = 0, j = 0; i < n && j < m;) {
    if (raw[i] === fin[j].t) { same.add(j); i++; j++; }
    else if (lcs[i + 1][j] >= lcs[i][j + 1]) i++;
    else j++;
  }
  fin.forEach((k, j) => {
    if (same.has(j)) return;
    const kind = ADAPT_ARTICLES.has(k.t) ? "articolo" : ADAPT_PREPOSITIONS.has(k.t) ? "preposizione" : "concordanza";
    out.push({ seg: k.seg, start: k.start, end: k.end, kind });
  });
  return out;
}

// Spazi e carte bianche: quale tipo di risposta entra in ogni spazio della carta nera.
// Dopo "che" entrano solo frasi; in inizio frase, dopo due punti o nelle liste entrano nomi, infiniti e frasi;
// dopo una preposizione, un verbo o una congiunzione entrano quasi tutti; dopo un nome solo nomi.
export const ALL_FAMILIES = ["NOME_NUDO", "NOME_DETERMINATO", "NUMERO_NOME", "INFINITO", "FRASE"];
// Le carte "Frasi" (esclamazioni, meme, battute famose) stanno solo dentro le virgolette: «____». Lì entrano anche gli infiniti ("Bere da solo.").
export const QUOTE_FAMILIES = ["CITAZIONE", "INFINITO"];
/** Lo spazio che segue `before` sta dentro virgolette basse o alte aperte: una citazione. */
export const isQuoteSlot = (before) => /[«“]\s*$/.test(before);
export const NOUN_FAMILIES = ["NOME_NUDO", "NOME_DETERMINATO", "NUMERO_NOME"];
const SLOT_PREP = new Set("a da di in con su per tra fra nel nella nei sul sulla dopo prima senza contro verso sotto sopra".split(" "));
// Dopo "è", "sono", "vorrei", "sa", "dice" entra anche un infinito ("è dividere le acque", "vorrei bere"); dopo un verbo che vuole l'oggetto
// ("ho bevuto", "hanno votato", "ha promesso", "prevede", "regalo") entrano solo nomi e frasi nominali: "ho bevuto dividere le acque" non si dice.
const SLOT_VERB = new Set("è sono vorrei sa dice".split(" "));
const SLOT_OBJECT = new Set("ho ha hanno cerco regalo prevede consiglia chiede compaiono promesso votato bevuto usare parla".split(" "));
const OBJECT_FAMILIES = ["NOME_NUDO", "NOME_DETERMINATO", "NUMERO_NOME", "FRASE"];
const SLOT_LIST = new Set(["e", "o", "ma", "oppure"]);
// Parole che reggono una preposizione + nome, mai un infinito: "davanti a un cane", "scorta di pasta", "pieno di guai", "crede a un complotto".
const NOUN_ONLY_BEFORE = /(?:\b(?:davanti|dietro|accanto|vicino|lontano|insieme|oltre|intorno|attorno|rispetto|grazie)\s+(?:a|di|da)|\bdi fronte\s+a|\b(?:scorta|incetta|pieno|piena|pieni|piene|colmo|colma|ricco|ricca|privo|priva|carico|carica|vuoto|vuota)\s+di|\b(?:crede|credo|credi|credono|credere)\s+a)$/i;

/** Famiglie di carta bianca accettate dallo spazio che segue il testo `before`. */
export function acceptsAt(before) {
  const raw = before.replace(/\s+$/, "");
  if (isQuoteSlot(before)) return QUOTE_FAMILIES;
  if (raw === "" || /[:.,;!?"]$/.test(raw)) return ALL_FAMILIES;
  if (/\bche$/i.test(raw)) return ["FRASE"];
  if (NOUN_ONLY_BEFORE.test(raw)) return NOUN_FAMILIES;
  const last = (raw.toLowerCase().match(/[a-zàèéìòù']+$/) || [""])[0];
  if (SLOT_OBJECT.has(last)) return OBJECT_FAMILIES;
  if (SLOT_PREP.has(last) || SLOT_VERB.has(last) || SLOT_LIST.has(last)) return ALL_FAMILIES;
  return NOUN_FAMILIES;
}

/** Per ogni spazio della carta nera, le famiglie di carta bianca che ci possono stare. */
export function blankAccepts(blackText) {
  const parts = blackText.split("____");
  const out = [];
  for (let i = 0; i < parts.length - 1; i++) out.push(acceptsAt(parts[i]));
  return out;
}

// ---------------------------------------------------------------- famiglia di una carta bianca

// La forma grammaticale di una carta bianca decide in quali spazi della carta nera può stare. Le carte del mazzo base la portano già
// (data/cards.json, scritta da tools/classify_cards.mjs con questa stessa funzione); per le carte scritte dai giocatori si calcola qui.
const FAM_DET = /^(il|lo|la|l'|i|gli|le|un|uno|una|un'|dei|degli|delle|dello|della|dell'|del|questo|questa|quel|quella|mio|mia|tuo|tua|suo|sua|nostro|nostra|molti|molte|tanti|tante|alcuni|alcune|ogni|nessun|nessuna|qualche)\b/i;
const FAM_NUM = /^(\d+|due|tre|quattro|cinque|sei|sette|otto|nove|dieci|cento|mille|tutti|tutte|venti|trenta|quaranta|cinquanta|sessanta|settanta|ottanta|novanta)\b/i;
const FAM_PREP = /^(di|a|da|in|su|con|per|tra|fra)\s/i;
const FAM_CLAUSE = /\b(che|quando|mentre|dove|perché|perche)\b/i;
const FAM_PARTICIPLE = /(ato|uto|ito|oso|ile|ante|ente)$/;
const famLow = (w) => w.toLowerCase().replace(/[^\p{L}'\d]/gu, "");
const famCodes = (w) => LEX_DB[famLow(w)] || [];
const famIsN = (w) => famCodes(w).some((c) => c.startsWith("N"));
const famIsA = (w) => famCodes(w).some((c) => c.startsWith("A"));
const famIsInf = (w) => /(are|ere|ire|arsi|ersi|irsi)$/.test(famLow(w)) && famLow(w).length > 3;

/** La risposta comincia con un numero o una quantità seguita dal nome ("72 vergini", "Otto abbonamenti allo streaming", "Tutti gli ex")?
 *  Il numero è già il suo determinante: nello spazio non vuole articolo ("con 72 vergini", non "con le 72 vergini") né partitivo. @param {string} text */
export function isCounted(text) {
  const w = text.trim().replace(/[.!?]+$/, "");
  const ws = w.split(/\s+/);
  if (ws.length < 2 || !FAM_NUM.test(w)) return false;
  // "sei" è anche il verbo ("Sei un genio", "Sei stupido"): è il numero solo davanti a un nome senza determinante.
  if (/^sei$/i.test(ws[0])) return !FAM_DET.test(ws[1]) && famIsN(ws[1]) && !famIsA(ws[1]);
  return true;
}

/** Letture di una parola come nome ("ms", "fp"...) o come aggettivo: serve ai controlli (src/check.js). @param {string} word @param {"N"|"A"} cat @returns {string[]} */
export const wordReadings = (word, cat) => [...readings(word, cat)];
/** Il lessico conosce la parola (nome, aggettivo, verbo, forma flessa)? @param {string} word */
export const knownWord = (word) => {
  const k = normTok(word);
  return !!k && (!!LEX_DB[k] || !!UD_NOMI_DB[k] || !!VERBS3_DB[k] || formIndex().has(k) || readings(k, "N").size > 0 || readings(k, "A").size > 0);
};
/** La parola è una forma verbale all'indicativo (terza persona)? Serve a non scambiare «lo fa» per un articolo. @param {string} word */
export const isVerbForm = (word) => !!VERBS3_DB[word.toLowerCase()];
/** Nome di massa o astratto ("pazienza", "vino"): sta senza articolo dopo "con" senza che sia un errore. @param {string} word */
export const isMassNoun = (word) => isMassWord(word.toLowerCase());

/** Il lessico è caricato? Senza, la famiglia non si può calcolare. */
export const hasLexicon = () => !!LEX_DB["casa"];

/** La famiglia di una carta bianca, dal testo. Le regole sono in ordine di priorità: la prima che combacia vince. */
export function familyOf(text) {
  const w = text.trim().replace(/[.!?]+$/, "");
  const ws = w.split(/\s+/);
  const f = ws[0];
  // Un infinito apre un'azione ("Farsi una sega in una piscina di lacrime di bambini"), lunga o corta che sia: non è una frase con un soggetto.
  // Prima della regola sulla lunghezza, altrimenti finisce tra le frasi e entra dove si aspetta un verbo coniugato ("... che Essere uno stronzo").
  if (isInfinitiveWord(f) && !FAM_DET.test(w) && (ws.length > 1 || !famIsN(f))) return "INFINITO";
  if (ws.length >= 6 || (/,/.test(w) && ws.length >= 5) || FAM_CLAUSE.test(w)) return "FRASE";
  if (isCounted(w)) return "NUMERO_NOME";
  // «Sei un genio», «Sei stupido»: "sei" è il verbo, non il numero. Una frase, non un nome con la quantità.
  if (/^sei$/i.test(f) && ws.length >= 2) return "FRASE";
  if (FAM_DET.test(w)) return "NOME_DETERMINATO";
  if (FAM_PREP.test(w)) return "PREPOSIZIONALE";
  if (famIsInf(f) && !FAM_DET.test(w) && !famIsN(f)) return "INFINITO";
  if (/^(far|avere|essere|andare|fare|dare|dire|stare|mettere)$/i.test(f) && ws.length > 1) return "INFINITO";
  // «Troppo gel per capelli»: la quantità davanti a un nome non è un aggettivo, la risposta è il nome.
  if (ws.length > 1 && QUANT_SG.test(famLow(f)) && famIsN(ws[1])) return "NOME_NUDO";
  // «Super Quark»: due parole con la maiuscola, una prima dell'altra, sono un titolo o un nome proprio, non un aggettivo.
  if (ws.length > 1 && /^\p{Lu}/u.test(f) && /^\p{Lu}/u.test(ws[1]) && !FAM_PARTICIPLE.test(famLow(f)) && !famIsN(f)) return "NOME_NUDO";
  if (ws.length > 1 && FAM_PARTICIPLE.test(famLow(f)) && !famIsN(f)) return "PARTICIPIO_AGGETTIVO";
  if (famIsN(f)) return "NOME_NUDO";
  if (famIsA(f) && ws.length === 1) return "AGGETTIVO";
  if (famIsA(f)) return "PARTICIPIO_AGGETTIVO";
  if (ws.length >= 2 && /^\p{Lu}/u.test(f)) return "NOME_NUDO";
  if (/^[\p{L}\d-]+$/u.test(w)) return "NOME_NUDO";
  return "SCONOSCIUTA";
}
