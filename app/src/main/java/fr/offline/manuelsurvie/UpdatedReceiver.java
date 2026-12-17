package fr.offline.manuelsurvie;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

// Android prévient l'app quand elle vient d'être mise à jour. Android interdit à une app de se
// relancer seule à ce moment-là : on affiche donc une notification, qui rouvre Offline d'un appui.
public class UpdatedReceiver extends BroadcastReceiver {
    private static final String CHANNEL = "mises-a-jour";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (!Intent.ACTION_MY_PACKAGE_REPLACED.equals(intent.getAction())) return;
        NotificationManager nm = context.getSystemService(NotificationManager.class);
        // La notification « Nouvelle version » n'a plus lieu d'être (2.54).
        nm.cancel(Annonces.NID_VERSION);
        if (!Notifs.on(context, "maj")) return;
        nm.createNotificationChannel(new NotificationChannel(CHANNEL, "Mises à jour", NotificationManager.IMPORTANCE_HIGH));
        Intent open = new Intent(context, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        PendingIntent tap = PendingIntent.getActivity(context, 0, open,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification n = new Notification.Builder(context, CHANNEL)
                .setSmallIcon(R.drawable.ic_notif)
                .setContentTitle("Offline · Mise à jour")
                .setContentText("Version " + Updater.versionName(context) + " installée")
                .setContentIntent(tap)
                .setAutoCancel(true)
                .build();
        try { nm.notify(1, n); } catch (SecurityException ignored) { }
        Historique.ajoute(context, "maj", "Mise à jour", "Version " + Updater.versionName(context) + " installée", "");
    }
}
