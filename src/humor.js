// Umorismo dei bot: ogni personaggio ha il suo tipo di umorismo. Ne guida tre cose (vedi game.js): quali carte pesca,
// quali carte gioca e quale risposta premia quando fa il Re. Le carte portano un'etichetta "hum" (data/cards.json):
// una o due lettere, la prima è il tipo principale, la seconda (facoltativa) è secondaria.
//   i = ignorante   f = forbito   s = sessuale   c = cupo (umorismo nero)
// Una carta può avere fino a quattro etichette (le scelgono i giocatori per le carte scritte da loro); la prima conta di più.
// Le carte senza etichetta (per esempio quelle scritte a mano, se non se ne sceglie una) si indovinano dalle parole, in modo grossolano.

export const HUMOR_CODES = { ignorante: "i", forbito: "f", sessuale: "s", cupo: "c" };

/** Nome, gusti e antipatie di ciascun tipo di umorismo (per la scheda del bot). */
export const HUMORS = {
  ignorante: { nome: "Ignorante", gusti: "volgarità, cacca e piscio, il trash in TV, tutto ciò che si dice meglio ridendo che pensando", storce: "i riferimenti colti" },
  forbito: { nome: "Forbito", gusti: "storia, scienza, politica e religione, la cattiveria elegante e il sottinteso", storce: "le volgarità gratuite" },
  sessuale: { nome: "Sessuale", gusti: "doppi sensi, corpi e tutto ciò che si può prendere nel modo sbagliato", storce: "la politica e le cose serie" },
  cupo: { nome: "Nero", gusti: "morte, malattie, disgrazie e tragedie, meglio se raccontate come un picnic", storce: "le cose allegre" },
};

// Un personaggio per avatar (stesso ordine di AVATARS nella pagina). Di ognuno: nome, nome breve (quello di default del bot), umorismo e descrizione.
export const PERSONAS = [
  { nome: "Il Gatto Cabarettista", breve: "Micio", humor: "forbito",
    testo: "Microfono-salame in pugno e sguardo da chi la sa lunga. Cita, allude, lascia cadere un nome e aspetta che qualcuno capisca: ride sempre per ultimo." },
  { nome: "Il Cactus Responsabile", breve: "Spina", humor: "cupo",
    testo: "Cravatta storta, cartellino al collo e zero pazienza. Elenca con un sorriso tutto ciò che andrà storto, e di solito ha ragione." },
  { nome: "La Patata in Tuta", breve: "Tino", humor: "ignorante",
    testo: "Tuta acetata, pollo di gomma e un gran cuore. Più la battuta è sciocca, più ride: se c'è una scoreggia di mezzo, ha già vinto." },
  { nome: "Il Pinguino della Pizza", breve: "Pingo", humor: "ignorante",
    testo: "Ride prima che la frase sia finita, di solito sbagliando battuta. Umorismo da cena in piedi, pizza surgelata e risate che si sentono dal pianerottolo." },
  { nome: "La Sigaretta", breve: "Fumo", humor: "sessuale",
    testo: "Giacca di jeans, occhiolino e accendino sempre pronto. Per lei tutto ha un doppio senso, e di solito è il secondo quello giusto." },
  { nome: "Il Burro", breve: "Burrino", humor: "sessuale",
    testo: "Si scioglie alla prima allusione. Sornione e untuoso, è sempre a un passo da una battuta che ti fa arrossire." },
  { nome: "Il Formaggio Stagionato", breve: "Gorgo", humor: "forbito",
    testo: "Gilet e pazienza: è maturato col tempo. Le sue battute hanno bisogno di due riletture, e le ride solo chi ha letto il libro." },
  { nome: "L'Anguria", breve: "Melo", humor: "cupo",
    testo: "Rossa di dentro, rilassata di fuori. Ride delle tragedie come se fossero un picnic, e il peggio per lei è sempre il pezzo migliore." },
];

/** Il nome breve è quello di default di un bot: se chi lo aggiunge non ne sceglie un altro, il bot si chiama come il suo personaggio. */
export const isPersonaName = (name) => PERSONAS.some((p) => p.breve.toLowerCase() === String(name ?? "").trim().toLowerCase());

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

// Chi ama il forbito storce il naso davanti all'ignorante, e viceversa: gli altri tipi non hanno antipatie.
const DISLIKES = { forbito: "i", ignorante: "f" };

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
