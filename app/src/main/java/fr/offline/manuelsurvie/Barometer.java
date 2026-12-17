package fr.offline.manuelsurvie;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.Handler;
import android.os.Looper;
import android.webkit.JavascriptInterface;

import org.json.JSONArray;
import org.json.JSONObject;

// Baromètre du téléphone : un relevé de pression toutes les 15 minutes environ, même app fermée,
// gardé 48 heures. Sans réseau. La page Météo en tire la tendance sur 3 heures.
public class Barometer extends JobService {
    private static final int JOB_ID = 42;
    private static final long KEEP = 48L * 3600 * 1000, MIN_GAP = 10L * 60 * 1000;

    // ---------- Pont vers la page ----------
    static final class Bridge {
        private final Context ctx;
        Bridge(Context ctx) { this.ctx = ctx; }

        @JavascriptInterface
        public String data() {
            try {
                JSONObject o = new JSONObject();
                o.put("has", sensor(ctx) != null);
                o.put("s", new JSONArray(prefs(ctx).getString("s", "[]")));
                return o.toString();
            } catch (Exception e) {
                return "{\"has\":false,\"s\":[]}";
            }
        }
    }

    static void schedule(Context ctx) {
        if (sensor(ctx) == null) return;
        JobScheduler js = ctx.getSystemService(JobScheduler.class);
        if (js.getPendingJob(JOB_ID) != null) return;
        js.schedule(new JobInfo.Builder(JOB_ID, new ComponentName(ctx, Barometer.class))
                .setPeriodic(15 * 60 * 1000)
                .setPersisted(true)
                .build());
    }

    // Moyenne de quelques mesures, enregistrée si le dernier relevé date de plus de 10 minutes.
    static void sample(Context ctx, Runnable done) {
        Sensor s = sensor(ctx);
        if (s == null || System.currentTimeMillis() - last(ctx) < MIN_GAP) { done.run(); return; }
        SensorManager sm = ctx.getSystemService(SensorManager.class);
        Handler h = new Handler(Looper.getMainLooper());
        var l = new SensorEventListener() {
            float sum; int n; boolean over;
            @Override public void onSensorChanged(SensorEvent e) {
                sum += e.values[0];
                if (++n >= 5) finish();
            }
            @Override public void onAccuracyChanged(Sensor x, int a) { }
            void finish() {
                if (over) return;
                over = true;
                sm.unregisterListener(this);
                h.removeCallbacksAndMessages(null);
                if (n > 0) save(ctx, sum / n);
                done.run();
            }
        };
        sm.registerListener(l, s, SensorManager.SENSOR_DELAY_NORMAL);
        h.postDelayed(l::finish, 5000);
    }

    private static Sensor sensor(Context ctx) {
        return ctx.getSystemService(SensorManager.class).getDefaultSensor(Sensor.TYPE_PRESSURE);
    }

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences("barometre", Context.MODE_PRIVATE);
    }

    private static long last(Context ctx) {
        try {
            JSONArray a = new JSONArray(prefs(ctx).getString("s", "[]"));
            return a.length() == 0 ? 0 : a.getJSONArray(a.length() - 1).getLong(0);
        } catch (Exception e) {
            return 0;
        }
    }

    private static synchronized void save(Context ctx, float hPa) {
        try {
            long now = System.currentTimeMillis();
            JSONArray old = new JSONArray(prefs(ctx).getString("s", "[]")), keep = new JSONArray();
            for (int i = 0; i < old.length(); i++) {
                if (now - old.getJSONArray(i).getLong(0) < KEEP) keep.put(old.getJSONArray(i));
            }
            keep.put(new JSONArray().put(now).put(Math.round(hPa * 100) / 100.0));
            prefs(ctx).edit().putString("s", keep.toString()).apply();
        } catch (Exception ignored) { }
    }

    // ---------- Tâche périodique ----------
    @Override
    public boolean onStartJob(JobParameters p) {
        sample(this, () -> jobFinished(p, false));
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters p) {
        return true;
    }
}
