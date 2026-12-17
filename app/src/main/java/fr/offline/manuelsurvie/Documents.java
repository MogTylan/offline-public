package fr.offline.manuelsurvie;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.zip.GZIPInputStream;
import java.util.zip.GZIPOutputStream;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

// Mes documents (2.0.35) : un dossier du téléphone choisi une fois (sélecteur d'Android, accès gardé), ses fichiers
// listés (sous-dossiers compris) et cherchables par leur nom et, pour les formats lisibles, par leur contenu :
// texte, Markdown, CSV, HTML, Word (.docx), Writer (.odt), Excel (.xlsx), Calc (.ods) et PDF contenant du vrai texte.
// Le texte des PDF est lu par la page avec pdf.js (www/pdf/) : pdfAFaire(), octets(), pdfTexte().
// Le texte extrait est gardé en cache (filesDir/documents.json.gz) et n'est relu que si le fichier a changé.
final class Documents {
    static final int REQ = 51;
    private static final int MAX_FICHIERS = 3000, PROFONDEUR = 5, MAX_TEXTE = 120_000, MAX_LU = 20 * 1024 * 1024;
    private final Activity activity;
    private final WebView web;
    private final SharedPreferences prefs;
    private final File cacheFile;
    private final Object verrou = new Object();
    private List<JSONObject> fichiers = new ArrayList<>();
    private final Map<String, String[]> textes = new HashMap<>(); // uri -> {date de modification, texte normalisé, texte}
    private volatile boolean indexation;
    private boolean cacheLu;

    Documents(Activity activity, WebView web) {
        this.activity = activity;
        this.web = web;
        prefs = activity.getSharedPreferences("documents", Context.MODE_PRIVATE);
        cacheFile = new File(activity.getFilesDir(), "documents.json.gz");
    }

    private void js(String fn) {
        activity.runOnUiThread(() -> web.evaluateJavascript("window." + fn + "&&" + fn + "()", null));
    }

    private Uri arbre() {
        String s = prefs.getString("arbre", null);
        return s == null ? null : Uri.parse(s);
    }

    @JavascriptInterface
    public void choisir() {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        activity.runOnUiThread(() -> activity.startActivityForResult(i, REQ));
    }

    void onResult(int code, int result, Intent data) {
        if (code != REQ) return;
        if (result != Activity.RESULT_OK || data == null || data.getData() == null) { js("onDocuments"); return; }
        Uri uri = data.getData();
        try {
            activity.getContentResolver().takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION);
        } catch (Exception ignored) {}
        Uri ancien = arbre();
        if (ancien != null && !ancien.equals(uri)) {
            try { activity.getContentResolver().releasePersistableUriPermission(ancien, Intent.FLAG_GRANT_READ_URI_PERMISSION); } catch (Exception ignored) {}
        }
        prefs.edit().putString("arbre", uri.toString()).putString("nom", nomArbre(uri)).apply();
        synchronized (verrou) { fichiers = new ArrayList<>(); }
        new Thread(this::actualiser).start();
    }

    private String nomArbre(Uri tree) {
        try (Cursor c = activity.getContentResolver().query(
                DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree)),
                new String[]{DocumentsContract.Document.COLUMN_DISPLAY_NAME}, null, null, null)) {
            if (c != null && c.moveToFirst()) return c.getString(0);
        } catch (Exception ignored) {}
        String id = DocumentsContract.getTreeDocumentId(tree);
        return id.substring(id.lastIndexOf(':') + 1);
    }

    // Nom du dossier choisi, "" s'il n'y en a pas (ou si l'accès a été retiré).
    @JavascriptInterface
    public String dossier() {
        Uri t = arbre();
        if (t == null) return "";
        for (android.content.UriPermission p : activity.getContentResolver().getPersistedUriPermissions())
            if (p.getUri().equals(t) && p.isReadPermission()) return prefs.getString("nom", "Dossier");
        return "";
    }

    @JavascriptInterface
    public void oublier() {
        Uri t = arbre();
        if (t != null) {
            try { activity.getContentResolver().releasePersistableUriPermission(t, Intent.FLAG_GRANT_READ_URI_PERMISSION); } catch (Exception ignored) {}
        }
        prefs.edit().clear().apply();
        synchronized (verrou) { fichiers = new ArrayList<>(); textes.clear(); }
        cacheFile.delete();
    }

    // Liste des fichiers (JSON : n nom, p sous-dossier, u adresse, t type, s taille, m date). Vide tant que la première
    // lecture n'est pas finie : la page est prévenue par onDocuments() à la fin de chaque relecture.
    @JavascriptInterface
    public String liste() {
        JSONArray a = new JSONArray();
        synchronized (verrou) { for (JSONObject o : fichiers) a.put(o); }
        return a.toString();
    }

    @JavascriptInterface
    public boolean occupe() {
        return indexation;
    }

    // Relit le dossier puis le contenu des fichiers modifiés, en arrière-plan.
    @JavascriptInterface
    public void relire() {
        if (!indexation && !dossier().isEmpty()) new Thread(this::actualiser).start();
    }

    private void actualiser() {
        if (indexation) return;
        indexation = true;
        try {
            Uri t = arbre();
            if (t == null) return;
            lireCache();
            List<JSONObject> l = new ArrayList<>();
            parcourir(t, DocumentsContract.getTreeDocumentId(t), "", 0, l);
            l.sort((x, y) -> x.optString("n").compareToIgnoreCase(y.optString("n")));
            synchronized (verrou) { fichiers = l; }
            js("onDocuments");
            Map<String, String[]> nouveaux = new HashMap<>();
            for (JSONObject o : l) {
                String u = o.optString("u"), m = String.valueOf(o.optLong("m"));
                String[] vu;
                synchronized (verrou) { vu = textes.get(u); }
                if (vu != null && vu[0].equals(m)) { nouveaux.put(u, vu); continue; }
                if (o.optString("n").toLowerCase().endsWith(".pdf")) continue;
                String txt = extraire(Uri.parse(u), o.optString("n"), o.optString("t"));
                if (txt != null && !txt.isEmpty()) {
                    if (txt.length() > MAX_TEXTE) txt = txt.substring(0, MAX_TEXTE);
                    String[] e = {m, normaliser(txt), txt};
                    nouveaux.put(u, e);
                    synchronized (verrou) { textes.put(u, e); }
                }
            }
            synchronized (verrou) {
                // PDF déjà lus par la page et toujours présents : gardés.
                for (JSONObject o : l) { String[] e = textes.get(o.optString("u")); if (e != null && !nouveaux.containsKey(o.optString("u"))) nouveaux.put(o.optString("u"), e); }
                textes.clear(); textes.putAll(nouveaux);
            }
            ecrireCache();
            js("onDocuments");
            js("onDocumentsLus");
        } catch (Exception ignored) {
        } finally {
            indexation = false;
        }
    }

    private void parcourir(Uri tree, String docId, String chemin, int prof, List<JSONObject> out) {
        if (prof > PROFONDEUR || out.size() >= MAX_FICHIERS) return;
        Uri kids = DocumentsContract.buildChildDocumentsUriUsingTree(tree, docId);
        String[] cols = {DocumentsContract.Document.COLUMN_DOCUMENT_ID, DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                DocumentsContract.Document.COLUMN_MIME_TYPE, DocumentsContract.Document.COLUMN_SIZE, DocumentsContract.Document.COLUMN_LAST_MODIFIED};
        List<String[]> dossiers = new ArrayList<>();
        try (Cursor c = activity.getContentResolver().query(kids, cols, null, null, null)) {
            while (c != null && c.moveToNext() && out.size() < MAX_FICHIERS) {
                String id = c.getString(0), nom = c.getString(1), mime = c.getString(2);
                if (nom == null || nom.startsWith(".")) continue;
                if (DocumentsContract.Document.MIME_TYPE_DIR.equals(mime)) { dossiers.add(new String[]{id, nom}); continue; }
                JSONObject o = new JSONObject();
                o.put("n", nom);
                o.put("p", chemin);
                o.put("u", DocumentsContract.buildDocumentUriUsingTree(tree, id).toString());
                o.put("t", mime == null ? "" : mime);
                o.put("s", c.isNull(3) ? 0 : c.getLong(3));
                o.put("m", c.isNull(4) ? 0 : c.getLong(4));
                out.add(o);
            }
        } catch (Exception ignored) {}
        for (String[] d : dossiers) parcourir(tree, d[0], chemin.isEmpty() ? d[1] : chemin + " / " + d[1], prof + 1, out);
    }

    // Recherche : tous les mots, sans accents ni majuscules, dans le nom ou le contenu. JSON : n, p, u, t, x (extrait).
    @JavascriptInterface
    public String chercher(String q) {
        JSONArray a = new JSONArray();
        String[] mots = normaliser(q == null ? "" : q).trim().split("\\s+");
        if (mots.length == 0 || mots[0].length() < 2) return a.toString();
        List<JSONObject> l;
        synchronized (verrou) { l = new ArrayList<>(fichiers); }
        List<JSONObject> parNom = new ArrayList<>(), parTexte = new ArrayList<>();
        for (JSONObject o : l) {
            String nom = normaliser(o.optString("n") + " " + o.optString("p"));
            String[] t;
            synchronized (verrou) { t = textes.get(o.optString("u")); }
            boolean tousNom = true, tous = true;
            for (String m : mots) {
                boolean dansNom = nom.contains(m);
                if (!dansNom) tousNom = false;
                if (!dansNom && (t == null || !t[1].contains(m))) { tous = false; break; }
            }
            if (!tous) continue;
            try {
                JSONObject r = new JSONObject();
                r.put("n", o.optString("n"));
                r.put("p", o.optString("p"));
                r.put("u", o.optString("u"));
                r.put("t", o.optString("t"));
                if (!tousNom && t != null) r.put("x", extrait(t, mots));
                (tousNom ? parNom : parTexte).add(r);
            } catch (Exception ignored) {}
        }
        for (JSONObject r : parNom) if (a.length() < 40) a.put(r);
        for (JSONObject r : parTexte) if (a.length() < 40) a.put(r);
        return a.toString();
    }

    // Quelques mots autour de la première occurrence trouvée dans le texte. Le texte normalisé garde la même longueur
    // que l'original (une lettre accentuée devient une seule lettre), donc les positions se correspondent.
    private static String extrait(String[] t, String[] mots) {
        int i = -1;
        for (String m : mots) { i = t[1].indexOf(m); if (i >= 0) break; }
        if (i < 0) return "";
        String s = t[2];
        int a = Math.max(0, i - 40), b = Math.min(s.length(), i + 80);
        return (a > 0 ? "…" : "") + s.substring(a, b).replaceAll("\\s+", " ").trim() + (b < s.length() ? "…" : "");
    }

    @JavascriptInterface
    public void ouvrir(String u) {
        activity.runOnUiThread(() -> {
            try {
                Uri uri = Uri.parse(u);
                String type = activity.getContentResolver().getType(uri);
                Intent i = new Intent(Intent.ACTION_VIEW).setDataAndType(uri, type == null ? "*/*" : type)
                        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                activity.startActivity(Intent.createChooser(i, null));
            } catch (Exception e) {
                web.evaluateJavascript("window.onDocumentsErreur&&onDocumentsErreur()", null);
            }
        });
    }

    // PDF dont le texte n'a pas encore été lu (ou a changé) : JSON [{u, m}].
    @JavascriptInterface
    public String pdfAFaire() {
        JSONArray a = new JSONArray();
        synchronized (verrou) {
            for (JSONObject o : fichiers) {
                if (!o.optString("n").toLowerCase().endsWith(".pdf")) continue;
                String[] e = textes.get(o.optString("u"));
                if (e != null && e[0].equals(String.valueOf(o.optLong("m")))) continue;
                try { a.put(new JSONObject().put("u", o.optString("u")).put("m", o.optLong("m")).put("s", o.optLong("s"))); } catch (Exception ignored) {}
            }
        }
        return a.toString();
    }

    // Contenu d'un fichier en base64 (20 Mo au plus, "" sinon) : la page en file:// ne lit pas les adresses content://.
    @JavascriptInterface
    public String octets(String u) {
        try { return android.util.Base64.encodeToString(lire(Uri.parse(u), MAX_LU), android.util.Base64.NO_WRAP); }
        catch (Throwable e) { return ""; }
    }

    // Texte d'un PDF lu par la page ("" pour un PDF sans texte, un scan : il n'est pas relu tant qu'il ne change pas).
    @JavascriptInterface
    public void pdfTexte(String u, String m, String txt) {
        if (txt == null) txt = "";
        if (txt.length() > MAX_TEXTE) txt = txt.substring(0, MAX_TEXTE);
        synchronized (verrou) { textes.put(u, new String[]{m, normaliser(txt), txt}); }
        ecrireCache();
    }

    // ----- Extraction du texte -----

    static String normaliser(String s) {
        String d = Normalizer.normalize(s, Normalizer.Form.NFD);
        StringBuilder b = new StringBuilder(s.length());
        for (int i = 0; i < d.length(); i++) {
            char c = d.charAt(i);
            if (Character.getType(c) == Character.NON_SPACING_MARK) continue;
            b.append(Character.toLowerCase(c));
        }
        // Une lettre accentuée décomposée puis privée de son accent reprend une seule place : longueur conservée,
        // sauf caractères rares (ligatures) ; l'extrait reste alors approximatif.
        return b.toString();
    }

    private String extraire(Uri u, String nom, String mime) {
        String ext = nom.contains(".") ? nom.substring(nom.lastIndexOf('.') + 1).toLowerCase() : "";
        try {
            switch (ext) {
                case "txt": case "md": case "csv": case "json": case "log": case "gpx": case "xml":
                    return new String(lire(u, 2 * 1024 * 1024), StandardCharsets.UTF_8);
                case "html": case "htm":
                    return balises(new String(lire(u, 4 * 1024 * 1024), StandardCharsets.UTF_8));
                case "docx": return zip(u, "word/document.xml");
                case "xlsx": return zip(u, "xl/sharedStrings.xml");
                case "pptx": return zip(u, "ppt/slides/");
                case "odt": case "ods": case "odp": return zip(u, "content.xml");
                default:
                    if (mime != null && mime.startsWith("text/")) return new String(lire(u, 2 * 1024 * 1024), StandardCharsets.UTF_8);
                    return null;
            }
        } catch (Throwable e) {
            return null;
        }
    }

    private byte[] lire(Uri u, int max) throws Exception {
        try (InputStream in = activity.getContentResolver().openInputStream(u)) {
            ByteArrayOutputStream o = new ByteArrayOutputStream();
            byte[] b = new byte[65536];
            int n;
            while ((n = in.read(b)) > 0) {
                if (o.size() + n > max) throw new Exception("trop gros");
                o.write(b, 0, n);
            }
            return o.toByteArray();
        }
    }

    private static String balises(String xml) {
        return xml.replaceAll("(?is)<(script|style)[^>]*>.*?</\\1>", " ")
                .replaceAll("(?i)</(w:p|text:p|text:h|p|div|br|li|tr|h\\d|a:p)>", "\n")
                .replaceAll("<[^>]+>", " ")
                .replace("&amp;", "&").replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", "\"").replace("&apos;", "'")
                .replace("&nbsp;", " ").replaceAll("&#(\\d+);", " ")
                .replaceAll("[ \\t]+", " ");
    }

    // Fichiers bureautiques : archives zip dont le texte est dans un ou plusieurs XML (préfixe « dossier/ » : tous).
    private String zip(Uri u, String entree) throws Exception {
        StringBuilder b = new StringBuilder();
        try (ZipInputStream z = new ZipInputStream(activity.getContentResolver().openInputStream(u))) {
            ZipEntry e;
            while ((e = z.getNextEntry()) != null) {
                String n = e.getName();
                if (entree.endsWith("/") ? n.startsWith(entree) && n.endsWith(".xml") : n.equals(entree)) {
                    ByteArrayOutputStream o = new ByteArrayOutputStream();
                    byte[] buf = new byte[65536];
                    int k;
                    while ((k = z.read(buf)) > 0) { if (o.size() < 8 * 1024 * 1024) o.write(buf, 0, k); }
                    b.append(balises(o.toString("UTF-8"))).append('\n');
                    if (b.length() > MAX_TEXTE) break;
                }
            }
        }
        return b.toString();
    }

    // ----- Cache du texte extrait -----

    private void lireCache() {
        if (cacheLu) return;
        cacheLu = true;
        if (!cacheFile.exists()) return;
        try (InputStream in = new GZIPInputStream(new FileInputStream(cacheFile))) {
            ByteArrayOutputStream o = new ByteArrayOutputStream();
            byte[] b = new byte[65536];
            int n;
            while ((n = in.read(b)) > 0) o.write(b, 0, n);
            JSONObject j = new JSONObject(o.toString("UTF-8"));
            java.util.Iterator<String> it = j.keys();
            synchronized (verrou) {
                while (it.hasNext()) {
                    String k = it.next();
                    JSONArray a = j.getJSONArray(k);
                    String txt = a.getString(1);
                    textes.put(k, new String[]{a.getString(0), normaliser(txt), txt});
                }
            }
        } catch (Exception ignored) {}
    }

    private void ecrireCache() {
        try {
            JSONObject j = new JSONObject();
            synchronized (verrou) {
                for (Map.Entry<String, String[]> e : textes.entrySet()) j.put(e.getKey(), new JSONArray().put(e.getValue()[0]).put(e.getValue()[2]));
            }
            File tmp = new File(cacheFile.getPath() + ".tmp");
            try (GZIPOutputStream o = new GZIPOutputStream(new FileOutputStream(tmp))) { o.write(j.toString().getBytes(StandardCharsets.UTF_8)); }
            tmp.renameTo(cacheFile);
        } catch (Exception ignored) {}
    }
}
