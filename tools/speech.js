// Lettura ad alta voce della frase completata (la carta nera con le risposte dentro).
// Nell'app Android parla il telefono (TextToSpeech, tramite AndroidBridge); nel browser parla speechSynthesis.
// La voce scelta e il modo di leggere restano nel telefono (localStorage, chiave "cah-speech"). Logica provata in test/speech.test.js.

const SPEECH_KEY = "cah-speech";
/** Come si legge: velocità e tono, appena ritoccati. «Seria TG» è un filo più lenta e grave. */
const SPEECH_PROFILES = {
  normale: { label: "Normale", rate: 1, pitch: 1 },
  tg: { label: "Seria TG", rate: 0.93, pitch: 0.85 },
  veloce: { label: "Veloce", rate: 1.25, pitch: 1.05 },
};

/** La frase com'è scritta, pronta da far leggere: niente virgolette (a voce non si dicono) e gli spazi vuoti diventano una pausa. @param {string} sentence */
function speechText(sentence) {
  return String(sentence ?? "").replace(/_{2,}/g, " … ").replace(/[«»“”]/g, " ").replace(/\s+/g, " ").trim().slice(0, 1200);
}

/** @param {string} lang "it-IT" → "Italia" */
function speechRegion(lang) {
  const r = String(lang || "").split(/[-_]/)[1]?.toUpperCase();
  return ({ IT: "Italia", CH: "Svizzera", SM: "San Marino", VA: "Vaticano" })[r] ?? (r || "");
}

/**
 * Il nome di una voce nell'elenco. Le voci del telefono hanno nomi tecnici ("it-it-x-itb-network"): si numerano, con dove parla e se serve la rete.
 * Quelle del browser hanno già un nome leggibile.
 * @param {{id: string, name?: string, lang?: string, local?: boolean, quality?: number}} v @param {number} n posizione nell'elenco, da 1
 */
function speechVoiceLabel(v, n) {
  if (v.name) return v.name + (v.local === false ? " · online" : "");
  const where = speechRegion(v.lang ?? "");
  return `Voce ${n}${where ? " · " + where : ""}${v.local === false ? " · online" : ""}${(v.quality ?? 0) >= 400 ? " · alta qualità" : ""}`;
}

/** La preferenza salvata, ripulita: una voce che non c'è più su questo telefono (o un profilo sconosciuto) torna a quella di partenza. @param {any} saved @param {string[]} ids */
function speechPrefsClean(saved, ids) {
  const profile = typeof saved?.profile === "string" && Object.prototype.hasOwnProperty.call(SPEECH_PROFILES, saved.profile) ? saved.profile : "normale";
  const voice = typeof saved?.voice === "string" && ids.includes(saved.voice) ? saved.voice : "";
  return { voice, profile };
}

const Speech = (() => {
  /** @type {{voice: string, profile: string}} */
  let prefs = { voice: "", profile: "normale" };
  try { prefs = { voice: "", profile: "normale", ...JSON.parse(localStorage.getItem(SPEECH_KEY) || "{}") }; } catch { /* memoria non disponibile: valgono i valori di partenza */ }
  if (typeof prefs.voice !== "string") prefs.voice = "";
  if (!Object.prototype.hasOwnProperty.call(SPEECH_PROFILES, prefs.profile)) prefs.profile = "normale";
  const save = () => { try { localStorage.setItem(SPEECH_KEY, JSON.stringify(prefs)); } catch { /* si perde solo la scelta */ } };

  /** @type {{id: number, key: string}|null} */
  let current = null;
  let seq = 0;
  /** @type {(() => void)[]} */
  const listeners = [];
  const notify = () => { for (const f of [...listeners]) { try { f(); } catch { /* un ascoltatore che sbaglia non ferma gli altri */ } } };

  const bridge = () => (typeof window !== "undefined" ? window.AndroidBridge : undefined);
  const native = () => typeof bridge()?.ttsSpeak === "function";
  const web = () => typeof speechSynthesis !== "undefined" && typeof SpeechSynthesisUtterance !== "undefined";
  /** Stato delle voci dell'app Android: `ready` quando il motore vocale del telefono si è avviato. */
  const nativeInfo = () => {
    try { const o = JSON.parse(bridge().ttsVoices()); return { ready: !!o.ready, failed: !!o.failed, voices: Array.isArray(o.voices) ? o.voices : [] }; }
    catch { return { ready: false, failed: true, voices: [] }; }
  };
  const webVoices = () => {
    try { return speechSynthesis.getVoices().filter((v) => /^it([-_]|$)/i.test(v.lang)); } catch { return []; }
  };

  /** Una voce finita o interrotta: se è quella in corso, si torna a riposo. @param {number} id */
  const end = (id) => { if (current && current.id === id) { current = null; notify(); } };

  if (typeof window !== "undefined") {
    // Gli eventi del telefono: il motore vocale pronto (arrivano le voci) e la fine di ogni frase.
    window.onTtsReady = () => notify();
    window.onTtsEvent = (/** @type {string} */ id, /** @type {string} */ ev) => { if (ev === "done" || ev === "error" || ev === "stop") end(Number(id)); };
  }
  if (typeof speechSynthesis !== "undefined") { try { speechSynthesis.onvoiceschanged = () => notify(); } catch { /* browser senza l'evento */ } }

  return {
    /** C'è un modo di far parlare questo dispositivo? */
    available: () => native() || web(),
    /** `ready`: il motore vocale è partito e l'elenco è completo; `failed`: sul telefono non c'è nessun motore vocale. */
    state() {
      if (native()) { const i = nativeInfo(); return { ready: i.ready, failed: i.failed }; }
      return { ready: web(), failed: !web() };
    },
    /** Le voci italiane del dispositivo, già con il nome da mostrare. */
    voices() {
      if (native()) return nativeInfo().voices.map((/** @type {any} */ v, /** @type {number} */ i) => ({ id: String(v.id), label: speechVoiceLabel(v, i + 1) }));
      return webVoices().map((v) => ({ id: v.voiceURI || v.name, label: speechVoiceLabel({ id: v.voiceURI, name: v.name, local: v.localService }, 0) }));
    },
    /** La voce scelta (stringa vuota = quella italiana di partenza del dispositivo). */
    voice() { return prefs.voice; },
    setVoice(/** @type {string} */ id) { prefs.voice = String(id || ""); save(); notify(); },
    profile() { return prefs.profile; },
    setProfile(/** @type {string} */ name) { if (Object.prototype.hasOwnProperty.call(SPEECH_PROFILES, name)) { prefs.profile = name; save(); notify(); } },
    /** Chi sta parlando adesso (la chiave data a `speak`), o null. */
    speaking: () => current?.key ?? null,
    /** Legge `text`; `key` dice a quale pulsante appartiene. Vero se è partita. @param {string} text @param {string} [key] */
    speak(text, key = "") {
      const t = speechText(text);
      if (!t) return false;
      this.stop();
      const id = ++seq;
      const p = SPEECH_PROFILES[/** @type {keyof typeof SPEECH_PROFILES} */ (prefs.profile)] ?? SPEECH_PROFILES.normale;
      // Una voce scelta su un altro telefono (o ora non più installata) non vale: si usa quella di partenza.
      const ids = this.voices().map((v) => v.id);
      const voice = ids.includes(prefs.voice) ? prefs.voice : "";
      current = { id, key };
      try {
        if (native()) bridge().ttsSpeak(t, voice, p.rate, p.pitch, String(id));
        else if (web()) {
          speechSynthesis.cancel();
          const u = new SpeechSynthesisUtterance(t);
          u.lang = "it-IT"; u.rate = p.rate; u.pitch = p.pitch;
          const v = webVoices().find((x) => (x.voiceURI || x.name) === voice);
          if (v) { u.voice = v; u.lang = v.lang; }
          u.onend = () => end(id);
          u.onerror = () => end(id);
          speechSynthesis.speak(u);
        } else { current = null; return false; }
      } catch { current = null; return false; }
      notify();
      return true;
    },
    stop() {
      const was = current;
      current = null;
      try { if (native()) bridge().ttsStop(); else if (web()) speechSynthesis.cancel(); } catch { /* niente da fermare */ }
      if (was) notify();
    },
    /** Chiede di essere avvisati quando cambia qualcosa (si parla, si smette, arrivano le voci). Restituisce la funzione per smettere. @param {() => void} fn */
    onChange(fn) { listeners.push(fn); return () => { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); }; },
  };
})();
