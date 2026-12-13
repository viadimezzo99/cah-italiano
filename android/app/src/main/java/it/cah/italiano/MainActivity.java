package it.cah.italiano;

import android.app.Activity;
import android.app.DownloadManager;
import android.content.BroadcastReceiver;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import android.view.View;
import android.util.Base64;
import java.io.File;
import java.io.FileOutputStream;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

// Guscio minimo: mostra il gioco incluso nell'app (assets/index.html).
// Il gioco online si collega al server indicato nel menu.
public class MainActivity extends Activity {
    private WebView web;
    private long dlId = -1;
    private BroadcastReceiver dlDone;

    // Ponte per il gioco.
    public class Bridge {
        // Scarica l'aggiornamento dentro l'app e, a download finito, chiede di installarlo. Nessuna pagina web.
        @JavascriptInterface
        public void installUpdate(String url) {
            if (url == null || !url.startsWith("https://")) return;
            runOnUiThread(() -> scaricaAggiornamento(url));
        }

        // Condivide l'immagine di una combinazione (PNG in base64) con il menu di condivisione del telefono.
        @JavascriptInterface
        public void shareImage(String base64, String nome) {
            if (base64 == null || base64.isEmpty() || base64.length() > 14_000_000) return;
            condividiImmagine(base64);
        }

        // Condivide un testo breve (l'ID per gli amici) con il menu di condivisione del telefono.
        @JavascriptInterface
        public void shareText(String testo) {
            if (testo == null || testo.isEmpty() || testo.length() > 600) return;
            runOnUiThread(() -> {
                try {
                    Intent invio = new Intent(Intent.ACTION_SEND);
                    invio.setType("text/plain");
                    invio.putExtra(Intent.EXTRA_TEXT, testo);
                    startActivity(Intent.createChooser(invio, "Condividi il tuo ID"));
                } catch (Exception e) {
                    avvisa("Non riesco ad aprire la condivisione: " + dettaglio(e));
                }
            });
        }

        // Vecchio percorso: apre un link con il telefono.
        @JavascriptInterface
        public void openUrl(String url) {
            if (url == null || !url.startsWith("https://")) return;
            runOnUiThread(() -> startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))));
        }

        // Copia un testo negli appunti (le segnalazioni delle frasi strane). Nella WebView la copia della pagina non è sempre permessa.
        @JavascriptInterface
        public boolean copyText(String testo) {
            if (testo == null || testo.length() > 400_000) return false;
            runOnUiThread(() -> {
                try {
                    ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                    if (cm != null) cm.setPrimaryClip(ClipData.newPlainText("segnalazioni", testo));
                } catch (Exception e) {
                    avvisa("Non riesco a copiare negli appunti: " + dettaglio(e));
                }
            });
            return true;
        }

        // Lettura ad alta voce. Le voci italiane del telefono come JSON: {"ready":bool,"failed":bool,"voices":[{"id","lang","local","quality"}]}.
        // Il motore vocale parte la prima volta che lo si chiede; quando è pronto la pagina riceve window.onTtsReady().
        @JavascriptInterface
        public String ttsVoices() {
            ttsAvvia();
            return ttsElenco();
        }

        // Legge `testo` con la voce `voce` (nome della voce, vuoto = italiano di partenza), velocità e tono; `id` torna alla pagina negli eventi.
        @JavascriptInterface
        public void ttsSpeak(String testo, String voce, double velocita, double tono, String id) {
            if (testo == null || testo.isEmpty()) return;
            final String t = testo.length() > 3900 ? testo.substring(0, 3900) : testo;
            final String sigla = id == null ? "" : id;
            runOnUiThread(() -> ttsParla(t, voce, velocita, tono, sigla));
        }

        @JavascriptInterface
        public void ttsStop() {
            runOnUiThread(() -> { if (tts != null && ttsPronto) tts.stop(); });
        }
    }

    // ---- Sintesi vocale (TextToSpeech): un solo motore per tutta l'app, creato alla prima richiesta.
    private TextToSpeech tts;
    private boolean ttsPronto;
    private boolean ttsFallito;

    private void evento(String js) {
        if (web == null) return;
        web.post(() -> web.evaluateJavascript(js, null));
    }

    private void ttsEvento(String id, String ev) {
        evento("window.onTtsEvent && window.onTtsEvent(" + JSONObject.quote(id) + "," + JSONObject.quote(ev) + ")");
    }

    private void ttsAvvia() {
        if (tts != null || ttsFallito) return;
        runOnUiThread(() -> {
            if (tts != null || ttsFallito) return;
            try {
                tts = new TextToSpeech(this, stato -> {
                    if (stato != TextToSpeech.SUCCESS || tts == null) {
                        ttsFallito = true;
                        evento("window.onTtsReady && window.onTtsReady()");
                        return;
                    }
                    tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                        @Override public void onStart(String id) { ttsEvento(id, "start"); }
                        @Override public void onDone(String id) { ttsEvento(id, "done"); }
                        @Override public void onStop(String id, boolean interrotta) { ttsEvento(id, "stop"); }
                        @Override @SuppressWarnings("deprecation") public void onError(String id) { ttsEvento(id, "error"); }
                    });
                    ttsPronto = true;
                    evento("window.onTtsReady && window.onTtsReady()");
                });
            } catch (Exception e) {
                ttsFallito = true;
            }
        });
    }

    // Le voci installate che parlano italiano, in ordine fisso (così i numeri "Voce 1, Voce 2…" restano gli stessi).
    private List<Voice> ttsVociItaliane() {
        List<Voice> out = new ArrayList<>();
        try {
            Set<Voice> tutte = tts == null ? null : tts.getVoices();
            if (tutte != null) {
                for (Voice v : tutte) {
                    if (v.getLocale() == null || !"it".equals(v.getLocale().getLanguage())) continue;
                    if (v.getFeatures() != null && v.getFeatures().contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED)) continue;
                    out.add(v);
                }
            }
        } catch (Exception ignored) { /* il motore si è fermato: elenco vuoto */ }
        Collections.sort(out, (a, b) -> a.getName().compareTo(b.getName()));
        return out;
    }

    private String ttsElenco() {
        try {
            JSONObject o = new JSONObject();
            o.put("ready", ttsPronto);
            o.put("failed", ttsFallito);
            JSONArray voci = new JSONArray();
            if (ttsPronto) {
                for (Voice v : ttsVociItaliane()) {
                    JSONObject j = new JSONObject();
                    j.put("id", v.getName());
                    j.put("lang", v.getLocale().toLanguageTag());
                    j.put("local", !v.isNetworkConnectionRequired());
                    j.put("quality", v.getQuality());
                    voci.put(j);
                }
            }
            o.put("voices", voci);
            return o.toString();
        } catch (Exception e) {
            return "{\"ready\":false,\"failed\":true,\"voices\":[]}";
        }
    }

    private void ttsParla(String testo, String voce, double velocita, double tono, String id) {
        if (!ttsPronto || tts == null) {
            ttsEvento(id, "error");
            avvisa(ttsFallito ? "Sul telefono non c'è nessun motore di sintesi vocale." : "La voce si sta ancora preparando: riprova tra un attimo.");
            ttsAvvia();
            return;
        }
        try {
            Voice scelta = null;
            if (voce != null && !voce.isEmpty()) {
                for (Voice v : ttsVociItaliane()) if (v.getName().equals(voce)) { scelta = v; break; }
            }
            int esito = scelta != null ? tts.setVoice(scelta) : TextToSpeech.ERROR;
            if (esito != TextToSpeech.SUCCESS) {
                esito = tts.setLanguage(Locale.ITALIAN);
                if (esito == TextToSpeech.LANG_MISSING_DATA || esito == TextToSpeech.LANG_NOT_SUPPORTED) {
                    ttsEvento(id, "error");
                    avvisa("Manca la voce italiana: installala dalle impostazioni di sintesi vocale del telefono.");
                    return;
                }
            }
            tts.setSpeechRate((float) Math.max(0.5, Math.min(2.0, velocita)));
            tts.setPitch((float) Math.max(0.5, Math.min(2.0, tono)));
            if (tts.speak(testo, TextToSpeech.QUEUE_FLUSH, null, id) != TextToSpeech.SUCCESS) ttsEvento(id, "error");
        } catch (Exception e) {
            ttsEvento(id, "error");
            avvisa("Non riesco a leggere ad alta voce: " + dettaglio(e));
        }
    }

    // Avvisi per la pagina, al posto di una chiusura improvvisa dell'app.
    // Il nome dell'errore e il suo testo, così si capisce la causa.
    private static String dettaglio(Exception e) {
        return e.getClass().getSimpleName() + (e.getMessage() == null ? "" : " - " + e.getMessage());
    }

    private void avvisa(String msg) {
        if (web == null) return;
        web.post(() -> web.evaluateJavascript(
            "window.onNativeError && window.onNativeError(" + JSONObject.quote(msg) + ")", null));
    }

    // Scrive l'immagine nella cache dell'app (una sola alla volta) e apre il menu di condivisione. Nome sempre nuovo: l'anteprima non resta quella di prima.
    private void condividiImmagine(String base64) {
        try {
            byte[] png = Base64.decode(base64, Base64.DEFAULT);
            File dir = ImmaginiProvider.cartella(this);
            if (!dir.exists() && !dir.mkdirs()) { avvisa("Non riesco a preparare l'immagine."); return; }
            File[] vecchi = dir.listFiles();
            if (vecchi != null) for (File v : vecchi) v.delete();
            File out = new File(dir, "combinazione-" + System.currentTimeMillis() + ".png");
            try (FileOutputStream fos = new FileOutputStream(out)) { fos.write(png); }
            Uri uri = new Uri.Builder().scheme("content").authority(ImmaginiProvider.autorita(this)).appendPath(out.getName()).build();
            runOnUiThread(() -> {
                try {
                    Intent invio = new Intent(Intent.ACTION_SEND);
                    invio.setType("image/png");
                    invio.putExtra(Intent.EXTRA_STREAM, uri);
                    invio.setClipData(ClipData.newRawUri("combinazione", uri));
                    invio.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    startActivity(Intent.createChooser(invio, "Condividi la combinazione"));
                } catch (Exception e) {
                    avvisa("Non riesco ad aprire la condivisione: " + dettaglio(e));
                }
            });
        } catch (Exception e) {
            avvisa("Non riesco a preparare l'immagine: " + dettaglio(e));
        }
    }

    private void scaricaAggiornamento(String url) {
        try {
            final DownloadManager dm = (DownloadManager) getSystemService(DOWNLOAD_SERVICE);
            if (dm == null) { avvisa("Aggiornamento non disponibile su questo telefono."); return; }
            // Un file rimasto da una prova precedente va tolto, altrimenti il download può fallire.
            File vecchio = new File(getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), "aggiornamento.apk");
            if (vecchio.exists() && !vecchio.delete()) { avvisa("Non riesco a sostituire il file dell'aggiornamento."); return; }
            DownloadManager.Request r = new DownloadManager.Request(Uri.parse(url));
            r.setTitle("Cards Against Humanity");
            r.setDescription("Aggiornamento");
            r.setMimeType("application/vnd.android.package-archive");
            r.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            r.setDestinationInExternalFilesDir(this, Environment.DIRECTORY_DOWNLOADS, "aggiornamento.apk");
            dlId = dm.enqueue(r);
            if (dlDone != null) return;
            dlDone = new BroadcastReceiver() {
                @Override
                public void onReceive(Context c, Intent i) {
                    try {
                        long id = i.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1);
                        if (id != dlId) return;
                        Uri apk = dm.getUriForDownloadedFile(id);
                        if (apk == null) { avvisa("Download dell'aggiornamento non riuscito. Riprova."); return; }
                        Intent install = new Intent(Intent.ACTION_VIEW);
                        install.setDataAndType(apk, "application/vnd.android.package-archive");
                        install.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(install);
                    } catch (Exception e) {
                        avvisa("Non riesco ad avviare l'installazione: " + dettaglio(e));
                    }
                }
            };
            IntentFilter f = new IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE);
            if (Build.VERSION.SDK_INT >= 33) registerReceiver(dlDone, f, Context.RECEIVER_EXPORTED);
            else registerReceiver(dlDone, f);
        } catch (Exception e) {
            dlDone = null;
            avvisa("Non riesco ad avviare l'aggiornamento: " + dettaglio(e));
        }
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        // Niente zoom: né pizzico né doppio tocco né comandi sullo schermo. Il pizzico che cambia le colonne dei mazzi è fatto dalla pagina.
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        // Nessuna barra di scorrimento disegnata dal telefono: la pagina scorre lo stesso, ma senza la striscia a destra.
        web.setVerticalScrollBarEnabled(false);
        web.setHorizontalScrollBarEnabled(false);
        web.setScrollbarFadingEnabled(true);
        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new WebViewClient());
        web.addJavascriptInterface(new Bridge(), "AndroidBridge");
        setContentView(web);
        web.loadUrl("file:///android_asset/index.html");
        nascondiBarre();
    }

    // Indietro: la pagina decide. Chiude il foglio aperto o, in partita, apre "Partita in corso" (Impostazioni / Esci dalla partita).
    // Se non se ne occupa (o non è ancora pronta) l'app si chiude come prima.
    @Override
    public void onBackPressed() {
        if (web == null) { super.onBackPressed(); return; }
        web.evaluateJavascript("(function(){return !!(window.onNativeBack && window.onNativeBack());})()", value -> {
            if (!"true".equals(value)) chiudiApp();
        });
    }

    private void chiudiApp() {
        super.onBackPressed();
    }

    // In secondo piano la voce si ferma: non si legge a un telefono in tasca.
    @Override
    protected void onPause() {
        if (tts != null && ttsPronto) tts.stop();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        if (tts != null) {
            try { tts.stop(); tts.shutdown(); } catch (Exception ignored) { /* già fermo */ }
            tts = null;
            ttsPronto = false;
        }
        if (dlDone != null) {
            try { unregisterReceiver(dlDone); } catch (IllegalArgumentException ignored) { }
            dlDone = null;
        }
        super.onDestroy();
    }

    // Schermo intero: niente barra di stato né tasti di sistema; tornano solo se li tocchi dal bordo.
    private void nascondiBarre() {
        getWindow().getDecorView().setSystemUiVisibility(
            View.SYSTEM_UI_FLAG_FULLSCREEN
            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
            | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
            | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
            | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
            | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) nascondiBarre();
    }
}
