package fr.offline.manuelsurvie;

import android.app.Activity;
import android.content.Context;
import android.location.LocationManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

// Actions du menu : rechercher une mise à jour à la demande, et rafraîchir les données d'aide
// du GPS (A-GPS : position prévue des satellites), qui accélèrent ensuite la localisation, même hors ligne.
final class Maintenance {
    private final Activity activity;
    private final WebView web;
    private final Updater updater;

    Maintenance(Activity activity, WebView web, Updater updater) {
        this.activity = activity;
        this.web = web;
        this.updater = updater;
    }

    // Réseau disponible (connexion qui donne accès à internet) ; la page est aussi prévenue de chaque changement.
    @JavascriptInterface
    public boolean online() {
        try {
            android.net.ConnectivityManager cm = activity.getSystemService(android.net.ConnectivityManager.class);
            android.net.NetworkCapabilities c = cm.getNetworkCapabilities(cm.getActiveNetwork());
            return c != null && c.hasCapability(android.net.NetworkCapabilities.NET_CAPABILITY_INTERNET);
        } catch (Exception e) {
            return false;
        }
    }

    void watchNetwork() {
        try {
            android.net.ConnectivityManager cm = activity.getSystemService(android.net.ConnectivityManager.class);
            cm.registerDefaultNetworkCallback(new android.net.ConnectivityManager.NetworkCallback() {
                // À la perte, l'ancienne connexion peut encore être vue un court instant : on annonce
                // directement « pas de réseau » au lieu de revérifier.
                @Override public void onLost(android.net.Network n) { send(false); }
                @Override public void onCapabilitiesChanged(android.net.Network n, android.net.NetworkCapabilities c) {
                    send(c.hasCapability(android.net.NetworkCapabilities.NET_CAPABILITY_INTERNET));
                }
                @Override public void onUnavailable() { send(false); }
            });
        } catch (Exception ignored) { }
    }

    // Appelé au retour dans l'app.
    void notifyPage() {
        send(online());
    }

    private void send(boolean on) {
        activity.runOnUiThread(() -> web.evaluateJavascript("window.onNet&&onNet(" + on + ")", null));
    }

    // Page des connexions d'Android (données mobiles, Wi-Fi, mode avion) : une application ne peut pas les changer elle-même.
    @JavascriptInterface
    public void openNetwork() {
        activity.runOnUiThread(() -> {
            try {
                activity.startActivity(new android.content.Intent(android.provider.Settings.ACTION_WIRELESS_SETTINGS));
            } catch (Exception ignored) { }
        });
    }

    @JavascriptInterface
    public void checkUpdate() {
        check(false);
    }

    // Recherche lancée par l'actualisation automatique.
    @JavascriptInterface
    public void checkUpdateAuto() {
        check(true);
    }

    private void check(boolean auto) {
        updater.checkNow(r -> activity.runOnUiThread(() ->
                web.evaluateJavascript("window.onUpdateCheck&&onUpdateCheck('" + r + "')", null)), auto);
    }

    // Vrai si Android a accepté la demande (selon les téléphones, l'aide vient de Google ou du fabricant).
    @JavascriptInterface
    public boolean refreshGps() {
        try {
            LocationManager lm = (LocationManager) activity.getSystemService(Context.LOCATION_SERVICE);
            boolean a = lm.sendExtraCommand(LocationManager.GPS_PROVIDER, "force_xtra_injection", null);
            boolean b = lm.sendExtraCommand(LocationManager.GPS_PROVIDER, "force_time_injection", null);
            return a || b;
        } catch (Exception e) {
            return false;
        }
    }
}
