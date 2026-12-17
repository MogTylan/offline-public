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
import android.webkit.JavascriptInterface;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

// Veille de l'Observatoire, même app fermée : toutes les heures (quand il y a internet), quelques petites
// requêtes donnent le niveau de l'électricité, des carburants, de l'eau et de la météo, avec les règles de
// l'Observatoire (sources/Observatoire.md). Un domaine qui monte en Vigilance (jaune), Alerte (orange) ou
// Critique (rouge) déclenche une notification (dès la Vigilance depuis la 1.60) ; « fin d'alerte » au retour
// en Vigilance, « retour à la normale » au retour en Normal (voir compare). Crues et rappels de produits ne sont vérifiés qu'à
// l'ouverture d'Offline (fichiers trop gros pour une vérification horaire) : les crues ne sont
// notifiées que par la page.
public class ObsWatch extends JobService {
    private static final int JOB_ID = 43;
    private static final String CHANNEL = "observatoire";
    static final String[][] DOMAINS = { { "elec", "Électricité" }, { "carbu", "Carburants" }, { "eau", "Eau" }, { "meteo", "Météo" }, { "crues", "Crues" } };
    private static final String[] LEVELS = { "Normal", "Vigilance", "Alerte", "Critique" };

    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences("obswatch", Context.MODE_PRIVATE); }

    // ---------- Pont vers la page ----------
    static final class Bridge {
        private final Context ctx;
        Bridge(Context ctx) { this.ctx = ctx; }

        // Département, commune et position arrondie au km, repris de la dernière actualisation de l'Observatoire.
        @JavascriptInterface
        public void setup(String dep, String insee, double lat, double lon) {
            prefs(ctx).edit().putString("dep", dep).putString("insee", insee)
                    .putString("lat", String.valueOf(lat)).putString("lon", String.valueOf(lon)).apply();
        }

        // Niveaux calculés par la page, avec les mêmes règles que la veille (l'eau sans les crues, à part).
        @JavascriptInterface
        public void levels(String json) {
            try {
                JSONObject o = new JSONObject(json);
                int[] l = new int[DOMAINS.length];
                for (int i = 0; i < DOMAINS.length; i++) l[i] = o.has(DOMAINS[i][0]) && !o.isNull(DOMAINS[i][0]) ? o.getInt(DOMAINS[i][0]) : -1;
                compare(ctx, l);
            } catch (Exception ignored) { }
        }
    }

    static void schedule(Context ctx) {
        JobScheduler js = ctx.getSystemService(JobScheduler.class);
        if (js.getPendingJob(JOB_ID) != null) return;
        js.schedule(new JobInfo.Builder(JOB_ID, new ComponentName(ctx, ObsWatch.class))
                .setPeriodic(60 * 60 * 1000)
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPersisted(true)
                .build());
    }

    @Override
    public boolean onStartJob(JobParameters p) {
        new Thread(() -> {
            try { compare(this, check(this)); } catch (Exception ignored) { }
            jobFinished(p, false);
        }).start();
        return true;
    }

    @Override public boolean onStopJob(JobParameters p) { return true; }

    // Compare aux derniers niveaux connus (page et veille calculent chaque domaine de la même façon ;
    // -1 = pas de donnée, niveau gardé). Hausse vers Vigilance, Alerte ou Critique (depuis la 1.60,
    // à la demande de Jim ; avant : dès Alerte) : notification. Retour d'Alerte ou Critique à Vigilance :
    // « fin d'alerte » ; retour à Normal : « retour à la normale ». Chacune remplace la précédente.
    private static synchronized void compare(Context c, int[] now) {
        SharedPreferences sp = prefs(c);
        SharedPreferences.Editor ed = sp.edit();
        for (int i = 0; i < now.length && i < DOMAINS.length; i++) {
            if (now[i] < 0) continue;
            int prev = sp.getInt("l_" + DOMAINS[i][0], 0);
            if (now[i] >= 1 && now[i] > prev) notify(c, i, DOMAINS[i][1] + " : " + LEVELS[now[i]]);
            else if (now[i] == 0 && prev >= 1) notify(c, i, DOMAINS[i][1] + " : retour à la normale");
            else if (now[i] == 1 && prev >= 2) notify(c, i, DOMAINS[i][1] + " : fin d'alerte (Vigilance)");
            ed.putInt("l_" + DOMAINS[i][0], now[i]);
        }
        ed.apply();
    }

    private static void notify(Context c, int id, String text) {
        if (!Notifs.on(c, "veille")) return;
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel(CHANNEL, "Alertes de la Veille nationale", NotificationManager.IMPORTANCE_HIGH));
        Intent open = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP).putExtra("hash", "#/observatoire");
        PendingIntent tap = PendingIntent.getActivity(c, 20 + id, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification n = new Notification.Builder(c, CHANNEL)
                .setSmallIcon(R.drawable.ic_notif)
                .setContentTitle("Offline · Veille nationale")
                .setContentText(text)
                .setContentIntent(tap)
                .setAutoCancel(true)
                .build();
        try { nm.notify(500 + id, n); } catch (SecurityException ignored) { }
        Historique.ajoute(c, "veille", "Veille nationale", text, "#/observatoire");
    }

    // ---------- Vérification horaire ----------
    private static final String ODRE = "https://odre.opendatasoft.com/api/explore/v2.1/catalog/datasets/";
    private static final String CARBU = "https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/prix-des-carburants-en-france-flux-instantane-v2/records?limit=1&select=count(*)%20as%20n&where=";
    private static final String MF = "https://files.data.gouv.fr/meteofrance/data/vigilance/metropole/";

    static int[] check(Context c) {
        SharedPreferences sp = prefs(c);
        String dep = sp.getString("dep", ""), insee = sp.getString("insee", ""), lat = sp.getString("lat", ""), lon = sp.getString("lon", "");
        int[] l = { -1, -1, -1, -1 };
        try { l[0] = elec(); } catch (Exception ignored) { }
        try { l[1] = carbu(dep); } catch (Exception ignored) { }
        if (!insee.isEmpty() && !lat.isEmpty()) try { l[2] = eau(insee, lat, lon); } catch (Exception ignored) { }
        // Météo : seulement pour un département connu (la couleur nationale est celle du département le plus touché).
        if (!dep.isEmpty()) try { l[3] = meteo(dep); } catch (Exception ignored) { }
        return l;
    }

    // Signal Ecowatt de RTE, du jour (sinon de la veille) : vert 0, orange 2, rouge 3.
    private static int elec() throws Exception {
        JSONArray rows = new JSONObject(get(ODRE + "nouveau_signal_ecowatt/records?limit=6&order_by=date%20desc&select=date,couleur_du_jour")).getJSONArray("results");
        SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd", Locale.FRANCE);
        String today = f.format(new Date()), yest = f.format(new Date(System.currentTimeMillis() - 86400000L));
        for (String d : new String[] { today, yest })
            for (int i = 0; i < rows.length(); i++) {
                JSONObject r = rows.getJSONObject(i);
                if (d.equals(r.optString("date"))) { int v = r.optInt("couleur_du_jour"); return v >= 3 ? 3 : v == 2 ? 2 : 0; }
            }
        return -1;
    }

    // Part des stations du département (sinon de la France) en rupture de gazole, et sans aucune essence
    // (SP95, E10, SP98 tous en rupture) : le plus élevé des deux niveaux, comme la page.
    private static int carbu(String dep) throws Exception {
        String d = dep.isEmpty() ? "" : "code_departement=\"" + dep + "\" and ";
        int all = count(d + "(carburants_disponibles like \"%Gazole%\" or carburants_rupture_temporaire like \"%Gazole%\")");
        if (all < (dep.isEmpty() ? 1000 : 5)) return -1;
        double v = count(d + "carburants_rupture_temporaire like \"%Gazole%\"") / (double) all;
        int lg = v >= 0.35 ? 3 : v >= 0.2 ? 2 : v >= 0.12 ? 1 : 0;
        String dispo = "(carburants_disponibles like \"%SP95%\" or carburants_disponibles like \"%E10%\" or carburants_disponibles like \"%SP98%\")";
        String rupt = "(carburants_rupture_temporaire like \"%SP95%\" or carburants_rupture_temporaire like \"%E10%\" or carburants_rupture_temporaire like \"%SP98%\")";
        int le = 0;
        try {
            int ess = count(d + "(" + dispo + " or " + rupt + ")");
            if (ess > 0) {
                double e = count(d + rupt + " and (carburants_disponibles is null or not " + dispo + ")") / (double) ess;
                le = e >= 0.4 ? 3 : e >= 0.28 ? 2 : e >= 0.18 ? 1 : 0;
            }
        } catch (Exception ignored) { }
        return Math.max(lg, le);
    }

    private static int count(String where) throws Exception {
        return new JSONObject(get(CARBU + URLEncoder.encode(where, "UTF-8").replace("+", "%20"))).getInt("total_count");
    }

    // Restrictions d'eau VigiEau de la commune (particuliers) : la zone la plus sévère.
    private static int eau(String insee, String lat, String lon) throws Exception {
        JSONArray z = new JSONArray(get("https://api.vigieau.gouv.fr/api/zones?lon=" + lon + "&lat=" + lat + "&commune=" + insee + "&profil=particulier&zoneType=SUP"));
        int max = 0;
        for (int i = 0; i < z.length(); i++) {
            String g = z.getJSONObject(i).optString("niveauGravite");
            int v = g.equals("crise") ? 3 : g.startsWith("alerte") ? 2 : g.equals("vigilance") ? 1 : 0;
            if (v > max) max = v;
        }
        return max;
    }

    // Vigilance Météo-France du jour pour le département : couleur 1 à 4 → niveau 0 à 3.
    private static int meteo(String dep) throws Exception {
        Date now = new Date();
        SimpleDateFormat ym = new SimpleDateFormat("yyyy/MM/", Locale.FRANCE);
        List<String> days = dirs(get(MF + ym.format(now)));
        if (days.isEmpty()) days = dirs(get(MF + ym.format(new Date(now.getTime() - 32L * 86400000L))));
        if (days.isEmpty()) return -1;
        List<String> times = dirs(get("https://files.data.gouv.fr" + days.get(days.size() - 1)));
        if (times.isEmpty()) return -1;
        // Certains dossiers n'ont que les textes, sans la carte : on remonte aux précédents, cinq au plus.
        JSONObject p = null;
        for (int k = times.size() - 1; k >= Math.max(0, times.size() - 5) && p == null; k--) {
            try { p = new JSONObject(get("https://files.data.gouv.fr" + times.get(k) + "CDP_CARTE_EXTERNE.json")).getJSONObject("product"); } catch (Exception ignored) { }
        }
        if (p == null) return -1;
        JSONArray per = p.getJSONArray("periods");
        for (int i = 0; i < per.length(); i++) {
            JSONObject pe = per.getJSONObject(i);
            if (!"J".equals(pe.optString("echeance"))) continue;
            JSONArray ids = pe.getJSONObject("timelaps").getJSONArray("domain_ids");
            int d = -1;
            for (int k = 0; k < ids.length(); k++) {
                JSONObject x = ids.getJSONObject(k);
                if (x.optString("domain_id").equals(dep)) d = x.optInt("max_color_id");
            }
            return d > 0 ? Math.max(0, d - 1) : -1;
        }
        return -1;
    }

    private static List<String> dirs(String html) {
        List<String> out = new ArrayList<>();
        Matcher m = Pattern.compile("href=\"([^\"]+/\\d+/)\"").matcher(html);
        while (m.find()) out.add(m.group(1));
        Collections.sort(out);
        return out;
    }

    private static String get(String url) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(10000);
        c.setReadTimeout(30000);
        c.setRequestProperty("User-Agent", "Offline (application Android)");
        try (InputStream in = c.getInputStream()) {
            if (c.getResponseCode() != 200) throw new Exception("HTTP " + c.getResponseCode());
            ByteArrayOutputStream b = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) b.write(buf, 0, n);
            return b.toString("UTF-8");
        } finally {
            c.disconnect();
        }
    }
}
