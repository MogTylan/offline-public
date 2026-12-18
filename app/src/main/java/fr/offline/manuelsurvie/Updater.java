package fr.offline.manuelsurvie;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.PendingIntent;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.widget.ProgressBar;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

// Vérifie au démarrage s'il existe une version plus récente sur le dépôt public
// technomade-pro/offline-public, puis la télécharge et la fait installer par Android.
// Sans réseau, rien ne se passe. Le contenu de l'app reste entièrement hors ligne.
final class Updater {
    static final String VERSION_URL =
            "https://raw.githubusercontent.com/technomade-pro/offline-public/main/version.json";

    private final Activity activity;
    private final Handler main = new Handler(Looper.getMainLooper());
    private boolean asked;
    private long lastCheck;
    private String pendingApk;

    Updater(Activity activity) {
        this.activity = activity;
    }

    // Appelé à chaque retour au premier plan : recherche au lancement, puis de nouveau si la dernière date
    // de plus de 30 minutes (Android garde souvent l'app ouverte en arrière-plan pendant des heures :
    // une version publiée entre-temps n'était proposée qu'au lancement suivant). Une seule fenêtre par
    // lancement, sauf si l'utilisateur revient des réglages après avoir autorisé l'installation.
    void onResume() {
        if (Distribution.FDROID) return;
        if (pendingApk != null && canInstall()) {
            String apk = pendingApk;
            pendingApk = null;
            download(apk);
            return;
        }
        if (asked && System.currentTimeMillis() - lastCheck < 30 * 60 * 1000) return;
        asked = true;
        lastCheck = System.currentTimeMillis();
        new Thread(() -> check(null, true)).start();
    }

    private void check() {
        check(null);
    }

    interface Result { void on(String r); }
    private boolean shown;

    // Recherche demandée depuis la page : « found », « none » ou « error ».
    // auto : recherche d'une actualisation automatique, sans nouvelle fenêtre si elle a déjà été montrée.
    void checkNow(Result done, boolean auto) {
        if (Distribution.FDROID) { if (done != null) done.on("none"); return; }
        new Thread(() -> check(done, auto)).start();
    }

    private void check(Result done) {
        check(done, false);
    }

    private void check(Result done, boolean auto) {
        try {
            JSONObject v = new JSONObject(new String(get(VERSION_URL), "UTF-8"));
            long remote = v.getLong("versionCode");
            // Dernière version publiée, gardée : une version installée plus récente est une pré-production (outils en test).
            activity.getSharedPreferences("version", Activity.MODE_PRIVATE).edit().putLong("publiee", remote).apply();
            if (remote <= installedVersion()) { if (done != null) done.on("none"); return; }
            if (done != null) done.on("found");
            String name = v.getString("versionName");
            String apk = v.getString("apk");
            main.post(() -> {
                // Une seule fenêtre par lancement pour les recherches automatiques.
                if (activity.isFinishing() || (auto && shown)) return;
                shown = true;
                new AlertDialog.Builder(activity)
                        .setTitle("Nouvelle version disponible")
                        .setMessage("Offline " + name)
                        .setPositiveButton("Mettre à jour", (d, w) -> start(apk))
                        .setNegativeButton("Plus tard", null)
                        .show();
            });
        } catch (Exception e) {
            // Pas de réseau ou fichier illisible : on réessaiera au prochain lancement.
            if (done != null) done.on("error");
        }
    }

    // Au lancement qui suit une mise à jour, une confirmation brève.
    static void announce(Activity a) {
        android.content.SharedPreferences p = a.getSharedPreferences("version", Activity.MODE_PRIVATE);
        String now = versionName(a), before = p.getString("name", null);
        // Version précédente inconnue (mise à jour depuis la 1.9 ou avant) : on regarde si l'app a déjà été mise à jour.
        boolean updated = before != null ? !before.equals(now) : wasUpdated(a);
        if (updated) {
            android.widget.Toast.makeText(a, "Offline " + now + " installée", android.widget.Toast.LENGTH_LONG).show();
        }
        if (!now.equals(before)) p.edit().putString("name", now).apply();
    }

    private static boolean wasUpdated(Activity a) {
        try {
            PackageInfo i = a.getPackageManager().getPackageInfo(a.getPackageName(), 0);
            return i.lastUpdateTime > i.firstInstallTime;
        } catch (Exception e) {
            return false;
        }
    }

    static String versionName(android.content.Context c) {
        try {
            return c.getPackageManager().getPackageInfo(c.getPackageName(), 0).versionName;
        } catch (Exception e) {
            return "";
        }
    }

    private void start(String apk) {
        // Sur Android 13 et plus, la notification « Offline est à jour » demande une autorisation.
        if (Build.VERSION.SDK_INT >= 33 && activity.checkSelfPermission(
                "android.permission.POST_NOTIFICATIONS") != android.content.pm.PackageManager.PERMISSION_GRANTED) {
            activity.requestPermissions(new String[] { "android.permission.POST_NOTIFICATIONS" }, 8);
        }
        if (canInstall()) {
            download(apk);
        } else {
            pendingApk = apk;
            activity.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + activity.getPackageName())));
        }
    }

    private void download(String apk) {
        ProgressBar bar = new ProgressBar(activity, null, android.R.attr.progressBarStyleHorizontal);
        bar.setIndeterminate(true);
        int pad = (int) (24 * activity.getResources().getDisplayMetrics().density);
        bar.setPadding(pad, pad, pad, pad);
        AlertDialog progress = new AlertDialog.Builder(activity)
                .setTitle("Téléchargement…")
                .setView(bar)
                .setCancelable(false)
                .show();
        new Thread(() -> {
            try {
                install(apk, bar);
                main.post(progress::dismiss);
            } catch (Exception e) {
                main.post(() -> {
                    progress.dismiss();
                    new AlertDialog.Builder(activity)
                            .setTitle("Échec du téléchargement")
                            .setPositiveButton("OK", null)
                            .show();
                });
            }
        }).start();
    }

    // Écrit l'APK dans une session PackageInstaller ; Android demande ensuite confirmation.
    private void install(String apk, ProgressBar bar) throws Exception {
        ApkSession.install(activity, apk, pct -> main.post(() -> {
            if (pct < 0) return;
            bar.setIndeterminate(false);
            bar.setMax(100);
            bar.setProgress(pct);
        }));
    }

    private boolean canInstall() {
        return activity.getPackageManager().canRequestPackageInstalls();
    }

    @SuppressWarnings("deprecation")
    private long installedVersion() throws Exception {
        PackageInfo p = activity.getPackageManager().getPackageInfo(activity.getPackageName(), 0);
        return Build.VERSION.SDK_INT >= 28 ? p.getLongVersionCode() : p.versionCode;
    }

    private static HttpURLConnection open(String url) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(5000);
        c.setReadTimeout(15000);
        c.setInstanceFollowRedirects(true);
        c.setUseCaches(false);
        if (c.getResponseCode() != 200) throw new Exception("HTTP " + c.getResponseCode());
        return c;
    }

    private static byte[] get(String url) throws Exception {
        HttpURLConnection c = open(url);
        try (InputStream in = c.getInputStream()) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
            return out.toByteArray();
        } finally {
            c.disconnect();
        }
    }
}
