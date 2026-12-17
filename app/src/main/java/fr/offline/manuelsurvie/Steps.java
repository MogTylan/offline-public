package fr.offline.manuelsurvie;

import android.app.Activity;
import android.content.Context;
import android.content.pm.PackageManager;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.Build;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

// Podomètre : le compteur de pas du téléphone compte en permanence, même app fermée.
// Chaque relevé passe par StepLog (historique par jour, cumul qui survit au redémarrage du téléphone) ;
// la page garde le cumul au départ d'une session et affiche la différence.
final class Steps implements SensorEventListener {
    static final int PERMISSION_REQUEST = 9;
    private static final String PERM = "android.permission.ACTIVITY_RECOGNITION";

    private final Activity activity;
    private final WebView web;
    private final SensorManager sm;
    private boolean active, asked;
    private long total = -1;

    Steps(Activity activity, WebView web) {
        this.activity = activity;
        this.web = web;
        sm = (SensorManager) activity.getSystemService(Context.SENSOR_SERVICE);
    }

    @JavascriptInterface
    public void start() {
        activity.runOnUiThread(() -> { active = true; listen(); });
    }

    // Pas par jour (30 jours) : {"2026-11-05": 4210, …}.
    @JavascriptInterface
    public String days() { return StepLog.days(activity); }

    @JavascriptInterface
    public void stop() {
        activity.runOnUiThread(() -> { active = false; sm.unregisterListener(this); });
    }

    void onResume() { if (active) listen(); }
    void onPause() { sm.unregisterListener(this); }
    void onPermissionResult() { if (active) listen(); }

    private boolean allowed() {
        return Build.VERSION.SDK_INT < 29 || activity.checkSelfPermission(PERM) == PackageManager.PERMISSION_GRANTED;
    }

    private void listen() {
        Sensor s = sm.getDefaultSensor(Sensor.TYPE_STEP_COUNTER);
        if (s == null) { push(false, false); return; }
        if (!allowed()) {
            if (!asked) { asked = true; activity.requestPermissions(new String[] { PERM }, PERMISSION_REQUEST); }
            push(true, false);
            return;
        }
        sm.registerListener(this, s, SensorManager.SENSOR_DELAY_UI);
        push(true, true);
    }

    @Override
    public void onSensorChanged(SensorEvent e) {
        total = (long) e.values[0];
        StepLog.record(activity, total);
        push(true, true);
    }

    @Override
    public void onAccuracyChanged(Sensor s, int a) { }

    private void push(boolean has, boolean perm) {
        String json = "{\"has\":" + has + ",\"perm\":" + perm + (total >= 0 ? ",\"total\":" + total + ",\"cum\":" + StepLog.cum(activity) : "") + "}";
        web.evaluateJavascript("window.onSteps&&onSteps(" + json + ")", null);
    }
}
