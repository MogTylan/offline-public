package fr.offline.manuelsurvie;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Date;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;

// Sauvegarde des données de l'utilisateur dans un fichier JSON : données de la page (localStorage, sans les
// données téléchargées, que la page retire), historique des pas, traces. Export vers un fichier choisi
// (téléphone, Drive…), import depuis un fichier, et sauvegarde automatique dans un dossier choisi :
// un nouveau fichier à chaque fois (date et heure dans le nom), les 30 plus récents gardés ; la page ne
// lance pas de sauvegarde automatique tant qu'Offline est vide (après une réinstallation).
final class Sauvegarde {
    static final int REQ_EXPORT = 31, REQ_IMPORT = 32, REQ_FOLDER = 33;
    private static final String PREFIX = "offline-sauvegarde-";
    private static final int KEEP = 30;

    private final Activity activity;
    private final WebView web;
    private final SharedPreferences prefs;
    private String pendingExport, loaded;

    Sauvegarde(Activity activity, WebView web) {
        this.activity = activity;
        this.web = web;
        prefs = activity.getSharedPreferences("sauvegarde", Context.MODE_PRIVATE);
    }

    // Résultat gardé jusqu'à ce que la page le lise (message()) : si Android a recréé Offline pendant le sélecteur
    // de fichier, la page qui se recharge ne reçoit pas l'appel direct.
    private void js(String fn, String arg) {
        if (fn.equals("onBackup") && !arg.equals("cancel")) prefs.edit().putString("msg", arg).apply();
        String a = JSONObject.quote(arg);
        activity.runOnUiThread(() -> web.evaluateJavascript("window." + fn + "&&" + fn + "(" + a + ")", null));
    }

    // Date et heure dans le nom : 2026-11-05-1954 (l'ordre alphabétique est l'ordre chronologique).
    private static String stamp() { return new SimpleDateFormat("yyyy-MM-dd-HHmm", Locale.FRANCE).format(new Date()); }

    // Fichier complet : { app, format, date, local, pas, traces: { meta, files } }.
    private String build(String local) throws Exception {
        JSONObject o = new JSONObject();
        o.put("app", "Offline").put("format", 1).put("date", System.currentTimeMillis());
        o.put("local", new JSONObject(local));
        SharedPreferences pas = activity.getSharedPreferences("pas", Context.MODE_PRIVATE);
        o.put("pas", new JSONObject().put("d", new JSONObject(pas.getString("d", "{}"))).put("c", pas.getLong("c", 0)));
        JSONObject meta = new JSONObject(activity.getSharedPreferences("traces", Context.MODE_PRIVATE).getString("meta", "{}"));
        JSONObject files = new JSONObject();
        for (Iterator<String> it = meta.keys(); it.hasNext(); ) {
            String id = it.next();
            File f = new File(TrackService.dir(activity), id + ".csv");
            if (f.exists()) files.put(id, new String(Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8));
        }
        o.put("traces", new JSONObject().put("meta", meta).put("files", files));
        return o.toString();
    }

    // "wt" (remplacer) n'est pas accepté par tous les emplacements (Drive…) : "w" sinon. Fichier vide ou
    // illisible ensuite : échec.
    private void write(Uri uri, String text) throws Exception {
        byte[] b = text.getBytes(StandardCharsets.UTF_8);
        OutputStream out;
        try { out = activity.getContentResolver().openOutputStream(uri, "wt"); } catch (Exception e) { out = null; }
        if (out == null) out = activity.getContentResolver().openOutputStream(uri, "w");
        if (out == null) throw new Exception("flux");
        try (OutputStream o = out) { o.write(b); o.flush(); }
    }

    // Contenu en attente (export à écrire, fichier importé) gardé aussi dans un fichier : il survit à une
    // recréation d'Offline pendant le sélecteur de fichier.
    private File tmp(String n) { return new File(activity.getCacheDir(), "sauvegarde-" + n + ".json"); }
    private void keep(String n, String text) {
        try { Files.write(tmp(n).toPath(), text.getBytes(StandardCharsets.UTF_8)); } catch (Exception ignored) { }
    }
    private String kept(String n) {
        try { File f = tmp(n); return f.exists() ? new String(Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8) : null; } catch (Exception e) { return null; }
    }

    // Dernier résultat non lu (export:1, import:1…), effacé à la lecture.
    @JavascriptInterface
    public String message() {
        String m = prefs.getString("msg", "");
        prefs.edit().remove("msg").apply();
        return m;
    }

    // ---------- Export ----------
    @JavascriptInterface
    public void export(String local) {
        try {
            pendingExport = build(local);
            keep("export", pendingExport);
            Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("application/json").putExtra(Intent.EXTRA_TITLE, PREFIX + stamp() + ".json");
            activity.runOnUiThread(() -> activity.startActivityForResult(i, REQ_EXPORT));
        } catch (Exception e) {
            js("onBackup", "export:0");
        }
    }

    // ---------- Import ----------
    @JavascriptInterface
    public void pick() {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
        activity.runOnUiThread(() -> activity.startActivityForResult(i, REQ_IMPORT));
    }

    // Contenu du fichier choisi (vérifié : sauvegarde d'Offline), ou "".
    @JavascriptInterface
    public String loaded() {
        if (loaded == null) loaded = kept("import");
        return loaded == null ? "" : loaded;
    }

    // Remplace l'historique des pas et les traces par ceux du fichier choisi ; la page remplace le reste.
    @JavascriptInterface
    public boolean restore() { return restoreParts(true, true); }

    // Seulement les parties cochées sur la page : traces, historique des pas.
    @JavascriptInterface
    public boolean restoreParts(boolean traces, boolean pasOn) {
        try {
            JSONObject o = new JSONObject(loaded());
            JSONObject pas = pasOn ? o.optJSONObject("pas") : null;
            if (pas != null) {
                // Le compteur du téléphone n'est pas repris (propre à chaque téléphone) : le prochain relevé sert de départ.
                activity.getSharedPreferences("pas", Context.MODE_PRIVATE).edit()
                        .putString("d", pas.optJSONObject("d") != null ? pas.getJSONObject("d").toString() : "{}")
                        .putLong("c", pas.optLong("c")).putLong("t", -1).apply();
            }
            JSONObject tr = traces ? o.optJSONObject("traces") : null;
            if (tr != null) {
                File dir = TrackService.dir(activity);
                File[] old = dir.listFiles();
                if (old != null) for (File f : old) if (!f.getName().equals("current.csv")) f.delete();
                JSONObject files = tr.optJSONObject("files");
                if (files != null) for (Iterator<String> it = files.keys(); it.hasNext(); ) {
                    String id = it.next();
                    if (!id.matches("[a-z0-9]+")) continue;
                    Files.write(new File(dir, id + ".csv").toPath(), files.getString(id).getBytes(StandardCharsets.UTF_8));
                }
                activity.getSharedPreferences("traces", Context.MODE_PRIVATE).edit()
                        .putString("meta", tr.optJSONObject("meta") != null ? tr.getJSONObject("meta").toString() : "{}").apply();
            }
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    // ---------- Sauvegarde automatique ----------
    @JavascriptInterface
    public void chooseFolder() {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        activity.runOnUiThread(() -> activity.startActivityForResult(i, REQ_FOLDER));
    }

    // Nom du dossier choisi, ou "" (aucun, ou accès perdu).
    @JavascriptInterface
    public String folder() {
        String t = prefs.getString("tree", "");
        if (t.isEmpty()) return "";
        Uri tree = Uri.parse(t);
        for (android.content.UriPermission p : activity.getContentResolver().getPersistedUriPermissions()) {
            if (p.getUri().equals(tree) && p.isWritePermission()) return prefs.getString("name", "Dossier");
        }
        return "";
    }

    @JavascriptInterface
    public long last() { return prefs.getLong("last", 0); }

    @JavascriptInterface
    public void auto(String local) {
        if (folder().isEmpty()) return;
        new Thread(() -> {
            synchronized (Sauvegarde.class) {
                try {
                    String text = build(local);
                    Uri tree = Uri.parse(prefs.getString("tree", ""));
                    ContentResolver cr = activity.getContentResolver();
                    Uri dir = DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree));
                    Uri kids = DocumentsContract.buildChildDocumentsUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree));
                    String name = PREFIX + stamp() + ".json";
                    List<String[]> mine = new ArrayList<>();
                    Uri target = null;
                    try (Cursor c = cr.query(kids, new String[] { DocumentsContract.Document.COLUMN_DOCUMENT_ID, DocumentsContract.Document.COLUMN_DISPLAY_NAME }, null, null, null)) {
                        while (c != null && c.moveToNext()) {
                            String n = c.getString(1);
                            if (n == null || !n.startsWith(PREFIX) || !n.endsWith(".json")) continue;
                            mine.add(new String[] { n, c.getString(0) });
                            if (n.equals(name)) target = DocumentsContract.buildDocumentUriUsingTree(tree, c.getString(0));
                        }
                    }
                    if (target == null) {
                        target = DocumentsContract.createDocument(cr, dir, "application/json", name);
                        mine.add(new String[] { name, null });
                    }
                    write(target, text);
                    // Les 30 fichiers les plus récents sont gardés.
                    Collections.sort(mine, (a, b) -> b[0].compareTo(a[0]));
                    for (int k = KEEP; k < mine.size(); k++) {
                        if (mine.get(k)[1] != null) DocumentsContract.deleteDocument(cr, DocumentsContract.buildDocumentUriUsingTree(tree, mine.get(k)[1]));
                    }
                    prefs.edit().putLong("last", System.currentTimeMillis()).apply();
                } catch (Exception ignored) { }
            }
        }).start();
    }

    // ---------- Retour des sélecteurs de fichier ----------
    void onResult(int code, int result, Intent data) {
        Uri uri = data != null ? data.getData() : null;
        if (code == REQ_EXPORT) {
            boolean ok = false;
            String text = pendingExport != null ? pendingExport : kept("export");
            if (result == Activity.RESULT_OK && uri != null && text != null) {
                try { write(uri, text); ok = true; } catch (Exception ignored) { }
            }
            pendingExport = null;
            tmp("export").delete();
            js("onBackup", result == Activity.RESULT_OK ? (ok ? "export:1" : "export:0") : "cancel");
        } else if (code == REQ_IMPORT) {
            if (result != Activity.RESULT_OK || uri == null) { js("onBackup", "cancel"); return; }
            new Thread(() -> {
                loaded = null;
                try (InputStream in = activity.getContentResolver().openInputStream(uri)) {
                    ByteArrayOutputStream b = new ByteArrayOutputStream();
                    byte[] buf = new byte[65536];
                    int n;
                    while ((n = in.read(buf)) > 0) b.write(buf, 0, n);
                    String text = b.toString("UTF-8");
                    JSONObject o = new JSONObject(text);
                    if ("Offline".equals(o.optString("app")) && o.optJSONObject("local") != null) { loaded = text; keep("import", text); }
                } catch (Exception ignored) { }
                js("onBackup", loaded != null ? "import:1" : "import:0");
            }).start();
        } else if (code == REQ_FOLDER) {
            if (result != Activity.RESULT_OK || uri == null) { js("onBackup", "cancel"); return; }
            try {
                activity.getContentResolver().takePersistableUriPermission(uri,
                        Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
                String id = DocumentsContract.getTreeDocumentId(uri);
                String name = id.contains(":") ? id.substring(id.indexOf(':') + 1) : id;
                prefs.edit().putString("tree", uri.toString()).putString("name", name.isEmpty() ? "Stockage interne" : name).apply();
                js("onBackup", "folder:1");
            } catch (Exception e) {
                js("onBackup", "folder:0");
            }
        }
    }
}
