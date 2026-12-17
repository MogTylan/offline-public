package fr.offline.manuelsurvie;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.util.Base64;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.Files;

// Export PDF (ou impression) de la page affichée : service d'impression d'Android, qui propose
// « Enregistrer au format PDF ». La mise en page imprimée est dans style.css (@media print).
// Export des livres EPUB embarqués (www/epub/) : enregistrés à l'endroit choisi par l'utilisateur.
// Export d'un fichier fabriqué par la page (classeur .xlsx du stock) : même fonctionnement, réponse dans window.onExport.
final class Impression {
    static final int REQ_ASSET = 34, REQ_FILE = 35;
    private final Activity activity;
    private final WebView web;
    // Gardés hors de l'instance : Android peut recréer l'activité (et ce pont) derrière le sélecteur de fichier.
    // Le tableau va aussi dans un fichier du cache, au cas où l'application elle-même aurait été fermée.
    private static volatile String pendingAsset;
    private static volatile byte[] pendingFile;

    Impression(Activity activity, WebView web) {
        this.activity = activity;
        this.web = web;
    }

    @JavascriptInterface
    public void print(String title) {
        activity.runOnUiThread(() -> {
            PrintManager pm = (PrintManager) activity.getSystemService(Context.PRINT_SERVICE);
            pm.print(title, web.createPrintDocumentAdapter(title),
                    new PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4)
                            // Marges données par la page (style.css, @page) : pas de marge en plus ici.
                            .setMinMargins(PrintAttributes.Margins.NO_MARGINS).build());
        });
    }

    // Fichier de www/ (par exemple epub/offline-encyclopedie-de-survie.epub) à enregistrer sous le nom proposé.
    @JavascriptInterface
    public void exportAsset(String path, String name) {
        if (!path.matches("epub/[a-z0-9-]+\\.epub")) return;
        pendingAsset = path;
        Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                .setType("application/epub+zip").putExtra(Intent.EXTRA_TITLE, name);
        activity.runOnUiThread(() -> activity.startActivityForResult(i, REQ_ASSET));
    }

    // Fichier fabriqué par la page (base64), à enregistrer sous le nom proposé.
    @JavascriptInterface
    public void exportFichier(String b64, String name, String mime) {
        if (b64 == null || name == null || mime == null || !name.matches("[\\w .-]+\\.(xlsx|csv)")) return;
        byte[] bytes;
        try { bytes = Base64.decode(b64, Base64.DEFAULT); } catch (Exception e) { return; }
        pendingFile = bytes;
        try (OutputStream o = new FileOutputStream(fileCache())) { o.write(bytes); } catch (Exception ignored) { }
        Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                .setType(mime).putExtra(Intent.EXTRA_TITLE, name);
        activity.runOnUiThread(() -> activity.startActivityForResult(i, REQ_FILE));
    }

    void onResult(int code, int result, Intent data) {
        if (code == REQ_FILE) { onFile(result, data); return; }
        if (code != REQ_ASSET) return;
        Uri uri = data != null ? data.getData() : null;
        String asset = pendingAsset;
        pendingAsset = null;
        if (result != Activity.RESULT_OK || uri == null || asset == null) { js("cancel"); return; }
        new Thread(() -> {
            boolean ok = false;
            try (InputStream in = activity.getAssets().open("www/" + asset);
                 OutputStream out = activity.getContentResolver().openOutputStream(uri, "wt")) {
                byte[] buf = new byte[65536];
                for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
                ok = true;
            } catch (Exception ignored) { }
            js(ok ? "ok" : "error");
        }).start();
    }

    private void onFile(int result, Intent data) {
        Uri uri = data != null ? data.getData() : null;
        byte[] mem = pendingFile;
        pendingFile = null;
        File cache = fileCache();
        if (result != Activity.RESULT_OK || uri == null) { cache.delete(); export("cancel"); return; }
        new Thread(() -> {
            boolean ok = false;
            byte[] bytes = mem;
            try { if (bytes == null) bytes = Files.readAllBytes(cache.toPath()); } catch (Exception ignored) { }
            cache.delete();
            if (bytes != null && bytes.length > 0) ok = write(uri, bytes, "wt") || write(uri, bytes, "w");
            // Rien d'écrit : le fichier vide créé par le sélecteur est retiré.
            if (!ok) try { DocumentsContract.deleteDocument(activity.getContentResolver(), uri); } catch (Exception ignored) { }
            export(ok ? "ok" : "error");
        }).start();
    }

    private File fileCache() { return new File(activity.getCacheDir(), "export.bin"); }

    // « wt » (remplacer) n'est pas accepté par tous les fournisseurs de documents, d'où « w » en second.
    private boolean write(Uri uri, byte[] bytes, String mode) {
        try (OutputStream out = activity.getContentResolver().openOutputStream(uri, mode)) {
            if (out == null) return false;
            out.write(bytes);
            out.flush();
            return true;
        } catch (Exception e) { return false; }
    }

    private void export(String r) {
        activity.runOnUiThread(() -> web.evaluateJavascript("window.onExport&&onExport('" + r + "')", null));
    }

    private void js(String r) {
        activity.runOnUiThread(() -> web.evaluateJavascript("window.onEpub&&onEpub('" + r + "')", null));
    }
}
