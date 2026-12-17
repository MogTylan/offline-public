package fr.offline.manuelsurvie;

import android.content.Context;
import android.content.SharedPreferences;
import android.webkit.JavascriptInterface;

import org.json.JSONArray;
import org.json.JSONObject;

// Historique des notifications (2.0.42) : chaque notification d'Offline (annonces, veille, météo, rappels,
// suivi, mise à jour) y est gardée, la plus récente en premier, 200 au plus. Lu par la page Réglages ›
// Notifications › Historique. Rien ne quitte le téléphone.
final class Historique {
    private static final int MAX = 200;

    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences("historique", Context.MODE_PRIVATE); }

    // type : clé du réglage (annonces, veille, meteo, rappels, suivi, maj) ; hash : page ouverte par un appui.
    static synchronized void ajoute(Context c, String type, String titre, String texte, String hash) {
        try {
            JSONArray old = new JSONArray(prefs(c).getString("liste", "[]")), out = new JSONArray();
            out.put(new JSONObject().put("at", System.currentTimeMillis()).put("type", type)
                    .put("titre", titre == null ? "" : titre).put("texte", texte == null ? "" : texte).put("hash", hash == null ? "" : hash));
            for (int i = 0; i < old.length() && out.length() < MAX; i++) out.put(old.get(i));
            prefs(c).edit().putString("liste", out.toString()).apply();
        } catch (Exception ignored) { }
    }

    static final class Bridge {
        private final Context ctx;
        Bridge(Context ctx) { this.ctx = ctx; }

        @JavascriptInterface
        public String liste() { return prefs(ctx).getString("liste", "[]"); }

        @JavascriptInterface
        public void vider() { prefs(ctx).edit().remove("liste").apply(); }
    }
}
