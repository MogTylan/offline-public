package fr.offline.manuelsurvie;

import android.app.Activity;
import android.content.SharedPreferences;
import android.net.Uri;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Locale;

// Lieux utiles autour de soi (eau, secours, abris, ravitaillement), tirés d'OpenStreetMap par le service
// Overpass : téléchargés une fois dans un rayon de 15 km, puis gardés sur le téléphone pour être lus hors ligne.
// Données © contributeurs OpenStreetMap, licence ODbL.
final class Places {
    static final int RADIUS = 15000;
    private static final String[] SERVERS = {
            "https://overpass-api.de/api/interpreter",
    };
    // Une ligne par lieu : type|lat|lon|amenity|natural|emergency|tourism|shop|shelter_type|name|brand|opening_hours|school:FR|place|addr:housenumber|addr:street|addr:city
    private static final String QUERY = "[out:csv(::type,::lat,::lon,amenity,natural,emergency,tourism,shop,shelter_type,name,brand,opening_hours,\"school:FR\",place,\"addr:housenumber\",\"addr:street\",\"addr:city\";false;\"|\")][timeout:60];("
            + "nwr[amenity~\"^(drinking_water|water_point|toilets|shower|hospital|pharmacy|doctors|police|fire_station|shelter|fuel|school|college|university)$\"](around:R,LAT,LON);"
            + "nwr[natural=spring](around:R,LAT,LON);"
            + "nwr[emergency~\"^(defibrillator|phone|assembly_point)$\"](around:R,LAT,LON);"
            + "nwr[tourism~\"^(alpine_hut|wilderness_hut|camp_site)$\"](around:R,LAT,LON);"
            + "nwr[shop~\"^(supermarket|bakery)$\"](around:R,LAT,LON);"
            // Villes et villages (1.75) : repères pour situer un lieu qui n'a pas d'adresse.
            + "node[place~\"^(city|town|village)$\"](around:R,LAT,LON););out center;";

    private final Activity activity;
    private final WebView web;
    private final Sensors sensors;
    private volatile boolean busy;

    Places(Activity activity, WebView web, Sensors sensors) {
        this.activity = activity;
        this.web = web;
        this.sensors = sensors;
    }

    // À l'ouverture de l'app : premier téléchargement, ou nouveau téléchargement si l'on est à plus de
    // 8 km du point du dernier, pour avoir toujours les lieux autour de soi hors ligne.
    // Seulement si la position est déjà autorisée (pas de demande d'autorisation au démarrage).
    void prefetch() {
        boolean allowed = activity.checkSelfPermission(android.Manifest.permission.ACCESS_COARSE_LOCATION)
                == android.content.pm.PackageManager.PERMISSION_GRANTED;
        if (!allowed || busy) return;
        sensors.withLocation(l -> {
            if (l == null) return;
            SharedPreferences p = prefs();
            if (file().exists() && p.contains("at")) {
                float[] d = new float[1];
                android.location.Location.distanceBetween(p.getFloat("lat", 0), p.getFloat("lon", 0), l.getLatitude(), l.getLongitude(), d);
                if (d[0] < 8000) return;
            }
            refresh(l.getLatitude(), l.getLongitude());
        });
    }

    private File file() { return new File(activity.getFilesDir(), "places.csv"); }
    private SharedPreferences prefs() { return activity.getSharedPreferences("places", Activity.MODE_PRIVATE); }

    // { at, lat, lon, r } du dernier téléchargement, ou chaîne vide.
    @JavascriptInterface
    public String meta() {
        SharedPreferences p = prefs();
        if (!p.contains("at") || !file().exists()) return "";
        return String.format(Locale.US, "{\"at\":%d,\"lat\":%.5f,\"lon\":%.5f,\"r\":%d}",
                p.getLong("at", 0), p.getFloat("lat", 0), p.getFloat("lon", 0), RADIUS);
    }

    @JavascriptInterface
    public String data() {
        try (InputStream in = new FileInputStream(file())) {
            return read(in);
        } catch (Exception e) {
            return "";
        }
    }

    // Téléchargement autour d'une position ; la page reçoit onPlacesData({ ok }) ou ({ error }).
    @JavascriptInterface
    public void refresh(double lat, double lon) {
        if (busy) return;
        busy = true;
        new Thread(() -> {
            String q = QUERY.replace("around:R,", "around:" + RADIUS + ",").replace("LAT", String.format(Locale.US, "%.5f", lat))
                    .replace("LON", String.format(Locale.US, "%.5f", lon));
            String csv = null;
            for (int attempt = 0; attempt < 2 && csv == null; attempt++) {
                for (String server : SERVERS) {
                    csv = post(server, "data=" + Uri.encode(q));
                    if (csv != null) break;
                }
            }
            boolean ok = false;
            if (csv != null) {
                try (FileOutputStream out = new FileOutputStream(file())) {
                    out.write(csv.getBytes("UTF-8"));
                    prefs().edit().putLong("at", System.currentTimeMillis())
                            .putFloat("lat", (float) lat).putFloat("lon", (float) lon).apply();
                    ok = true;
                } catch (Exception ignored) { }
            }
            busy = false;
            String r = ok ? "{\"ok\":true}" : "{\"error\":\"reseau\"}";
            activity.runOnUiThread(() -> web.evaluateJavascript("window.onPlacesData&&onPlacesData(" + r + ")", null));
        }).start();
    }

    private static String post(String server, String body) {
        try {
            HttpURLConnection c = (HttpURLConnection) new URL(server).openConnection();
            c.setConnectTimeout(10000);
            c.setReadTimeout(75000);
            c.setRequestMethod("POST");
            c.setDoOutput(true);
            c.setRequestProperty("User-Agent", "Offline (application Android)");
            c.setRequestProperty("Content-Type", "application/x-www-form-urlencoded");
            c.getOutputStream().write(body.getBytes("UTF-8"));
            try {
                if (c.getResponseCode() != 200) return null;
                try (InputStream in = c.getInputStream()) {
                    return read(in);
                }
            } finally {
                c.disconnect();
            }
        } catch (Exception e) {
            return null;
        }
    }

    private static String read(InputStream in) throws java.io.IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[16384];
        for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
        return out.toString("UTF-8");
    }
}
