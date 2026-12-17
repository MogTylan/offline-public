package fr.offline.manuelsurvie;

import android.annotation.SuppressLint;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Build;
import android.os.Bundle;
import android.os.IBinder;
import android.os.Looper;

import java.io.File;
import java.io.FileWriter;
import java.util.Locale;

// Enregistrement d'une trace GPS, écran éteint compris : service de premier plan avec une notification
// permanente, comme l'exige Android. Chaque point est ajouté à tracks/current.csv :
// temps (ms), latitude, longitude, précision (m), altitude GPS (m), pression (hPa), compteur de pas du téléphone.
// Une ligne « P » marque une pause : la distance n'est pas comptée entre deux segments.
public class TrackService extends Service implements LocationListener, SensorEventListener {
    static final String START = "start", PAUSE = "pause", RESUME = "resume", STOP = "stop";
    private static final String CHANNEL = "trace";
    private static final int NOTIF = 2;
    static volatile boolean running;

    private LocationManager lm;
    private SensorManager sm;
    private float pressure = Float.NaN;
    private long steps = -1;
    private boolean stepsOn;
    private Location last;

    static File dir(Context c) {
        File d = new File(c.getFilesDir(), "tracks");
        if (!d.exists()) d.mkdirs();
        return d;
    }

    static File current(Context c) {
        return new File(dir(c), "current.csv");
    }

    @Override
    public void onCreate() {
        super.onCreate();
        lm = (LocationManager) getSystemService(LOCATION_SERVICE);
        sm = (SensorManager) getSystemService(SENSOR_SERVICE);
        NotificationManager nm = getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel(CHANNEL, "Trace", NotificationManager.IMPORTANCE_LOW));
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String a = intent != null && intent.getAction() != null ? intent.getAction() : RESUME;
        switch (a) {
            case START:
                current(this).delete();
                foreground("Trace en cours");
                listen();
                break;
            case RESUME:
                foreground("Trace en cours");
                append("P");
                listen();
                break;
            case PAUSE:
                foreground("Trace en pause");
                mute();
                last = null;
                break;
            case STOP:
                mute();
                stopForeground(STOP_FOREGROUND_REMOVE);
                stopSelf();
                running = false;
                return START_NOT_STICKY;
        }
        running = true;
        return START_STICKY;
    }

    private void foreground(String text) {
        Intent open = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent tap = PendingIntent.getActivity(this, 1, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification n = new Notification.Builder(this, CHANNEL)
                .setSmallIcon(R.drawable.ic_notif)
                .setContentTitle("Offline · Trace")
                .setContentText(text)
                .setContentIntent(tap)
                .setOngoing(true)
                .build();
        // Android peut refuser de relancer le service hors de l'app : on s'arrête alors proprement.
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
            lm.requestLocationUpdates(LocationManager.GPS_PROVIDER, 5000, 5, this, Looper.getMainLooper());
        } catch (Exception ignored) { }
        Sensor p = sm.getDefaultSensor(Sensor.TYPE_PRESSURE);
        if (p != null) sm.registerListener(this, p, SensorManager.SENSOR_DELAY_NORMAL);
        // Compteur de pas : seulement si l'autorisation « activité physique » est accordée.
        Sensor sc = sm.getDefaultSensor(Sensor.TYPE_STEP_COUNTER);
        boolean stepsOk = Build.VERSION.SDK_INT < 29 || checkSelfPermission("android.permission.ACTIVITY_RECOGNITION") == android.content.pm.PackageManager.PERMISSION_GRANTED;
        if (sc != null && stepsOk) stepsOn = sm.registerListener(this, sc, SensorManager.SENSOR_DELAY_NORMAL);
    }

    private void mute() {
        lm.removeUpdates(this);
        sm.unregisterListener(this);
        stepsOn = false;
    }

    @Override
    public void onLocationChanged(Location l) {
        // Point trop imprécis ou trop proche du précédent : ignoré.
        if (l.hasAccuracy() && l.getAccuracy() > 30) return;
        if (last != null && l.distanceTo(last) < 4) return;
        last = l;
        // Autorisation « activité physique » accordée en cours de trace : on commence à compter les pas.
        if (!stepsOn && (Build.VERSION.SDK_INT < 29 || checkSelfPermission("android.permission.ACTIVITY_RECOGNITION") == android.content.pm.PackageManager.PERMISSION_GRANTED)) {
            Sensor sc = sm.getDefaultSensor(Sensor.TYPE_STEP_COUNTER);
            if (sc != null) stepsOn = sm.registerListener(this, sc, SensorManager.SENSOR_DELAY_NORMAL);
        }
        append(String.format(Locale.US, "%d,%.6f,%.6f,%.0f,%s,%s,%s", l.getTime(), l.getLatitude(), l.getLongitude(),
                l.hasAccuracy() ? l.getAccuracy() : 0f,
                l.hasAltitude() ? String.format(Locale.US, "%.1f", l.getAltitude()) : "",
                Float.isNaN(pressure) ? "" : String.format(Locale.US, "%.2f", pressure),
                steps < 0 ? "" : Long.toString(steps)));
    }

    private synchronized void append(String line) {
        try (FileWriter w = new FileWriter(current(this), true)) {
            w.write(line + "\n");
        } catch (Exception ignored) { }
    }

    @Override
    public void onSensorChanged(SensorEvent e) {
        if (e.sensor.getType() == Sensor.TYPE_STEP_COUNTER) { steps = (long) e.values[0]; return; }
        pressure = Float.isNaN(pressure) ? e.values[0] : pressure * 0.8f + e.values[0] * 0.2f;
    }

    @Override public void onAccuracyChanged(Sensor s, int a) { }
    @Override public void onStatusChanged(String p, int s, Bundle e) { }
    @Override public void onProviderEnabled(String p) { }
    @Override public void onProviderDisabled(String p) { }

    @Override
    public void onDestroy() {
        mute();
        running = false;
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent i) {
        return null;
    }
}
