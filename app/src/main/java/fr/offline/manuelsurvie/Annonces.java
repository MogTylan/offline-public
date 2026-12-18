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
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

// Annonces d'Offline (2.0.42) : un fichier public (annonces.json du dépôt offline-public), relu toutes les
// 15 minutes quand il y a internet (minimum d'Android ; plus espacé quand le téléphone dort) et à chaque
// ouverture d'Offline. Une annonce nouvelle et en cours donne une notification, une seule fois.
// Aucune donnée envoyée : simple lecture d'un fichier, avec If-None-Match (réponse vide s'il n'a pas changé).
// Format : { "annonces": [ { id, titre, texte, debut?, fin?, deps?: ["83"], min?: versionCode, lien?: "#/…" } ] }
public class Annonces extends JobService {
    private static final int JOB_ID = 46;
    private static final String CHANNEL = "annonces";
    static final String URL_ANNONCES = "https://raw.githubusercontent.com/technomade-pro/offline-public/main/annonces.json";

    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences("annonces", Context.MODE_PRIVATE); }

    static final class Bridge {
        private final Context ctx;
        private final android.webkit.WebView web;
        Bridge(Context ctx, android.webkit.WebView web) { this.ctx = ctx; this.web = web; }

        // Annonces en cours pour ce téléphone (dernier fichier lu), avec « lue » pour celles déjà ouvertes.
        @JavascriptInterface
        public String liste() {
            JSONArray out = new JSONArray();
            try {
                JSONArray a = new JSONObject(prefs(ctx).getString("json", "{}")).optJSONArray("annonces");
                Set<String> lues = prefs(ctx).getStringSet("lues", new HashSet<>());
                if (a != null) for (int i = 0; i < a.length(); i++) {
                    JSONObject o = a.getJSONObject(i);
                    if (!valide(ctx, o)) continue;
                    out.put(new JSONObject(o.toString()).put("lue", lues.contains(o.optString("id"))));
                }
            } catch (Exception ignored) { }
            return out.toString();
        }

        @JavascriptInterface
        public void lue(String id) {
            Set<String> s = new HashSet<>(prefs(ctx).getStringSet("lues", new HashSet<>()));
            s.add(id);
            prefs(ctx).edit().putStringSet("lues", s).apply();
            ctx.getSystemService(NotificationManager.class).cancel(700 + Math.abs(id.hashCode() % 100));
        }

        // Relecture immédiate (ouverture d'Offline) ; window.onAnnonces() quand c'est fait.
        @JavascriptInterface
        public void verifier() {
            new Thread(() -> {
                verifie(ctx);
                web.post(() -> web.evaluateJavascript("window.onAnnonces && onAnnonces()", null));
            }).start();
        }
    }

    static void schedule(Context ctx) {
        JobScheduler js = ctx.getSystemService(JobScheduler.class);
        if (js.getPendingJob(JOB_ID) != null) return;
        js.schedule(new JobInfo.Builder(JOB_ID, new ComponentName(ctx, Annonces.class))
                .setPeriodic(15 * 60 * 1000)
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPersisted(true)
                .build());
    }

    @Override
    public boolean onStartJob(JobParameters p) {
        new Thread(() -> {
            verifie(this);
            nouvelleVersion(this);
            jobFinished(p, false);
        }).start();
        return true;
    }

    @Override public boolean onStopJob(JobParameters p) { return true; }

    // Lit le fichier (s'il a changé), puis notifie les annonces en cours jamais notifiées.
    private static synchronized void verifie(Context c) {
        SharedPreferences sp = prefs(c);
        try {
            HttpURLConnection h = (HttpURLConnection) new URL(URL_ANNONCES).openConnection();
            h.setConnectTimeout(10000);
            h.setReadTimeout(20000);
            h.setRequestProperty("User-Agent", "Offline (application Android)");
            String etag = sp.getString("etag", "");
            if (!etag.isEmpty()) h.setRequestProperty("If-None-Match", etag);
            try {
                int code = h.getResponseCode();
                if (code == 200) {
                    try (InputStream in = h.getInputStream()) {
                        ByteArrayOutputStream b = new ByteArrayOutputStream();
                        byte[] buf = new byte[8192];
                        int n;
                        while ((n = in.read(buf)) > 0) b.write(buf, 0, n);
                        String json = b.toString("UTF-8");
                        new JSONObject(json);
                        String et = h.getHeaderField("ETag");
                        sp.edit().putString("json", json).putString("etag", et == null ? "" : et).apply();
                    }
                } else if (code != 304) return;
            } finally {
                h.disconnect();
            }
        } catch (Exception e) {
            return;
        }
        try {
            JSONArray a = new JSONObject(sp.getString("json", "{}")).optJSONArray("annonces");
            if (a == null) return;
            Set<String> vues = new HashSet<>(sp.getStringSet("vues", new HashSet<>()));
            boolean change = false;
            for (int i = 0; i < a.length(); i++) {
                JSONObject o = a.getJSONObject(i);
                String id = o.optString("id");
                if (id.isEmpty() || vues.contains(id) || !valide(c, o)) continue;
                vues.add(id);
                change = true;
                notifie(c, o);
            }
            if (change) sp.edit().putStringSet("vues", vues).apply();
        } catch (Exception ignored) { }
    }

    // En cours (début et fin, dates AAAA-MM-JJ ou AAAA-MM-JJTHH:MM), pour cette version et ce département.
    static boolean valide(Context c, JSONObject o) {
        String now = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm", Locale.FRANCE).format(new Date());
        String debut = o.optString("debut", ""), fin = o.optString("fin", "");
        if (!debut.isEmpty() && now.compareTo(debut) < 0) return false;
        if (!fin.isEmpty() && now.compareTo(fin.length() == 10 ? fin + "T23:59" : fin) > 0) return false;
        if (o.optInt("min", 0) > versionCode(c)) return false;
        JSONArray deps = o.optJSONArray("deps");
        if (deps != null && deps.length() > 0) {
            String dep = c.getSharedPreferences("obswatch", Context.MODE_PRIVATE).getString("dep", "");
            boolean ok = false;
            for (int i = 0; i < deps.length(); i++) if (deps.optString(i).equals(dep)) ok = true;
            if (!ok) return false;
        }
        return true;
    }

    @SuppressWarnings("deprecation")
    private static int versionCode(Context c) {
        try { return c.getPackageManager().getPackageInfo(c.getPackageName(), 0).versionCode; } catch (Exception e) { return Integer.MAX_VALUE; }
    }

    // Nouvelle version (2.54) : la tâche de fond regarde aussi version.json, pour prévenir les téléphones en retard
    // même si Offline n'est jamais ouvert (avant une coupure, mieux vaut avoir la dernière version). Une
    // notification par version, pas plus d'une tous les 3 jours ; Offline ouvert, la fenêtre de mise à jour suffit.
    static final int NID_VERSION = 690;
    private static final long VERSION_ECART = 3L * 86400000L;

    private static void nouvelleVersion(Context c) {
        if (Distribution.FDROID || !Notifs.on(c, "maj_dispo")) return;
        SharedPreferences sp = c.getSharedPreferences("majdispo", Context.MODE_PRIVATE);
        long now = System.currentTimeMillis();
        if (now - sp.getLong("at", 0) < VERSION_ECART) return;
        try {
            HttpURLConnection h = (HttpURLConnection) new URL(Updater.VERSION_URL).openConnection();
            h.setConnectTimeout(10000);
            h.setReadTimeout(20000);
            h.setRequestProperty("User-Agent", "Offline (application Android)");
            JSONObject v;
            try (InputStream in = h.getInputStream()) {
                ByteArrayOutputStream b = new ByteArrayOutputStream();
                byte[] buf = new byte[8192];
                int n;
                while ((n = in.read(buf)) > 0) b.write(buf, 0, n);
                v = new JSONObject(b.toString("UTF-8"));
            } finally {
                h.disconnect();
            }
            long code = v.getLong("versionCode");
            if (code <= versionCode(c) || code == sp.getLong("code", 0)) return;
            String nom = v.optString("version", v.optString("versionName").split("\n")[0]), notes = v.optString("notes", "");
            String titre = "Offline · Nouvelle version " + nom, texte = notes.isEmpty() ? "Un appui pour l'installer" : notes;
            NotificationManager nm = c.getSystemService(NotificationManager.class);
            nm.createNotificationChannel(new NotificationChannel("mises-a-jour", "Mises à jour", NotificationManager.IMPORTANCE_HIGH));
            Intent open = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP)
                    .putExtra("hash", "#/actualiser");
            PendingIntent tap = PendingIntent.getActivity(c, NID_VERSION, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
            Notification n = new Notification.Builder(c, "mises-a-jour")
                    .setSmallIcon(R.drawable.ic_notif)
                    .setContentTitle(titre)
                    .setContentText(texte)
                    .setStyle(new Notification.BigTextStyle().bigText(texte))
                    .setContentIntent(tap)
                    .setAutoCancel(true)
                    .build();
            try { nm.notify(NID_VERSION, n); } catch (SecurityException ignored) { }
            sp.edit().putLong("code", code).putLong("at", now).apply();
            Historique.ajoute(c, "maj_dispo", titre, texte, "#/actualiser");
        } catch (Exception ignored) { }
    }

    private static void notifie(Context c, JSONObject o) {
        if (!Notifs.on(c, "annonces")) return;
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel(CHANNEL, "Annonces d'Offline", NotificationManager.IMPORTANCE_HIGH));
        String id = o.optString("id"), texte = o.optString("texte");
        Intent open = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP)
                .putExtra("hash", "#/annonces?id=" + id);
        int nid = 700 + Math.abs(id.hashCode() % 100);
        PendingIntent tap = PendingIntent.getActivity(c, nid, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification n = new Notification.Builder(c, CHANNEL)
                .setSmallIcon(R.drawable.ic_notif)
                .setContentTitle(o.optString("titre", "Offline"))
                .setContentText(texte)
                .setStyle(new Notification.BigTextStyle().bigText(texte))
                .setContentIntent(tap)
                .setAutoCancel(true)
                .build();
        try { nm.notify(nid, n); } catch (SecurityException ignored) { }
        Historique.ajoute(c, "annonces", o.optString("titre", "Offline"), texte, "#/annonces?id=" + id);
    }
}
