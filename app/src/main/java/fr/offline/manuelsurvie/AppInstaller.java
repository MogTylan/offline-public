package fr.offline.manuelsurvie;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.widget.ProgressBar;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayDeque;

// Installe les applications externes utiles à Offline, une par une, depuis le dépôt F-Droid :
// on lit la version conseillée, on télécharge l'APK, Android demande confirmation, puis on passe
// à la suivante. Internet ne sert qu'à ce moment-là.
final class AppInstaller {
    private static final String API = "https://f-droid.org/api/v1/packages/";
    private static final String REPO = "https://f-droid.org/repo/";

    private final Activity activity;
    private final WebView web;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ArrayDeque<String[]> queue = new ArrayDeque<>();
    private int count, index;
    private boolean waitingForPermission, running;

    AppInstaller(Activity activity, WebView web) {
        this.activity = activity;
        this.web = web;
    }

    // Liste des paquets installés parmi ceux demandés (séparés par des virgules).
    @JavascriptInterface
    public String installed(String csv) {
        StringBuilder out = new StringBuilder();
        for (String p : csv.split(",")) {
            try {
                activity.getPackageManager().getPackageInfo(p, 0);
                if (out.length() > 0) out.append(',');
                out.append(p);
            } catch (PackageManager.NameNotFoundException ignored) { }
        }
        return out.toString();
    }

    // Ouvre la première application installée parmi les paquets donnés (séparés par des virgules).
    @JavascriptInterface
    public void open(String csv) {
        main.post(() -> {
            for (String p : csv.split(",")) {
                Intent launch = activity.getPackageManager().getLaunchIntentForPackage(p);
                if (launch != null) { activity.startActivity(launch); return; }
            }
        });
    }

    // Applications absentes de F-Droid : fiche Google Play (application Play Store, sinon navigateur).
    @JavascriptInterface
    public void openStore(String pkg) {
        main.post(() -> {
            try {
                activity.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=" + pkg)));
            } catch (Exception e) {
                try {
                    activity.startActivity(new Intent(Intent.ACTION_VIEW,
                            Uri.parse("https://play.google.com/store/apps/details?id=" + pkg)));
                } catch (Exception ignored) { }
            }
        });
    }

    // apps : [[paquet, nom], …]
    @JavascriptInterface
    public void install(String apps) {
        main.post(() -> {
            if (running) return;
            try {
                JSONArray a = new JSONArray(apps);
                queue.clear();
                for (int i = 0; i < a.length(); i++) {
                    JSONArray x = a.getJSONArray(i);
                    if (installed(x.getString(0)).isEmpty()) queue.add(new String[] { x.getString(0), x.getString(1) });
                }
            } catch (Exception e) {
                return;
            }
            count = queue.size();
            index = 0;
            if (count == 0) return;
            if (activity.getPackageManager().canRequestPackageInstalls()) next();
            else {
                waitingForPermission = true;
                activity.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + activity.getPackageName())));
            }
        });
    }

    void onResume() {
        if (waitingForPermission && activity.getPackageManager().canRequestPackageInstalls()) {
            waitingForPermission = false;
            next();
        }
        refreshPage();
    }

    private void next() {
        String[] app = queue.poll();
        if (app == null) { running = false; UpdateReceiver.done = null; refreshPage(); return; }
        running = true;
        index++;
        ProgressBar bar = new ProgressBar(activity, null, android.R.attr.progressBarStyleHorizontal);
        bar.setIndeterminate(true);
        int pad = (int) (24 * activity.getResources().getDisplayMetrics().density);
        bar.setPadding(pad, pad, pad, pad);
        AlertDialog progress = new AlertDialog.Builder(activity)
                .setTitle(app[1] + (count > 1 ? " (" + index + "/" + count + ")" : ""))
                .setView(bar)
                .setCancelable(false)
                .show();
        UpdateReceiver.done = ok -> main.post(this::next);
        new Thread(() -> {
            try {
                long code = new JSONObject(get(API + app[0])).getLong("suggestedVersionCode");
                ApkSession.install(activity, REPO + app[0] + "_" + code + ".apk", pct -> main.post(() -> {
                    if (pct < 0) return;
                    bar.setIndeterminate(false);
                    bar.setMax(100);
                    bar.setProgress(pct);
                }));
                main.post(progress::dismiss);
            } catch (Exception e) {
                // La cause exacte s'affiche, et la page F-Droid de l'application permet de l'installer à la main.
                String why = e.getClass().getSimpleName() + (e.getMessage() != null ? " : " + e.getMessage() : "");
                main.post(() -> {
                    progress.dismiss();
                    new AlertDialog.Builder(activity)
                            .setTitle("Échec du téléchargement : " + app[1])
                            .setMessage(why)
                            .setPositiveButton("Suivante", (d, w) -> next())
                            .setNeutralButton("Page F-Droid", (d, w) -> {
                                openPage(app[0]);
                                next();
                            })
                            .setCancelable(false)
                            .show();
                });
            }
        }).start();
    }

    private void openPage(String pkg) {
        try {
            activity.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://f-droid.org/packages/" + pkg + "/")));
        } catch (Exception ignored) { }
    }

    private void refreshPage() {
        web.evaluateJavascript("window.onApps&&onApps()", null);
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
