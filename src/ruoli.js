// Ruoli degli spazi: che cosa chiede ogni «____» di una carta nera (un soggetto, un oggetto, un'azione, una situazione, un luogo, una frase)?
//
// È la domanda «che tipo di carta bianca ci sta bene?» vista dalla parte del significato: le famiglie grammaticali di src/agreement.js (blankAccepts)
// dicono se una risposta ci entra come parole, i ruoli dicono se ha senso lì. Le lettere sono quelle delle categorie del mazzo:
//   P Soggetti (persone, personaggi)  ·  O Oggetti  ·  A Azioni  ·  S Situazioni (fatti, motivi, argomenti)  ·  L Luoghi  ·  F Frasi (citazioni)
//
// Il motore legge solo il testo della nera, senza lessico: guarda la domanda («Chi…?», «Come…?»), le virgolette, la parola che regge lo spazio
// («pensare a», «voglia di», «per colpa di», «ho bevuto»), il nome-guida («il mio hobby è», «il segreto: »), e negli elenchi riprende lo spazio
// di prima. Ogni risposta ha l'ordine dei ruoli (il primo è il più tipico) e il motivo, e dice se l'indizio è netto o è solo un ripiego.
// Dove nessun indizio vale, accetta quasi tutto («OSPA»): meglio largo che sbagliato.
//
// Le etichette a mano dei mazzi (`fit` in data/cards.json) servono da confronto, non da verità: tools/ruoli_scan.mjs mette a fianco le due letture.

import { isVerbForm } from "./agreement.js";

/** Le categorie del mazzo, con la lettera che le indica. */
export const RUOLI = { P: "Soggetti", O: "Oggetti", A: "Azioni", S: "Situazioni", L: "Luoghi", F: "Frasi" };
/** Il nome della categoria di una carta bianca → la sua lettera ("Soggetti" → "P"). */
export const RUOLO_DI_CATEGORIA = { Soggetti: "P", Oggetti: "O", Azioni: "A", Situazioni: "S", Luoghi: "L", Frasi: "F" };

/** @typedef {{i: number, roles: string, primary: string, cue: string, why: string, sure: boolean}} RoleSlot */
/** @typedef {{text: string, slots: RoleSlot[], primary: string, all: string}} BlackRoles */

const rlNorm = (/** @type {string} */ s) => s.toLowerCase().replace(/[’`´]/g, "'");
const rlWords = (/** @type {string} */ s) => rlNorm(s).match(/[\p{L}\d]+(?:'[\p{L}\d]+)*/gu) ?? [];

// Il nome-guida: la parola che dice che cosa è la risposta («il mio hobby è ____», «il segreto: ____», «Qual è la nuova dieta?»).
// Ogni gruppo ha le radici dei nomi (singolare e plurale) e l'ordine dei ruoli che suggerisce.
/** @type {[string, string][]} */
const RL_HEAD = [
  ["P", "person|protagonist|vincitor|colpevol|artist|amic|nemic|eroe|eroi|cattiv|ospit|ragazz|copp|attor|cantant|personagg|mostr[oi]|dio|dei|president|capo|capi|autor|assassin|ladr|sindac|ministr|padr|madr|figli|nonn|zii|zio|zia|marit|mogli|fidanzat|colleg|vicin|insegnant|medic|dottor|politic|influencer|youtuber|concorrent|giocator|calciator|supereroi|erede|candidat|ex|celebrit|divo|dive|bambin"],
  ["L", "post|luog|citt|paes|nazion|region|zona|zone|quartier|locale|locali|destinazion|meta|mete|isol|stanz|continent|capital|spiagg|villagg|borg|angol|piazz|via|vie|strad"],
  ["AS", "hobby|mestier|lavor|moss|mod[oi]|metod|pian[oi]|segret|trucc|rimedi|strategi|sport|passatemp|vizi|poter|talent|abilit|dote|doti|mansion|compit|attivit|ricett|tecnic|consigli|soluzion|mission|obiettiv|rito|riti|tradizion|abitudin|usanz|ballo|danz|gesto|gesti|trovat|idea|idee|esercizi|regol|legge|leggi|divieto|divieti"],
  ["A", "pass[oi]|fase|fasi|step|mossa|mosse|tappa|tappe|ricett|task"],
  ["OSP", "indiz[io]"],
  ["SA", "sogn|desider|ambizion|paur|fobi|incubo|incubi"],
  ["SAP", "motiv|ragion|caus|colp|scus|problem|guai|guaio|cas[oi]|differenz|reazion|crisi|scandal|disgrazi|miracol|fenomen"],
  ["SOP", "tem[ai]|argoment|episod|situazion|notizi|sorpres|incident|event|storia|storie|racconto|racconti|scena|scene|discors|polemic|trama|oggi|domani|ieri"],
  ["OA", "diet|moda|mode|tormentone|tormentoni|novità|trend"],
  ["OSA", "cos[ae]"],
  ["O", "nom[ei]|regal|piatt|arm[ai]|oggett|monet|prodott|ingredient|premi|premio|don[oi]|cib[oi]|bevand|libr|film|canzon|password|color|sapor|odor|dessert|gioc|giocattol|animal|bonus|sponsor|profum|antipast|second[oi]|menù|marc[ae]|brand|vestit|abit[oi]|scarp|gadget|app|invenzion|prezzo|prezzi|soldi|cifra|numer|parol|frase|slogan|titol|motto|messagg|lettera|canzoni|album|serie|programm|piattaform|strument"],
];
const RL_HEAD_RE = RL_HEAD.map(([roles, stems]) => [roles, new RegExp(`^(?:${stems})(?:[aeiou]|he|hi|ia|ie|io)?$`, "u")]);
const RL_DET = /^(?:il|lo|la|l'|i|gli|le|un|uno|una|un'|mio|mia|miei|mie|tuo|tua|suo|sua|suoi|sue|nostro|nostra|loro|questo|questa|quel|quella|quei|quelle|ogni|molti|molte|tanti|tante|altro|altra|altri|altre|nuovo|nuova|nuovi|nuove|vecchio|vecchia|primo|prima|ultimo|ultima|prossimo|prossima|solito|solita|vero|vera|unico|unica|grande|piccolo|piccola)$/u;
const RL_PREPS = new Set("di del dello della dei degli delle a al allo alla ai agli alle da dal dallo dalla dai dagli dalle in nel nello nella nei negli nelle con col coi su sul sullo sulla sui sugli sulle per tra fra contro senza verso".split(" "));
/** Il nome-guida di un pezzo di frase: l'ultimo nome della tabella che non sta dentro un complemento («di mia zia», «alle persone»), se c'è.
 *  @param {string[]} words @returns {{roles: string, word: string}|null} */
function rlHead(words) {
  /** @type {{roles: string, word: string}|null} */
  let found = null;
  words.forEach((raw, k) => {
    const w = raw.replace(/^\p{L}+'/u, "");
    if (w.length < 2) return;
    // Un complemento («di Batman», «a un euro», «del paese»): la preposizione sta una o due parole prima.
    let b = k - 1;
    while (b >= 0 && RL_DET.test(words[b])) b--;
    if (RL_PREPS.has(words[b] ?? "")) return;
    for (const [roles, re] of RL_HEAD_RE) if (/** @type {RegExp} */ (re).test(w)) { found = { roles: /** @type {string} */ (roles), word: w }; break; }
  });
  return found;
}

// Le parole interrogative: la domanda dice da sola che cosa vuole in risposta.
/** @type {[RegExp, string, string][]} */
const RL_QUESTION = [
  [/\b(?:di |a |da |con |per |su |in )?chi\b/u, "PS", "«Chi…?» chiede una persona"],
  [/\bcome mai\b|\bperch[ée](?![\p{L}])/u, "SAOP", "«Perché…?» chiede un motivo"],
  [/\bdove\b|\bin che (?:posto|luogo|citt[àa])(?![\p{L}])/u, "LS", "«Dove…?» chiede un luogo"],
  [/\b(?:come|in che modo)\b/u, "AS", "«Come…?» chiede un modo, un'azione"],
  [/\bquando\b/u, "SA", "«Quando…?» chiede un momento, una situazione"],
  [/(?<![\p{L}])(?:cosa|che cosa|cos'|che)\s+(?:faccio|fai|fa|facciamo|fate|fanno|farò|farai|farà|fare)(?![\p{L}])/u, "AOS", "«Cosa faccio…?» chiede un'azione"],
  [/(?<![\p{L}])(?:cosa|che cosa|cos'|che)(?![\p{L}])/u, "OSA", "«Cosa…?» chiede una cosa"],
  [/\bqual(?:e|i)?\b|\bquale\b/u, "OAS", "«Quale…?» chiede ciò che dice il nome"],
  [/\bquant[oiae]\b/u, "SO", "«Quanto…?» chiede una quantità"],
];

// Ciò che regge lo spazio, guardando la coda del testo che lo precede. Ogni voce: [coda, ruoli, indizio, motivo, netto].
/** @type {[RegExp, string, string, string, boolean][]} */
const RL_TAIL = [
  [/[«“"]\s*da$/u, "PO", "insegna", "«Da …» di un'insegna: una persona o un posto che dà il nome", true],
  [/\b(?:come si fa|come si fanno)$/u, "A", "come-si-fa", "«Come si fa …?» chiede un'azione", true],
  [/\b(?:vietato|vietati|proibito|obbligatorio|consentito|permesso|sconsigliato)$/u, "AOS", "divieto", "dopo un divieto: ciò che si vieta (azione o cosa)", true],
  // Chi o che cosa fa da soggetto, prima di un tempo o di una successione
  [/^(?:prima|poi|dopo|infine|intanto|ora|adesso|e poi)$/u, "AS", "sequenza", "una tappa: prima…, poi…", true],
  // Sequenza di azioni, voglie, rinunce, tentativi: lo spazio è un'azione (infinito)
  [/\b(?:(?:ti|mi|gli|le|ci|vi) va|va|voglia|stufo|stufa|stanco|stanca|capace|incapace|deciso|decisa|pronto|pronta|disposto|disposta|costretto|costretta|obbligato|obbligata|tenuto|tenuta|bisogno|diritto|tempo|smettere|smetto|smetti|smette|smesso|riuscire|riesco|riesci|riesce|riuscito|continuare|continuo|continua|cominciare|comincio|comincia|cominciato|iniziare|inizio|inizia|iniziato|provare|provo|prova|provato|imparare|imparo|impara|imparato|rinunciare|rinuncio|rinuncia|rinunciato|rinuncerò|cercare|cerco|cerca|cercato|servire|serve|serviva|aiutare|aiuto|aiuta|insegnare|insegna|invitare|invita|invitato|chiesto|chiedere|chiede|decidere|decido|decide|deciso|sognare|sogno|sogna|rischiare|rischio|rischia|rischiato)\s+(?:di|a|da)$/u, "AS", "regge-infinito", "dopo un verbo o un'espressione che vuole l'infinito: un'azione", true],
  [/\bin tempo a$/u, "A", "regge-infinito", "«fare in tempo a …»: un'azione", true],
  [/\b(?:ho|hai|ha|abbiamo|avete|hanno)\s+(?:fatto|detto)\s+(?:di|a)$/u, "AS", "regge-infinito", "dopo «fare/dire di»: un'azione", true],
  // Cause, colpe, motivi
  [/\b(?:colpa|causa|merito|grazie|scusa|scuse|motivo|ragione)\s+(?:di|a|per|del|dei|delle)$/u, "SPAO", "causa", "dopo «colpa di», «a causa di», «grazie a»: il motivo", true],
  [/\b(?:punisce|puniscono|punire|punito|punita|vietare|vieta|vietano|multa|multano|condanna|condannano|reprime|reprimono|proibisce|proibiscono)$/u, "AS", "punizione", "dopo «punisce», «vieta», «multa»: ciò che si punisce o si vieta (di solito un'azione)", true],
  [/\b(?:colpevole|responsabile|famoso|famosa|famosi|famose|noto|nota|conosciuto|conosciuta|celebre|accusato|accusata|condannato|condannata|punito|punita|punisce|punire|multa|multato)\s+(?:di|da|per|a)$/u, "ASO", "accusa", "dopo «colpevole di», «famoso per», «condannato per»: ciò che si fa o si è fatto", true],
  [/\b(?:fatto fregare|lasciato|lasciata|stato|stata|sei stato|sei stata|è stato|è stata|fregato|fregata|ucciso|uccisa|arrestato|arrestata|tradito|tradita|rovinato|rovinata|seguito|seguita|amato|amata|odiato|odiata)\s+da$/u, "PSO", "agente", "complemento d'agente («fregare da», «rovinato da»): chi o che cosa lo ha fatto", true],
  [/\b(?:sapore|odore|profumo|gusto|puzza|aroma|sa|sanno|odora|odorano|puzza|puzzano)\s+di$/u, "OS", "sapore", "dopo «sapore di», «sa di»: una cosa", true],
  [/\b(?:pieno|piena|pieni|piene|ripieno|ripiena|scorta|scorte|incetta|colmo|colma|ricco|ricca|carico|carica|privo|priva|vuoto|vuota|mix|miscela|pizzico|pizzichi|goccia|gocce|dose|dosi|po'|poco|tanto|tanta|molto|molta|sacco|mucchio|fetta|pezzo|pezzi|etto|etti|chilo|chili|litro|litri|bicchiere|bicchieri|tazza|piatto|porzione|spruzzata|manciata)\s+di$/u, "O", "quantità", "dopo una quantità o un contenitore («un pizzico di», «pieno di»): una cosa", true],
  [/\b(?:mondiali|campionati|campionato|olimpiadi|torneo|gara|gare|finale|coppa|gran premio|partita|partite)\s+di$/u, "A", "sport", "«i mondiali di …»: uno sport, un'attività", true],
  [/\b(?:parla|parlano|parlare|parlarvi|parlarti|parlarne|parlato|parlavo|parlava|racconta|raccontare|raccontato|scritto|scrive|libro|libri|romanzo|romanzi|film|serie|musical|mostra|mostre|quadri|dipinti|video|vocale|vocali|documentario|documentari|podcast|canzone|canzoni|articolo|articoli|saggio|saggi|studio|studi|tesi|lezione|lezioni|dibattito|dibattiti|incontro|convegno|conferenza|discorso|discorsi|dedicato|dedicata|dedicati|dedicate|dedicare|dedicano|interattiva|interattivo|esperto|esperta|esperti|esperte|specialista|blog|post|meme|tormentone|inchiesta|petizione|rubrica)\s+(?:su|di|sul|sulla|sui|sulle|sullo|sull')$/u, "SOP", "argomento", "dopo «parla di», «un video su», «esperto di»: l'argomento", true],
  [/\b(?:pensare|pensa|pensi|penso|pensato|pensano|pensiamo|pensavo|pensava|riflettere|rifletto|riflette|riflettuto)\s+a$/u, "SAOP", "pensare-a", "dopo «pensare a»: ciò a cui si pensa", true],
  [/\b(?:partecipare|partecipano|partecipino|partecipa|partecipo|partecipato|dedicarsi|dedico|dedica|giocare|gioco|gioca|giocato|giochiamo|giocano|credere|credo|crede|credi|crediamo|credono|creduto|assistere|assisto|assiste|sopravvivere|sopravvivo|rinuncio|rinuncia|rinunciare|aspirare|aspiro|aspira|mirare|punto|punta|puntare|dire|dico|dice|dici)\s+(?:a|in|di)$/u, "SAO", "regge-attività", "dopo un verbo come «partecipare a», «credere a»: un'attività o una cosa", true],
  [/\b(?:occuparsi|occupa|occupano|occuperà|occupo|occuparti|si occupa|mi occupo|ti occupi)\s+di$/u, "SAO", "occuparsi-di", "dopo «occuparsi di»: una materia, un compito", true],
  [/\b(?:(?:viv|abit|nasc|andar|andat|andiam|andav|vad|vai|vann|torn|trasfer|scapp|fugg|arriv|rimang|rimas|dorm|viaggi|passeggi|sbarc|atterr|vien|ven(?:go|gon|iam|it|ir|ut))\p{L}*|va|nat[oaie]|rest(?:o|i|a|iamo|ate|ano|are|ato|ata|avo|ava)|vacanz[ae]|gita|gite|trasloco)\s+(?:a|in|da|nel|nella|nei|nelle|al|alla|ai|alle|sul|sulla)$/u, "LSO", "luogo", "dopo un verbo di moto o di dimora («vado a», «vivevo in», «torno da»): un luogo", true],
  [/\b(?:ho|hai|ha|abbiamo|avete|hanno)\s+\p{L}+(?:ato|uto|ito|so|to)$/u, "OS", "oggetto", "dopo «ho + participio» («ho bevuto», «hanno votato»): ciò che si è bevuto, votato, fatto", true],
  [/\b(?:sopporta|sopportano|sopporto|sopporti|odia|odiano|odio|ama|amano|amo|adora|adorano|adoro|preferisce|preferiscono|preferisco|vuole|vogliono|voglio|vuoi|desidera|desiderano|desidero|cerca|cercano|cerco|cerchi|usa|usano|uso|usi|porta|portano|porto|portiamo|mangia|mangiano|mangio|mangi|beve|bevono|bevo|bevi|mette|mettono|metto|metti|prende|prendono|prendo|prendi|compra|comprano|compro|compri|vende|vendono|vendo|vendi|regala|regalano|regalo|regali|manda|mandano|mando|mandi|invia|inviano|invio|invii|trova|trovano|trovo|trovi|vede|vedono|vedo|vedi|ruba|rubano|rubo|rubi|prevede|prevedono|prevedo|consiglia|consigliano|consiglio|chiede|chiedono|chiedo|chiedi|offre|offrono|offro|offri|vieta|vietano|vieto|promette|promettono|prometto|promesso|promessa|propone|propongono|propongo|mostra|mostrano|mostro|mostri|nasconde|nascondono|nascondo|nascondi|ricorda|ricordano|ricordo|ricordi|cucina|cucinano|cucino|cucini|indossa|indossano|indosso|indossi|monto|monti|monta|montano|ordina|ordinano|ordino|ordini|serve|servono|servo|servi|paga|pagano|pago|paghi|dimentica|dimenticano|dimentico|dimentichi|scegli|scelgo|sceglie|scelgono|sceglierò|distribuisce|distribuiscono|distribuisco|tolgo|toglie|tolgono|togli|aggiungo|aggiunge|aggiungono|aggiungi|spedisce|spediscono|spedisco|spedisci|stampa|stampano|stampo|stampi|vince|vincono|vinco|vinci|perde|perdono|perdo|perdi|lancia|lanciano|lancio|lanci|inventa|inventano|invento|inventi|propongo|ruba|salva|salvano|salvo|salvi|vende|odia)$/u, "OS", "oggetto", "dopo un verbo che vuole l'oggetto («porta», «mangia», «sopporta»): una cosa", true],
];

// L'aiuto della preposizione sola, quando nessuna coda è più precisa.
/** @type {Record<string, [string, string]>} */
const RL_PREP = {
  a: ["SAOP", "«a»: una destinazione, un'azione o ciò che si subisce"],
  di: ["SOPA", "«di»: un argomento, una cosa, qualcuno"],
  da: ["POS", "«da»: chi lo fa o l'origine"],
  in: ["SOLA", "«in»: una situazione o un luogo"],
  con: ["OPS", "«con»: compagnia o strumento"],
  su: ["SOP", "«su»: un argomento"],
  per: ["SAOP", "«per»: motivo o scopo"],
  contro: ["PSO", "«contro»: un avversario"],
  senza: ["OSAP", "«senza»: ciò che manca"],
  tra: ["OPS", "«tra»: uno degli elementi"],
  fra: ["OPS", "«fra»: uno degli elementi"],
  dopo: ["SA", "«dopo»: ciò che viene prima, una situazione"],
  prima: ["SA", "«prima di»: una situazione"],
  verso: ["LPS", "«verso»: una direzione"],
  sopra: ["OS", "«sopra»: una cosa"],
  sotto: ["OS", "«sotto»: una cosa"],
  oltre: ["OS", "«oltre»: ciò che si aggiunge"],
  nel: ["SLO", "«in»: una situazione o un luogo"],
  nella: ["SLO", "«in»: una situazione o un luogo"],
  nei: ["SO", "«in»: una situazione"],
  nelle: ["SO", "«in»: una situazione"],
  al: ["SAL", "«a»: una destinazione o un'azione"],
  alla: ["SAL", "«a»: una destinazione o un'azione"],
  ai: ["SAP", "«a»: chi lo riceve o subisce"],
  alle: ["SAP", "«a»: chi lo riceve o subisce"],
};

/** Una forma verbale (3ª persona dell'indicativo) del lessico. @param {string} w */
const rlIsVerb = (w) => /^(?:è|sono|era|erano|sarà|saranno|fu|furono|sarebbe)$/u.test(w) || isVerbForm(w);
const RL_SPEECH = /\b(?:dice|dicono|detto|dire|disse|risponde|rispondo|risposto|rispondere|confess\w+|urla\w*|gridat\w+|grida\w*|annunci\w+|esclam\w+|ammess\w+|ammette|spieg\w+|commentat\w+|commenta|racconta\w*|sussurr\w+|ripete|ripetuto|giurato|giura|dichiara\w*|rivela\w*|svelat\w+|svela)\b/u;
const RL_WRITE = /\b(?:scritto|scrive|scrivo|scrivono|scriviamo|segnato|segna|annotato|annota)\b/u;
const RL_ADVICE = /\b(?:consigli\w+|suggeri\w+|prescri\w+|propon\w+|propost\w+|raccomand\w+|ordina\w*|ordinat\w+)\b/u;
const RL_OBJECT_VERB = /\b(?:porta\w*|portat\w+|chied\w+|regal\w+|offr\w+|offert\w+|mand\w+|invia\w*|preparat\w+|prepara|cucin\w+|mostr\w+|distribu\w+|dato|dà|dato|lascia\w*|lasciat\w+)\b/u;

/** @param {string} roles */
const rlUniq = (roles) => [...new Set(roles.split(""))].join("");

/**
 * I ruoli dello spazio numero `i` della carta nera `text`.
 * @param {string} text il testo della carta nera, con «____» al posto degli spazi @param {number} i l'indice dello spazio (da 0)
 * @param {RoleSlot|null} [prev] il risultato dello spazio precedente, per gli elenchi
 * @returns {RoleSlot}
 */
export function slotRoles(text, i, prev = null) {
  const parts = text.replace(/\n/g, " ").split("____");
  const before = parts.slice(0, i + 1).join("____").replace(/____/g, " ").replace(/\s+/g, " ");
  const between = i > 0 ? parts[i] : "";
  const after = parts[i + 1] ?? "";
  const done = (/** @type {string} */ roles, /** @type {string} */ cue, /** @type {string} */ why, sure = true) => {
    const r = rlUniq(roles);
    return { i, roles: r, primary: r[0], cue, why, sure };
  };
  const raw = before;
  const low = rlNorm(raw);
  const bare = low.trimEnd();

  // 1. Dentro le virgolette: una frase detta o scritta
  if (/[«“"]\s*$/.test(raw)) return done("FA", "citazione", "tra virgolette: una frase detta o scritta");

  // 2. Elenco: lo spazio dopo una virgola, «e», «o», «contro», «con» riprende il ruolo dello spazio di prima
  if (prev && /^\s*(?:[,;]\s*)?(?:e|ed|o|oppure|ma|poi|e poi|contro|vs)?\s*$/iu.test(between)) {
    return done(prev.roles, "elenco", "come lo spazio precedente (elenco)", prev.sure);
  }

  // 3. La risposta a una domanda: «Cosa…? ____», «Il segreto di una vita lunga? ____»
  if (/\?\s*$/.test(raw)) {
    const q = low.match(/([^.!?:;«»“”]*)\?\s*$/)?.[1] ?? "";
    for (const [re, roles, why] of RL_QUESTION) {
      const m = q.match(re);
      if (!m) continue;
      if (roles === "OAS") {
        // «Qual è il vizio segreto…?», «Quale sarà la prossima coppia…?»: il nome dopo «quale» dice che cosa
        const h = rlHead(rlWords(q.slice((m.index ?? 0) + m[0].length)));
        return done(h ? h.roles : roles, "domanda", h ? `«Quale… ${h.word}?»: ${why}, e «${h.word}» dice che cosa` : why, !!h);
      }
      return done(roles, "domanda", why);
    }
    const h = rlHead(rlWords(q));
    return done(h ? h.roles : "OSAP", "domanda", h ? `la domanda parla di «${h.word}»` : "una domanda senza parola interrogativa", !!h);
  }

  // 4. Dopo un'espressione che regge lo spazio (coda del testo)
  const tail = bare.split(/(?<=[.!?:;,])\s/).pop() ?? bare;
  for (const [re, roles, cue, why, sure] of RL_TAIL) if (re.test(tail)) return done(roles, cue, why, sure);

  // 5. Lo spazio è il soggetto della frase: inizio di frase o dopo un inciso («Da oggi, sugli aerei, ____ è vietato»), o dopo i due punti
  //    se subito dopo viene il verbo («Nel finale della serie: ____ e ____ compaiono insieme»)
  // Se dopo lo spazio c'è solo un elenco («____ e ____ compaiono»), il verbo è quello che segue l'ultimo spazio dell'elenco.
  let nextWord = rlWords(after)[0] ?? "";
  for (let k = i + 1; k < parts.length - 1 && /^\s*(?:[,;]\s*)?(?:e|ed|o|oppure|contro)?\s*$/iu.test(parts[k]); k++) nextWord = rlWords(parts[k + 1] ?? "")[0] ?? nextWord;
  const nextIsVerb = rlIsVerb(nextWord) || /^(?:non|si|mi|ti|ci|vi|ne|lo|la|li|le|gli|ha|hanno|può|possono|deve|devono|va|vanno|fa|fanno|dà|danno|sta|stanno)$/u.test(nextWord);
  const colon = /:\s*$/.test(bare);
  const startsClause = bare === "" || /[.!?]$/.test(bare) || colon || (/,\s*$/.test(bare) && rlWords(tail).length <= 6 && !rlWords(tail).some(rlIsVerb));
  if (startsClause && nextIsVerb) {
    if (/^(?:è|sono|era|erano|sarà|sarebbe)$/.test(nextWord)) {
      if (/^\s*(?:è|sono|era|erano|sarà|sarebbe)\s+(?:vietat|sconsigliat|obbligator|consentit|permess|proibit)/iu.test(after)) return done("AOS", "soggetto", "soggetto di un divieto o di un consiglio: un'azione o una cosa");
      // «____ è il modo…», «____ è l'unica moneta…»: il nome dopo l'articolo dice che cosa è
      const pred = rlWords(after).slice(1, 6);
      if (/^(?:il|lo|la|l'|i|gli|le|un|uno|una|un'|l'\p{L}+|un'\p{L}+)$/u.test(pred[0] ?? "") || /^(?:l|un)'/u.test(pred[0] ?? "")) {
        const h = rlHead(pred);
        if (h) return done(h.roles, "soggetto", `soggetto di «è … ${h.word}»: ${h.word} dice che cosa`);
      }
    }
    return done("POSA", "soggetto", "soggetto della frase: chi o che cosa fa", false);
  }

  // 6. Dopo i due punti o «è»: il nome-guida della frase dice che cosa è la risposta; se la frase ha un verbo, è il verbo a reggerla
  const lastWord = rlWords(bare).pop() ?? "";
  const copula = /^(?:è|sono|era|erano|sarà|sarebbe|fu|diventa|significa)$/u.test(lastWord);
  if (colon || copula) {
    const frame = rlWords(copula ? tail : tail.replace(/:\s*$/, ""));
    const verbAt = frame.findIndex((w) => rlIsVerb(w) || /^(?:ho|hai|ha|abbiamo|avete|hanno)$/.test(w));
    if (colon && verbAt >= 0) {
      // «Il colpevole ha confessato: ____», «Mio figlio chiede in regalo: ____», «il medico dice: ____»
      const verbs = frame.slice(verbAt).join(" ");
      if (RL_SPEECH.test(verbs)) return done("ASF", "verbo-di-dire", "dopo un verbo di dire o di confessare: ciò che si dice o si fa", true);
      if (RL_WRITE.test(verbs)) return done("OSAF", "verbo-di-scrittura", "dopo «ho scritto»: ciò che si scrive", true);
      if (RL_ADVICE.test(verbs)) return done("AOS", "consiglio", "dopo un verbo di consiglio: un'azione o una cosa", true);
      if (RL_OBJECT_VERB.test(verbs)) return done("OS", "oggetto", "dopo un verbo che porta o chiede qualcosa: una cosa", true);
      return done("SAOP", "verbo", "dopo un verbo, i due punti introducono ciò che segue", false);
    }
    const h = rlHead(frame);
    if (h) return done(h.roles, "nome-guida", `il nome «${h.word}» dice che cosa è la risposta`);
    if (colon) return done("OSAP", "due-punti", "dopo i due punti: una voce di elenco (nessun nome-guida)", false);
    // «… è ____» senza nome-guida: un predicato (situazione, azione, oggetto)
    return done("SAOP", "predicato", "dopo «è»: ciò che il soggetto è o fa", false);
  }

  // 7. Dopo una preposizione sola
  const prep = bare.match(/(?:^|\s)([a-zàèéìòù]+)$/u)?.[1] ?? "";
  if (RL_PREP[prep]) return done(RL_PREP[prep][0], "preposizione", RL_PREP[prep][1], false);

  // 8. Nessun indizio: va bene quasi tutto
  return done("OSPA", "libero", "nessun indizio forte: ci sta quasi tutto", false);
}

/**
 * I ruoli di tutti gli spazi di una carta nera.
 * @param {string} text @returns {BlackRoles}
 */
export function blackRoles(text) {
  const n = text.split("____").length - 1;
  /** @type {RoleSlot[]} */
  const slots = [];
  for (let i = 0; i < n; i++) slots.push(slotRoles(text, i, slots[i - 1] ?? null));
  return { text, slots, primary: slots[0]?.primary ?? "", all: rlUniq(slots.map((s) => s.roles).join("")) };
}

/** Una carta bianca di questa categoria ("Oggetti", "Soggetti", …) sta bene nello spazio? 1 se è tra i ruoli dello spazio, altrimenti 0. @param {RoleSlot} slot @param {string} category */
export const roleFits = (slot, category) => {
  const r = /** @type {Record<string, string>} */ (RUOLO_DI_CATEGORIA)[category];
  return !r || slot.roles.includes(r);
};
