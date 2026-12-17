package fr.offline.manuelsurvie;

import android.app.Activity;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

// Téléchargement des données publiques des outils Risques, Ressources et Observatoire, dans files/donnees/.
// Un fichier n'est remplacé qu'après un téléchargement complet et réussi : en cas d'échec, l'ancien reste.
// Seuls les serveurs publics listés ici sont joignables ; la page web reste, elle, coupée du réseau.
final class Donnees {
    private static final String[] HOSTS = {
            "georisques.gouv.fr", "www.georisques.gouv.fr", "odre.opendatasoft.com", "data.economie.gouv.fr",
            "api.vigieau.gouv.fr", "www.vigicrues.gouv.fr", "files.data.gouv.fr", "overpass-api.de", "data.anfr.fr",
    };
    private final Activity activity;
    private final WebView web;
    private final File dir;

    Donnees(Activity activity, WebView web) {
        this.activity = activity;
        this.web = web;
        dir = new File(activity.getFilesDir(), "donnees");
        dir.mkdirs();
    }

    // list : [[nom, url, corps POST ou ""], …], téléchargés l'un après l'autre.
    // La page reçoit onDonnees(id, { nom: taille en octets, ou "erreur" }), et pendant le téléchargement
    // onDonneesProgress(id, fichiers terminés, octets reçus), au plus quatre fois par seconde.
    @JavascriptInterface
    public void fetch(String id, String list) {
        new Thread(() -> {
            JSONObject res = new JSONObject();
            String q = JSONObject.quote(id);
            long[] total = { 0, 0 };
            try {
                JSONArray a = new JSONArray(list);
                for (int i = 0; i < a.length(); i++) {
                    JSONArray e = a.getJSONArray(i);
                    String name = e.getString(0);
                    int done = i;
                    long base = total[0];
                    long size = safe(name) ? get(name, e.getString(1), e.optString(2, ""), n -> {
                        total[0] = base + n;
                        progress(q, done, total[0], total, false);
                    }) : -1;
                    total[0] = base + Math.max(0, size);
                    progress(q, i + 1, total[0], total, true);
                    res.put(name, size > 0 ? (Object) size : "erreur");
                }
            } catch (Exception ignored) { }
            String r = res.toString();
            activity.runOnUiThread(() -> web.evaluateJavascript("window.onDonnees&&onDonnees(" + q + "," + r + ")", null));
        }).start();
    }

    @JavascriptInterface
    public String read(String name) {
        if (!safe(name)) return "";
        try (InputStream in = new FileInputStream(new File(dir, name))) {
            return read(in);
        } catch (Exception e) {
            return "";
        }
    }

    // { nom: [taille, date en ms], … } pour tous les fichiers gardés.
    @JavascriptInterface
    public String info() {
        JSONObject o = new JSONObject();
        File[] files = dir.listFiles();
        if (files != null) for (File f : files) {
            if (f.getName().endsWith(".tmp")) continue;
            try { o.put(f.getName(), new JSONArray().put(f.length()).put(f.lastModified())); } catch (Exception ignored) { }
        }
        return o.toString();
    }

    // Supprime les fichiers dont le nom commence par prefix (par ex. « r_ » pour Risques).
    @JavascriptInterface
    public void remove(String prefix) {
        File[] files = dir.listFiles();
        if (files != null && !prefix.isEmpty()) for (File f : files) if (f.getName().startsWith(prefix)) f.delete();
    }

    // Ouvre une liste de points (GPX préparé par la page) dans CoMaps, qui les affiche sur sa carte hors ligne ;
    // sans CoMaps, Android propose les applications qui acceptent un fichier GPX.
    @JavascriptInterface
    public void openPoints(String fileName, String gpx) {
        try {
            File d = new File(activity.getCacheDir(), "gpx");
            d.mkdirs();
            File f = new File(d, fileName.replaceAll("[^\\w\\- ]", "_") + ".gpx");
            try (java.io.FileWriter w = new java.io.FileWriter(f)) { w.write(gpx); }
            android.net.Uri uri = android.net.Uri.parse("content://" + activity.getPackageName() + ".gpx/" + android.net.Uri.encode(f.getName()));
            android.content.Intent view = new android.content.Intent(android.content.Intent.ACTION_VIEW)
                    .setDataAndType(uri, "application/gpx+xml").addFlags(android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION);
            android.content.pm.PackageManager pm = activity.getPackageManager();
            for (String p : new String[] { "app.comaps.fdroid", "app.comaps", "app.comaps.google", "app.organicmaps" }) {
                try { pm.getPackageInfo(p, 0); view.setPackage(p); break; } catch (Exception ignored) { }
            }
            android.content.Intent go = view.getPackage() != null ? view : android.content.Intent.createChooser(view, "Ouvrir les points");
            activity.runOnUiThread(() -> { try { activity.startActivity(go); } catch (Exception ignored) { } });
        } catch (Exception ignored) { }
    }

    private static boolean safe(String name) {
        return name.matches("[a-z0-9_]+\\.[a-z]+");
    }

    // Avis de progression à la page : à chaque fichier terminé, sinon au plus toutes les 250 ms.
    // last[1] garde l'heure du dernier avis.
    private void progress(String q, int done, long bytes, long[] last, boolean force) {
        long now = System.currentTimeMillis();
        if (!force && now - last[1] < 250) return;
        last[1] = now;
        String js = "window.onDonneesProgress&&onDonneesProgress(" + q + "," + done + "," + bytes + ")";
        activity.runOnUiThread(() -> web.evaluateJavascript(js, null));
    }

    interface Bytes { void read(long n); }

    private long get(String name, String url, String post, Bytes onBytes) {
        File tmp = new File(dir, name + ".tmp");
        try {
            URL u = new URL(url);
            boolean ok = false;
            for (String h : HOSTS) if (h.equals(u.getHost()) && "https".equals(u.getProtocol())) ok = true;
            if (!ok) return -1;
            HttpURLConnection c = (HttpURLConnection) u.openConnection();
            c.setConnectTimeout(10000);
            c.setReadTimeout(75000);
            c.setRequestProperty("User-Agent", "Offline (application Android)");
            if (!post.isEmpty()) {
                c.setRequestMethod("POST");
                c.setDoOutput(true);
                c.setRequestProperty("Content-Type", "application/x-www-form-urlencoded");
                c.getOutputStream().write(post.getBytes("UTF-8"));
            }
            try {
                if (c.getResponseCode() != 200) return -1;
                long n = 0;
                try (InputStream in = c.getInputStream(); FileOutputStream out = new FileOutputStream(tmp)) {
                    byte[] buf = new byte[16384];
                    for (int k; (k = in.read(buf)) > 0; ) { out.write(buf, 0, k); n += k; onBytes.read(n); }
                }
                if (n == 0) return -1;
                File dest = new File(dir, name);
                dest.delete();
                return tmp.renameTo(dest) ? n : -1;
            } finally {
                c.disconnect();
            }
        } catch (Exception e) {
            return -1;
        } finally {
            tmp.delete();
        }
    }

    private static String read(InputStream in) throws java.io.IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[16384];
        for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
        return out.toString("UTF-8");
    }
}
