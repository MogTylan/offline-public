package fr.offline.manuelsurvie;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;

// Reçoit le résultat de la session d'installation : quand Android attend la confirmation
// de l'utilisateur, on affiche son écran d'installation ; sinon on prévient l'installateur
// d'applications, qui passe à la suivante.
public class UpdateReceiver extends BroadcastReceiver {
    interface Done { void on(boolean ok); }
    static Done done;

    @Override
    @SuppressWarnings("deprecation")
    public void onReceive(Context context, Intent intent) {
        int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        if (status != PackageInstaller.STATUS_PENDING_USER_ACTION) {
            Done d = done;
            if (d != null) d.on(status == PackageInstaller.STATUS_SUCCESS);
            return;
        }
        Intent confirm = intent.getParcelableExtra(Intent.EXTRA_INTENT);
        if (confirm == null) return;
        confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        context.startActivity(confirm);
    }
}
