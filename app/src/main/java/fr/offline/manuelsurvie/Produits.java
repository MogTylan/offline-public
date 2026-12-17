package fr.offline.manuelsurvie;

import android.app.Activity;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.FileNotFoundException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

// Stock (2.0.32) : nom, marque et catégories d'un produit d'après son code-barres, demandés à Open Food Facts
// (données ODbL) quand la page le demande et qu'il y a du réseau. Seul le code-barres est envoyé.
// Réponse : window.onProduit({ code, nom, marque, qte, cats: [...] }), { code, absent: true } ou { code, error: 'reseau' }.
final class Produits {
    private static final String API = "https://world.openfoodfacts.org/api/v2/product/";
    private static final String FIELDS = "product_name_fr,product_name,generic_name_fr,brands,quantity,categories_tags";

    private final Activity activity;
    private final WebView web;

    Produits(Activity activity, WebView web) {
        this.activity = activity;
        this.web = web;
    }

    @JavascriptInterface
    public void chercher(String code) {
        // Code invalide : réponse « inconnu » tout de suite (la page attendait sinon une réponse qui ne venait jamais).
        if (code == null || !code.matches("\\d{8,14}")) {
            String json = "{\"code\":" + JSONObject.quote(code == null ? "" : code) + ",\"absent\":true}";
            activity.runOnUiThread(() -> web.evaluateJavascript("window.onProduit&&onProduit(" + json + ")", null));
            return;
        }
        new Thread(() -> {
            JSONObject o = new JSONObject();
            try {
                o.put("code", code);
                String body = get(API + code + ".json?fields=" + FIELDS, Updater.versionName(activity));
                JSONObject r = body == null ? null : new JSONObject(body);
                JSONObject p = r == null || r.optInt("status") != 1 ? null : r.optJSONObject("product");
                if (p == null) {
                    o.put("absent", true);
                } else {
                    String nom = first(p, "product_name_fr", "product_name", "generic_name_fr");
                    o.put("nom", nom);
                    o.put("marque", p.optString("brands", "").split(",")[0].trim());
                    o.put("qte", p.optString("quantity", "").trim());
                    JSONArray cats = p.optJSONArray("categories_tags");
                    o.put("cats", cats == null ? new JSONArray() : cats);
                    if (nom.isEmpty()) o.put("absent", true);
                }
            } catch (Exception e) {
                try { o.put("error", "reseau"); } catch (Exception ignored) { }
            }
            String json = o.toString();
            activity.runOnUiThread(() -> web.evaluateJavascript("window.onProduit&&onProduit(" + json + ")", null));
        }).start();
    }

    private static String first(JSONObject p, String... keys) {
        for (String k : keys) {
            String v = p.optString(k, "").trim();
            if (!v.isEmpty()) return v;
        }
        return "";
    }

    // null : produit inconnu (404).
    private static String get(String url, String version) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(8000);
        c.setReadTimeout(15000);
        // Open Food Facts demande un User-Agent qui nomme l'application.
        c.setRequestProperty("User-Agent", "Offline-Android/" + version);
        try (InputStream in = c.getInputStream()) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
            return out.toString("UTF-8");
        } catch (FileNotFoundException e) {
            return null;
        } finally {
            c.disconnect();
        }
    }
}
