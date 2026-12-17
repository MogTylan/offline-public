package fr.offline.manuelsurvie;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.Intent;
import android.content.pm.PackageInstaller;

import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

// Télécharge un APK dans une session PackageInstaller, puis la valide : Android demande ensuite
// confirmation à l'utilisateur (voir UpdateReceiver). Sert aux mises à jour d'Offline et aux
// applications externes.
final class ApkSession {
    interface Progress { void on(int percent); }

    private ApkSession() { }

    static void install(Activity activity, String url, Progress progress) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(8000);
        c.setReadTimeout(30000);
        c.setInstanceFollowRedirects(true);
        try {
            if (c.getResponseCode() != 200) throw new Exception("HTTP " + c.getResponseCode());
            long total = c.getContentLengthLong();
            PackageInstaller pi = activity.getPackageManager().getPackageInstaller();
            int id = pi.createSession(new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL));
            try (PackageInstaller.Session s = pi.openSession(id)) {
                try (InputStream in = c.getInputStream(); OutputStream out = s.openWrite("app.apk", 0, total)) {
                    byte[] buf = new byte[64 * 1024];
                    long done = 0;
                    int last = -1;
                    for (int n; (n = in.read(buf)) > 0; ) {
                        out.write(buf, 0, n);
                        done += n;
                        int pct = total > 0 ? (int) (done * 100 / total) : -1;
                        if (pct != last) { last = pct; progress.on(pct); }
                    }
                    s.fsync(out);
                }
                Intent result = new Intent(activity, UpdateReceiver.class);
                PendingIntent pending = PendingIntent.getBroadcast(activity, id, result,
                        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_MUTABLE);
                s.commit(pending.getIntentSender());
            }
        } finally {
            c.disconnect();
        }
    }
}
