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

import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Iterator;
import java.util.Locale;

// Historique du podomètre : le compteur de pas du téléphone est relevé toutes les heures environ, même app
// fermée, sans réseau. Les pas faits depuis le relevé précédent sont ajoutés au jour du relevé (précision :
// une heure au passage de minuit). Le cumul « c » ne repart jamais à zéro, même quand le téléphone redémarre
// (son compteur, lui, repart de zéro) : les sessions du podomètre s'en servent. 30 jours gardés.
public class StepLog extends JobService {
    private static final int JOB_ID = 44, KEEP_DAYS = 30;

    static void schedule(Context ctx) {
        if (sensor(ctx) == null) return;
        JobScheduler js = ctx.getSystemService(JobScheduler.class);
        if (js.getPendingJob(JOB_ID) != null) return;
        js.schedule(new JobInfo.Builder(JOB_ID, new ComponentName(ctx, StepLog.class))
                .setPeriodic(60 * 60 * 1000)
                .setPersisted(true)
                .build());
    }

    static Sensor sensor(Context ctx) {
        return ctx.getSystemService(SensorManager.class).getDefaultSensor(Sensor.TYPE_STEP_COUNTER);
    }

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences("pas", Context.MODE_PRIVATE);
    }

    // Nouveau total du compteur du téléphone : ajoute la différence au jour courant et au cumul.
    static synchronized void record(Context ctx, long total) {
        SharedPreferences sp = prefs(ctx);
        long last = sp.getLong("t", -1), cum = sp.getLong("c", 0);
        // Premier relevé : point de départ seulement. Total plus petit : le téléphone a redémarré.
        long delta = last < 0 ? 0 : total >= last ? total - last : total;
        SharedPreferences.Editor ed = sp.edit().putLong("t", total);
        if (delta > 0) {
            try {
                JSONObject d = new JSONObject(sp.getString("d", "{}"));
                String today = day(System.currentTimeMillis());
                d.put(today, d.optLong(today) + delta);
                String oldest = day(System.currentTimeMillis() - (KEEP_DAYS - 1) * 86400000L);
                for (Iterator<String> it = d.keys(); it.hasNext(); ) if (it.next().compareTo(oldest) < 0) it.remove();
                ed.putString("d", d.toString()).putLong("c", cum + delta);
            } catch (Exception ignored) { }
        }
        ed.apply();
    }

    static long cum(Context ctx) { return prefs(ctx).getLong("c", 0); }

    static String days(Context ctx) { return prefs(ctx).getString("d", "{}"); }

    private static String day(long t) {
        return new SimpleDateFormat("yyyy-MM-dd", Locale.FRANCE).format(new Date(t));
    }

    // ---------- Tâche périodique ----------
    @Override
    public boolean onStartJob(JobParameters p) {
        Sensor s = sensor(this);
        if (s == null) return false;
        SensorManager sm = getSystemService(SensorManager.class);
        Handler h = new Handler(Looper.getMainLooper());
        var l = new SensorEventListener() {
            boolean over;
            @Override public void onSensorChanged(SensorEvent e) {
                record(StepLog.this, (long) e.values[0]);
                finish();
            }
            @Override public void onAccuracyChanged(Sensor x, int a) { }
            void finish() {
                if (over) return;
                over = true;
                sm.unregisterListener(this);
                h.removeCallbacksAndMessages(null);
                jobFinished(p, false);
            }
        };
        sm.registerListener(l, s, SensorManager.SENSOR_DELAY_NORMAL);
        h.postDelayed(l::finish, 10000);
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters p) {
        return true;
    }
}
