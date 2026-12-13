// Lettura ad alta voce (tools/speech.js): testo da leggere, profili, voci, scelta salvata, lettura sul telefono (AndroidBridge) e nel browser (speechSynthesis).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const code = readFileSync(new URL("../tools/speech.js", import.meta.url), "utf8");

/** Un "telefono" da provare: memoria del browser finta, ponte Android o sintesi del browser a scelta. */
function world({ storage = {}, bridge = null, synth = null } = {}) {
  const store = new Map(Object.entries(storage));
  const sandbox = {
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
    window: {}, console, JSON, Object, Number, String, Array, Math, Promise, setTimeout,
  };
  if (bridge) sandbox.window.AndroidBridge = bridge;
  if (synth) { sandbox.speechSynthesis = synth; sandbox.SpeechSynthesisUtterance = function (t) { this.text = t; }; }
  vm.createContext(sandbox);
  vm.runInContext(code + "\nglobalThis.__S = { Speech, SPEECH_PROFILES, speechText, speechVoiceLabel, speechPrefsClean, speechRegion };", sandbox);
  return { S: sandbox.__S, store, win: sandbox.window };
}

/** Gli oggetti nati nel contesto isolato hanno prototipi diversi: per confrontarli si passa dal JSON. */
const plain = (x) => JSON.parse(JSON.stringify(x));
const IT = (n, extra = {}) => ({ id: `it-it-x-${n}`, lang: "it-IT", local: true, quality: 300, ...extra });
/** Un ponte Android finto: registra le chiamate; `info` è ciò che il telefono dice delle voci. */
function fakeBridge(info) {
  const calls = [];
  return { calls, ttsVoices: () => JSON.stringify(info), ttsSpeak: (...a) => calls.push(["speak", ...a]), ttsStop: () => calls.push(["stop"]) };
}

test("il testo da leggere: niente virgolette, spazi vuoti come pausa, spazi puliti", () => {
  const { S } = world();
  assert.equal(S.speechText("Ha detto «ciao»   a tutti."), "Ha detto ciao a tutti.");
  assert.equal(S.speechText("Quando ____ arriva, ____ scappa."), "Quando … arriva, … scappa.");
  assert.equal(S.speechText("  \n "), "");
  assert.equal(S.speechText(null), "");
  assert.ok(S.speechText("a".repeat(5000)).length <= 1200, "frasi enormi non si mandano intere al motore vocale");
});

test("i tre modi di leggere: Normale, Seria TG (più lenta e grave), Veloce (più rapida), tutti nei limiti del motore vocale", () => {
  const { S } = world();
  const p = S.SPEECH_PROFILES;
  assert.deepEqual(plain(Object.keys(p)), ["normale", "tg", "veloce"]);
  assert.deepEqual(plain([p.normale.label, p.tg.label, p.veloce.label]), ["Normale", "Seria TG", "Veloce"]);
  assert.equal(p.normale.rate, 1); assert.equal(p.normale.pitch, 1);
  assert.ok(p.tg.rate < 1 && p.tg.pitch < 1);
  assert.ok(p.veloce.rate > 1);
  for (const x of Object.values(p)) assert.ok(x.rate >= 0.5 && x.rate <= 2 && x.pitch >= 0.5 && x.pitch <= 2, "Android accetta da 0,5 a 2");
});

test("i nomi delle voci: numerate con regione, rete e qualità; quelle del browser col loro nome", () => {
  const { S } = world();
  assert.equal(S.speechVoiceLabel(IT("itb-local", { quality: 500 }), 1), "Voce 1 · Italia · alta qualità");
  assert.equal(S.speechVoiceLabel(IT("itc-network", { local: false, quality: 300 }), 2), "Voce 2 · Italia · online");
  assert.equal(S.speechVoiceLabel({ id: "x", lang: "it-CH", quality: 100 }, 3), "Voce 3 · Svizzera");
  assert.equal(S.speechVoiceLabel({ id: "alice", name: "Alice", local: true }, 0), "Alice");
  assert.equal(S.speechVoiceLabel({ id: "luca", name: "Luca", local: false }, 0), "Luca · online");
});

test("preferenza salvata ripulita: voce che non c'è più o profilo sconosciuto tornano a quelli di partenza", () => {
  const { S } = world();
  assert.deepEqual(plain(S.speechPrefsClean({ voice: "a", profile: "tg" }, ["a", "b"])), { voice: "a", profile: "tg" });
  assert.deepEqual(plain(S.speechPrefsClean({ voice: "zzz", profile: "boh" }, ["a"])), { voice: "", profile: "normale" });
  assert.deepEqual(plain(S.speechPrefsClean(null, [])), { voice: "", profile: "normale" });
});

test("sul telefono: voci italiane dal ponte, lettura con voce, velocità e tono del profilo scelto", () => {
  const b = fakeBridge({ ready: true, failed: false, voices: [IT("itb", { quality: 500 }), IT("itc", { local: false })] });
  const { S, store } = world({ bridge: b });
  const { Speech } = S;
  assert.ok(Speech.available());
  assert.deepEqual(plain(Speech.state()), { ready: true, failed: false });
  assert.deepEqual(plain(Speech.voices().map((v) => v.label)), ["Voce 1 · Italia · alta qualità", "Voce 2 · Italia · online"]);
  Speech.setVoice("it-it-x-itc");
  Speech.setProfile("tg");
  assert.deepEqual(JSON.parse(store.get("cah-speech")), { voice: "it-it-x-itc", profile: "tg" }, "voce e profilo restano nel telefono");
  assert.equal(Speech.speak("Ciao «mondo»", "frase:1"), true);
  const [, text, voice, rate, pitch, id] = b.calls.at(-1);
  assert.equal(text, "Ciao mondo");
  assert.equal(voice, "it-it-x-itc");
  assert.equal(rate, S.SPEECH_PROFILES.tg.rate);
  assert.equal(pitch, S.SPEECH_PROFILES.tg.pitch);
  assert.equal(Speech.speaking(), "frase:1");
});

test("sul telefono: a fine lettura si torna a riposo; la fine di una lettura vecchia non spegne quella nuova", () => {
  const b = fakeBridge({ ready: true, failed: false, voices: [IT("itb")] });
  const { S, win } = world({ bridge: b });
  const { Speech } = S;
  const seen = [];
  Speech.onChange(() => seen.push(Speech.speaking()));
  Speech.speak("Uno", "a");
  const id1 = b.calls.at(-1)[5];
  Speech.speak("Due", "b");            // flush: la prima si interrompe
  const id2 = b.calls.at(-1)[5];
  assert.notEqual(id1, id2);
  win.onTtsEvent(id1, "stop");         // l'evento della frase interrotta arriva dopo
  assert.equal(Speech.speaking(), "b");
  win.onTtsEvent(id2, "done");
  assert.equal(Speech.speaking(), null);
  assert.ok(seen.includes("a") && seen.includes("b") && seen.at(-1) === null, "chi ascolta viene avvisato a ogni cambio");
  Speech.speak("Tre", "c");
  Speech.stop();
  assert.equal(Speech.speaking(), null);
  assert.deepEqual(plain(b.calls.at(-1)), ["stop"]);
});

test("una voce salvata che su questo telefono non c'è si ignora: si legge con quella di partenza", () => {
  const b = fakeBridge({ ready: true, failed: false, voices: [IT("itb")] });
  const { S } = world({ bridge: b, storage: { "cah-speech": JSON.stringify({ voice: "voce-di-un-altro-telefono", profile: "veloce" }) } });
  S.Speech.speak("Ciao", "k");
  assert.equal(b.calls.at(-1)[2], "", "voce vuota = italiano di partenza");
  assert.equal(b.calls.at(-1)[3], S.SPEECH_PROFILES.veloce.rate, "ma il modo di leggere salvato vale");
});

test("motore vocale non ancora pronto o assente: lo stato lo dice, le voci sono vuote", () => {
  assert.deepEqual(plain(world({ bridge: fakeBridge({ ready: false, failed: false, voices: [] }) }).S.Speech.state()), { ready: false, failed: false });
  const f = world({ bridge: fakeBridge({ ready: false, failed: true, voices: [] }) }).S.Speech;
  assert.deepEqual(plain(f.state()), { ready: false, failed: true });
  assert.deepEqual(plain(f.voices()), []);
  const broken = world({ bridge: { ttsSpeak() {}, ttsStop() {}, ttsVoices: () => "non è json" } }).S.Speech;
  assert.deepEqual(plain(broken.state()), { ready: false, failed: true }, "una risposta illeggibile non rompe la pagina");
});

test("nel browser: speechSynthesis con le sole voci italiane, voce scelta, tono e velocità; fine naturale e stop", () => {
  const spoken = [];
  let current = null;
  const synth = {
    getVoices: () => [{ name: "Alice", voiceURI: "alice", lang: "it-IT", localService: true }, { name: "Daniel", voiceURI: "daniel", lang: "en-GB", localService: true }, { name: "Luca", voiceURI: "luca", lang: "it_IT", localService: false }],
    cancel() { if (current) { const u = current; current = null; u.onerror?.({}); } },
    speak(u) { spoken.push(u); current = u; },
  };
  const { S, store } = world({ synth });
  const { Speech } = S;
  assert.ok(Speech.available());
  assert.deepEqual(plain(Speech.voices().map((v) => v.label)), ["Alice", "Luca · online"], "l'inglese non c'è");
  Speech.setVoice("luca"); Speech.setProfile("veloce");
  assert.equal(Speech.speak("Ciao", "x"), true);
  const u = spoken.at(-1);
  assert.equal(u.text, "Ciao"); assert.equal(u.voice.name, "Luca"); assert.equal(u.rate, S.SPEECH_PROFILES.veloce.rate); assert.equal(u.pitch, S.SPEECH_PROFILES.veloce.pitch);
  assert.equal(Speech.speaking(), "x");
  current = null; u.onend({});
  assert.equal(Speech.speaking(), null, "a fine lettura si torna a riposo");
  Speech.speak("Altra", "y");
  Speech.speak("Ancora", "z");        // la lettura precedente viene interrotta: il suo evento di fine non spegne la nuova
  assert.equal(Speech.speaking(), "z");
  assert.equal(JSON.parse(store.get("cah-speech")).profile, "veloce");
});

test("senza sintesi vocale: nulla di disponibile e speak dice di no senza errori", () => {
  const { S } = world();
  assert.equal(S.Speech.available(), false);
  assert.equal(S.Speech.speak("Ciao", "k"), false);
  assert.equal(S.Speech.speaking(), null);
  S.Speech.stop();                    // non fa nulla e non lancia
});

test("scelta salvata in un'altra sessione: voce e profilo tornano al riavvio; dati rovinati non rompono", () => {
  const w1 = world({ bridge: fakeBridge({ ready: true, failed: false, voices: [IT("a")] }) });
  w1.S.Speech.setVoice("it-it-x-a"); w1.S.Speech.setProfile("tg");
  const w2 = world({ storage: Object.fromEntries(w1.store), bridge: fakeBridge({ ready: true, failed: false, voices: [IT("a")] }) });
  assert.equal(w2.S.Speech.voice(), "it-it-x-a"); assert.equal(w2.S.Speech.profile(), "tg");
  const w3 = world({ storage: { "cah-speech": "{rotto" } });
  assert.equal(w3.S.Speech.voice(), ""); assert.equal(w3.S.Speech.profile(), "normale");
  const w4 = world({ storage: { "cah-speech": JSON.stringify({ voice: 5, profile: "x" }) } });
  assert.equal(w4.S.Speech.voice(), ""); assert.equal(w4.S.Speech.profile(), "normale");
  w1.S.Speech.setProfile("non-esiste");
  assert.equal(w1.S.Speech.profile(), "tg", "un profilo sconosciuto non cambia nulla");
});

// Il ponte Android non si può compilare qui: almeno i nomi e le firme che la pagina usa devono esistere davvero nel Java, e il permesso di vedere i motori vocali nel manifesto.
test("contratto pagina ↔ app Android: i metodi del ponte, gli eventi e il permesso per i motori vocali ci sono tutti", () => {
  const java = readFileSync(new URL("../android/app/src/main/java/it/cah/italiano/MainActivity.java", import.meta.url), "utf8");
  const manifest = readFileSync(new URL("../android/app/src/main/AndroidManifest.xml", import.meta.url), "utf8");
  const exposed = (sig) => new RegExp(`@JavascriptInterface\\s+public\\s+${sig}`).test(java);
  assert.ok(exposed("String ttsVoices\\(\\)"), "ttsVoices() deve restituire il JSON delle voci");
  assert.ok(exposed("void ttsSpeak\\(String \\w+, String \\w+, double \\w+, double \\w+, String \\w+\\)"), "ttsSpeak(testo, voce, velocità, tono, id)");
  assert.ok(exposed("void ttsStop\\(\\)"));
  assert.ok(exposed("boolean copyText\\(String \\w+\\)"), "copyText: gli appunti del telefono");
  for (const ev of ["window.onTtsReady", "window.onTtsEvent"]) assert.ok(java.includes(ev), `il Java deve chiamare ${ev}`);
  for (const ev of ['"done"', '"error"', '"stop"']) assert.ok(java.includes(ev), `evento ${ev} che la pagina ascolta`);
  for (const k of ['"ready"', '"failed"', '"voices"', '"id"', '"lang"', '"local"', '"quality"']) assert.ok(java.includes(k), `chiave ${k} dell'elenco delle voci`);
  assert.match(manifest, /<queries>[\s\S]*android\.intent\.action\.TTS_SERVICE[\s\S]*<\/queries>/, "da Android 11 i motori vocali si vedono solo se dichiarati");
  // la voce si ferma in secondo piano e si libera alla chiusura
  assert.match(java, /onPause\(\)[\s\S]*tts\.stop\(\)/);
  assert.match(java, /onDestroy\(\)[\s\S]*tts\.shutdown\(\)/);
});

test("impostazioni: «Evidenzia adattamenti grammaticali» è attivo di default e le nuove schermate sono nella pagina", () => {
  const app = readFileSync(new URL("../tools/app.js", import.meta.url), "utf8");
  assert.match(app, /DEFAULT_SETTINGS = \{[^}]*\badaptFx: true\b/);
  assert.ok(app.includes("Evidenzia adattamenti grammaticali"));
  const build = readFileSync(new URL("../tools/build_web.py", import.meta.url), "utf8");
  assert.ok(build.includes('read("tools/speech.js")') && build.includes('read("tools/reports.js")'), "la pagina finale include i due moduli");
  const css = readFileSync(new URL("../tools/design-v2.css", import.meta.url), "utf8");
  assert.ok(css.includes(".adapt") && css.includes(".sl-btn"));
  assert.ok(!css.includes("`") && !css.includes("${"), "il foglio di stile finisce dentro un template: niente apici inversi né dollaro-graffa");
});

test("«Leggi» e «Segnala» sono due tondi bianchi sulla carta nera, per il Re, per chi compone e per chi guarda", () => {
  const app = readFileSync(new URL("../tools/app.js", import.meta.url), "utf8");
  const css = readFileSync(new URL("../tools/design-v2.css", import.meta.url), "utf8");
  // chi compone: frase completa, mai con il jolly né al buio
  assert.match(app, /if \(!blindNow && !selected\.includes\(JOLLY\)\) addSentenceTools\(mainCard,/);
  // chi guarda: gli strumenti stanno sulla combinazione scelta dal Re, o sull'ultima sfogliata
  assert.match(app, /if \(!interactive && r\.cards && !unseen && r\.index === \(selectedIdx \?\? peekIdx\)\)/);
  // il Re: sfogliando (carta principale) e sulla carta scelta con «Vedi tutte»
  assert.match(app, /judgeMode === "browse" && s\.reveal\[judgeView\]\?\.cards\) addSentenceTools\(mainCard, s, s\.reveal\[judgeView\]\.cards\)/);
  assert.match(app, /if \(r\.cards\) addSentenceTools\(card, s, r\.cards\)/);
  // niente più pulsanti con la scritta sotto la carta
  assert.ok(!app.includes("sentenceTools(s,") && !app.includes("sl-lab"));
  assert.ok(!css.includes(".sl-tools.big"));
  assert.match(css, /\.black \.sl-tools \.sl-btn \{[^}]*color: #fff/);
});

test("i tondi stanno in una riga propria dentro il testo (niente segnaposto che galleggia): il testo si dispone sotto e `fitText` li conta", () => {
  const app = readFileSync(new URL("../tools/app.js", import.meta.url), "utf8");
  const css = readFileSync(new URL("../tools/design-v2.css", import.meta.url), "utf8");
  assert.match(app, /txt\.prepend\(el\("div", \{ class: "sl-tools" \}, say, flag\)\)/, "la barra è il primo elemento del testo");
  assert.ok(!app.includes("sl-gap") && !css.includes("sl-gap") && !css.includes("float: right"), "niente più segnaposto a galleggiare");
  assert.match(css, /\.black \.text \.sl-tools \{[^}]*display: flex[^}]*justify-content: flex-end/);
  assert.ok(!/\.black \.sl-tools \{[^}]*position: absolute/.test(css), "la barra non è più sovrapposta alla carta");
  assert.match(css, /\.black \.sl-tools \.sl-btn \{[^}]*width: clamp\([^)]*cqi/, "le misure seguono la larghezza della carta");
});

test("impostazioni: «Leggi» e «Segnala» si spengono a parte, sono accesi di default e senza nessuno dei due la carta non ha la barra", () => {
  const app = readFileSync(new URL("../tools/app.js", import.meta.url), "utf8");
  assert.match(app, /DEFAULT_SETTINGS = \{[^}]*\bsayBtn: true\b[^}]*\bflagBtn: true\b/);
  assert.ok(app.includes('toggle("sayBtn", "Pulsante «Leggi» sulla carta")') && app.includes('toggle("flagBtn", "Pulsante «Segnala» sulla carta")'));
  assert.match(app, /settings\.sayBtn !== false && Speech\.available\(\)/);
  assert.match(app, /settings\.flagBtn === false \? null/);
  assert.match(app, /if \(!say && !flag\) return;/, "con tutti e due spenti niente barra");
  assert.match(app, /if \(key === "sayBtn" && !value\) Speech\.stop\(\)/, "spegnendo «Leggi» la voce si ferma");
});

test("Re bot: Leggi e Segnala lo tengono fermo sulla combinazione (locale e online)", () => {
  const app = readFileSync(new URL("../tools/app.js", import.meta.url), "utf8");
  assert.match(app, /armLocalJudge\(practice \? PRACTICE_JUDGE_MS : BOT_JUDGE_VIEW_MS\)/);
  assert.match(app, /saidFrase\(\) \|\| Date\.now\(\) < h\.until/, "finché si ascolta una frase, o dura la pausa, il Re bot aspetta");
  assert.match(app, /netSend\(\{ type: "hold", ms \}\)/, "online lo chiede all'ospite, che comanda i bot");
  assert.match(app, /holdBotJudge\(HOLD_AFTER_FLAG_MS\)/, "segnalare lo ferma");
  assert.match(app, /holdBotJudge\(HOLD_MAX_MS\)/, "ascoltare lo ferma");
  assert.match(app, /holdBotJudge\(HOLD_AFTER_SAY_MS\)/, "e dopo l'ascolto resta fermo ancora un attimo");
});
