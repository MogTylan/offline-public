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
import java.util.regex.Matcher;
import java.util.regex.Pattern;

// Taux de change de référence de la Banque centrale européenne (1 euro = x devise) : téléchargés
// une fois, à la demande, puis gardés sur le téléphone pour convertir hors ligne.
final class Rates {
    private static final String ECB = "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml";
    private static final Pattern TIME = Pattern.compile("time=['\"](\\d{4}-\\d{2}-\\d{2})['\"]");
    private static final Pattern RATE = Pattern.compile("currency=['\"]([A-Z]{3})['\"]\\s+rate=['\"]([0-9.]+)['\"]");

    private final Activity activity;
    private final WebView web;
    private final SharedPreferences prefs;

    Rates(Activity activity, WebView web) {
        this.activity = activity;
        this.web = web;
        prefs = activity.getSharedPreferences("monnaies", Context.MODE_PRIVATE);
    }

    @JavascriptInterface
    public String load() {
        return prefs.getString("data", "");
    }

    // Premier téléchargement automatique : seulement si aucun taux n'a encore été enregistré.
    void prefetch() {
        if (load().isEmpty()) refresh();
    }

    @JavascriptInterface
    public void refresh() {
        new Thread(() -> {
            try {
                String xml = get(ECB);
                JSONObject rates = new JSONObject();
                Matcher m = RATE.matcher(xml);
                while (m.find()) rates.put(m.group(1), Double.parseDouble(m.group(2)));
                if (rates.length() == 0) throw new Exception("vide");
                Matcher t = TIME.matcher(xml);
                JSONObject o = new JSONObject();
                o.put("at", System.currentTimeMillis());
                o.put("date", t.find() ? t.group(1) : "");
                o.put("rates", rates);
                prefs.edit().putString("data", o.toString()).apply();
                reply(o.toString());
            } catch (Exception e) {
                reply("{\"error\":\"reseau\"}");
            }
        }).start();
    }

    private void reply(String json) {
        activity.runOnUiThread(() -> web.evaluateJavascript("window.onRates&&onRates(" + json + ")", null));
    }

    private static String get(String url) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(8000);
        c.setReadTimeout(15000);
        try (InputStream in = c.getInputStream()) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
            return out.toString("UTF-8");
        } finally {
            c.disconnect();
        }
    }
}
