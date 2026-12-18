package fr.offline.manuelsurvie;

import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.BufferedInputStream;
import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.RandomAccessFile;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.zip.GZIPInputStream;

// Cartes hors ligne : un fichier par département et par calque (« 38-plan.otiles »), dans files/cartes/.
// Format décrit dans tools/build-cartes.mjs. Un téléchargement interrompu reprend où il s'était arrêté.
final class Cartes {
    private static final String BASE = "https://github.com/technomade-pro/offline-public/releases/download/cartes-2/";
    private final MainActivity activity;
    private final WebView web;
    private final File dir;
    private final Map<String, Lecteur> ouverts = new ConcurrentHashMap<>();
    private final Map<String, long[]> encours = new ConcurrentHashMap<>();
    private final Set<String> arrets = ConcurrentHashMap.newKeySet();

    Cartes(MainActivity activity, WebView web) {
        this.activity = activity;
        this.web = web;
        dir = new File(activity.getFilesDir(), "cartes");
        dir.mkdirs();
        // Un début de fichier de l'ancienne série (cartes-1) ne peut pas être repris sur la nouvelle.
        File serie = new File(dir, ".serie2");
        if (!serie.exists()) {
            File[] l = dir.listFiles((d, n) -> n.endsWith(".part"));
            if (l != null) for (File x : l) x.delete();
            try { serie.createNewFile(); } catch (Exception ignored) { }
        }
    }

    // Cartes de département, langues de l'outil Traduction (trad-fren…, 2.0.29), dictionnaires (dico-en…, 2.0.36) et
    // réseaux de l'énergie (energie, 2.56, tools/build-energie.mjs) et moteurs WASM (moteur-trad, moteur-ocr, 2.56,
    // tools/build-moteurs.mjs).
    private static boolean valide(String n) { return n != null && (n.matches("[0-9][0-9AB]{1,2}-(plan|courbes|photo|lieux|adresses)") || n.matches("trad-[a-z]{4,6}") || n.matches("dico-[a-z]{2}") || n.equals("energie") || n.matches("moteur-(trad|ocr)")); }

    // { libre: octets, fichiers: { nom: taille }, partiels: { nom: taille }, encours: { nom: [reçu, total] } }
    @JavascriptInterface
    public String etat() {
        JSONObject o = new JSONObject();
        try {
            JSONObject f = new JSONObject(), p = new JSONObject(), e = new JSONObject();
            File[] l = dir.listFiles();
            if (l != null) for (File x : l) {
                String n = x.getName();
                if (n.endsWith(".otiles")) f.put(n.substring(0, n.length() - 7), x.length());
                else if (n.endsWith(".part")) p.put(n.substring(0, n.length() - 5), x.length());
            }
            for (Map.Entry<String, long[]> j : encours.entrySet()) e.put(j.getKey(), new JSONArray().put(j.getValue()[0]).put(j.getValue()[1]));
            o.put("libre", dir.getUsableSpace());
            o.put("fichiers", f);
            o.put("partiels", p);
            o.put("encours", e);
        } catch (Exception ignored) { }
        return o.toString();
    }

    // La page reçoit onCartes(nom, reçu, total, état) ; état : « run », « done », « error » ou « stop ».
    @JavascriptInterface
    public void telecharger(String nom) {
        if (!valide(nom) || encours.containsKey(nom)) return;
        long[] job = { 0, 0 };
        encours.put(nom, job);
        arrets.remove(nom);
        new Thread(() -> charge(nom, job)).start();
    }

    private void charge(String nom, long[] job) {
        File part = new File(dir, nom + ".part");
        String fin = "error";
        HttpURLConnection c = null;
        try {
            long deja = part.length();
            c = (HttpURLConnection) new URL(BASE + nom + ".otiles").openConnection();
            c.setConnectTimeout(20000);
            c.setReadTimeout(60000);
            c.setRequestProperty("User-Agent", "Offline");
            if (deja > 0) c.setRequestProperty("Range", "bytes=" + deja + "-");
            int code = c.getResponseCode();
            if (code == 200) deja = 0;
            else if (code != 206) throw new java.io.IOException("HTTP " + code);
            long total = deja + c.getContentLengthLong();
            job[0] = deja;
            job[1] = total;
            byte[] b = new byte[65536];
            long dernier = 0;
            try (InputStream in = c.getInputStream(); FileOutputStream out = new FileOutputStream(part, code == 206)) {
                for (int n; (n = in.read(b)) > 0; ) {
                    if (arrets.contains(nom)) { fin = "stop"; return; }
                    out.write(b, 0, n);
                    job[0] += n;
                    long t = System.currentTimeMillis();
                    if (t - dernier > 250) { dernier = t; signal(nom, job, "run"); }
                }
            }
            if (job[0] != total || !entete(part)) { part.delete(); return; }
            ferme(nom);
            File f = new File(dir, nom + ".otiles");
            f.delete();
            if (part.renameTo(f)) fin = "done";
        } catch (Exception ignored) {
        } finally {
            if (c != null) c.disconnect();
            encours.remove(nom);
            signal(nom, job, fin);
        }
    }

    // La page reçoit onCartesVerif({ tailles: { nom: taille en ligne } }), ou null sans réponse du serveur.
    @JavascriptInterface
    public void verifier() { new Thread(this::verifie).start(); }

    private void verifie() {
        String r = "null";
        try {
            JSONObject t = new JSONObject();
            File[] l = dir.listFiles((d, n) -> n.endsWith(".otiles"));
            if (l != null) for (File x : l) {
                String nom = x.getName().substring(0, x.getName().length() - 7);
                HttpURLConnection c = (HttpURLConnection) new URL(BASE + nom + ".otiles").openConnection();
                try {
                    c.setRequestMethod("HEAD");
                    c.setConnectTimeout(20000);
                    c.setReadTimeout(20000);
                    c.setRequestProperty("User-Agent", "Offline");
                    if (c.getResponseCode() == 200 && c.getContentLengthLong() > 0) t.put(nom, c.getContentLengthLong());
                } finally { c.disconnect(); }
            }
            r = new JSONObject().put("tailles", t).toString();
        } catch (Exception ignored) { }
        String js = "window.onCartesVerif&&onCartesVerif(" + r + ")";
        activity.runOnUiThread(() -> web.evaluateJavascript(js, null));
    }

    // Recherche hors ligne dans les index des départements ; la page reçoit onCartesCherche(id, résultats).
    private volatile int derniereQ;

    @JavascriptInterface
    public void chercher(int id, String q) {
        derniereQ = id;
        new Thread(() -> cherche(id, q)).start();
    }

    private static String norme(String s) {
        String t = s.toLowerCase(Locale.FRENCH).replace("œ", "oe").replace("æ", "ae");
        return Normalizer.normalize(t, Normalizer.Form.NFD).replaceAll("\\p{M}", "").replaceAll("[^a-z0-9]+", " ").trim();
    }

    private void cherche(int id, String q) {
        JSONArray sortie = new JSONArray();
        try {
            String texte = norme(q);
            if (!texte.isEmpty()) {
                String[] t = texte.split(" ");
                String num = null;
                int d = 0;
                if (t.length > 1 && t[0].matches("\\d+[a-z]?")) {
                    num = t[0];
                    d = 1;
                    if (t.length > 2 && t[1].matches("bis|ter|quater")) { num += t[1]; d = 2; }
                }
                String[] mots = Arrays.copyOfRange(t, d, t.length);
                List<Object[]> trouves = new ArrayList<>();
                File[] l = dir.listFiles((x, n) -> n.endsWith("-lieux.otiles") || n.endsWith("-adresses.otiles"));
                if (l != null) for (File f : l) parcourt(f, f.getName().endsWith("-adresses.otiles"), id, mots, num, trouves);
                if (id != derniereQ) return;
                trouves.sort((a, b) -> Integer.compare((Integer) a[0], (Integer) b[0]));
                for (int i = 0; i < Math.min(30, trouves.size()); i++) sortie.put(resultat((String) trouves.get(i)[1], (Boolean) trouves.get(i)[2], num));
            }
        } catch (Exception ignored) { }
        if (id != derniereQ) return;
        String js = "window.onCartesCherche&&onCartesCherche(" + id + "," + sortie + ")";
        activity.runOnUiThread(() -> web.evaluateJavascript(js, null));
    }

    private void parcourt(File f, boolean adresse, int id, String[] mots, String num, List<Object[]> trouves) throws Exception {
        try (FileInputStream in = new FileInputStream(f)) {
            long saut = 36;
            while (saut > 0) saut -= in.skip(saut);
            BufferedReader r = new BufferedReader(new InputStreamReader(new GZIPInputStream(new BufferedInputStream(in, 65536)), StandardCharsets.UTF_8), 65536);
            int n = 0;
            for (String ligne; (ligne = r.readLine()) != null; ) {
                if ((++n & 1023) == 0 && id != derniereQ) return;
                int tab = ligne.indexOf('\t');
                if (tab < 0) continue;
                String h = " " + ligne.substring(0, tab);
                boolean ok = true;
                for (String m : mots) if (!h.contains(" " + m)) { ok = false; break; }
                if (!ok || trouves.size() >= 20000) continue;
                int rang = adresse ? (num != null ? 0 : 5) : (num != null ? 6 : ligne.charAt(ligne.length() - 1) - '0');
                trouves.add(new Object[] { 100 * rang + (h.startsWith(" " + mots[0]) ? 0 : 50) + Math.min(h.length(), 49), ligne, adresse });
            }
        }
    }

    private static JSONObject resultat(String ligne, boolean adresse, String num) throws Exception {
        String[] c = ligne.split("\t", -1);
        JSONObject o = new JSONObject();
        if (!adresse) {
            o.put("t", c[1]).put("k", Integer.parseInt(c[4])).put("a", Double.parseDouble(c[2])).put("o", Double.parseDouble(c[3])).put("z", 14);
            return o;
        }
        int lat = Integer.parseInt(c[4]), lon = Integer.parseInt(c[5]);
        String titre = c[1];
        if (num != null) for (String p : c[6].split(";")) if (p.startsWith(num + ",")) {
            String[] v = p.split(",");
            lat += Integer.parseInt(v[1]);
            lon += Integer.parseInt(v[2]);
            titre = num + " " + c[1];
            break;
        }
        o.put("t", titre).put("s", c[3] + " " + c[2]).put("a", lat / 1e5).put("o", lon / 1e5).put("z", 16);
        return o;
    }

    private static boolean entete(File f) throws Exception {
        try (RandomAccessFile r = new RandomAccessFile(f, "r")) {
            byte[] m = new byte[4];
            r.readFully(m);
            return m[0] == 'O' && m[1] == 'T' && m[2] == 'I' && m[3] == 'L';
        }
    }

    private void signal(String nom, long[] job, String etat) {
        String js = "window.onCartes&&onCartes(" + JSONObject.quote(nom) + "," + job[0] + "," + job[1] + ",'" + etat + "')";
        activity.runOnUiThread(() -> web.evaluateJavascript(js, null));
    }

    @JavascriptInterface
    public void annuler(String nom) { if (valide(nom)) arrets.add(nom); }

    @JavascriptInterface
    public void supprimer(String nom) {
        if (!valide(nom)) return;
        arrets.add(nom);
        ferme(nom);
        new File(dir, nom + ".otiles").delete();
        if (!encours.containsKey(nom)) new File(dir, nom + ".part").delete();
    }

    private void ferme(String nom) {
        Lecteur l = ouverts.remove(nom);
        if (l != null) l.ferme();
    }

    // Tuile en base64 (décompressée), ou chaîne vide si aucun département téléchargé ne la contient.
    @JavascriptInterface
    public String tuile(String calque, int z, int x, int y) {
        File[] l = dir.listFiles((d, n) -> n.endsWith("-" + calque + ".otiles"));
        if (l == null) return "";
        long cle = ((long) z << 40) | ((long) x << 20) | y;
        for (File f : l) {
            try {
                String nom = f.getName().substring(0, f.getName().length() - 7);
                Lecteur r = ouverts.get(nom);
                if (r == null) { r = new Lecteur(f); ouverts.put(nom, r); }
                byte[] b = r.lit(cle);
                if (b != null) return Base64.encodeToString(b, Base64.NO_WRAP);
            } catch (Exception ignored) { }
        }
        return "";
    }

    // Entrée i d'un fichier précis (dictionnaire, 2.0.36) en base64 (décompressée), ou chaîne vide.
    @JavascriptInterface
    public String entree(String nom, int i) {
        if (!valide(nom)) return "";
        File f = new File(dir, nom + ".otiles");
        if (!f.exists()) return "";
        try {
            Lecteur r = ouverts.get(nom);
            if (r == null) { r = new Lecteur(f); ouverts.put(nom, r); }
            byte[] b = r.lit(i);
            return b == null ? "" : Base64.encodeToString(b, Base64.NO_WRAP);
        } catch (Exception e) {
            return "";
        }
    }

    // Zoom le plus fin commun à tous les départements téléchargés pour ce calque (0 si aucun) : la carte ne zoome
    // au-delà du zoom 14 avec ses propres données que si chaque département les a, sinon un département resterait blanc.
    @JavascriptInterface
    public int zoomMax(String calque) {
        File[] l = dir.listFiles((d, n) -> n.endsWith("-" + calque + ".otiles"));
        if (l == null) return 0;
        int min = 0;
        for (File f : l) {
            try {
                String nom = f.getName().substring(0, f.getName().length() - 7);
                Lecteur r = ouverts.get(nom);
                if (r == null) { r = new Lecteur(f); ouverts.put(nom, r); }
                int z = r.zmax();
                if (min == 0 || z < min) min = z;
            } catch (Exception ignored) { }
        }
        return min;
    }

    // Fichier embarqué de la carte (style, icônes, polices) ou de l'OCR (moteur, langues), en base64.
    @JavascriptInterface
    public String asset(String chemin) {
        if (chemin == null || !(chemin.startsWith("carte/") || chemin.startsWith("ocr/")) || chemin.contains("..")) return "";
        try (InputStream in = activity.getAssets().open("www/" + chemin)) {
            return Base64.encodeToString(tout(in), Base64.NO_WRAP);
        } catch (Exception e) {
            return "";
        }
    }

    // Carte seule : barres d'Android masquées, y compris en portrait.
    @JavascriptInterface
    public void pleinEcran(boolean oui) { activity.runOnUiThread(() -> activity.setCartePleinEcran(oui)); }

    private static byte[] tout(InputStream in) throws Exception {
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        byte[] b = new byte[16384];
        for (int n; (n = in.read(b)) > 0; ) o.write(b, 0, n);
        return o.toByteArray();
    }

    private static final class Lecteur {
        private final RandomAccessFile f;
        private final ByteBuffer index;
        private final int nombre;
        private final boolean gzip;

        Lecteur(File file) throws Exception {
            f = new RandomAccessFile(file, "r");
            byte[] h = new byte[16];
            f.readFully(h);
            ByteBuffer e = ByteBuffer.wrap(h);
            if (e.getInt(0) != 0x4F54494C) throw new java.io.IOException("format");
            nombre = e.getInt(8);
            gzip = (e.getInt(12) & 1) != 0;
            byte[] i = new byte[nombre * 20];
            f.readFully(i);
            index = ByteBuffer.wrap(i);
        }

        synchronized byte[] lit(long cle) throws Exception {
            int a = 0, b = nombre - 1;
            while (a <= b) {
                int m = (a + b) >>> 1;
                long k = index.getLong(m * 20);
                if (k < cle) a = m + 1;
                else if (k > cle) b = m - 1;
                else {
                    byte[] d = new byte[index.getInt(m * 20 + 16)];
                    f.seek(index.getLong(m * 20 + 8));
                    f.readFully(d);
                    if (!gzip) return d;
                    try (InputStream in = new GZIPInputStream(new ByteArrayInputStream(d))) { return tout(in); }
                }
            }
            return null;
        }

        // Clés triées (z << 40 | x << 20 | y) : la dernière porte le zoom le plus fin du fichier.
        int zmax() { return nombre > 0 ? (int) (index.getLong((nombre - 1) * 20) >>> 40) : 0; }

        synchronized void ferme() { try { f.close(); } catch (Exception ignored) { } }
    }
}
