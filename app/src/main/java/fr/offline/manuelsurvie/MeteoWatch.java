package fr.offline.manuelsurvie;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.ConnectivityManager;
import android.net.NetworkCapabilities;

import org.json.JSONArray;
import org.json.JSONObject;

import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.Calendar;
import java.util.Locale;

// Veille météo (2.0.6), toutes les heures, même app fermée et sans réseau : lit les prévisions heure par heure
// déjà téléchargées (Weather, « Ma position ») et prévient d'un changement proche, avec les mêmes règles que la
// pastille de l'accueil (meteoChange dans app.js) :
// - pluie qui commence dans les 3 heures, alors qu'il fait sec (pas entre 22 h et 7 h) ;
// - fin de la pluie dans les 2 heures, suivie d'au moins 2 heures sèches (pas entre 22 h et 7 h) ;
// - orage, neige, verglas ou rafales de 60 km/h et plus dans les 6 heures (de jour comme de nuit).
// Une seule notification par épisode. Avec internet, les prévisions de plus de 3 heures sont rafraîchies au même
// endroit (pas de demande de position en arrière-plan). Thèmes coupables dans Réglages › Notifications (Notifs).
public class MeteoWatch extends JobService {
    private static final int JOB_ID = 44;
    private static final String CHANNEL = "meteo";
    private static final String[][] DANGER = { { "orage", "Orage" }, { "neige", "Neige" }, { "verglas", "Verglas" }, { "rafales", "Rafales" } };

    static void schedule(Context ctx) {
        JobScheduler js = ctx.getSystemService(JobScheduler.class);
        if (js.getPendingJob(JOB_ID) != null) return;
        js.schedule(new JobInfo.Builder(JOB_ID, new ComponentName(ctx, MeteoWatch.class))
                .setPeriodic(60 * 60 * 1000)
                .setPersisted(true)
                .build());
    }

    @Override
    public boolean onStartJob(JobParameters p) {
        new Thread(() -> {
            try { check(this, System.currentTimeMillis()); } catch (Exception ignored) { }
            jobFinished(p, false);
        }).start();
        return true;
    }

    @Override public boolean onStopJob(JobParameters p) { return true; }

    // Même classement que WX_KIND (app.js) : code WMO, et pluie probable à plus de 50 % avec au moins 0,2 mm.
    private static String kind(int c, double pp, double pr) {
        if (c >= 95) return "orage";
        if ((c >= 71 && c <= 77) || c == 85 || c == 86) return "neige";
        if (c == 56 || c == 57 || c == 66 || c == 67) return "verglas";
        if ((c >= 51 && c <= 65) || (c >= 80 && c <= 82)) return "pluie";
        if (c == 45 || c == 48) return "brouillard";
        return pp > 50 && pr >= 0.2 ? "pluie" : c <= 1 ? "soleil" : "nuages";
    }

    static void check(Context c, long now) throws Exception {
        boolean pluieOn = Notifs.on(c, "meteo_pluie"), finOn = Notifs.on(c, "meteo_fin"), dangerOn = Notifs.on(c, "meteo_danger");
        if (!pluieOn && !finOn && !dangerOn) return;
        SharedPreferences meteo = c.getSharedPreferences("meteo", Context.MODE_PRIVATE);
        String raw = meteo.getString("data", "");
        if (raw.isEmpty()) return;
        JSONObject saved = new JSONObject(raw), d = saved.getJSONObject("data");
        // Prévisions de plus de 3 heures, internet disponible : rafraîchies pour la même position.
        if (now - saved.optLong("at") > 3 * 3600e3 && online(c)) {
            try {
                String url = String.format(Locale.US, Weather.API, d.getDouble("latitude"), d.getDouble("longitude"));
                JSONObject o = new JSONObject();
                o.put("at", now);
                o.put("data", new JSONObject(Weather.get(url)));
                meteo.edit().putString("data", o.toString()).apply();
                d = o.getJSONObject("data");
            } catch (Exception ignored) { }
        }
        JSONObject h = d.getJSONObject("hourly");
        JSONArray time = h.getJSONArray("time"), code = h.getJSONArray("weather_code");
        JSONArray pp = h.optJSONArray("precipitation_probability"), pr = h.optJSONArray("precipitation"), gust = h.optJSONArray("wind_gusts_10m");
        ZoneOffset off = ZoneOffset.ofTotalSeconds(d.optInt("utc_offset_seconds", 0));
        int n = time.length(), i0 = -1;
        long[] t = new long[n];
        for (int i = 0; i < n; i++) {
            t[i] = LocalDateTime.parse(time.getString(i)).toEpochSecond(off) * 1000;
            if (i0 < 0 && t[i] > now - 3600e3) i0 = i;
        }
        if (i0 < 0) return;
        int end = Math.min(n, i0 + 7);
        String[] k = new String[end];
        double[] g = new double[end];
        for (int i = i0; i < end; i++) {
            k[i] = kind(code.optInt(i), pp == null ? 0 : pp.optDouble(i, 0), pr == null ? 0 : pr.optDouble(i, 0));
            g[i] = gust == null ? 0 : gust.optDouble(i, 0);
        }
        SharedPreferences sp = c.getSharedPreferences("meteowatch", Context.MODE_PRIVATE);
        Calendar cal = Calendar.getInstance();
        cal.setTimeInMillis(now);
        int hour = cal.get(Calendar.HOUR_OF_DAY);
        // Phénomènes dangereux dans les 6 heures.
        if (dangerOn) for (int di = 0; di < DANGER.length; di++) {
            String[] dg = DANGER[di];
            int j = -1;
            double max = 0;
            for (int i = i0; i < end; i++) {
                boolean v = dg[0].equals("rafales") ? g[i] >= 60 : dg[0].equals(k[i]);
                if (v) { if (j < 0) j = i; max = Math.max(max, g[i]); }
            }
            if (j < 0 || sp.getLong(dg[0], 0) == t[j]) continue;
            String nom = dg[0].equals("rafales") ? String.format(Locale.FRANCE, "Rafales %d km/h", Math.round(max)) : dg[1];
            notify(c, 600 + di, nom + (t[j] <= now ? " en ce moment" : " " + dans(t[j], now)));
            sp.edit().putLong(dg[0], t[j]).apply();
        }
        // Pluie qui commence dans les 3 heures, alors qu'il fait sec ; pas la nuit.
        if (pluieOn && !"pluie".equals(k[i0]) && hour >= 7 && hour < 22) {
            int j = -1;
            for (int i = i0 + 1; i < Math.min(end, i0 + 4); i++) if ("pluie".equals(k[i])) { j = i; break; }
            if (j >= 0 && sp.getLong("pluie", 0) != t[j]) {
                int f = j;
                while (f < end && "pluie".equals(k[f])) f++;
                String fin = f < end ? String.format(Locale.FRANCE, " (de %d h à %d h)", heure(t[j]), heure(t[f])) : String.format(Locale.FRANCE, " (à partir de %d h)", heure(t[j]));
                notify(c, 650, "Pluie " + dans(t[j], now) + fin);
                sp.edit().putLong("pluie", t[j]).apply();
            }
        }
        // Fin de la pluie dans les 2 heures : il pleut, puis au moins 2 heures sèches ; pas la nuit.
        if (finOn && "pluie".equals(k[i0]) && hour >= 7 && hour < 22) {
            int f = -1;
            for (int i = i0 + 1; i < Math.min(end, i0 + 3); i++) if (!"pluie".equals(k[i])) { f = i; break; }
            if (f >= 0 && f + 1 < end && !"pluie".equals(k[f + 1]) && sp.getLong("fin", 0) != t[f]) {
                notify(c, 651, "Fin de la pluie " + dans(t[f], now) + String.format(Locale.FRANCE, " (vers %d h)", heure(t[f])));
                sp.edit().putLong("fin", t[f]).apply();
            }
        }
    }

    private static String dans(long t, long now) { return "dans " + Math.max(1, Math.round((t - now) / 3600e3)) + " h"; }

    private static int heure(long t) { Calendar c = Calendar.getInstance(); c.setTimeInMillis(t); return c.get(Calendar.HOUR_OF_DAY); }

    private static boolean online(Context c) {
        ConnectivityManager cm = c.getSystemService(ConnectivityManager.class);
        NetworkCapabilities nc = cm == null ? null : cm.getNetworkCapabilities(cm.getActiveNetwork());
        return nc != null && nc.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
    }

    private static void notify(Context c, int id, String text) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel(CHANNEL, "Prévisions météo", NotificationManager.IMPORTANCE_HIGH));
        Intent open = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP).putExtra("hash", "#/meteo");
        PendingIntent tap = PendingIntent.getActivity(c, 30, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification n = new Notification.Builder(c, CHANNEL)
                .setSmallIcon(R.drawable.ic_notif)
                .setContentTitle("Offline · Météo")
                .setContentText(text)
                .setContentIntent(tap)
                .setAutoCancel(true)
                .build();
        try { nm.notify(id, n); } catch (SecurityException ignored) { }
        Historique.ajoute(c, "meteo", "Météo", text, "#/meteo");
    }
}
