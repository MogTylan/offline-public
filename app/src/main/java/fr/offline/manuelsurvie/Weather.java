package fr.offline.manuelsurvie;

import android.app.Activity;
import android.content.Context;
import android.content.SharedPreferences;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Locale;

// Prévisions météo : téléchargées une fois, à la demande, depuis Open-Meteo (gratuit, sans compte,
// données CC BY 4.0), puis gardées sur le téléphone pour être lues hors ligne.
final class Weather {
    static final String API = "https://api.open-meteo.com/v1/forecast?latitude=%.2f&longitude=%.2f"
            + "&hourly=temperature_2m,weather_code,precipitation_probability,precipitation,wind_speed_10m,wind_gusts_10m"
            + "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,"
            + "precipitation_probability_max,wind_speed_10m_max,wind_gusts_10m_max"
            + "&timezone=auto&forecast_days=7";

    private final Activity activity;
    private final WebView web;
    private final Sensors sensors;
    private final SharedPreferences prefs;

    Weather(Activity activity, WebView web, Sensors sensors) {
        this.activity = activity;
        this.web = web;
        this.sensors = sensors;
        prefs = activity.getSharedPreferences("meteo", Context.MODE_PRIVATE);
    }

    // Dernières prévisions enregistrées, ou chaîne vide.
    @JavascriptInterface
    public String load() {
        return prefs.getString("data", "");
    }

    // Premier téléchargement automatique : seulement s'il n'y a encore aucune prévision et que la
    // position est déjà autorisée (pas de demande d'autorisation au démarrage).
    void prefetch() {
        boolean allowed = activity.checkSelfPermission(android.Manifest.permission.ACCESS_COARSE_LOCATION)
                == android.content.pm.PackageManager.PERMISSION_GRANTED;
        if (load().isEmpty() && allowed) refresh();
    }

    @JavascriptInterface
    public void refresh() {
        sensors.withLocation(l -> {
            if (l == null) { reply("{\"error\":\"position\"}"); return; }
            new Thread(() -> {
                try {
                    String url = String.format(Locale.US, API, l.getLatitude(), l.getLongitude());
                    JSONObject o = new JSONObject();
                    o.put("at", System.currentTimeMillis());
                    o.put("data", new JSONObject(get(url)));
                    prefs.edit().putString("data", o.toString()).apply();
                    reply(o.toString());
                } catch (Exception e) {
                    reply("{\"error\":\"reseau\"}");
                }
            }).start();
        });
    }

    // Recherche d'une ville par son nom (service de noms de lieux d'Open-Meteo, données GeoNames).
    @JavascriptInterface
    public void places(String name) {
        new Thread(() -> {
            String r;
            try {
                r = get("https://geocoding-api.open-meteo.com/v1/search?count=6&language=fr&format=json&name="
                        + java.net.URLEncoder.encode(name, "UTF-8"));
            } catch (Exception e) {
                r = "{\"error\":\"reseau\"}";
            }
            String out = r;
            activity.runOnUiThread(() -> web.evaluateJavascript("window.onPlaces&&onPlaces(" + out + ")", null));
        }).start();
    }

    // Prévisions de plusieurs lieux en une demande (villes favorites, points d'un trajet).
    // lats et lons : listes séparées par des virgules ; la page reçoit { key, at, data } ou { key, error }.
    @JavascriptInterface
    public void many(String key, String lats, String lons) {
        new Thread(() -> {
            String r;
            try {
                String url = API.replace("latitude=%.2f&longitude=%.2f", "latitude=" + lats + "&longitude=" + lons);
                JSONObject o = new JSONObject();
                o.put("key", key);
                o.put("at", System.currentTimeMillis());
                String body = get(url);
                o.put("data", body.trim().startsWith("[") ? new org.json.JSONArray(body) : new org.json.JSONArray().put(new JSONObject(body)));
                r = o.toString();
            } catch (Exception e) {
                r = "{\"key\":" + JSONObject.quote(key) + ",\"error\":\"reseau\"}";
            }
            String out = r;
            activity.runOnUiThread(() -> web.evaluateJavascript("window.onWeatherMany&&onWeatherMany(" + out + ")", null));
        }).start();
    }

    private void reply(String json) {
        activity.runOnUiThread(() -> web.evaluateJavascript("window.onWeather&&onWeather(" + json + ")", null));
    }

    static String get(String url) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(8000);
        c.setReadTimeout(15000);
        try (InputStream in = c.getInputStream()) {
            if (c.getResponseCode() != 200) throw new Exception("HTTP " + c.getResponseCode());
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
            return out.toString("UTF-8");
        } finally {
            c.disconnect();
        }
    }
}
