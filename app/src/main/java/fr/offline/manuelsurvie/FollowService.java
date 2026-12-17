package fr.offline.manuelsurvie;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Build;
import android.os.Bundle;
import android.os.IBinder;
import android.os.Looper;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.webkit.JavascriptInterface;

import org.json.JSONArray;

import java.io.File;
import java.io.FileReader;
import java.io.FileWriter;
import java.util.Locale;

// Suivre la trace (1.73) : service de premier plan qui surveille la position écran éteint compris et prévient,
// par vibration et notification, quand on sort de la trace, quand on la rejoint, à chaque kilomètre et à l'arrivée.
// La page (renderFollow dans app.js) fait le même calcul pour l'affichage ; le service ne garde que les alertes.
// La trace (points dans le sens choisi) est écrite dans files/follow.json par le pont « Follow ».
public class FollowService extends Service implements LocationListener {
    private static final String CHANNEL = "suivi", ALERTS = "suivi-alertes";
    private static final int NOTIF = 3, ALERT = 4;
    static volatile boolean running;
    static volatile String mode = "pied";

    private LocationManager lm;
    private double[] lat, lon, cum;
    private String name = "";
    private double along = -1;
    private boolean off, arrived;
    private int offCount, km = -1;

    static File file(Context c) {
        return new File(c.getFilesDir(), "follow.json");
    }

    // Pont JavaScript : démarrer (trace en JSON [[lat, lon], …]), arrêter, savoir si le suivi tourne.
    static final class Bridge {
        private final Activity activity;
        Bridge(Activity a) { activity = a; }

        @JavascriptInterface
        public void start(String json, String name) {
            try {
                File f = file(activity);
                String old = null;
                if (f.exists()) try (FileReader r = new FileReader(f)) { StringBuilder b = new StringBuilder(); char[] buf = new char[8192]; for (int n; (n = r.read(buf)) > 0; ) b.append(buf, 0, n); old = b.toString(); }
                String body = name.replace("\n", " ") + "\n" + json;
                // Même trace déjà suivie (retour sur la page) : rien à refaire, les kilomètres déjà annoncés restent.
                if (running && body.equals(old)) return;
                try (FileWriter w = new FileWriter(f)) { w.write(body); }
                Intent i = new Intent(activity, FollowService.class).setAction("start");
                if (Build.VERSION.SDK_INT >= 26) activity.startForegroundService(i); else activity.startService(i);
            } catch (Exception ignored) { }
        }

        @JavascriptInterface
        public void stop() {
            activity.startService(new Intent(activity, FollowService.class).setAction("stop"));
        }

        // Mode de déplacement : pied, velo ou voiture ; gardé si Android relance le service.
        @JavascriptInterface
        public void setMode(String m) {
            if (!m.matches("pied|velo|voiture")) return;
            mode = m;
            activity.getSharedPreferences("follow", Context.MODE_PRIVATE).edit().putString("mode", m).apply();
        }

        @JavascriptInterface
        public boolean running() {
            return running;
        }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        lm = (LocationManager) getSystemService(LOCATION_SERVICE);
        NotificationManager nm = getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel(CHANNEL, "Suivi de trace", NotificationManager.IMPORTANCE_LOW));
        nm.createNotificationChannel(new NotificationChannel(ALERTS, "Suivi de trace : alertes", NotificationManager.IMPORTANCE_HIGH));
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String a = intent != null && intent.getAction() != null ? intent.getAction() : "start";
        if ("stop".equals(a) || !load()) {
            lm.removeUpdates(this);
            stopForeground(STOP_FOREGROUND_REMOVE);
            getSystemService(NotificationManager.class).cancel(ALERT);
            file(this).delete();
            running = false;
            stopSelf();
            return START_NOT_STICKY;
        }
        mode = getSharedPreferences("follow", MODE_PRIVATE).getString("mode", mode);
        along = -1; off = false; arrived = false; offCount = 0; km = -1;
        foreground(String.format(Locale.FRANCE, "%.1f km à parcourir", cum[cum.length - 1] / 1000));
        listen();
        running = true;
        return START_STICKY;
    }

    private boolean load() {
        try (FileReader r = new FileReader(file(this))) {
            StringBuilder b = new StringBuilder();
            char[] buf = new char[8192];
            for (int n; (n = r.read(buf)) > 0; ) b.append(buf, 0, n);
            int nl = b.indexOf("\n");
            name = b.substring(0, nl);
            JSONArray pts = new JSONArray(b.substring(nl + 1));
            int n = pts.length();
            if (n < 2) return false;
            lat = new double[n]; lon = new double[n]; cum = new double[n];
            float[] d = new float[1];
            for (int i = 0; i < n; i++) {
                lat[i] = pts.getJSONArray(i).getDouble(0);
                lon[i] = pts.getJSONArray(i).getDouble(1);
                if (i > 0) { Location.distanceBetween(lat[i - 1], lon[i - 1], lat[i], lon[i], d); cum[i] = cum[i - 1] + d[0]; }
            }
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private void foreground(String text) {
        Intent open = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP).putExtra("hash", "#/suivre");
        PendingIntent tap = PendingIntent.getActivity(this, 3, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification n = new Notification.Builder(this, CHANNEL)
                .setSmallIcon(R.drawable.ic_notif)
                .setContentTitle("Offline · Suivi · " + name)
                .setContentText(text)
                .setContentIntent(tap)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .build();
        try {
            if (Build.VERSION.SDK_INT >= 29) startForeground(NOTIF, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);
            else startForeground(NOTIF, n);
        } catch (Exception e) {
            stopSelf();
        }
    }

    @SuppressLint("MissingPermission")
    private void listen() {
        try {
            lm.removeUpdates(this);
            lm.requestLocationUpdates(LocationManager.GPS_PROVIDER, 2000, 0, this, Looper.getMainLooper());
        } catch (Exception ignored) { }
    }

    @Override
    public void onLocationChanged(Location l) {
        if (l.hasAccuracy() && l.getAccuracy() > 50) return;
        double[] p = project(l.getLatitude(), l.getLongitude());
        double d = p[0];
        along = p[1];
        double total = cum[cum.length - 1], left = Math.max(0, total - along);
        // Même limite que la page : 40 m à pied, 60 m à vélo, 100 m en voiture (points de la trace plus espacés),
        // plus l'imprécision du GPS au-delà de 10 m.
        double lim = ("voiture".equals(mode) ? 100 : "velo".equals(mode) ? 60 : 40) + Math.max(0, (l.hasAccuracy() ? l.getAccuracy() : 0) - 10);
        if (!off && d > lim) {
            // Deux positions de suite hors limite avant d'alerter : un saut isolé du GPS ne déclenche rien.
            if (++offCount >= 2) { off = true; alert("Hors de la trace", String.format(Locale.FRANCE, "À %d m du chemin", Math.round(d)), new long[] { 0, 500, 200, 500 }); }
        } else if (off && d < lim * 0.6) {
            off = false; offCount = 0;
            alert("De retour sur la trace", String.format(Locale.FRANCE, "%.1f km restants", left / 1000), new long[] { 0, 150 });
        } else if (!off) offCount = 0;
        int k = (int) (along / 1000);
        if (km < 0) km = k;
        else if (k > km && !off) {
            km = k;
            // Pas d'annonce des kilomètres en voiture.
            if (!"voiture".equals(mode)) alert(String.format(Locale.FRANCE, "Km %d", k), String.format(Locale.FRANCE, "%.1f km restants", left / 1000), new long[] { 0, 120, 120, 120 });
        }
        if (!arrived && left < 20) { arrived = true; alert("Arrivée", name, new long[] { 0, 300, 150, 300, 150, 300 }); }
        foreground(off ? String.format(Locale.FRANCE, "Hors de la trace · %d m", Math.round(d))
                : String.format(Locale.FRANCE, "Km %.1f sur %.1f · %.1f km restants", along / 1000, total / 1000, left / 1000));
    }

    // [écart (m), distance parcourue le long de la trace (m)] : projection sur le segment le plus proche,
    // en privilégiant les segments proches de la dernière position (traces en aller-retour).
    private double[] project(double la, double lo) {
        double kx = Math.cos(Math.toRadians(la)) * 111320, ky = 110540;
        double bestD = Double.MAX_VALUE, bestA = 0, nearD = Double.MAX_VALUE, nearA = 0;
        for (int i = 0; i < lat.length - 1; i++) {
            double ax = (lon[i] - lo) * kx, ay = (lat[i] - la) * ky, dx = (lon[i + 1] - lon[i]) * kx, dy = (lat[i + 1] - lat[i]) * ky;
            double l2 = dx * dx + dy * dy, t = l2 > 0 ? Math.min(1, Math.max(0, -(ax * dx + ay * dy) / l2)) : 0;
            double d = Math.hypot(ax + t * dx, ay + t * dy), a = cum[i] + t * (cum[i + 1] - cum[i]);
            if (d < bestD) { bestD = d; bestA = a; }
            if (along >= 0 && a >= along - 150 && a <= along + 1500 && d < nearD) { nearD = d; nearA = a; }
        }
        return nearD < bestD + 40 ? new double[] { nearD, nearA } : new double[] { bestD, bestA };
    }

    @SuppressWarnings("deprecation")
    private void alert(String title, String text, long[] pattern) {
        if (!Notifs.on(this, "suivi")) return;
        try {
            Vibrator v = (Vibrator) getSystemService(VIBRATOR_SERVICE);
            if (v != null) v.vibrate(VibrationEffect.createWaveform(pattern, -1));
        } catch (Exception ignored) { }
        Intent open = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP).putExtra("hash", "#/suivre");
        PendingIntent tap = PendingIntent.getActivity(this, 4, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification n = new Notification.Builder(this, ALERTS)
                .setSmallIcon(R.drawable.ic_notif)
                .setContentTitle("Offline · " + title)
                .setContentText(text)
                .setContentIntent(tap)
                .setAutoCancel(true)
                .build();
        try { getSystemService(NotificationManager.class).notify(ALERT, n); } catch (SecurityException ignored) { }
        Historique.ajoute(this, "suivi", title, text, "#/suivre");
    }

    @Override public void onStatusChanged(String p, int s, Bundle e) { }
    @Override public void onProviderEnabled(String p) { }
    @Override public void onProviderDisabled(String p) { }

    @Override
    public void onDestroy() {
        lm.removeUpdates(this);
        running = false;
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent i) {
        return null;
    }
}
