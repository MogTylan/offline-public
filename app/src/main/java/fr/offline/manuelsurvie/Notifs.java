package fr.offline.manuelsurvie;

import android.app.Activity;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import android.webkit.JavascriptInterface;

import org.json.JSONObject;

// Réglages des notifications (2.0.6), par thème, lus par les tâches de fond (veille, météo, rappels, suivi,
// mise à jour) : chaque thème est activé par défaut, l'utilisateur les coupe dans Réglages › Notifications.
// La notification permanente d'une trace ou d'un suivi en cours reste imposée par Android.
final class Notifs {
    static final String[] KEYS = { "annonces", "veille", "meteo_pluie", "meteo_fin", "meteo_danger", "rappels", "suivi", "maj", "maj_dispo" };

    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences("notifs", Context.MODE_PRIVATE); }

    static boolean on(Context c, String key) { return prefs(c).getBoolean(key, true); }

    static final class Bridge {
        private final Activity activity;
        Bridge(Activity activity) { this.activity = activity; }

        // { veille: true, meteo_pluie: true, …, permis: true } ; permis : Android autorise les notifications.
        @JavascriptInterface
        public String get() {
            JSONObject o = new JSONObject();
            try {
                for (String k : KEYS) o.put(k, on(activity, k));
                o.put("permis", Build.VERSION.SDK_INT < 33
                        || activity.checkSelfPermission("android.permission.POST_NOTIFICATIONS") == PackageManager.PERMISSION_GRANTED);
            } catch (Exception ignored) { }
            return o.toString();
        }

        // Activer un thème demande l'autorisation des notifications si Android ne l'a pas encore donnée.
        @JavascriptInterface
        public void set(String key, boolean value) {
            prefs(activity).edit().putBoolean(key, value).apply();
            if (value && Build.VERSION.SDK_INT >= 33
                    && activity.checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED)
                activity.runOnUiThread(() -> activity.requestPermissions(new String[] { "android.permission.POST_NOTIFICATIONS" }, 9));
            if (key.startsWith("meteo")) MeteoWatch.schedule(activity);
        }
    }
}
