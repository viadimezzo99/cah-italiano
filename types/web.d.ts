// Nomi che gli script della pagina (tools/*.js) usano senza importarli: nel file finale
// sono tutti nello stesso <script type="module"> (vedi tools/build_web.py).
import type * as GameMod from "../src/game.js";
import type * as Agree from "../src/agreement.js";
import type * as Humor from "../src/humor.js";
import type * as Check from "../src/check.js";
import type * as Ruoli from "../src/ruoli.js";
import type { CardSet } from "./cah.js";

declare global {
  // Motore di gioco (src/game.js)
  const Game: typeof GameMod.Game;
  const JOLLY: typeof GameMod.JOLLY;
  const JOLLY_MAX: typeof GameMod.JOLLY_MAX;
  const BOT_JUDGE_VIEW_MS: typeof GameMod.BOT_JUDGE_VIEW_MS;
  const HOLD_MAX_MS: typeof GameMod.HOLD_MAX_MS;
  const HOLD_TURN_MS: typeof GameMod.HOLD_TURN_MS;
  const botPlayDelay: typeof GameMod.botPlayDelay;
  const DEFAULTS: typeof GameMod.DEFAULTS;
  const TWISTS: typeof GameMod.TWISTS;
  const normalizeTwistKinds: typeof GameMod.normalizeTwistKinds;
  const seededRng: typeof GameMod.seededRng;
  const shuffle: typeof GameMod.shuffle;
  const segments: typeof GameMod.segments;
  const CUSTOM_MAX_WHITE: typeof GameMod.CUSTOM_MAX_WHITE;
  const CUSTOM_MAX_BLACK: typeof GameMod.CUSTOM_MAX_BLACK;
  const sanitizeCustom: typeof GameMod.sanitizeCustom;
  const mergeCustom: typeof GameMod.mergeCustom;
  const enabledCustom: typeof GameMod.enabledCustom;
  // Concordanza (src/agreement.js)
  const whiteAgreement: typeof Agree.whiteAgreement;
  const fixArticle: typeof Agree.fixArticle;
  const governedPrep: typeof Agree.governedPrep;
  const fillSentence: typeof Agree.fillSentence;
  const sentencePlain: typeof Agree.sentencePlain;
  const adaptationMarks: typeof Agree.adaptationMarks;
  const ALL_FAMILIES: typeof Agree.ALL_FAMILIES;
  const NOUN_FAMILIES: typeof Agree.NOUN_FAMILIES;
  const acceptsAt: typeof Agree.acceptsAt;
  const blankAccepts: typeof Agree.blankAccepts;
  // Controllo delle frasi (src/check.js)
  const checkSentence: typeof Check.checkSentence;
  const sweepBlack: typeof Check.sweepBlack;
  const CHECK_RULES: typeof Check.CHECK_RULES;
  // Ruoli degli spazi (src/ruoli.js)
  const RUOLI: typeof Ruoli.RUOLI;
  const blackRoles: typeof Ruoli.blackRoles;
  const roleFits: typeof Ruoli.roleFits;
  // Umorismo dei bot (src/humor.js)
  const HUMORS: typeof Humor.HUMORS;
  const PERSONAS: typeof Humor.PERSONAS;
  const personaFor: typeof Humor.personaFor;
  const isPersonaName: typeof Humor.isPersonaName;
  const uniqueName: typeof Humor.uniqueName;
  const cleanHum: typeof Humor.cleanHum;
  const cardHumor: typeof Humor.cardHumor;
  const guessHumor: typeof Humor.guessHumor;
  const HUMOR_CODES: typeof Humor.HUMOR_CODES;
  const HUMOR_BY_CODE: typeof Humor.HUMOR_BY_CODE;
  const familyOf: typeof Agree.familyOf;
  const affinity: typeof Humor.affinity;
  // Dati incorporati dal build
  const CARDS: CardSet;
  // Firebase (script esterno, versione compat): solo per le stanze online.
  const firebase: any;
}
export {};

// Proprietà aggiunte a window dall'app Android (WebView) e da script esterni.
declare global {
  interface Window {
    /** Ponte verso l'app Android: presente solo nella WebView. */
    AndroidBridge?: any;
    /** Errori nativi segnalati dall'app Android. */
    onNativeError?: (message: string) => void;
    /** Lettura ad alta voce: il motore vocale del telefono è pronto (arrivano le voci). */
    onTtsReady?: () => void;
    /** Lettura ad alta voce: una frase è finita o si è interrotta (`id` è quello dato a ttsSpeak). */
    onTtsEvent?: (id: string, event: string) => void;
    /** Tasto Indietro di Android: la pagina risponde true se se ne è occupata (chiude un foglio, apre "Partita in corso"). */
    onNativeBack?: () => boolean;
    firebase?: any;
    /** Safari vecchi: AudioContext con il prefisso. */
    webkitAudioContext?: typeof AudioContext;
  }
}
