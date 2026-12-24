# Cards Against Humanity (italiano) — motore di gioco

Prototipo del gioco: regole, partite locali contro bot, test automatici.
Il client grafico e il server online verranno aggiunti dopo.

## Struttura

- `data/cards.json` — carte bianche e nere estratte dal sorgente LaTeX (generato).
- `tools/build_cards.py` — rigenera `data/cards.json` da un file `.tex`.
- `src/game.js` — regole: mani, pesca, Re che ruota, spazi, punteggi, timeout.
- `test/game.test.js` — test delle regole.
- `tools/play_local.js` — partita da terminale tra 4 bot.
- `tools/goals.js` — obiettivi, premi e scheda allenatore (logica pura, vedi «Obiettivi, scheda allenatore e statistiche»).
- `tools/lobby.js` — la frase della sala d'attesa (logica pura, vedi «Sala d'attesa: regole della stanza e tempo»; prove in `test/lobby.test.js`).
- `tools/speech.js` — lettura ad alta voce; `tools/reports.js` — «Segnala frase strana» (vedi «Lettura ad alta voce, Magia del motore e segnalazioni»).
- `src/check.js` — controllo delle frasi composte (vedi «Prova frasi e controllo delle frasi»); `tools/tester.js` — la schermata «Prova frasi» nei Mazzi; `tools/frasi_scan.mjs` — lo stesso controllo su tutto il mazzo, da terminale; `src/ruoli.js` — che cosa chiede ogni spazio (soggetto, oggetto, azione, situazione, luogo, frase), con `tools/ruoli_scan.mjs` per il censimento.

## Comandi

```
python3 tools/build_cards.py <sorgente.tex> data/cards.json
npm test
npm run typecheck
npm run frasi          # controlla tutte le frasi del mazzo ufficiale (opzioni: --level controlla, --examples 8, --black b002, --white w012)
npm run play
```

## Controllo dei tipi

Il codice resta JavaScript: nessuna compilazione, l'app non cambia. TypeScript legge i file e i commenti JSDoc
e segnala gli errori prima che arrivino nell'app (nomi sbagliati, argomenti mancanti, valori che possono essere null).

- `tsconfig.json` — motore (`src/`) e server: controllo anche dei valori null.
- `tsconfig.web.json` — script della pagina (`tools/app.js`, `room.js`, `tutorial.js`, `share.js`, `speech.js`, `reports.js`, `tester.js`, `audio.js`, `spell.js`), che nel file finale
  condividono lo stesso spazio di nomi.
- `types/` — forme condivise (carte, partita, lessico) e nomi globali della pagina.

Il controllo gira anche su GitHub prima di compilare l'APK.

## Carte "Frasi" e cambia mano

- **Frasi** è una categoria di carte bianche (esclamazioni, meme, battute famose: "DEVI COSTRUIRE ALTRI PILONI."). Hanno la famiglia
  `CITAZIONE` (la assegna `tools/classify_cards.mjs` dalla categoria) ed entrano solo negli spazi tra virgolette («____»), insieme agli
  infiniti. Nei turni con una citazione il motore dà a ogni giocatore almeno una Frase. Le nere con citazione sono in `data/carte.txt`.
  Una carta personale con categoria "Frasi" si comporta allo stesso modo.
- **Cambia mano**: all'avvio si sceglie Mai / 3 a testa / A ogni turno (`reshuffles` 0 / 3 / 99). Si cambia tutta la mano al massimo
  una volta per turno, chi non è il Re e non ha ancora risposto. Online lo sceglie l'ospite (`setReshuffles`).
  Il pulsante è un tondo da 46 px sopra la mano, come il volto dei giocatori: simbolo e anello arancioni, in alto un numerino con i cambi
  rimasti (**∞** se è "a ogni turno"). Grigio quando i cambi sono finiti o l'hai già usato in questo turno; il numerino scende con un piccolo balzo.
  Non ha scritte: il significato sta nell'`aria-label` ("Cambia mano, 3 cambi rimasti", "Mano cambiata in questo turno", "Cambi finiti").

## Carte "Satira dei social"

Una serie di carte nuove ispirata alla satira italiana sui social (cibo e "italiani arrabbiati", influencer e LinkedIn, gruppi WhatsApp e
Facebook, brainrot, bonus e burocrazia, reality): 94 bianche (ids `w492`–`w585`, di cui 17 "Frasi") e 30 nere (`b230`–`b259`). Sono
originali, scritte dal genere e non copiate da pagine o post.

- La fonte vera è `data/cards.json`. **Non lanciare `tools/import_cards.py`**: `data/carte.txt` è una fonte parziale e il comando
  ricostruirebbe il mazzo perdendo 95 nere. Le righe nuove di `carte.txt` e `tools/humor/tags_raw.txt` servono solo da registro.
- Le serie stanno in `tools/social_cards/` (`social1.py`: elenco di bianche con categoria e umorismo, e di nere). Si aggiungono con
  `python3 tools/social_cards/build_social.py social1 "<titolo>"`: parte da `git checkout` dei tre file di dati, quindi si può rilanciare
  finché la serie non è committata (dopo, lo script si ferma perché le carte esistono già). Le carte esistenti non cambiano mai.
- Ogni carta nuova ha famiglia grammaticale e umorismo (`hum`) già assegnati; `test/grammar_lint.test.js` controlla tutte le combinazioni
  nera × bianca (a 1 spazio) e un campione di quelle a 2–3 spazi.
- **Serie 2** (`social2.py`): 80 bianche (`w586`–`w665`) e 42 nere (`b260`–`b301`) scritte a mano dal proprietario del gioco (Spotify e AI,
  cronaca assurda, cibo, trash TV e VIP, vita quotidiana, Milano). Le bianche sono come scritte; le nere hanno solo ritocchi di una parola
  dove il verbo non concordava con una risposta plurale ("Mi aspettava" → "Ad aspettarmi c'era").
  Per metterle nel mazzo il motore (`src/agreement.js`) ha imparato: l'articolo della carta decide tra due generi ("il vocale"
  messaggio / "la vocale" lettera; `generi_aggiunti` in `data/lexicon_it/gaps.json`, letto da `load_lexicon.mjs`, `grammar_gate.mjs`
  e `build_web.py`); «Da ____» dentro una citazione diventa «Dal …»; «ci sono» di un'altra frase non rende plurale lo spazio; «dopo/senza/contro»
  non si flettono come aggettivi; dopo «davanti a», «scorta di», «crede a» entrano solo nomi; «Come si fa il tetano?» ha l'articolo; gli infiniti
  riflessivi ("cagarsi") sono infiniti. Test in `test/agreement_serie2.test.js`.
- **Revisione del mazzo (audit)**: LanguageTool (6.5, in locale) sul mazzo base: su un campione di 7.884 frasi, 30 per nera, tutte le 263 e tutte le 654 bianche,
  segnala solo 150 frasi (1,9%), quasi tutte falsi allarmi (il nome «Tung Tung Tung Sahur», «BATMAN!!!», «show» da sostituire con «spettacolo»);
  i difetti veri erano «ad» davanti a ogni vocale («ad oche», «ad emozioni»), ora solo davanti alla stessa vocale («ad avere», «a oche»), e «e essere» tra due risposte, ora «ed essere» («od» per «o»). Parentela o titolo + nome («Zia Franca», «Dottor Rossi») è un nome proprio: nessun articolo, solo la preposizione («con zia Franca», «a zia Franca»), e il nome non si accorda; una parola sola con la maiuscola che il lessico non conosce («Totti», «Berlusconi», «Maradona») è un nome proprio, non un plurale («a Totti», non «ai totti»); titolo religioso + nome («Papa Francesco», «Madre Teresa», «Padre Pio», «Don Matteo», «San Francesco») resta con la maiuscola e senza articolo («a Papa Francesco»), mentre «Papa», «Madre» e «Padre» da soli sono nomi comuni (`test/proper_names.test.js`); «Uno sciopero» non è più un numero e il partitivo singolare in apertura («Del sugo») è un determinante (`familyOf`; cambia solo `w546`). Rimisurato dopo le correzioni: 104 frasi segnalate su 7.886 (1,3%), tutte falsi allarmi o stile.
  `tools/grammar_lint.mjs` (nostro) resta a 0 su 137.498 frasi. Il resto l'ha trovato la lettura a campione e una scansione confronto vecchio/nuovo
  su tutte le 97.721 combinazioni a 1 spazio. Corretti, con `test/agreement_audit.test.js`: dopo «Di/A cosa …?» la risposta sta in mezzo alla frase («Di essere
  uno stronzo», non «Di Essere»; «A 72 vergini», «Alle scuse» senza il partitivo) e i possessivi, i dimostrativi e «non» non prendono l'articolo; i nomi propri dopo
  l'articolo restano maiuscoli anche quando si fonde con la preposizione («al Grinch»); il cartello «Vietato ____» concorda col nome («Vietate le mestruazioni»);
  dopo «ho bevuto», «hanno votato», «ha promesso», «prevede» non entrano infiniti; i 51 infiniti lunghi ("Farsi una sega in una piscina…") erano classificati
  FRASE e ora sono INFINITO (`familyOf` guarda l'infinito prima della lunghezza); «Passo 1: ____. Passo 2: ____.» ha la punteggiatura e i nomi di massa senza articolo.
  Dati: `Porno Tentacolari` → `Porno tentacolare`, `Piloti Kamikaze` → `Piloti kamikaze`, `un Gitano` → `un gitano`, `Darth Fenner` → `Darth Fener`;
  `gaps.json` ha 19 nomi in più (tutorial, guru, tronista, ketchup, parmesan…).
- `test/humor.test.js` misura la precisione dei bot giudici su 150 partite (soglia 0,65): con più carte "scorrette" e satiriche il campione
  piccolo oscillava, e a parità di motore la precisione media è la stessa (0,72) col mazzo vecchio e col nuovo.

## Avatar del profilo

I primi quattro sono personaggi del Memory (`tools/memory`); gli altri sono illustrazioni in `tools/avatars/src`, ritagliate dallo sfondo
e portate nello stesso formato (280x400) da `tools/avatars/make_avatars.py` (serve rembg). `order.json` dà l'ordine nel selettore (la griglia a tondi del profilo e dei bot).
Le illustrazioni su **fondo nero uniforme** (olio, gameboy, bomba: `FLAT_BG` nello script) si ritagliano riempiendo lo sfondo dal bordo (`cut_out_flat`) invece che con il modello: sul nero
il modello rende semitrasparenti le parti scure (una felpa nera, una scarpa verde scuro). Il volto per le schede dei giocatori si regola in `make_faces.py` (centro e lato del quadrato).
**Lo slot conta**: l'avatar di un profilo è un indice, quindi un nuovo personaggio che ne sostituisce un altro prende lo stesso posto in `order.json` e in `PERSONAS` (`src/humor.js`): chi aveva
il vecchio avatar si ritrova il nuovo, con il suo umorismo.

## Bot e umorismo

Ogni avatar è un personaggio con un tipo di umorismo diverso (`src/humor.js`): il Gatto **forbito**, il Cactus **satirico**, la Patata **ignorante**,
il Pinguino **assurdo**, la Sigaretta **scorretta**, l'Olio da Rave **sessuale**, il Game Boy **nerd**, la Bomba Atomica **nera** (cupo). Un bot ha l'umorismo del
personaggio del suo avatar e, di default, ne porta il nome (Micio, Spina, Tino, Pingo, Fumo, Unto, Pixel, Boom).
Le carte bianche hanno un'etichetta `hum` in `data/cards.json` (da una a quattro lettere: `i` `f` `s` `c` `a` `x` `t` `n`, la prima è il tipo principale):
la tabella si modifica in `tools/humor/tags_raw.txt` e si riapplica con `python3 tools/humor/merge_tags.py`.
Le carte scritte dai giocatori si etichettano nel foglio della carta ("Umorismo · per i bot": Auto, oppure uno o più degli otto tipi, il primo scelto
conta di più, oppure nessuno); con "Auto" l'etichetta si indovina dalle parole (`guessHumor`). Anche le carte ufficiali si possono cambiare
(`humOverride`, si ripristinano con "Ripristina l'originale"). L'etichetta viaggia con il mazzo (codice di condivisione, partita online).
Le carte personali prendono anche la famiglia grammaticale dal testo (`familyOf`, la stessa regola di `tools/classify_cards.mjs`):
senza, i bot non saprebbero in quali spazi giocarle. Ogni carta sta in una mano sola: mani, mazzo e scarti non hanno mai carte in comune. Il motore (`Game`, opzione `humor` del giocatore bot) usa l'umorismo in tre punti:
- **mano**: si dà prima alle persone, poi ai bot (`dealOrder`): ciò che non prendi tu lo prendono i bot, mai il contrario. Un bot pesca, spesso (`BOT_HAND_BIAS`), carte del suo tipo; ogni turno le carte che ci stanno grammaticalmente sono quelle del suo gusto, se ce ne sono;
- **giocata**: tra le carte che ci stanno, gioca la più vicina al suo gusto e che meglio si oppone allo script della nera (con un po' di caso, `BOT_PLAY_NOISE`; vedi «Script e opposizione»);
- **Tempi dei bot** (`BOT_PLAY_MIN_MS`…`BOT_PLAY_MAX_MS`, `BOT_JUDGE_VIEW_MS` in `src/game.js`): un bot risponde dopo 3,5–7 secondi, ognuno col suo tempo a caso (in locale e online),
  e il Re bot ci mette 5 secondi a ogni passo (sfoglia le combinazioni, confronta, sceglie, assegna). Nella partita di prova del tutorial restano i tempi più svelti.
- **Re bot**: premia la risposta che piace di più al suo umorismo e che crea l'opposizione più forte con la nera (`botChoice`, con un po' di caso, `BOT_JUDGE_NOISE`). Chi ama il forbito storce il naso davanti all'ignorante e viceversa.

### Script e opposizione (SSTH)

Il gusto dei bot guarda solo la carta bianca. Per la teoria degli script di Raskin (*Semantic Mechanisms of Humor*, 1985) una frase fa ridere quando è compatibile con **due script opposti**
(sesso / non sesso, vita / morte, normale / anormale): la carta nera apre uno script (medico, scuola, famiglia…) e la bianca è l'innesco che ne apre un altro. Il gioco ha già questa forma;
`src/humor.js` (sezione «Script e opposizione») misura la **coppia**.

- **Dati**: ogni carta del mazzo base ha `dom` (il suo script) e le nere anche `fit` (le categorie di risposta che ci stanno bene: S situazioni, P soggetti, O oggetti, A azioni, F frasi, L luoghi) in `data/cards.json`.
  La tabella è `tools/humor/dom_raw.txt` (una riga per carta) e si applica con `python3 tools/humor/merge_dom.py`, come `hum` con `merge_tags.py`. Le etichette sono fatte a mano e grossolane: si correggono lì. Una carta base
  nuova senza riga fa fallire `test/humor_script.test.js`. Script **marcati** (irrompono in una frase ordinaria): `ses` sesso, `mor` morte e violenza, `cor` corpo basso, `tab` tabù e stereotipi, `irr` irreale, `viz` vizi.
  **Ordinari**, in gruppi di mondi vicini: `sal sco lav pol sol rel` (istituzioni), `fam cop cib fes gio` (vita privata), `via spo tvs tec` (tempo libero), `ani sto`. `gen` = nessuno script riconoscibile.
  Le carte scritte dai giocatori non ne hanno: lo script si deduce dall'etichetta di umorismo (`domFromHum`: `s`→sesso, `c`→morte, `x`→tabù, `a`→irreale, `t`→politica, `n`→tecnologia, `f`→storia, altrimenti `gen`) o dalle parole.
- **Punteggio**: `opposition(b, w, humor)` va da 0 a 1: stesso mondo 0,1; risposta senza script 0,2; script marcato in una nera ordinaria 1; due mondi ordinari 0,35 (vicini) o 0,65 (lontani); una nera già marcata
  (es. «Durante il sesso mi piace pensare a…») si oppone invece alle risposte *ordinarie* (0,95): sesso / non sesso. I tabù valgono 0,6 per tutti tranne il bot scorretto. `fitFactor` toglie il 40 % se la categoria della risposta non è tra quelle
  che stanno bene nella nera. `scriptScore` è il prodotto. Sono le famiglie grammaticali (`blankAccepts`) a decidere dove una carta *può* stare; lo script decide quanto *funziona*.
- **Nel motore** (`Game.scriptOf`): il bot gioca la carta col punteggio `affinity + BOT_OPP_WEIGHT × script + caso` e il Re bot premia la risposta col `taste + BOT_OPP_WEIGHT × script + caso` più alto (il testo del jolly si legge come una carta qualsiasi).
  Misurato su 150 partite con un bot per tipo: lo script medio delle carte giocate dai bot passa da 0,56 (come una mano a caso, 0,53) a 0,65; il Re bot sceglie la coppia più forte in gara nel 53 % dei casi (prima 23 %) e la distribuzione degli script giocati resta varia (nessuno oltre il 15 %).
- **Limiti**: non c'è un legame tra *quale* mondo marcato calza con *quale* nera (la sovrapposizione): oggi conta solo che ci sia opposizione. Prove: `test/humor_script.test.js`.

**Aggiungere un bot** (`pickBot`, che usa `avatarSheet` in `tools/app.js`, lo stesso foglio con cui si cambia il personaggio nel profilo): non si scrive nessun nome. Il «+» della fila dei giocatori (voce «Un bot») apre un foglio con gli otto personaggi in tondi (nome e tipo di
umorismo sotto); quelli già in stanza (te compreso, e gli altri bot) sono spenti. Il bot ha il nome del personaggio. In Locale i bot scelti stanno in una sezione "Bot"
con volto, nome, umorismo e ✕ per toglierli (`cfg.botAv`, poi `assignLocalAvatars`); online l'ospite manda `addBot` con l'`avatar` scelto (se è già preso o non valido
la stanza ne dà uno libero) e toglie un bot toccandolo nella fila e scegliendo «Togli …» (`removeBot` con `id`; senza `id` toglie l'ultimo, come prima). Una vecchia versione
dell'app che manda ancora un nome continua a funzionare.

Toccando un bot in partita (locale e online) si apre la sua scheda: personaggio, umorismo e ciò che gli piace. Online, toccando una persona si
aprono invece le sue statistiche (le manda il suo telefono entrando in stanza).

## Musica

Quattro brani per la home (`tools/music/menu-1..4.mp3`, alternati con dissolvenza incrociata in ordine mescolato, mai ripartendo
dall'ultimo suonato) e uno per la partita (`game.mp3`, in loop). Ogni brano ha la sua sonorità misurata in `tools/music/tracks.json`
(LUFS): `tools/audio.js` regola il volume su quella, così tutti arrivano allo stesso livello. Per aggiungere brani:
`python3 tools/music/prepare_tracks.py brano.wav ...` (serve ffmpeg) taglia il silenzio, codifica in mp3 e misura.

Il mix (`tools/audio.js`): la musica è un sottofondo basso, a -22 LUFS con il cursore al 100% (di default il cursore è al 60%: circa -26 LUFS),
in partita 2 dB sotto la home, e si abbassa di 6 dB sotto vittoria, tromba e colpo d'apertura. Gli effetti di gioco hanno picchi tra -11 e -8 dBFS
(circa -21 LUFS di sonorità d'evento), quelli dell'interfaccia più giù (tocco -15, scatto -19, tasto -21); passano da un limitatore dolce che non
supera -0,6 dBFS. `node tools/music/measure_sfx.cjs` li renderizza offline, li misura e dice se qualcuno è fuori livello (serve Playwright);
`test/audio_mix.test.js` controlla la sonorità dei brani, il livello della partita e l'abbassamento sotto gli eventi.

## Apertura, musica all'avvio e filtro dei mazzi

- **Apertura**: nessun nero e nessuna tenda. Lo sfondo è subito quello della pagina (chiaro o scuro, come il telefono) e il marchio, già nei colori del
  tema (testo del tema, "Against" arancio), si compone come nella carta nera del gioco: "Cards" entra da sinistra, si apre lo spazio vuoto (il rettangolo con la
  riga arancio sotto) e "Humanity" entra da destra; poi "Against" riempie lo spazio, in arancio, senza spostare le altre righe (`playIntro` in `tools/app.js`).
  Il marchio vola nell'angolo in alto con la stessa misura e gli stessi colori di quello vero, che prende il suo posto senza scatti; le carte della home si
  distribuiscono una dopo l'altra e per ultimo compare l'ingranaggio. Tema chiaro e scuro seguono la stessa strada, quindi non c'è più un colore che cambia
  a metà. Con le animazioni spente (Impostazioni) non c'è nessun overlay: tutto compare subito.
  Prima dell'apertura della pagina conta lo sfondo nativo Android: `windowBackground` è `@color/launch_bg` (crema in `values/colors.xml`, scuro in
  `values-night/colors.xml`), così all'avvio non c'è più il lampo nero; le barre di sistema restano nere.
- **Musica**: parte da sola all'apertura. Nell'app Android la WebView lo permette (`setMediaPlaybackRequiresUserGesture(false)`, e `AndroidBridge`
  segna che non serve nessun tocco); nei browser si prova lo stesso e, se il browser lo vieta, il primo tocco la fa partire con il solito crescendo.
- **Filtro dei mazzi**: il pulsante a imbuto accanto alla ricerca apre "Filtro e equilibrio": per ogni tipo di carta (Soggetti, Luoghi, Oggetti,
  Azioni, Situazioni, Frasi; per le nere 1, 2 o 3 risposte) e per ogni umorismo, quante carte ci sono e che parte del mazzo sono, con barre e
  una riga "più carte / meno carte" per vedere dove il mazzo pende. Toccando una riga si filtra l'elenco (una categoria alla volta, gli umorismi
  anche più insieme); il pulsante mostra quanti filtri sono accesi.

## Testata di gioco

In partita in alto c'è solo la fila delle schede dei giocatori: niente freccia, pallini né ingranaggio.

- **Arancione**: in locale è la scheda di chi tiene il telefono (`.now`; con bot e un solo umano è sempre lui, con più persone sullo stesso
  telefono segue il passaggio). Online resta com'era: arancione il Re (`.judge`) e un filo scuro attorno a te (`.turn`). Il cerchio verde attorno
  al volto (`.played`) segna chi ha già risposto.
- **Re**: la scheda porta la classe `.re` e nel tondo del punteggio c'è un martelletto (`GAVEL_SVG`, 22 px) al posto del numero: nel turno in cui
  giudica non fa punti. Per l'accessibilità il nome della scheda dice "Re".
- **Turno**: la scritta "TURNO N" sta in fondo alla carta nera, a destra (`.turn-no`); quando non c'è una carta grande, cioè con le combinazioni
  affiancate, sta sopra la fila (`.turn-top`). Non c'è un "di M" perché la partita finisce quando qualcuno arriva al punteggio, non dopo un numero
  fisso di turni.
- **Uscita**: la finestra "Partita in corso" (Impostazioni, Esci dalla partita, Continua a giocare) si apre con il tasto o il gesto **Indietro**
  di Android (`MainActivity.onBackPressed` chiede alla pagina, `window.onNativeBack`), con uno scorrimento dal bordo sinistro verso destra (primi
  18 px, almeno 70 px in orizzontale) o con **Esc**. Con un foglio aperto, Indietro lo chiude; fuori dalla partita non cambia nulla e l'app si chiude.

## Tutorial

Un giro guidato dell'app (60 passi): prima la partita di prova, poi tutte le altre schede, in `tools/tutorial.js`.

- **Quando parte**: da solo la prima volta che si apre l'app (3,4 secondi dopo l'apertura, quando il marchio è sparito) e ogni volta da
  **Impostazioni → Tutorial → Avvia tutorial**. Il segno è `localStorage["cah-tutorial"]` ("done" o "skipped"): una volta messo non riparte da solo.
  Non parte in partita né online (il pulsante in Impostazioni è disattivato).
- **Come si salta**: "Salta" su ogni scheda, Indietro di Android, Esc. Saltare vale quanto finire: non riparte più da solo, si rifà dalle Impostazioni.
- **Come funziona**: un riflettore (`.tut-hole`, ombra enorme attorno al bersaglio) illumina ciò che si spiega e cinque blocchi (`.tut-block`) fermano i tocchi
  fuori dal riflettore. I passi "fai tu" (`pass`) lasciano passare i tocchi nel riflettore e vanno avanti da soli (`until`) quando il gesto è fatto
  (tocca «Locale», gira la carta, conferma con la V...); gli altri hanno "Avanti". La scheda (`.tut-card`) sta sopra o sotto il riflettore, dove c'è più posto,
  e segue ridimensionamenti e scorrimenti; se il bersaglio sparisce per più di 1,2 secondi resta la sola scheda.
- **Partita di prova**: vera partita locale con te e due bot, si vince a 3 punti, 3 cambi mano e tu sei il Re al secondo turno (`firstJudge`, opzione del motore
  che fissa il primo Re; di norma lo sceglie il caso). È marcata `practice`: non tocca statistiche né il nome del profilo, e alla fine si torna alla home.
- **Contenuto**: benvenuto, le quattro schede della home, Impostazioni, partita (punti, cambia mano, mazzi, round speciali), poi in gioco le schede dei giocatori
  (toccando un volto si vede la sua scheda), il Re e il martelletto, "TURNO N", Cambia mano, rispondere con le carte (tenendole premute si ingrandiscono), la V di
  conferma, leggere le combinazioni, scegliere la migliore e come si esce. Poi, dopo la partita (`tutorialRest()`, 35 passi), **il resto dell'app**:
  - **Le carte**: i mazzi, Nuovo mazzo e Ricevi mazzo, aprire un mazzo (bianche e nere, cerca e filtra, le carte, aggiungere una carta, opzioni del mazzo);
  - **Online**: crea una stanza (pubblica o privata), stanze degli altri, con un codice, Amici, la sala d'attesa (regole, bot, espulsioni, jolly);
  - **Profilo**: nome, ID per gli amici, scheda, cambia personaggio, personalizza (sfondo, cornice, titolo), obiettivi (anche quelli che si rifanno), amici
    (aggiungi, richieste e lista);
  - **Impostazioni**: tema, font e dimensioni, audio, animazioni e aggiornamenti, e dove si rifà il tutorial.
- **Passi fuori dalla home**: `target` può essere un selettore CSS, una funzione che trova l'elemento al momento (per i fogli, che si aprono dopo), un elemento
  o una lista di queste cose (il riflettore è allora il rettangolo che le contiene). `tutSheet(titolo)` trova il foglio aperto, `tutIn(titolo, selettore)` un
  elemento dentro, `tutDismiss(titolo)` lo chiude (con il suo pulsante principale, altrimenti `closeSheet`). Il passo "fai tu" apre il foglio e quelli dopo
  lo spiegano; quando il foglio finisce, il passo lo chiude da solo. Se il bersaglio sta dietro i pulsanti fissi in fondo al foglio («Chiudi», «Fatto»)
  lo schermo scorre finché si vede tutto.

## Condividere la combinazione

`tools/share.js`: una combinazione vincente diventa un'immagine 4:5 (1080x1350) da mandare dove si vuole.

- **L'immagine**: sempre scura, in qualsiasi tema. Una carta nera 5:7 con la frase e le risposte in arancione (`#f08a5d`), sotto la sola icona dell'app (160 px).
  Niente turno, vincitore o altre scritte. Il carattere è quello scelto per le carte; il corpo va da 100 a 34 px e si sceglie il più grande con cui il testo sta
  nella carta (corta = grande, lunga = più piccola, mai tagliata); una frase corta scende un po' invece di restare appesa in alto. Si disegna con un canvas
  (`shareRender`), senza librerie.
- **Dove si trova**: la partita ricorda una combinazione per turno (`wins`, `recordWin`; online arrivano da `winnerCards`, che il motore ora manda anche a partita
  finita, perché l'ultimo turno passa subito da `roundEnd` a `over`). Si sfogliano da **Partita in corso → Combinazioni vincenti** (ognuna ha il suo
  "Condividi") e nella schermata finale c'è "Condividi" per quella che ha chiuso la partita. Si azzerano tornando alla home o, online, quando comincia un'altra partita.
- **Come parte**: Android: `AndroidBridge.shareImage(base64Png, nome)` scrive il file nella cache e apre il menu di condivisione del telefono; il file lo serve
  `ImmaginiProvider` (un `ContentProvider` minimo, in sola lettura, solo la cartella `condividi` della cache, senza librerie aggiuntive). Browser: condivisione
  dei file del browser se c'è, altrimenti si scarica il PNG.

## Lettura ad alta voce, Magia del motore e segnalazioni

Tre strumenti per il Re che legge le combinazioni (e per chi prova il motore). Tutti stanno sulla frase completata, quella di `sentencePlain`.

**Lettura ad alta voce** (`tools/speech.js`, provato da `test/speech.test.js`).
- **Dove**: sempre due **tondi bianchi in alto a destra sulla carta nera** (altoparlante e bandierina; quando l'altoparlante è acceso diventa un quadratino di stop). Stanno in una **riga propria in cima al testo**
  (`.sl-tools` dentro `.text`, misure in `cqi` con un minimo toccabile), non sopra la carta: il testo si dispone sotto e `fitText` conta quella riga, quindi su una carta rimpicciolita (320 px di telefono, carte al 80 %) i tondi non toccano mai le parole.
  Si possono **spegnere a parte** (Impostazioni: «Pulsante «Leggi» sulla carta» nel gruppo della voce, «Pulsante «Segnala» sulla carta» in «Frasi»; `settings.sayBtn` e `flagBtn`, accesi di default): spento uno resta l'altro, spenti tutti e due la carta non ha nessuna barra.
  Li ha **chi compone la risposta**, appena la frase è completa (non con il jolly, che è testo libero, né nel round «Al buio», dove leggere svelerebbe la carta); **il Re**, sulla combinazione che sfoglia e poi su quella scelta con «Vedi tutte»;
  **chi guarda** mentre il Re sceglie, sulla combinazione che il Re sta guardando o ha selezionato (anche con un Re bot).
  Cambiando combinazione, scegliendo o cominciando un nuovo turno la lettura si ferma da sola.
  **Il Re bot aspetta**: finché si ascolta una frase, e per un attimo dopo (3 s dopo l'ascolto, 4 s dopo una segnalazione), non passa alla combinazione dopo. In locale lo decide `armLocalJudge` in `tools/app.js` (`judgeHold`,
  `holdBotJudge`); online chi guarda manda `{type: "hold", ms}` e l'ospite, che comanda i bot, rimanda il passo del Re (`armBotJudge` in `tools/room.js`). Limiti perché nessuno blocchi la partita: `HOLD_MAX_MS` (15 s) per richiesta
  e `HOLD_TURN_MS` (90 s) di pausa in tutto per turno; `ms: 0` toglie la pausa, e una pausa più corta non anticipa il passo normale. Con un Re umano o fuori dal giudizio il messaggio non fa nulla. Nelle Impostazioni, gruppo **«Lettura ad alta voce»**: elenco delle voci italiane del dispositivo, tre modi di leggere
  (**Normale** 1,00/1,00, **Seria TG** velocità 0,93 e tono 0,85, **Veloce** velocità 1,25 e tono 1,05) e «Prova la voce». Voce e modo restano in `localStorage` (`cah-speech`); una voce che su questo telefono non c'è più si ignora e si usa quella di partenza.
- **Su Android** parla `TextToSpeech` con l'italiano (`Locale.ITALIAN`), tramite `AndroidBridge`: `ttsVoices()` (JSON `{ready, failed, voices:[{id, lang, local, quality}]}`; il motore parte alla prima richiesta e, quando è pronto, il Java chiama `window.onTtsReady()`),
  `ttsSpeak(testo, voce, velocità, tono, id)` e `ttsStop()`; la fine di ogni frase torna con `window.onTtsEvent(id, "done" | "stop" | "error")`. Se manca la voce italiana compare un avviso (`onNativeError`). Il manifesto dichiara `<queries>` per `TTS_SERVICE`:
  da Android 11 senza quello i motori vocali installati non si vedono. In secondo piano la voce si ferma (`onPause`) e si libera alla chiusura.
- **Nel browser** (e senza ponte) parla `speechSynthesis` con le voci `it-*`; dove non c'è nessuna sintesi il pulsante non compare.

**Magia del motore** (sperimentale, `adaptationMarks` in `src/agreement.js`, provato da `test/adaptations.test.js`).
- Si confronta la frase finale con quella «grezza» (carta nera e bianche come sono scritte, parola per parola, maiuscole e punteggiatura a parte): ogni parola della frase finale che nella grezza non c'era è un adattamento —
  articolo («un», «dei»), preposizione articolata («al», «nella»), concordanza (verbo, participio, aggettivo), elisione e «d» eufonica. I nomi propri e le frasi già giuste non si illuminano.
- Quando la frase compare, quelle parole si illuminano in arancione per circa 1,4 secondi (classe `adapt` con `adapt-glow`, in `tools/design-v2.css`). Una frase si illumina una volta sola finché resta sullo schermo (se la partita si ridisegna a metà,
  l'effetto continua da dove era); se esce di vista e torna, riparte. Vale per ogni carta nera con le risposte dentro, anche nell'anteprima di chi sceglie.
- **Impostazioni → Frasi → «Evidenzia adattamenti grammaticali»**: attivo di default, per provarlo (`settings.adaptFx`). Con le animazioni spente l'evidenziazione resta ferma per lo stesso tempo.

**Segnala frase strana** (`tools/reports.js`, provato da `test/reports.test.js`).
- Accanto a «Leggi» (vedi sopra dove compare) c'è una **bandierina**. Un tocco salva `{ blackId, whiteIds, renderedText, date }` in `localStorage` (`cah-reports`, al massimo 500, le più vecchie si perdono) e copia **la riga** negli appunti
  (una riga di JSON; su Android passa da `AndroidBridge.copyText`, perché la copia della pagina nella WebView non è sempre permessa). La stessa combinazione (stessa nera, stesse bianche nello stesso ordine) non si salva due volte:
  il tocco copia di nuovo la riga e lo dice. La bandierina resta piena se la combinazione è già segnalata; il jolly ha come id `jolly:<testo>`.
- **Impostazioni → Frasi → «Frasi strane segnalate»**: il numero, **«Apri l'elenco»**, **«Condividi»**, **«Copia (JSON)»** (una riga per segnalazione) e **«Svuota»** (con conferma).
- **Dalla «Prova frasi»** (vedi sotto) si salva anche con una **nota** tua e con i controlli automatici che hanno scattato: la segnalazione prende in più `black`, `whites` (i testi veri, che servono quando la carta è scritta a mano o è tua),
  `note`, `checks` e `source` (`reportSave`: se la combinazione c'era già, la aggiorna e tiene la data; `reportRemove` la toglie). I campi in più sono facoltativi e ripuliti (`reportExtras`): le segnalazioni di partita restano com'erano.
  **«Salvate»** (nella Prova frasi e nelle Impostazioni, `frasiSalvate`) elenca le frasi, con nota e controlli: **«Apri nella prova»** (non in partita) rimette nera e bianche nei campi, **«Elimina»** toglie una frase, **«Copia tutte»** e **«Condividi»**
  danno il testo leggibile (`reportsReadable`: frase, carte con il loro id, controlli, nota, data) invece del JSON; la condivisione passa dal menu di Android (`AndroidBridge.shareText`), dal browser o, in mancanza, dagli appunti.

**Testo delle carte e telefono girato** (note di questo giro): le risposte dentro la carta nera (`.word`) sono **in linea**, non più blocchi: una risposta lunga va a capo come il resto del testo e non lascia righe quasi vuote davanti a sé
(«prevede» da sola, «con» da sola). Il piede della carta (`.black .foot`) segue la larghezza della carta (7–11 px, senza andare a capo, «Turno N» sempre intero). Girando il telefono la fila delle combinazioni spariva (altezza 0): in `tools/app.js`
le regole di `.combo-row` e `.rv-*` stavano per sbaglio dentro `@media (orientation: portrait)` e valevano solo in verticale; ora sono fuori, e dentro restano solo la mano e le sue carte.

## Prova frasi e controllo delle frasi

Dove l'articolazione delle frasi sbaglia (articolo davanti a un nome proprio, genere cambiato, parola persa) si vede solo giocando tante partite. Per trovarlo in fretta e in autonomia ci sono tre strumenti.

- **«Prova frasi»** — nei Mazzi, terza tessera accanto a «Nuovo mazzo» e «Ricevi mazzo» (`tools/tester.js`). In alto, nella testata, tre strumenti: **«A caso»** (una combinazione a caso, con le bianche che il gioco metterebbe in quegli spazi),
  **«Segnala»** (salva la frase con una nota facoltativa e i controlli; diventa «Salvata» se c'è già) e **«Salvate»** (l'elenco, con il numero). Subito sotto c'è il **pannello della frase**: una carta nera compatta con le parole inserite in arancione, che **resta fissa in alto mentre si scorre
  e si scrive**; nel suo piede c'è il verdetto (verde «Tutto a posto», giallo «N da guardare», rosso «N errori», grigio «Scrivi o scegli la risposta 2»). Sotto il pannello l'elenco dei controlli (**Errore**, **Da guardare**, **Nota**, con il numero della
  risposta). Poi **Carta nera** (si scrive con `____` dove va la risposta, o si sceglie dall'elenco con il pulsante dentro il campo: ricerca e filtro per numero di risposte) e una riga numerata per ogni **risposta** (stesso pulsante dell'elenco, con la ricerca e
  «solo quelle adatte a questo spazio»); sotto ogni risposta una riga dice la famiglia che il gioco le dà e, in giallo, se lo spazio non l'accetterebbe. Con una nera a un solo spazio **«Prova tutte le bianche in questo spazio»** le passa tutte e mostra
  quelle da guardare (un tocco la carica nel campo; **«Salva tutte»** le mette nell'elenco delle frasi salvate, ciascuna con il suo controllo).
- **`src/check.js`** — il controllore. `checkSentence(nera, bianche, famiglie)` guarda la frase che `fillSentence` ha composto e restituisce `{rule, level, slot, msg}`. Regole: *errore* — genere-cambiato (l'articolo della carta dice «un», la frase
  «alla»), articolo-nome-proprio, maiuscola-persa in un nome proprio, parola-persa, articolo-forma (il/lo, un/uno, i/gli), articolo-nome (genere/numero), elisione (la/una/un'), preposizione-separata («di il»), articolo-doppio; *controlla* —
  maiuscola-abbassata, parola-ripetuta, con-senza-articolo, punteggiatura, maiuscola-dopo-punto; *nota* — famiglia-non-prevista. Dove il lessico non conosce la parola il controllo tace (meglio un difetto non visto che un falso allarme), e quello
  che stava già scritto nei testi di partenza non si segnala. `sweepBlack` passa una nera con tutte le bianche; `lintText` controlla un testo qualsiasi.
- **`npm run frasi`** (`tools/frasi_scan.mjs`) — lo stesso controllo su tutte le combinazioni del mazzo ufficiale (circa centomila), con un riepilogo per regola e qualche esempio; esce con codice 1 se trova un *errore*.
  `test/frasi_particolari.test.js` fa lo stesso su un campione a ogni `npm test`: un errore nuovo nel mazzo fa fallire i test.
- **`src/ruoli.js`** — il motore dei ruoli: che cosa chiede ogni `____` di una carta nera, visto dal significato (le famiglie di `blankAccepts` dicono se una risposta ci entra come parole, i ruoli se ha senso lì). Le lettere sono quelle delle categorie del mazzo: **P** Soggetti, **O** Oggetti,
  **A** Azioni, **S** Situazioni, **L** Luoghi, **F** Frasi. `blackRoles(testo)` restituisce, per ogni spazio, l'ordine dei ruoli (il primo è il più tipico), l'indizio (`cue`), il motivo in italiano (`why`) e `sure`: **netto** se c'è una parola o una costruzione che lo dice, **debole** se il motore ripiega
  su «ci sta quasi tutto» (`OSPA`). Gli indizi, in quest'ordine: virgolette → frase; elenco («____, ____ e ____», «____ contro ____») → come lo spazio di prima; domanda («Chi…?» persona, «Cosa…?» oggetto, «Come…?» azione, «Dove…?» luogo, «Perché…?» situazione, «Quale + nome…?» ciò che dice il nome);
  ciò che regge lo spazio («ho voglia di», «ho fatto in tempo a» → azione; «vado a», «vivevo in» → luogo; «per colpa di» → motivo; «parla di», «un video su» → argomento; «ho bevuto», «sopporta» → oggetto; «rovinato da» → chi lo fa; «Vietato» → azione); il soggetto («Quando sarò milionario, ____ verrà…»);
  il nome-guida dopo «è» o i due punti («il mio hobby è» → azione, «il nome della mia band:» → oggetto, «il protagonista è» → persona; un nome dentro un complemento, «di mia zia», «per il mio capo», non conta); i verbi dopo i due punti («ha confessato:» → ASF, «chiede in regalo:» → OS). Per sapere se una parola è un verbo
  usa il lessico (`isVerbForm`), quindi come `agreement.js` va caricato prima (`tools/load_lexicon.mjs` in Node). La «Prova frasi» scrive sotto ogni risposta che cosa chiede lo spazio («lo spazio chiede oggetti, situazioni, azioni»; «a occhio» se l'indizio è debole) e, se la risposta è una carta del mazzo e l'indizio è
  netto, avvisa quando la sua categoria di solito non va lì. Non cambia ancora nessuna scelta del gioco: `fit` in `data/cards.json` (le etichette a mano che usano i bot, `fitFactor`) resta com'è; il motore le legge solo a confronto.
- **`npm run ruoli`** (`tools/ruoli_scan.mjs`) — il censimento sul mazzo: quante carte nere chiedono soprattutto un soggetto, un oggetto, un'azione, una situazione, un luogo, una frase (e di queste quante con indizio netto), più il confronto con le etichette a mano. Opzioni: `--lista O` (le carte il cui primo spazio
  chiede oggetti), `--tutte P` (dove un soggetto sta bene in almeno uno spazio), `--deboli`, `--confronto` (dove motore ed etichette non si incontrano), `--nera b211` (spazio per spazio, con il motivo), `--testo "…____…"` (una carta che non è nel mazzo), `--md file.md` (il rapporto completo), `--json`.
  `test/ruoli.test.js` prova le regole anche su carte che il mazzo non ha e controlla che la concordanza con le etichette a mano non scenda sotto l'85% (primo ruolo del motore tra quelli a mano) e il 95% (primo ruolo a mano tra quelli del motore).

**Nomi di persona e marchi** (`src/agreement.js`, «Nomi di persona»). Un nome di battesimo seguito da un cognome maiuscolo (`isBareName`: «Barbara Palombelli», «Eros Ramazzotti», «Marco Pantani», «Mister Bean», «Leonardo da Vinci», «Di Maio»,
«Al Bano») non prende mai l'articolo né la preposizione articolata, e non si abbassa: il lessico conosce «barbara», «romano», «marco», «eros» come parole comuni e prima ne usciva «una barbara Palombelli». Titoli di parentela e di professione
(«zia Franca», «dottor House») restano minuscoli; programmi, partiti e personaggi senza articolo («Forza Italia», «Game of Thrones», «Babbo Natale») stanno in `BARE_ENTITIES`; le parole con la maiuscola interna («WhatsApp», «SpongeBob») sono marchi
e restano com'erano. I nomi che vogliono l'articolo lo prendono maiuscolo e giusto (`ENTITY_ARTICLE`: «gli Stati Uniti», «il Regno Unito», «la Guardia di Finanza», «l'Agenzia delle Entrate»).

**Il genere lo dice la carta.** Se la bianca comincia con il suo articolo («La supplente precaria», «Un concorrente del Grande Fratello»), il genere resta quello anche quando il lessico conosce la parola solo all'altro genere: i nomi di genere comune
(-ista, -ante, -ente, -cida, -iatra) seguono l'articolo.

**L'articolo della carta resta.** Dopo una preposizione semplice («a», «di», «da», «in», «su») un «un/una/uno» scritto sulla carta non diventa determinativo: «per colpa di un robusto mongoloide», non «del». Solo se la preposizione è maiuscola, cioè apre
un'insegna o una citazione («Da ____»), la carta prende la forma unita («Dal cane»). Parenti e titoli senza articolo valgono solo col nome proprio maiuscolo («nonna Pina», «zio Mario»), non per «un nonno ubriaco» (`TITLE_NAME`).

**Articolo dei nomi senza articolo.** Per un nome di massa o plurale (Tetano., Iniezioni ormonali.) il motore sceglie tra partitivo («ho bevuto del vino») e determinativo. Il determinativo vince con una preposizione (anche quella che chiede il verbo: «penso alle caccole»,
mai «alle delle»), con i verbi di gestione e cura (`DEFINITE_OBJECT_VERB`: «saper gestire il tetano», «curare l'alcolismo»), con la copula, la negazione e le domande «Qual è…?».

**Il soggetto dopo il verbo.** In «Quando arriva ____», «Ecco che parte ____», «Se non arriva ____» (verbi di `POSTVERBAL_VERBS`, preceduti da una congiunzione o da inizio frase, `postverbalSubject`) lo spazio è il soggetto: niente «arrivare a», articolo determinativo e il verbo
prende il numero della risposta («Quando arrivano le iniezioni ormonali»); con essere + participio anche il genere («Quando è arrivata una password», «sono arrivate le iniezioni»). Con un altro soggetto davanti al verbo («Mio fratello arriva ____») resta la preposizione del verbo. Il controllo automatico segnala «alle delle», «al del» (`preposizione-articolo-doppio`).

## Round speciali

Ogni tanto un turno cambia regola. Le decide il motore (`Game.pickTwist`, in `src/game.js`) all'inizio del turno; l'interfaccia le mostra con un'icona sopra la mano che si apre al tocco.

- **Le quattro varianti** (`TWISTS`): `double` **Punto doppio** (chi vince prende 2 punti); `fast` **Lampo** (chi risponde per primo, se poi vince il turno, prende 2 punti: vedi sotto);
  `steal` **Ruba punto** (chi vince prende anche 1 punto al giocatore più avanti; a pari merito a caso; se nessuno ha punti, niente da rubare);
  `blind` **Al buio** (si risponde senza leggere la carta nera: resta coperta, con solo un punto di domanda arancione e il numero di risposte da dare, e si scopre quando comincia il giudizio; la spiegazione sta nell'icona del round).
  «Vince la peggiore» non c'è più: chi l'aveva acceso (`worst` in un salvataggio o in una stanza) trova al suo posto il Lampo (`normalizeTwistKinds`).
- **Lampo** (`fast`): il primo che risponde, **se poi vince il turno, prende 2 punti invece di 1** (`FAST_BONUS` = 1 in più); se non vince non prende nulla; chi vince senza essere il più veloce
  prende il punto di sempre. Un turno ha un solo round speciale, quindi non si somma a «Punto doppio». Il più veloce lo decide l'ordine d'arrivo delle risposte (`Game.fastId`); una giocata
  automatica a tempo scaduto non conta (`play(…, { late })`), quella di un bot sì. Chi ha risposto per primo lo sa subito (`fastMine`: «⚡ Hai risposto per primo…»); **al Re non si dice** chi è, e a turno concluso
  lo sanno tutti (`fastResult`, un avviso e la frase dell'icona). Esce solo se c'è una persona (non Re) che può fare la gara (`pickTwist`: altrimenti vincerebbe sempre un bot); **in locale con più persone
  sullo stesso telefono non c'è**, perché il telefono passa di mano e nessuno è più veloce (l'app lo toglie dalla scelta e dalle varianti di quella partita).
- **Quando**: opzione `twists` del motore, 0 = mai, 1 = ogni tanto (40% dei turni), 2 = spesso (70%). Ogni turno normale di fila alza la probabilità del successivo di 15 punti
  (`twistDry`, fino al 95%), così non passano partite intere senza: in una partita da 6 turni escono in media 2,4 round speciali con «ogni tanto» e 3,6 con «spesso».
  Mai al turno 1, mai la stessa due volte di fila, `steal` solo se qualcuno ha punti. Con `twists: 0` il motore non estrae numeri casuali in più: le partite con seme restano identiche a prima. Il valore predefinito nell'app è
  "Ogni tanto"; la partita di prova del tutorial non ne ha.
- **Quali**: opzione `twistKinds` del motore (elenco di nomi di `TWISTS`; assente o `null` = tutti, elenco vuoto = nessuno; `normalizeTwistKinds` lo ripulisce e lo
  mette nell'ordine fisso). Se ne resta accesa una sola può uscire anche due turni di fila; con tutte accese il motore estrae esattamente come prima.
- **Dove si sceglie**: Locale, riga "Round speciali": Mai / Ogni tanto / Spesso e, sotto, quattro tessere (`twistKindsRow`) per accendere o spegnere ogni variante
  (compaiono se non è "Mai"; ne resta sempre almeno una accesa). Online lo sceglie chi ospita, nella sala d'attesa: `setTwists` (quanto spesso) e `setTwistKinds`
  (quali), solo prima che la partita cominci; gli altri leggono il valore dal testo sotto.
- **Cosa si vede**: `twistBanner` (in `tools/app.js`) mette un'icona tonda (46 px, come il tasto "Cambia mano") nella fascia degli strumenti sopra la mano, alla sua
  stessa altezza (`.rail-tools`: icona a sinistra, Cambia mano a destra; nelle fasi senza mano la fascia sta da sola in cima al dock). La regola resta chiusa: si apre
  toccando l'icona e compare **a destra dell'icona** (`.tw-pop`, a sovrapposizione, non sposta nessun altro elemento), si richiude da sola
  dopo 4,5 secondi (`TWIST_AUTO_CLOSE_MS`), toccando di nuovo l'icona o toccando altrove. All'inizio del turno l'icona fa un breve "ping" per farsi notare
  (spento con `body.no-motion`). A fine turno la finestra racconta com'è andata ("Tu prende un punto a Spina."). `publicState` espone `twist` e, solo a fine turno, `steal` (`{fromId, toId}`). Nel round Al buio la carta coperta (`.black.covered`) esce dal controllo
  del testo che si rimpicciolisce; quando il turno passa al giudizio si scopre con un mezzo giro (`.unveil`, spento con `body.no-motion`). La domanda resta nei dati dello
  stato (online la vede chi guarda la rete): è un gioco tra amici, la copertura è solo dell'interfaccia.

## Online: rientro, avvisi e interruzione

- **Rientro automatico**: chi chiude l'app (o gli viene uccisa dal telefono) per sbaglio rientra da solo. `app.js` salva `cah-session` (codice, token, se è l'host) e, all'avvio,
  `resumeSaved` manda `resume` con il token: la stanza lo riaggancia al suo posto, con mano e punti. Se la stanza non c'è più o il posto non è più suo, il messaggio è "Non sei
  più in quella stanza." e si torna alla home. La sessione dura 3 ore (`SESSION_TTL_MS`) e si rinnova mentre si gioca. Chi esce di proposito dal menu della partita
  tiene comunque il posto: dalla home compare "Rientra" (`pendingRejoin`) e non c'è rientro automatico finché non lo sceglie.
- **Posto tenuto**: in partita il posto resta sempre (`connected: false`, il giocatore compare sbiadito `.seat.off`); in sala d'attesa chi cade lo tiene per 2 minuti
  (`lobbyGraceMs`), chi esce di proposito lo libera subito. Una partita non parte se i giocatori collegati sono meno di 3.
- **Avvisi**: lo stato della stanza porta `notices` (`{id, kind, name, pid}`; `kind` = `joined`, `left`, `away`, `back`, `stopped`). Il client mostra solo quelli più nuovi di
  `noticeSeen`, mai i propri e non rigioca i vecchi al primo stato: "Anna ha lasciato la stanza · può rientrare", "Anna è rientrato", "Anna ha interrotto la partita".
  **Come si vedono** (tutti gli avvisi dell'app, i `toast(msg, kind, title?)` e questi della stanza, hanno lo stesso aspetto: `showNtf` in `tools/app.js`, stile `.ntf` in `tools/design-v2.css`): una scheda in alto, sotto la barra di sistema, con un tondo colorato e il disegno del tipo
  (`ok`, `info`, `warn`, `err`, `lock`, `friend`, `net`, `goal`, `fast`, e per la stanza `exit`); l'eventuale `title` è una riga in grassetto. Non prende i tocchi (`pointer-events: none`), quindi non copre pulsanti né carte;
  resta più a lungo se il testo è lungo (2,8 s + 45 ms a carattere per un toast, 3,4 s per un avviso della stanza, al massimo 7 s); un toast alla volta, al massimo 3 avvisi in pila.
  Quando chiude la stanza l'ospite che la ospita, gli altri ricevono "L'ospite ha chiuso la stanza."
- **Se cade l'host**: l'app di chi ospita salva ogni poco (e quando va in secondo piano) un'istantanea della stanza e della partita in `cah-host-room`
  (`Game.snapshot()`/`Game.restore()`, `room.snapshot()`/`room.restore()` in `tools/room.js`). Alla riapertura, se è passato meno di 10 minuti, l'identità di rete è la stessa
  e la stanza è ancora su Firebase (`hostAway` non è "gone"), l'host riparte dalla stessa partita e riaggancia chi è ancora collegato. Gli ospiti, intanto, rimettono
  `resume` da soli quando `hostAway` si cancella.
- **Interrompere la partita**: chi ospita con **Indietro** (tasto di Android, swipe dal bordo, Esc) apre il menu della partita e, tra le voci, "Interrompi la partita"
  (`askStopGame`): torna alla sala d'attesa con gli stessi giocatori per cambiare regole, mazzi, round speciali, aggiungere o togliere bot e ricominciare. Il messaggio
  è `stop` (solo host, solo a partita in corso). Gli altri leggono l'avviso "<nome> ha interrotto la partita" e tornano alla sala d'attesa; i loro posti restano. Il punteggio si azzera.
- **Prove**: `test/room_presence.test.js` (perdita e ritorno, avvisi, interruzione, istantanea che passa per JSON); la prova a più telefoni (finto Firebase condiviso) simula
  chiusura e riapertura dell'app di ospite e host.

## Sala d'attesa: regole della stanza e tempo

La sala d'attesa è fatta con gli stessi pezzi della schermata di gioco (`renderLobby` in `tools/app.js`, stile in `tools/design-v2.css`, sezione «Sala d'attesa»): in alto la **fila dei giocatori** (le stesse schede
tonde della partita, con la corona per l'ospite e un posto tratteggiato «+» per aggiungere un bot o un amico), al centro **una carta nera da completare** e in basso **la mano di carte bianche** con il pulsante
«Avvia partita». Niente tendine e niente scorrimento della pagina: le regole sono una frase con degli spazi, come sulle carte nere del gioco, e le parole in arancione sono quelle che si cambiano.

> «Vince chi arriva a **5 punti**. Si risponde **senza limite di tempo**, **con il jolly** e **con 3 cambi mano a testa**. **Ogni tanto** un turno cambia regola: **tutti e 4**. Si pesca **da 2 mazzi**. La stanza è **pubblica**.»

- **La frase** è costruita da `lobbyParts` (in `tools/lobby.js`, senza pagina né rete: prove in `test/lobby.test.js`): testo fisso e parole (`{t: "blank", key, v}`), nell'ordine di `LOBBY_KEYS`
  (`win`, `time`, `jolly`, `reshuffle`, `twists`, `kinds`, `decks`, `room`). `kinds` («quali round») c'è solo se i round speciali non sono «Mai» (`lobbyKeys`). Chi non è l'ospite e non sa quanti mazzi
  ci sono legge «dai mazzi dell'ospite». `ROOM_WINS` e `TIME_CHOICES` (stesse scelte di `ROOM_WIN_SCORES` e `ROOM_ANSWER_TIMES` in `tools/room.js`) stanno qui; un test le tiene allineate.
- **L'ospite** ha sempre una parola attiva (di partenza «5 punti», tutta arancione piena): sotto la carta, la mano di carte bianche mostra le scelte di quella parola (`lobbyOptions`: numero grande e
  «punti», ∞/30/60/90/2 min, con o senza jolly, 0/3/∞ cambi, Mai/Ogni tanto/Spesso, le quattro varianti accendibili una a una — ne resta sempre una — , un riquadro per ogni mazzo più «Condividi i mazzi»,
  Pubblica/Privata/Nome). Si cambia parola **toccandola nella frase** oppure con i due tondi **‹ ›** accanto al nome della parola (girano in tondo: dall'ultima si torna alla prima). Una riga di due righe
  dice cosa fa la parola attiva (`lobbyHint`). La carta scelta ha la spunta; la parola cambiata si accende un attimo (`.rb.fresh`). «Privata» chiede la password in un foglio (`askHostPassword`;
  quella di chi **entra** in una stanza privata resta `askRoomPassword`), «Nome» il titolo (`askRoomName`): entrambi mandano `setVisibility`. Toccando un giocatore l'ospite apre il menu (scheda, togli bot,
  espelli con conferma); un bot si aggiunge dal «+» (`pickBot`), un amico con `openInvitePicker`. «Avvia partita» ha la logica di prima: se manca qualcosa il motivo compare sul pulsante (`nudge`).
- **Gli altri giocatori** vedono la stessa carta in sola lettura (`.rb.ro`): toccando una parola compare la regola. Sotto, «Sono pronto» e, se l'ospite condivide i mazzi, «Mazzi dell'ospite».
- **Schermi**: in verticale le tre fasce stanno in uno schermo da 360×740; sotto i 700 px di altezza la pagina scorre di poco. In orizzontale (`landscape` e `max-height: 640px`) la carta sta a sinistra e la mano
  diventa una fila orizzontale.

Messaggi dell'ospite, tutti validi solo prima della partita:
`setWin` (3/5/8; vale anche per il nuovo giro dopo una partita), `setTime`, `setDecks` (solo numeri: quanti mazzi e quante carte, per la frase degli altri), oltre ai già esistenti
`setJolly`, `setReshuffles`, `setTwists`, `setTwistKinds`, `setVisibility`. Stanno nello stato (`win`, `turnSeconds`, `decks`, …), nella fotografia della stanza (`answerChoice`,
`winChoice`, `decksInfo`) e nella riga dell'elenco delle stanze (`time`, `win`: due pillole "5 punti · Senza limite" sotto il nome, ripulite da `cleanLobby`).

- **Tempo** (`ROOM_ANSWER_TIMES` = 0, 30, 60, 90, 120 secondi): vale per rispondere e per scegliere. Di default **senza limite** (`answerSeconds: 0` in `startHosting`); se l'ospite ne sceglie uno,
  a scadenza il motore gioca una carta a caso per chi non ha risposto (`autoPlay(id, true)`) e sceglie a caso per il Re (`autoPick`). Un valore non previsto torna a "senza limite". La pausa tra
  i round (4 s) c'è sempre.
- **Prove**: `test/room_rules.test.js` (punti, tempo, snapshot, elenco, mazzi); il Lampo come round speciale è in `test/game.test.js` e `test/twists_room.test.js`.

## Carta jolly: scrivere il testo

Chi gioca il jolly scrive il testo in una **barra fissa in cima allo schermo** (`jollyKeyboard` in `tools/app.js`: titolo "Il tuo jolly", contatore n/80, campo di testo da 16 px, "Fatto"), non più in un
campo nascosto: la tastiera del telefono non può coprirla e il testo si vede mentre lo si scrive, anche sulla carta nera (che finché è vuota mostra un riquadro tratteggiato "scrivi qui"). La barra sta
fuori dall'albero che si ridisegna a ogni stato, quindi non perde il fuoco né la bozza (`jollyDraft`), e si chiude da sola se il jolly non serve più. Prove: `test/jolly_input.test.js`.

- **Il jolly è la prima carta della mano**: `awardJolly` lo mette in testa (`unshift`), il cambio mano lo conserva e la mano a schermo lo ordina sempre per primo (`catRank` in `tools/app.js`), così chi lo
  riceve lo vede subito senza scorrere. Sopra la mano una riga (`.rail-tip`) dice "Hai il jolly: toccalo e scrivi quello che vuoi" finché non lo si tocca.
- **Spiegazione**: quando lo si vince (finestra con la carta e Memory) compare "È la prima carta della tua mano: toccala e scrivi quello che vuoi" e che dopo il turno il jolly torna in palio; nella barra di
  scrittura c'è una riga sola ("Vale come una carta bianca scritta da te", `JOLLY_BAR`), così non copre la carta nera nemmeno con la tastiera aperta. Prove: `test/jolly.test.js`.

## Schermata di vittoria uguale per tutti

La frase dopo «grazie» non la sceglie più ogni telefono per conto suo: a fine partita il motore estrae **un solo numero a caso** (`Game.winnerSeed`, tra 0 e 1, nello stato pubblico e nello snapshot)
e il client lo trasforma nella frase (`winnerLineFor` in `tools/app.js`). Tutti i giocatori della stanza vedono quindi la stessa schermata, la stessa frase e la stessa animazione; il numero distingue
anche una partita dall'altra (prima, con lo stesso turno e lo stesso vincitore, la seconda partita poteva non animarsi). Con una stanza di una versione più vecchia, che non manda il numero, la frase
si ricava dal turno e dal vincitore, che sono uguali per tutti. Prove: `test/winner_line.test.js`.

## Stanze pubbliche e private

Chi crea una stanza sceglie se è **Pubblica** (entra chiunque la veda) o **Privata** (serve la password). Entrambe compaiono nell'elenco "Stanze pubbliche e private" della
schermata Online; quelle private hanno il lucchetto. Il codice a quattro lettere serve ora soprattutto a ritrovare una stanza precisa: la casella di ricerca dell'elenco
filtra per codice, nome della stanza o nome dell'ospite, e "Entra con un codice" resta per chi il codice ce l'ha già.

- **Solo prima della partita**: a partita iniziata (o finita e non ancora chiusa) la stanza resta nell'elenco ma tratteggiata e scritta "Partita in corso · non accessibile";
  toccarla spiega perché. Lo stesso vale per una stanza piena. Il rifiuto lo dà anche l'ospite (`join` risponde "La partita è già iniziata"), quindi non si aggira con il codice.
  Se la partita viene interrotta (`stop`) la stanza torna accessibile.
- **Dove sta l'elenco**: l'ospite pubblica una riga leggera in `rooms/_lobby/<codice>` (`title`, `host`, `avatar`, `players`, `max`, `started`, `locked`, `t` = ora del server;
  vedi `publishLobby` in `tools/app.js` e `info()` in `tools/room.js`). Sta sotto `rooms` come i mazzi (`rooms/dk<codice>`), così di norma le regole del database lo permettono già;
  se non fosse così l'elenco dice "non disponibile" e si entra comunque con il codice. La riga si riscrive solo se cambia qualcosa, si rinnova ogni 4 minuti, sparisce
  quando l'ospite chiude la stanza o cade (`onDisconnect().remove()`, rimessa da `restoreNet` al ritorno della rete) e non si mostra se più vecchia di 15 minuti (`LOBBY_STALE_MS`).
  Chi legge ripulisce comunque ogni riga (`cleanLobby`): le righe le può scrivere chiunque, quindi codici strani, testi lunghi e numeri fuori misura si scartano o si limitano.
- **Password**: è scelta dall'ospite (3-20 caratteri) e **non viaggia mai in chiaro**: in rete va solo `SHA-256("cah:<CODICE>:<password>")` (`roomPwHash`, `sha256Hex` sincrono in `tools/room.js`,
  confrontato con Node nei test). L'ospite la confronta quando arriva `join`; la riga dell'elenco dice solo che c'è un lucchetto. Si può cambiare visibilità, password e nome della stanza
  anche dalla sala d'attesa (`setVisibility`); "Privata" senza password non si attiva.
  **Limite onesto**: senza un server (qui c'è solo il database condiviso) è una chiusura da stanza tra amici, non una cassaforte. Chi sapesse leggere il database potrebbe vedere
  l'impronta nei messaggi in transito o ascoltare il canale di un giocatore. Per una protezione vera servirebbero l'accesso anonimo di Firebase e regole che lo usino.
- **Espellere**: in sala d'attesa l'ospite tocca una persona nella fila dei giocatori e sceglie «Espelli …» (con conferma). `kick` libera il posto, avvisa gli altri ("<nome> è stato espulso dalla stanza"), manda
  all'espulso `kicked` (torna alla home e lo legge) e ne ricorda il telefono: non rientra in quella stanza nemmeno con la password giusta (l'elenco degli esclusi sta nella fotografia della stanza).
  **Anche in partita**: l'ospite tocca il volto di un giocatore (o di un bot) e preme «Espelli» («Togli il bot»), oppure dal menu della partita sceglie «Espelli un giocatore…»; chiede conferma e dice che
  cosa succede. Lo fa `Game.removePlayer` (`src/game.js`): le carte dell'espulso vanno negli scarti, il jolly torna libero, la sua risposta e il suo Lampo non contano più. Se si stava rispondendo e
  mancava solo lui, si passa al giudizio; se si stava giudicando, la sua combinazione sparisce e la vista del Re si riallinea; se era il **Re**, il turno salta (le risposte restano scartate) e ne comincia
  uno nuovo con chi veniva dopo di lui; a turno già concluso esce **all'inizio del turno dopo** (`leaving`, anche nella fotografia), per non togliere il vincitore dalla schermata che tutti guardano.
  Con meno di 3 giocatori la partita si interrompe e si torna alla sala d'attesa ("Restano meno di 3 giocatori"). A partita finita si espelle dalla sala d'attesa. Prove: `test/room_kick.test.js`.
- **Prove**: `test/room_visibility.test.js` (password, ingresso a partita iniziata, espulsione, fotografia JSON, SHA-256) e la prova a più telefoni con il finto Firebase condiviso
  (creazione, elenco, ricerca, lucchetto, password sbagliata/giusta, espulsione, partita iniziata, riga che sparisce se l'ospite cade).

## ID utente e amici

Ogni telefono ha un **ID** di 6 caratteri (lettere e cifre senza I, L, O, 0, 1: per esempio `K7M·4TX`). Non compare sulla scheda in home (lì ci sono solo nome, personaggio, statistiche e il segnalino delle richieste): si vede in grande, con i tasti "Copia" e "Condividi"
(il menu di condivisione di Android o del browser; altrimenti il testo si copia), nel profilo e in testa al foglio Amici, e in piccolo sotto la scheda completa di ogni profilo.

**Nomi: al massimo 12 caratteri**, ovunque (`PLAYER_NAME_MAX` e `clipName` in `tools/room.js`: profilo, partita locale, stanza online, richieste e amici, bot, elenco delle stanze; anche `server/index.js`). Un nome salvato da una versione che ne ammetteva di più si accorcia da solo al caricamento, e le emoji non si spezzano a metà. Così il nome sta sempre intero nelle schede (home, giocatore, amico, posti, sala d'attesa).

Con l'ID si cerca un altro giocatore e lo si aggiunge agli **amici**. Il foglio "Amici" si apre dal profilo e dalla schermata **Online** (riga "Amici" con il riassunto e il segnalino delle richieste;
un segnalino arancione sta anche sulla scheda in home). Ha la ricerca per ID, le richieste ricevute (Accetta / Rifiuta), quelle inviate (Annulla) e la lista: ogni amico ha il volto con il pallino
(pieno = in linea, vuoto = no), il nome e lo stato ("In linea", "Visto 5 min fa", "Visto ieri"…), e con una stanza aperta in sala d'attesa un pulsante "Invita" sulla riga.

**Una sola scheda completa per qualsiasi profilo.** Toccando una riga (amico, richiesta ricevuta o inviata, risultato di una ricerca) oppure un giocatore nella sala d'attesa della stanza si apre la sua scheda:
avatar, se è in linea o quando si è visto, il personaggio che è con il suo umorismo e la descrizione, le statistiche (partite, vittorie, round, Memory) con la percentuale di partite vinte,
da quando siete amici, e l'ID con "Copia". I pulsanti seguono il rapporto: **Aggiungi agli amici** (sconosciuto), **Accetta / Rifiuta** (richiesta ricevuta), **Annulla la richiesta** (inviata),
**Invita nella mia stanza** e **Togli dagli amici** (amico; se non si ospita una stanza la scheda spiega come invitarlo). Chi entra in una stanza manda anche il proprio ID (`uid`, ripulito dalla stanza
e visibile a tutti i giocatori): così dalla sala d'attesa e dalla scheda in partita si può aggiungere un giocatore senza chiedergli l'ID (un telefono con una versione vecchia non lo manda: nessun pulsante).
L'invito ricevuto mostra chi invita, il nome della stanza e il codice, con "Entra" e "Non ora"; "+ Invita un amico" in sala d'attesa elenca prima chi è in linea, segna chi è già invitato e,
con più amici in linea, ha "Invita tutti quelli in linea".

- **Dove sta cosa**: il profilo pubblico (nome, avatar, statistiche, scheda scelta, `on`/`t` = in linea / ultima volta) è in `rooms/_users/<ID>`; le richieste e gli inviti viaggiano come lettere
  in `rooms/_box/<ID destinatario>/<chiave>` (`req`, `acc`, `dec`, `rm`, `inv`): restano nel database finché il destinatario apre l'app, che le legge, le toglie e aggiorna la lista.
  La lista amici sta **sul telefono** (`cah-friends`, e l'ID in `cah-user`): se si disinstalla l'app o se ne cancellano i dati si perdono entrambe (il vecchio ID resta nel database, ma non è più di nessuno). La logica (ID, lettere, accetta/rifiuta/togli,
  tetti: 60 amici, 40 richieste in attesa, lettere di oltre un mese ignorate, inviti validi 10 minuti) è in `tools/friends.js`, senza rete né pagina, ed è provata da `test/friends.test.js`;
  il collegamento con Firebase e i fogli sono in `tools/app.js` (`syncUser`, `watchBox`, `openFriends`, `openUserCard`, `relationButtons`, `openInvitePicker`). Le parti pure della scheda
  (rapporto con un ID, "visto X fa", "amici dal…", percentuale di vittorie) sono in `tools/friends.js` e provate da `test/friends.test.js`; l'`uid` dei giocatori della stanza da `test/stats_room.test.js`.
- **Il segreto e l'ID**: all'inizio il telefono crea l'ID e un segreto che non lascia mai il telefono. Nel database va solo `k = SHA-256("cah-user:" + segreto)`, che dice di chi è l'ID.
  Se al primo collegamento l'ID risulta già preso da un altro telefono (probabilità trascurabile) se ne sceglie un altro. Gli ID non si possono elencare dall'app: si trovano solo scrivendoli per intero.
- **Presenza e inviti**: chi ha l'app aperta risulta "in linea" (`on`, rimesso a falso da `onDisconnect`). Gli amici si ascoltano solo mentre il foglio (o una scheda) è aperto. L'invito in stanza arriva solo
  se l'altro ha l'app aperta (niente notifiche push: non ci sono, senza un server). Chi non è tra gli amici non può invitare.
- **Limite onesto**: senza un server e senza accesso Firebase (Authentication), le regole del database non sanno chi scrive. Quindi un client truccato potrebbe scrivere nel profilo di un altro ID
  o mandare lettere a nome di un altro (e, entrando in una stanza, dichiarare l'ID di un altro: la scheda mostrerebbe allora il profilo pubblico di quell'ID, che è già pubblico, e una richiesta andrebbe a lui); l'app si difende con i controlli sopra (una "accettata" che nessuno ha chiesto si ignora, gli inviti contano solo dagli amici, i testi si ripuliscono),
  ma non è una barriera vera. Per una protezione vera servirebbero l'accesso anonimo di Firebase e regole che lo usino: richiede di attivarlo nella console, e posso preparare il testo delle regole.
- **Regole del database**: il tutto sta sotto `rooms/` (come i mazzi), quindi se le regole attuali permettono già di leggere e scrivere `rooms/<qualsiasi chiave>` non serve cambiare nulla.
  Se non lo permettono l'elenco delle stanze e gli amici non funzionano (l'app lo dice) e il resto del gioco va avanti come prima.

## Obiettivi, scheda allenatore e statistiche

**Obiettivi** (`tools/goals.js`, logica pura provata da `test/goals.test.js`): 40, ognuno conta un numero del profilo e regala un premio **solo estetico** per la propria scheda. Sono retroattivi:
all'avvio (e dopo ogni partita o round) l'app guarda quanti ne sono stati raggiunti, li registra nel profilo (`goals`: id → quando) e avvisa con un solo messaggio (trofeo, «Obiettivo sbloccato» e sotto nome e premio; o «N obiettivi sbloccati»).
Il profilo (scheda in home → riga «Obiettivi») mostra, per ciascuno, un disegno a linea (`icon` in `tools/goals.js`, disegnato da `GOAL_ICONS` in `tools/app.js`: arancione con la spunta se sbloccato, spento altrimenti), l'avanzamento e l'anteprima del premio (colore della cornice, sfondo vero o scritta del titolo), con un riepilogo «N di 40» in cima (e «N completamenti in tutto» quando ce ne sono di rifatti); «Azzera statistiche» azzera i numeri ma lascia obiettivi, completamenti e scelte.

**Cumulabili.** Quasi tutti gli obiettivi si possono **rifare**: ogni volta che il numero arriva a un'altra soglia (10 partite, poi 20, poi 30…) il contatore accanto all'obiettivo sale (**×2, ×3…**); il premio si prende solo la prima volta
(«(già tuo)») e sotto c'è «Prossima volta: 5 / 10». Il profilo conta i completamenti in `gt` (id → volte; si tiene il massimo, quindi azzerare le statistiche non li toglie) e, a ogni controllo, `goalUpdate` dice quali obiettivi sono nuovi (`fresh`,
con il premio), quali sono stati rifatti (`again`, un avviso «Obiettivo rifatto · nome ×N» dopo quello degli sbloccati) e cosa scrivere; la prima volta che si guarda dopo un aggiornamento (nessun `gt`) i conteggi si registrano
senza festeggiarli. Non si rifanno (`once`) «La prima volta», «Fortuna del principiante» e quelli che contano ciò che si possiede (mazzi tuoi, mazzi giocati, carte tue): sarebbero solo un altro modo di dire quanti ne hai.
Gli obiettivi «di fila» (3, 5, 10 vittorie) contano quante volte la serie ha toccato la soglia (contatori `s3`, `s5`, `s10`, aggiornati da `afterGame`) e mostrano «Serie in corso: 2 / 3»; chi aveva già una serie lunga vale come una volta.
L'ultimo, **«Hai finito il gioco»** (titolo «Maniaco del 100%»), si sblocca completando almeno una volta tutti gli altri 39 (anche nello stesso controllo dell'ultimo che manca).

| Obiettivo | Cosa fare | Premio |
| --- | --- | --- |
| La prima volta | giocare la prima partita (locale + online) | titolo «Ancora innocente» |
| Ormai è un vizio | giocare 10 partite | cornice Bronzo |
| Hai altro da fare? | giocare 50 partite | titolo «Senza vita sociale» |
| Fortuna del principiante | vincere una partita | titolo «Pura fortuna» |
| Non è più fortuna | vincere 10 partite | cornice Argento |
| Insopportabile | vincere 50 partite | cornice Oro |
| Il Re ti ama | vincere 25 round | sfondo Brace |
| Bacia pure la pantofola | vincere 100 round | titolo «Leccapiedi» |
| Il potere dà alla testa | scegliere la risposta migliore da Re 20 volte | titolo «Potere assoluto» |
| Non dimentichi un torto | vincere il jolly con il Memory 3 volte | sfondo Notte |
| Scrivi quel che ti pare | giocare il jolly 3 volte | titolo «Mente sporca» |
| Più veloce della decenza | vincere 3 round con il bonus Lampo | cornice Fulmine |
| Due al prezzo di uno | vincere 3 round a punti doppi | titolo «Doppio senso» |
| Chi trova ruba | rubare 3 punti con «Ruba punto» | titolo «Mani lunghe» |
| Amici di Internet | giocare 5 partite online | cornice Rete |
| Spennapolli | vincere 3 partite online | sfondo Aurora |
| Che noia, ancora tu | vincere 3 partite di fila | sfondo Fuoco |
| Non butti niente | giocare con 3 mazzi diversi | titolo «Accumulo seriale» |
| Il tuo mazzo, le tue colpe | creare o importare un mazzo tuo | titolo «Talento sprecato» |
| Fai sul serio? | giocare 100 partite | titolo «Dipendenza cronica» |
| Nessuno ti ferma | vincere 100 partite | cornice Diamante |
| Rullo compressore | vincere 250 round | titolo «Schiacciasassi» |
| Giudice, giuria e boia | scegliere la risposta migliore da Re 100 volte | titolo «Toga e martello» |
| Ti rincorre la polizia | vincere 10 round con il bonus Lampo | titolo «Velocista del nulla» |
| Ingordo | vincere 10 round a punti doppi | titolo «Ingordigia» |
| Cleptomane | rubare 10 punti con «Ruba punto» | cornice Rovi |
| Non esci mai di casa | giocare 25 partite online | titolo «Eremita online» |
| Squalo di Internet | vincere 10 partite online | sfondo Tramonto |
| Si salvi chi può | vincere 5 partite di fila | cornice Neon |
| Patto col diavolo | vincere 10 partite di fila | titolo «Intoccabile» |
| Graforrea | giocare il jolly 10 volte | sfondo Ciliegia |
| Perdere fa bene | perdere 10 partite (giocate meno vinte) | titolo «Vittima designata» |
| Ti piace soffrire | perdere 50 partite | sfondo Abisso |
| Fabbrica di mazzi | creare o importare 5 mazzi tuoi | cornice Ghiaccio |
| Mai due volte lo stesso | giocare con 6 mazzi diversi | sfondo Giungla |
| Hai troppo tempo libero | scrivere o importare 20 carte tue | titolo «Penna avvelenata» |
| Fuori dalle palle | espellere una persona da una stanza che ospiti | titolo «Buttafuori» |
| Persona non gradita | farsi espellere da una stanza | titolo «Persona non gradita» |
| Esibizionista | condividere 3 combinazioni come immagine | titolo «Esibizionista» |
| Hai finito il gioco | completare almeno una volta tutti gli altri obiettivi | titolo «Maniaco del 100%» |

I nomi e i titoli sono irriverenti ma uguali per chiunque (niente maschile o femminile). In tutto: 23 titoli, 9 cornici e 8 sfondi da sbloccare (più quelli di partenza). Tre contatori sono nuovi e restano su questo telefono (`kx` espulsioni fatte, `ke` subite, `sh` combinazioni condivise); `tl` (partite perse) si ricava da giocate meno vinte e `cc` (carte mie) dalle carte personali salvate. Gli id (`esordiente`, `veterano`…) non cambiano mai: sono quelli salvati nei profili e mandati agli altri telefoni, il nome si legge da `tools/goals.js`.

**Il profilo** (si apre toccando la scheda in home; `openProfile` in `tools/app.js`) ha, in ordine: il **nome**, la riga **Amici**, il **tuo ID**, **La tua scheda**, due pulsanti («Cambia personaggio»,
«Personalizza la scheda»), la riga **Obiettivi** (con il trofeo e «N di 40 sbloccati») e «Azzera statistiche». Non c'è un elenco di statistiche che ripete la scheda, né pulsantini dei premi, né freccette.
La scheda (`profileCard`, classe `.pcs-me`) mostra il personaggio **al centro**, il nome sotto (su una riga, si rimpicciolisce se serve), il titolo scelto, chi è il personaggio con il suo umorismo, i quattro numeri
(Partite, Vittorie, Round, Memory) e le voci in più (Online, Lampo, Serie, Obiettivi) se ci sono. Una riga sotto dice quali partite contano e, se si è giocato, il «Mazzo più giocato».

**Cambiare personaggio** (`avatarSheet`, lo stesso foglio a tondi di «Aggiungi un bot», vedi sopra): uno per personaggio, con nome e umorismo; quello in uso ha il cerchio doppio, il nome in arancione e la spunta
(`aria-pressed`); toccarne un altro lo sceglie e chiude il foglio, il profilo resta aperto e la scheda (anche quella in home) si aggiorna.

**Personalizzare la scheda** (`openLookEditor`): la finestra «Personalizza la scheda» si apre sopra il profilo. In alto l'anteprima viva (la scheda in versione compatta, che resta in vista mentre si scorre se lo
schermo è alto abbastanza), sotto tre sezioni: **Sfondo**, **Cornici ed effetti** e **Titolo**. Ci sono **solo i premi sbloccati** (più la scelta di partenza: «In tinta», «Nessuna», «Nessun titolo»), e ognuno è disegnato
com'è davvero: un riquadro a forma di scheda con quella cornice o quello sfondo (stesse regole di stile della scheda vera, `.pcs-sw`), la targhetta del titolo come compare sotto il nome. Quello in uso ha il bordo
arancione e la spunta. Ciò che manca non si vede: una riga in fondo dice che si sblocca con gli obiettivi e «Vedi gli obiettivi» porta alla lista (da lì «Torna al profilo» riapre il profilo). La scelta vale ovunque la scheda
compare: in home, nella scheda di un giocatore in partita, nella scheda completa di un amico o di un giocatore della sala d'attesa. Gli id dei premi (`LOOK_TITLES`, `LOOK_FRAMES`, `LOOK_BGS`) sono in `tools/goals.js`,
il disegno delle cornici e degli sfondi in `tools/design-v2.css` (`[data-fr]`, `[data-bg]`). Chi non ha sbloccato un premio non lo può mettere nemmeno scrivendo nel profilo: l'app lo ripulisce quando lo legge.
I tondi dei disegni degli obiettivi (`.goal-ic`, modificatori `.ic-s` e `.ic-l`) non hanno riempimento: un modificatore che si chiamava `.mini` ereditava quello delle carte piccole e spostava il trofeo.

**Lo stile dei premi estetici**: sfondi e cornici parlano la lingua dell'app (carta nera e carta bianca, inchiostro, arancio, il puntinato della home, i segni di stampa) e non quella di un videogioco generico. Gli sfondi sono sempre scuri
(il testo della scheda è chiaro): *Brace*, *Carta nera* (puntinata), *Quaderno* (righe e margine arancio), *Pericolo* (strisce), *Fotocopia* (retino), *Sugo*, *Catrame*, *Muffa*. Le cornici: i tre gradini *Bronzo*, *Argento*, *Oro*,
poi *Lampo* (l'arancio dell'app con un riflesso), *Tagliando* (linea tratteggiata di ritaglio), *Carta bianca* (il bordo spesso della carta bianca), *Nastro* (strisce arancio e inchiostro, solo sul bordo, con una maschera),
*Insegna* (arancio acceso con alone) e *Angoli* (i crocini di taglio di una stampa). Gli **id non cambiano mai** (sono salvati nei profili e viaggiano in rete): cambia solo il nome mostrato e il disegno. Lo spessore delle cornici
è in tre variabili (`--fw`, `--fi`, `--fl`) che si riducono da sole nel riquadro del selettore (`.pcs-sw`) e nel quadratino accanto all'obiettivo (`.pcs-sm`, una vera scheda in miniatura: niente regole doppie per anteprima).
Un test (`test/goals.test.js`) controlla che nei colori di questo blocco ci siano solo toni caldi o neutri.

**Statistiche.** Partite, vittorie e round sono i **totali** (locali + online); in più si contano le partite online (vinte/giocate), i round Lampo, a punti doppi e «Ruba punto», i jolly giocati, i round giudicati da Re,
la serie di vittorie in corso e la più lunga. La scheda degli altri mostra le quattro voci di sempre e, se ci sono, una riga con **Online** (vinte/giocate), **Lampo**, **Serie** e **Obiettivi**. Il record in rete
(`rooms/_users/<ID>` e l'ingresso in stanza) ha gli stessi `g, w, r, j` di prima, con `og, ow, fw, bs, ng` e `lk` (titolo/cornice/sfondo) solo se hanno un valore: un telefono con una versione vecchia le ignora,
e uno vecchio che entra in stanza non le manda (la scheda mostra solo ciò che c'è). La stanza ripulisce tutto (`cleanStats` in `tools/room.js`, `cleanPublicProfile` in `tools/friends.js`; prove in `test/stats_room.test.js`
e `test/goals.test.js`). Le partite online si contano una volta sola (anche se si rientra in stanza a metà); la serie e i totali valgono per questo telefono.

**Statistiche d'uso dei mazzi** (su questo telefono, `cah-deckstats`): per ogni mazzo con carte, partite giocate, vinte e round giocati e l'ultima volta. Contano le partite che il telefono avvia
(locali, o come ospite di una stanza): chi entra in una stanza non conosce i mazzi dell'ospite. Si vedono sulla tessera del mazzo («Giocato 3 volte · 1 vinta») e nel suo menu; il «Mazzo più giocato» è nel profilo.
Non c'è (ancora) una classifica tra tutti gli utenti: servirebbe un posto dove raccoglierle, e si può aggiungere in un secondo momento.

## Zoom

L'app non si zooma: viewport con `maximum-scale=1, user-scalable=no`, `touch-action: pan-x pan-y` sulla pagina, gesti di zoom di iOS e Ctrl + rotella
bloccati, e nella WebView Android `setSupportZoom(false)`. Il pizzico che cambia le colonne dei mazzi è fatto dall'app con i tocchi e continua a funzionare.

## Mazzi: codice di condivisione

"Mazzi → Opzioni → Condividi o importa → Crea il codice" carica il mazzo su Firebase (6 caratteri, 14 giorni) e
"Mazzi → Ricevi mazzo" lo scarica come mazzo nuovo. L'app prova prima `decks/<codice>`; se le regole del Realtime Database
non lo permettono, usa `rooms/dk<codice>`, lo stesso percorso delle stanze, quindi di norma non serve cambiare nulla.
Se nemmeno quello è permesso l'app lo dice ("Il servizio dei codici non è attivo") e resta la copia delle frasi come testo.
Per avere il percorso pulito si può aggiungere, accanto alla regola di `rooms` (console Firebase → Realtime Database → Regole):

```json
"decks": {
  "$code": { ".read": true, ".write": "!data.exists() || !newData.exists()" }
}
```

## Condividere i mazzi in stanza

Tra le parole della sala d'attesa («Mazzi») l'ospite trova la carta **«Condividi i mazzi»** (Acceso / Spento, **spento** di default). Se lo accende, i suoi mazzi personali accesi e con delle carte
(il Base ce l'hanno tutti e non viaggia) si caricano con lo stesso servizio dei codici di «Passa un mazzo» (`sendDeckCode`, 6 caratteri) e la stanza porta a tutti, nel messaggio `setShare`,
solo nome, codice e numero di carte (`share: { decks: [{ name, code, w, b }] }` nello stato; al massimo 8 mazzi, ripuliti dalla stanza, presenti anche nella fotografia per la ripresa dopo una chiusura dell'app).
Chi non è l'ospite vede in sala d'attesa **«Mazzi dell'ospite»** con **«Salva sul mio telefono»** (`receiveDeck`: il mazzo arriva come mazzo nuovo, acceso) oppure «Già sul tuo telefono» se ha un mazzo con lo stesso nome e le stesse carte.
La lista segue l'ospite: se accende o spegne un mazzo, o ne cambia le carte, i codici si aggiornano; quando spegne l'opzione, spegne il mazzo o chiude la stanza i codici si **ritirano** (smettono di funzionare).
Se il servizio dei codici non è disponibile l'app lo dice e la condivisione si spegne. Prove: `test/room_share.test.js`.

### Tetto delle carte personali: 2000 per stanza

In una partita (locale o online) entrano al massimo **2000 carte personali: 1500 bianche e 500 nere** (`CUSTOM_MAX_WHITE` e `CUSTOM_MAX_BLACK` in `src/game.js`, applicati da `sanitizeCustom`; il mazzo base non conta).
Se i mazzi accesi ne hanno di più, l'app lo dice all'avvio («Troppe carte personali: ne entrano 2000 (1500 bianche e 500 nere), N restano fuori») e restano fuori le ultime.
Lo stesso numero vale per un mazzo condiviso con un codice (`DECK_SHARE_MAX`). Prima il tetto era 1000 + 300 e, online, c'era in più un taglio a 56 KB: era un avanzo del vecchio server a WebSocket (frame da 64 KB), perché oggi il messaggio di avvio non viaggia in rete e la fotografia della stanza con 2000 carte pesa circa 200 KB. Prove: `test/custom_limit.test.js`.

## Decisioni aperte

- Punteggio per la vittoria: le regole non lo fissano; ora è 8 di default, configurabile.
- Timeout e scelta casuale: `autoPlay` e `autoPick` ci sono, ma di default la stanza online è **senza limite di tempo** (`answerSeconds: 0` in `startHosting`): nessuno gioca al posto di chi è lento. L'ospite può
  scegliere 30 / 60 / 90 secondi o 2 minuti dalla sala d'attesa (`setTime`, vedi sopra). Resta sempre la pausa di 4 secondi tra un round e l'altro. Se qualcuno non torna, l'ospite può
  interrompere la partita (torna alla sala d'attesa, dove si può espellere e ricominciare). Possibile estensione, non fatta: giocare in automatico solo per chi è scollegato.
- Correzione di articoli e genere: non ancora implementata.
- Bot: giocano e giudicano secondo il loro umorismo (vedi sopra); i bot senza umorismo (partite di test) giocano a caso.
- Carte che non entrano in nessuno spazio: nel mazzo base non ce ne sono più (c'è un test che lo controlla). Le carte che cominciano con un numero o una quantità («72 vergini.», «Otto abbonamenti allo streaming.»,
  «141.078 anni di carcere.», famiglia `NUMERO_NOME`, `isCounted` in `src/agreement.js`) entrano in tutti gli spazi dei nomi **senza articolo**: il numero è già il determinante, quindi l'articolo che il nero ha davanti allo spazio cade
  («con il ____» → «con 72 vergini»), la preposizione articolata torna semplice («del» → «di») e il verbo va al plurale anche con le cifre («sono 72 vergini», «c'erano 141.078 anni di carcere»). «Sei» vale come numero solo davanti a un nome
  («Sei cugini.»); «Sei un genio.» è una frase. «Baldanzoso.» e «Oberato dai debiti.» (aggettivi, che il motore non sa concordare con il soggetto) sono state tolte dal mazzo; «Troppo gel per capelli.», «Super Quark.» e
  «Addominali spettacolari.» erano classificate aggettivi per errore e ora sono nomi.
- Non ancora fatto (rimandato a un aggiornamento successivo): vetrina online dei mazzi degli utenti con «mi piace» e filtri, classifica dei mazzi più giocati tra tutti gli utenti (le statistiche d'uso oggi sono solo
  sul singolo telefono), vetrina dei mazzi pubblicati sulla scheda allenatore, microfono acceso/spento dall'ospite e dai singoli giocatori.

## Licenza

Il materiale delle carte è CC BY-NC-SA 2.0 IT: uso non commerciale, con attribuzione e stessa licenza.
