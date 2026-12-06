package it.cah.italiano;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.IOException;

// Passa alle altre app (WhatsApp, Messaggi...) l'immagine della combinazione da condividere.
// Serve solo i file della cartella "condividi" della cache dell'app, in sola lettura; ogni altro percorso viene rifiutato.
// Senza librerie aggiuntive: è il lavoro che di solito fa FileProvider.
public class ImmaginiProvider extends ContentProvider {
    static final String CARTELLA = "condividi";

    static String autorita(Context c) {
        return c.getPackageName() + ".immagini";
    }

    static File cartella(Context c) {
        return new File(c.getCacheDir(), CARTELLA);
    }

    // Il file richiesto, solo se sta davvero dentro la cartella (niente "../").
    private File file(Uri uri) throws FileNotFoundException {
        String nome = uri.getLastPathSegment();
        if (nome == null || !nome.matches("[A-Za-z0-9._-]+")) throw new FileNotFoundException("nome non valido");
        try {
            File dir = cartella(getContext()).getCanonicalFile();
            File f = new File(dir, nome).getCanonicalFile();
            if (!dir.equals(f.getParentFile()) || !f.isFile()) throw new FileNotFoundException("file non trovato");
            return f;
        } catch (IOException e) {
            throw new FileNotFoundException("file non leggibile");
        }
    }

    @Override
    public boolean onCreate() {
        return true;
    }

    @Override
    public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        if (!"r".equals(mode)) throw new FileNotFoundException("solo lettura");
        return ParcelFileDescriptor.open(file(uri), ParcelFileDescriptor.MODE_READ_ONLY);
    }

    // Le app di destinazione chiedono nome e dimensione per mostrare l'anteprima.
    @Override
    public Cursor query(Uri uri, String[] projection, String selection, String[] selectionArgs, String sortOrder) {
        try {
            File f = file(uri);
            String[] colonne = projection != null ? projection : new String[] { OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE };
            MatrixCursor c = new MatrixCursor(colonne, 1);
            Object[] riga = new Object[colonne.length];
            for (int i = 0; i < colonne.length; i++) {
                if (OpenableColumns.DISPLAY_NAME.equals(colonne[i])) riga[i] = f.getName();
                else if (OpenableColumns.SIZE.equals(colonne[i])) riga[i] = f.length();
            }
            c.addRow(riga);
            return c;
        } catch (FileNotFoundException e) {
            return null;
        }
    }

    @Override
    public String getType(Uri uri) {
        return "image/png";
    }

    @Override
    public Uri insert(Uri uri, ContentValues values) {
        throw new UnsupportedOperationException("sola lettura");
    }

    @Override
    public int delete(Uri uri, String selection, String[] selectionArgs) {
        return 0;
    }

    @Override
    public int update(Uri uri, ContentValues values, String selection, String[] selectionArgs) {
        return 0;
    }
}
