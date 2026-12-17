package fr.offline.manuelsurvie;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.webkit.JavascriptInterface;

import org.json.JSONArray;
import org.json.JSONObject;

// Rappels des événements du calendrier : une alarme Android par rappel, qui affiche une
// notification à l'heure prévue, app fermée comprise. La liste est gardée pour reprogrammer
// les alarmes après un redémarrage du téléphone (Android les efface).
public class ReminderReceiver extends BroadcastReceiver {
    private static final String CHANNEL = "rappels";
    private static final String FIRE = "fr.offline.RAPPEL";

    // ---------- Pont vers la page ----------
    static final class Bridge {
        private final Context ctx;
        Bridge(Context ctx) { this.ctx = ctx; }

        // rappels : [{ id, at (ms), title, text }] ; remplace la liste précédente.
        @JavascriptInterface
        public void set(String json) {
            cancelAll(ctx);
            ctx.getSharedPreferences("rappels", Context.MODE_PRIVATE).edit().putString("list", json).apply();
            scheduleAll(ctx);
            // Sur Android 13 et plus, les notifications demandent une autorisation.
            if (Build.VERSION.SDK_INT >= 33 && ctx instanceof android.app.Activity
                    && ctx.checkSelfPermission("android.permission.POST_NOTIFICATIONS") != android.content.pm.PackageManager.PERMISSION_GRANTED) {
                android.app.Activity a = (android.app.Activity) ctx;
                a.runOnUiThread(() -> a.requestPermissions(new String[] { "android.permission.POST_NOTIFICATIONS" }, 11));
            }
        }
    }

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("rappels", Context.MODE_PRIVATE);
    }

    private static PendingIntent pending(Context c, JSONObject r) throws Exception {
        Intent i = new Intent(c, ReminderReceiver.class).setAction(FIRE)
                .putExtra("title", r.optString("title")).putExtra("text", r.optString("text"));
        return PendingIntent.getBroadcast(c, r.getString("id").hashCode(), i,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static void scheduleAll(Context c) {
        AlarmManager am = c.getSystemService(AlarmManager.class);
        try {
            JSONArray a = new JSONArray(prefs(c).getString("list", "[]"));
            long now = System.currentTimeMillis();
            for (int i = 0; i < a.length(); i++) {
                JSONObject r = a.getJSONObject(i);
                long at = r.getLong("at");
                if (at <= now) continue;
                PendingIntent p = pending(c, r);
                boolean exact = Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms();
                if (exact) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, p);
                else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, p);
            }
        } catch (Exception ignored) { }
    }

    private static void cancelAll(Context c) {
        AlarmManager am = c.getSystemService(AlarmManager.class);
        try {
            JSONArray a = new JSONArray(prefs(c).getString("list", "[]"));
            for (int i = 0; i < a.length(); i++) am.cancel(pending(c, a.getJSONObject(i)));
        } catch (Exception ignored) { }
    }

    @Override
    public void onReceive(Context c, Intent intent) {
        if (Intent.ACTION_BOOT_COMPLETED.equals(intent.getAction())) { scheduleAll(c); return; }
        if (!FIRE.equals(intent.getAction()) || !Notifs.on(c, "rappels")) return;
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel(CHANNEL, "Rappels du calendrier", NotificationManager.IMPORTANCE_HIGH));
        Intent open = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        PendingIntent tap = PendingIntent.getActivity(c, 3, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification n = new Notification.Builder(c, CHANNEL)
                .setSmallIcon(R.drawable.ic_notif)
                .setContentTitle("Offline · " + intent.getStringExtra("title"))
                .setContentText(intent.getStringExtra("text"))
                .setContentIntent(tap)
                .setAutoCancel(true)
                .build();
        try { nm.notify((int) (System.currentTimeMillis() % 100000), n); } catch (SecurityException ignored) { }
        Historique.ajoute(c, "rappels", intent.getStringExtra("title"), intent.getStringExtra("text"), "#/calendrier");
    }
}
