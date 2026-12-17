package fr.offline.manuelsurvie;

import android.app.Activity;
import android.net.Uri;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Locale;

// Adresse → coordonnées et coordonnées → adresse, avec le service de géocodage officiel de la
// Base Adresse Nationale (Géoplateforme de l'IGN). France uniquement, connexion nécessaire.
final class Geo {
    private static final String API = "https://data.geopf.fr/geocodage/";
    private final Activity activity;
    private final WebView web;

    Geo(Activity activity, WebView web) {
        this.activity = activity;
        this.web = web;
    }

    @JavascriptInterface
    public void search(String q) {
        fetch(API + "search?limit=5&q=" + Uri.encode(q));
    }

    @JavascriptInterface
    public void reverse(double lat, double lon) {
        fetch(String.format(Locale.US, API + "reverse?limit=1&lat=%.6f&lon=%.6f", lat, lon));
    }

    // Altitudes du terrain (modèle de relief RGE ALTI de l'IGN) pour une liste de points, en une demande.
    @JavascriptInterface
    public void elevations(String lons, String lats) {
        new Thread(() -> {
            String json;
            try {
                HttpURLConnection c = (HttpURLConnection) new URL("https://data.geopf.fr/altimetrie/1.0/calcul/alti/rest/elevation.json").openConnection();
                c.setConnectTimeout(8000);
                c.setReadTimeout(20000);
                c.setRequestMethod("POST");
                c.setDoOutput(true);
                c.setRequestProperty("Content-Type", "application/json");
                String body = new org.json.JSONObject().put("lon", lons).put("lat", lats)
                        .put("resource", "ign_rge_alti_wld").put("zonly", "true").toString();
                c.getOutputStream().write(body.getBytes("UTF-8"));
                try (InputStream in = c.getInputStream()) {
                    ByteArrayOutputStream out = new ByteArrayOutputStream();
                    byte[] buf = new byte[8192];
                    for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
                    json = out.toString("UTF-8");
                } finally {
                    c.disconnect();
                }
            } catch (Exception e) {
                json = "{\"error\":\"reseau\"}";
            }
            String r = json;
            activity.runOnUiThread(() -> web.evaluateJavascript("window.onElev&&onElev(" + r + ")", null));
        }).start();
    }

    private void fetch(String url) {
        new Thread(() -> {
            String json;
            try {
                HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
                c.setConnectTimeout(8000);
                c.setReadTimeout(15000);
                try (InputStream in = c.getInputStream()) {
                    ByteArrayOutputStream out = new ByteArrayOutputStream();
                    byte[] buf = new byte[8192];
                    for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
                    json = out.toString("UTF-8");
                } finally {
                    c.disconnect();
                }
            } catch (Exception e) {
                json = "{\"error\":\"reseau\"}";
            }
            String r = json;
            activity.runOnUiThread(() -> web.evaluateJavascript("window.onGeo&&onGeo(" + r + ")", null));
        }).start();
    }
}
