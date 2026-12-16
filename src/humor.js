// Umorismo dei bot: ogni personaggio ha il suo tipo di umorismo. Ne guida tre cose (vedi game.js): quali carte pesca,
// quali carte gioca e quale risposta premia quando fa il Re. Le carte portano un'etichetta "hum" (data/cards.json):
// da una a quattro lettere, la prima è il tipo principale, le altre contano meno.
//   i = ignorante   f = forbito   s = sessuale   c = cupo (umorismo nero)
//   a = assurdo     x = scorretto t = satirico   n = nerd
// Le etichette di una carta scritta dai giocatori si scelgono nel foglio della carta; se non se ne sceglie nessuna ("Auto"),
// si indovinano dalle parole, in modo grossolano.

export const HUMOR_CODES = { ignorante: "i", forbito: "f", sessuale: "s", cupo: "c", assurdo: "a", scorretto: "x", satirico: "t", nerd: "n" };

/** Nome, gusti e antipatie di ciascun tipo di umorismo (per la scheda del bot e per il foglio della carta). */
export const HUMORS = {
  ignorante: { nome: "Ignorante", gusti: "volgarità, cacca e piscio, il trash in TV, tutto ciò che si dice meglio ridendo che pensando", storce: "i riferimenti colti" },
  forbito: { nome: "Forbito", gusti: "storia, filosofia e religione, la cattiveria elegante e il sottinteso", storce: "le volgarità gratuite" },
  sessuale: { nome: "Sessuale", gusti: "doppi sensi, corpi e tutto ciò che si può prendere nel modo sbagliato", storce: "le cose serie" },
  cupo: { nome: "Nero", gusti: "morte, malattie, disgrazie e tragedie, meglio se raccontate come un picnic", storce: "le cose allegre" },
  assurdo: { nome: "Assurdo", gusti: "creature impossibili, scene senza senso e situazioni che non stanno in piedi", storce: "le battute ovvie" },
  scorretto: { nome: "Scorretto", gusti: "tutto ciò che non si può dire: stereotipi, religione, razza e le cose che fanno abbassare la voce", storce: "il politicamente corretto" },
  satirico: { nome: "Satirico", gusti: "politici, vip, uffici, burocrazia e le piccole ingiustizie di ogni giorno", storce: "il nonsense" },
  nerd: { nome: "Nerd", gusti: "videogiochi, fantascienza, scienza e citazioni che capiscono in pochi", storce: "la volgarità senza idee" },
};

// Un personaggio per avatar (stesso ordine di AVATARS nella pagina), un umorismo ciascuno. Di ognuno: nome, nome breve (quello di default del bot), umorismo e descrizione.
export const PERSONAS = [
  { nome: "Il Gatto Cabarettista", breve: "Micio", humor: "forbito",
    testo: "Microfono-salame in pugno e sguardo da chi la sa lunga. Cita, allude, lascia cadere un nome e aspetta che qualcuno capisca: ride sempre per ultimo." },
  { nome: "Il Cactus Responsabile", breve: "Spina", humor: "satirico",
    testo: "Cravatta storta, cartellino al collo e zero pazienza. Ride di politici, uffici e capi con la voce di chi ha già visto tutto e non ha ottenuto niente." },
  { nome: "La Patata in Tuta", breve: "Tino", humor: "ignorante",
    testo: "Tuta acetata, pollo di gomma e un gran cuore. Più la battuta è sciocca, più ride: se c'è una scoreggia di mezzo, ha già vinto." },
  { nome: "Il Pinguino della Pizza", breve: "Pingo", humor: "assurdo",
    testo: "Ride prima che la frase sia finita, di solito per un motivo che non esiste. Più la scena è senza senso, tra pinguini in tinello e pizze surgelate in ascensore, più è contento." },
  { nome: "La Sigaretta", breve: "Fumo", humor: "scorretto",
    testo: "Giacca di jeans e nessun filtro. Dice quello che non si dovrebbe dire, con un sorriso che lo rende peggio: ride di ciò su cui di solito si abbassa la voce." },
  { nome: "L'Olio da Rave", breve: "Unto", humor: "sessuale",
    testo: "Cappellino al contrario, catenona d'oro e una scorta d'olio che non finisce mai. Organizza rave scivolosissimi e non ricorda più chi ha invitato. Vive a un passo dal doppio senso: quando ce n'è uno, ci scivola dentro." },
  { nome: "Il Game Boy Hardcore", breve: "Pixel", humor: "nerd",
    testo: "Faccia da schermo verde e occhiolino sempre acceso, la cartuccia in mano e un Pac-Man sulla felpa. Ride di videogiochi, fantascienza e citazioni che capiscono in pochi: se non le capisci, ti guarda come uno che ha saltato il tutorial." },
  { nome: "La Bomba Atomica", breve: "Boom", humor: "cupo",
    testo: "Lei e il fratello hanno girato il Giappone nell'agosto del '45: due tappe, effetti a lungo raggio. Da allora fa il segno della pace con aria sorniona e ride di morte, malattie e tragedie come fossero un picnic." },
];

/** Il nome breve è quello di default di un bot: se chi lo aggiunge non ne sceglie un altro, il bot si chiama come il suo personaggio. */
export const isPersonaName = (name) => PERSONAS.some((p) => p.breve.toLowerCase() === String(name ?? "").trim().toLowerCase());

/**
 * Un nome non ancora usato: se c'è già, si aggiunge " 2", " 3"... tagliando il nome di base perché resti entro `max` lettere.
 * @param {string} name @param {Set<string>} taken @param {number} [max]
 */
export function uniqueName(name, taken, max = 16) {
  let out = name;
  for (let n = 2; taken.has(out) && n < 1000; n++) {
    const suffix = ` ${n}`;
    out = name.replace(/ \d+$/, "").slice(0, max - suffix.length) + suffix;
  }
  return out;
}

/** Il personaggio di un avatar (l'indice può uscire dall'elenco: si riporta dentro). */
export function personaFor(avatar) {
  const n = PERSONAS.length;
  return PERSONAS[((Math.floor(Number(avatar)) || 0) % n + n) % n];
}

// Parole che tradiscono il tipo di umorismo di una carta senza etichetta. Si cerca l'inizio della parola.
/** @type {[string, RegExp][]} */
const GUESS = [
  ["s", /\b(sess|porn|erotic|erezion|orgi[ae]|orgasm|masturb|segone|pugnett|pompin|scopar|scopa\b|scopat|trombar|tett[ae]\b|seno\b|capezzol|cosce?\b|pene\b|penis|vagin|clitor|scrot|testicol|genital|nud[oiae]|spoglia|mutand|intim[oi]\b|profilattic|preservativ|viagra|prostitut|puttan|sperma|sedu[cz]|sexy|sexting|anal[ei]\b|petting|preliminar|accoppiament|fottere|cazz)/g],
  ["c", /\b(mort[eoi]|morir|cadaver|omicid|stupr|cancro|tumor|aids|lebbr|suicid|strage|massacr|nazist|hitler|olocaust|auschwitz|guerra|terror|bomba|uccid|assassin|tortur|abort|abus|pedofil|feto\b|neonat|funeral|tomba|sangue|ferit[ae]|handicap|mutilat|eroina|metanfet|depress|tristezz|carestia|povert|malattia|epidemi|peste\b|incident|violenz|disgrazi|tragedi)/g],
  ["i", /\b(cacca|cagar|caga\b|piscio|piscia|pisciar|pip[iì]\b|scorr?eg|flato|flatulenz|rutt|vomit|caccol|culo|merd|stronz|birra|sbronz|sballar|ubriac|reality|calcio\b|pizza|kebab|panino|nutella|stupid|idiot|cretin|coglion|rompic)/g],
  ["a", /\b(alien|dinosaur|velociraptor|pterodattil|unicorn|fantasm|zombie|mostro|drago\b|draghi|gigante|giganti|minuscol|volante|volanti|parlant|magic[oahi]|stregon|fata\b|gnomo|sirena|centaur|yeti|polpo|piovra|tartarug|capre?\b|oche?\b|papera|gallina|frigorifero|boiler|ananas|calzin|tostapane|criceto|anatra|pinguin|mucca|cavalli?\b|scimmi)/g],
  ["x", /\b(razz|negr|di colore|ebre[oi]|musulman|islam|omosessual|lesbic|\bgay\b|trans\b|travest|mongol|nani\b|nano\b|zingar|gitan|cines[ei]|giappones|africani|immigrat|femminis|maschilis|bianchi|neri\b|vecchi\b|anziani|disabil|handicap|clandestin)/g],
  ["t", /\b(politic|governo|president|ministr|parlament|elezion|partito|tasse|fisco|sindacat|sciopero|stipendio|lavoro|capo\b|capi\b|ufficio|burocrazi|berlusconi|salvini|renzi|trump|meloni|napolitano|vip\b|talk show|giornalist|crisi|banche|mutuo|disoccup|precari|pension|reality)/g],
  ["n", /\b(videogioc|console|playstation|nintendo|pokemon|minecraft|star wars|star trek|signore degli anelli|hobbit|harry potter|marvel|supereroi|anime|manga|cosplay|computer|programm|software|internet|wifi|hacker|robot|intelligenza artificiale|fantascienza|nerd|geek|dungeon|warcraft|pac-man|mario\b|zelda|linux|windows|iphone|tweet|twitter|social|youtube|stream|cyber)/g],
  ["f", /\b(filosof|storia\b|storic|scienz|scientific|letterat|poesi|romanzo|teatro|museo|latino|nietzsche|freud|edipo|bibbia|chiesa|papa\b|religion|politic|governo|democrazi|costituzion|economi|capitalism|marx|universo|big bang|evoluzion|darwin|cultura|universit|professor|paradoss|etic[ao]\b|moral[ei]\b|dottrina|diritt|giustizia|libert|rinascimento|medioevo|impero)/g],
];

/** Il nome del tipo per ogni lettera dell'etichetta. */
export const HUMOR_BY_CODE = Object.fromEntries(Object.entries(HUMOR_CODES).map(([name, code]) => [code, name]));

/** Etichetta valida: solo le lettere i, f, s, c, senza ripetizioni, al massimo quattro, nell'ordine dato (la prima è la principale). */
export function cleanHum(raw) {
  const out = [];
  for (const ch of String(raw ?? "").toLowerCase()) if (HUMOR_BY_CODE[ch] && !out.includes(ch)) out.push(ch);
  return out.slice(0, 4).join("");
}

/** Etichetta indovinata dalle parole di una carta: fino a due lettere ("" se niente la tradisce). */
export function guessHumor(text) {
  const t = String(text ?? "").toLowerCase();
  const hits = GUESS.map(([code, re]) => /** @type {[string, number]} */ ([code, (t.match(re) ?? []).length])).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  return hits.slice(0, 2).map(([code]) => code).join("");
}

/** L'etichetta di una carta bianca: quella scritta nel mazzo, altrimenti indovinata. @param {{hum?: string, text?: string}} card */
export function cardHumor(card) {
  return typeof card?.hum === "string" ? card.hum : guessHumor(card?.text);
}

// Chi ama il forbito (o il nerd) storce il naso davanti all'ignorante, e viceversa: gli altri tipi non hanno antipatie.
const DISLIKES = { forbito: "i", nerd: "i", ignorante: "f" };

/**
 * Quanto una carta con quell'etichetta piace a chi ha quel tipo di umorismo: 1 se è il suo tipo principale,
 * poco più di mezzo se è tra gli altri tipi della carta, un po' sotto zero se è il tipo che non sopporta, 0 altrimenti.
 * @param {string|null|undefined} humor  "ignorante" | "forbito" | "sessuale" | "cupo"
 * @param {string} [hum]  etichetta della carta ("si", "f", "")
 */
export function affinity(humor, hum = "") {
  const code = humor ? HUMOR_CODES[humor] : undefined;
  if (!code || !hum) return 0;
  if (hum[0] === code) return 1;
  if (hum.includes(code)) return 0.55;
  return DISLIKES[humor] === hum[0] ? -0.4 : 0;
}

// Quanto pesa il gusto, e quanto resta di caso (perché un bot non sia prevedibile).
export const BOT_HAND_BIAS = 0.7;    // probabilità che una carta pescata dal bot sia del suo tipo, se ce n'è nel mazzo
export const BOT_PLAY_NOISE = 1.4;   // il bot gioca la carta che gli somiglia di più, ma non sempre
export const BOT_JUDGE_NOISE = 1.3;  // il Re bot premia ciò che gli piace di più, ma non sempre
export const BOT_OPP_WEIGHT = 0.9;   // quanto conta, accanto al gusto, che la risposta si opponga allo script della carta nera (1 = quanto il gusto)

// ------------------------------------------------------------------------------------------------------------------------------
// Script e opposizione (SSTH, Raskin 1985). Una carta nera apre uno «script» (il mondo in cui la frase è ambientata: medico, scuola, famiglia...) e
// la carta bianca è l'innesco che ne apre un altro. La frase fa ridere quando i due script si oppongono (sesso / non sesso, vita / morte, normale /
// anormale) pur lasciando in piedi una frase sensata. Il gusto del bot (sopra) guarda solo la bianca; qui si guarda la coppia.
// Le carte del mazzo base portano il loro script in "dom" (data/cards.json), le nere anche "fit": le lettere delle categorie di risposta che ci stanno
// bene (S situazioni, P soggetti, O oggetti, A azioni, F frasi, L luoghi). Le carte scritte dai giocatori non ne hanno: lo script si deduce dall'etichetta.
// ------------------------------------------------------------------------------------------------------------------------------

/** Script «marcati»: quelli che irrompono in una frase ordinaria. */
export const DOM_MARKED = ["ses", "mor", "cor", "tab", "irr", "viz"];
/** Script ordinari, con il gruppo di mondi vicini a cui appartengono (due script dello stesso gruppo si oppongono poco). */
export const DOM_GROUPS = { sal: "ist", sco: "ist", lav: "ist", pol: "ist", sol: "ist", rel: "ist", fam: "pri", cop: "pri", cib: "pri", fes: "pri", gio: "pri", via: "lib", spo: "lib", tvs: "lib", tec: "lib", ani: "nat", sto: "nat" };
/** Nome in chiaro di ogni script (per gli strumenti e il README). */
export const DOMS = {
  ses: "sesso e corpo erotico", mor: "morte, malattie gravi, violenza", cor: "corpo basso: escrementi, vomito, flatulenze", tab: "tabù e stereotipi", irr: "irreale, assurdo, creature impossibili", viz: "vizi: droga, alcol, azzardo",
  sal: "salute e medicina", sco: "scuola e studio", lav: "lavoro e carriera", fam: "famiglia e casa", cop: "coppia e amore", cib: "cibo e bevande", via: "viaggi e trasporti", spo: "sport", rel: "religione",
  pol: "politica, Stato, legge", tvs: "tv, spettacolo, vip", tec: "tecnologia e social", sol: "soldi e acquisti", ani: "animali e natura", sto: "storia e cultura", fes: "feste", gio: "infanzia e giochi", gen: "nessuno script riconoscibile",
};

/** Lo script valido per un codice qualsiasi ("gen" se non lo è). @param {unknown} raw */
export function cleanDom(raw) {
  const s = String(raw ?? "");
  return Object.hasOwn(DOMS, s) ? s : "gen";
}

/** Lo script che tradisce un'etichetta di umorismo (solo dove è chiaro: «ignorante» e l'assenza di etichetta non dicono niente). @param {string} [hum] */
export function domFromHum(hum = "") {
  return ({ s: "ses", c: "mor", x: "tab", a: "irr", t: "pol", n: "tec", f: "sto" })[hum[0] ?? ""] ?? "gen";
}

/** Lo script di una carta: quello scritto nel mazzo, altrimenti dedotto dall'etichetta (o dalle parole). @param {{dom?: string, hum?: string, text?: string}} card */
export function cardDom(card) {
  return typeof card?.dom === "string" && Object.hasOwn(DOMS, card.dom) ? card.dom : domFromHum(cardHumor(card));
}

/**
 * Quanto lo script della bianca (w) si oppone a quello della nera (b): da 0 (stesso mondo, nessuno scarto) a 1 (irrompe un altro mondo).
 * `humor` è il tipo del bot: i tabù e gli stereotipi sono forti solo per chi li ama (lo «scorretto»), per gli altri valgono meno.
 * @param {string} b @param {string} w @param {string|null} [humor]
 */
export function opposition(b, w, humor = null) {
  const marked = (/** @type {string} */ d) => DOM_MARKED.includes(d);
  let o;
  if (w === "gen") o = 0.2;                                      // la risposta non apre un mondo suo: resta dentro la frase
  else if (w === b) o = 0.1;                                     // stesso mondo: coerente ma senza scarto
  else if (marked(b)) o = marked(w) ? 0.5 : 0.95;                // la nera è già «marcata»: l'opposizione è col mondo ordinario (sesso / non sesso)
  else if (marked(w)) o = 1;                                     // uno script marcato che irrompe in una nera ordinaria
  else if (b === "gen") o = 0.4;
  else o = DOM_GROUPS[/** @type {keyof typeof DOM_GROUPS} */ (w)] === DOM_GROUPS[/** @type {keyof typeof DOM_GROUPS} */ (b)] ? 0.35 : 0.65;   // due mondi ordinari: vicini o lontani
  if (w === "tab" && humor !== "scorretto") o *= 0.6;
  return o;
}

const FIT_LETTER = { Situazioni: "S", Soggetti: "P", Oggetti: "O", Azioni: "A", Frasi: "F", Luoghi: "L" };
/** 1 se la categoria della risposta è tra quelle che stanno bene nella nera (o se non lo si sa), 0.6 altrimenti. @param {{fit?: string}} black @param {{cat?: string}} white */
export function fitFactor(black, white) {
  const want = typeof black?.fit === "string" ? black.fit : "";
  const letter = FIT_LETTER[/** @type {keyof typeof FIT_LETTER} */ (white?.cat ?? "")];
  return !want || !letter || want.includes(letter) ? 1 : 0.6;
}

/**
 * Quanto la coppia nera + bianca ha di «script opposti», da 0 a 1.
 * @param {{dom?: string, hum?: string, text?: string, fit?: string}} black @param {{dom?: string, hum?: string, text?: string, cat?: string}} white @param {string|null} [humor] tipo del bot
 */
export function scriptScore(black, white, humor = null) {
  return opposition(black?.dom ? cleanDom(black.dom) : "gen", cardDom(white), humor) * fitFactor(black, white);
}
