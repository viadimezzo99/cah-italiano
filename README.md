# Cards Against Humanity (italiano) — motore di gioco

Prototipo del gioco: regole, partite locali contro bot, test automatici.
Il client grafico e il server online verranno aggiunti dopo.

## Struttura

- `data/cards.json` — carte bianche e nere estratte dal sorgente LaTeX (generato).
- `tools/build_cards.py` — rigenera `data/cards.json` da un file `.tex`.
- `src/game.js` — regole: mani, pesca, Re che ruota, spazi, punteggi, timeout.
- `test/game.test.js` — test delle regole.
- `tools/play_local.js` — partita da terminale tra 4 bot.

## Comandi

```
python3 tools/build_cards.py <sorgente.tex> data/cards.json
npm test
npm run typecheck
npm run play
```

## Controllo dei tipi

Il codice resta JavaScript: nessuna compilazione, l'app non cambia. TypeScript legge i file e i commenti JSDoc
e segnala gli errori prima che arrivino nell'app (nomi sbagliati, argomenti mancanti, valori che possono essere null).

- `tsconfig.json` — motore (`src/`) e server: controllo anche dei valori null.
- `tsconfig.web.json` — script della pagina (`tools/app.js`, `room.js`, `tutorial.js`, `share.js`, `audio.js`, `spell.js`), che nel file finale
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
- `test/humor.test.js` misura la precisione dei bot giudici su 150 partite (soglia 0,65): con più carte "scorrette" e satiriche il campione
  piccolo oscillava, e a parità di motore la precisione media è la stessa (0,72) col mazzo vecchio e col nuovo.

## Avatar del profilo

I primi quattro sono personaggi del Memory (`tools/memory`); gli altri sono illustrazioni in `tools/avatars/src`, ritagliate dallo sfondo
e portate nello stesso formato (280x400) da `tools/avatars/make_avatars.py` (serve rembg). `order.json` dà l'ordine nel selettore del profilo.

## Bot e umorismo

Ogni avatar è un personaggio con un tipo di umorismo diverso (`src/humor.js`): il Gatto **forbito**, il Cactus **satirico**, la Patata **ignorante**,
il Pinguino **assurdo**, la Sigaretta **scorretta**, il Burro **sessuale**, il Formaggio **nerd**, l'Anguria **nera** (cupo). Un bot ha l'umorismo del
personaggio del suo avatar e, di default, ne porta il nome (Micio, Spina, Tino, Pingo, Fumo, Burrino, Gorgo, Melo).
Le carte bianche hanno un'etichetta `hum` in `data/cards.json` (da una a quattro lettere: `i` `f` `s` `c` `a` `x` `t` `n`, la prima è il tipo principale):
la tabella si modifica in `tools/humor/tags_raw.txt` e si riapplica con `python3 tools/humor/merge_tags.py`.
Le carte scritte dai giocatori si etichettano nel foglio della carta ("Umorismo · per i bot": Auto, oppure uno o più degli otto tipi, il primo scelto
conta di più, oppure nessuno); con "Auto" l'etichetta si indovina dalle parole (`guessHumor`). Anche le carte ufficiali si possono cambiare
(`humOverride`, si ripristinano con "Ripristina l'originale"). L'etichetta viaggia con il mazzo (codice di condivisione, partita online).
Le carte personali prendono anche la famiglia grammaticale dal testo (`familyOf`, la stessa regola di `tools/classify_cards.mjs`):
senza, i bot non saprebbero in quali spazi giocarle. Ogni carta sta in una mano sola: mani, mazzo e scarti non hanno mai carte in comune. Il motore (`Game`, opzione `humor` del giocatore bot) usa l'umorismo in tre punti:
- **mano**: si dà prima alle persone, poi ai bot (`dealOrder`): ciò che non prendi tu lo prendono i bot, mai il contrario. Un bot pesca, spesso (`BOT_HAND_BIAS`), carte del suo tipo; ogni turno le carte che ci stanno grammaticalmente sono quelle del suo gusto, se ce ne sono;
- **giocata**: tra le carte che ci stanno, gioca la più vicina al suo gusto (con un po' di caso, `BOT_PLAY_NOISE`);
- **Re bot**: premia la risposta che piace di più al suo umorismo (`botChoice`, con un po' di caso, `BOT_JUDGE_NOISE`). Chi ama il forbito storce il naso davanti all'ignorante e viceversa.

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

Un giro guidato dell'app (24 passi) con una partita di prova, in `tools/tutorial.js`.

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
- **Contenuto**: benvenuto, le quattro schede della home, Impostazioni, partita (punti, cambia mano, mazzi), poi in gioco le schede dei giocatori, il Re e il
  martelletto, "TURNO N", Cambia mano, rispondere con le carte, la V di conferma, leggere le combinazioni, scegliere la migliore, come si esce e il saluto.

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

## Round speciali

Ogni tanto un turno cambia regola. Le decide il motore (`Game.pickTwist`, in `src/game.js`) all'inizio del turno; l'interfaccia le mostra con un'icona sulla carta nera che si apre al tocco.

- **Le quattro varianti** (`TWISTS`): `double` **Punto doppio** (chi vince prende 2 punti); `worst` **Vince la peggiore** (il Re sceglie la risposta più brutta: i bot
  Re invertono il gusto); `steal` **Ruba punto** (chi vince prende anche 1 punto al giocatore più avanti; a pari merito a caso; se nessuno ha punti, niente da rubare);
  `blind` **Al buio** (si risponde senza leggere la carta nera: resta coperta, con solo il numero di risposte, e si scopre quando comincia il giudizio).
- **Quando**: opzione `twists` del motore, 0 = mai, 1 = ogni tanto (un turno su 4), 2 = spesso (uno su 2). Mai al turno 1, mai la stessa due volte di fila, `steal` solo
  se qualcuno ha punti. Con `twists: 0` il motore non estrae numeri casuali in più: le partite con seme restano identiche a prima. Il valore predefinito nell'app è
  "Ogni tanto"; la partita di prova del tutorial non ne ha.
- **Quali**: opzione `twistKinds` del motore (elenco di nomi di `TWISTS`; assente o `null` = tutti, elenco vuoto = nessuno; `normalizeTwistKinds` lo ripulisce e lo
  mette nell'ordine fisso). Se ne resta accesa una sola può uscire anche due turni di fila; con tutte accese il motore estrae esattamente come prima.
- **Dove si sceglie**: Locale, riga "Round speciali": Mai / Ogni tanto / Spesso e, sotto, quattro tessere (`twistKindsRow`) per accendere o spegnere ogni variante
  (compaiono se non è "Mai"; ne resta sempre almeno una accesa). Online lo sceglie chi ospita, nella sala d'attesa: `setTwists` (quanto spesso) e `setTwistKinds`
  (quali), solo prima che la partita cominci; gli altri leggono il valore dal testo sotto.
- **Cosa si vede**: `twistBanner` (in `tools/app.js`) mette un'icona nell'angolo in alto a destra della carta nera (21 px, sulla carta, non occupa spazio).
  La finestra con nome e regola resta chiusa: si apre toccando l'icona (`.tw-pop`, a sovrapposizione, non sposta nessun altro elemento), si richiude da sola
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

## Decisioni aperte

- Punteggio per la vittoria: le regole non lo fissano; ora è 8 di default, configurabile.
- Timeout e scelta casuale: implementati come `autoPlay` e `autoPick`; i tempi li decide la stanza.
- Correzione di articoli e genere: non ancora implementata.
- Bot: giocano e giudicano secondo il loro umorismo (vedi sopra); i bot senza umorismo (partite di test) giocano a caso.

## Licenza

Il materiale delle carte è CC BY-NC-SA 2.0 IT: uso non commerciale, con attribuzione e stessa licenza.
