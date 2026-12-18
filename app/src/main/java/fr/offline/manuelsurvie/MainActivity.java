package fr.offline.manuelsurvie;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.res.Configuration;
import android.location.Location;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.util.Locale;

public class MainActivity extends Activity {
    // Applis de carte hors ligne, par ordre de préférence : CoMaps, puis Organic Maps.
    private static final String[] MAPS = {
            "app.comaps.fdroid", "app.comaps", "app.comaps.google", "app.organicmaps", "app.organicmaps.web" };
    private static final String COMAPS_FDROID = "https://f-droid.org/packages/app.comaps.fdroid/";

    private static final int CAMERA_REQUEST = 62;

    private WebView web;
    private android.webkit.PermissionRequest camRequest;
    private Updater updater;
    private Sensors sensors;
    private AppInstaller apps;
    private Device device;
    private Steps steps;
    private Sauvegarde backup;
    private Impression impression;
    private Dictee dictee;
    private OCR ocr;
    private Viseur viseur;
    private Documents documents;
    private Mesures mesures;
    private Maintenance maint;
    private Weather weather;
    private Places places;
    private Rates rates;
    private Voix voix;

    @Override
    protected void onDestroy() {
        device.torch(false);
        if (voix != null) voix.shutdown();
        super.onDestroy();
    }

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        s.setBlockNetworkLoads(true);
        s.setBuiltInZoomControls(true);
        s.setDisplayZoomControls(false);
        // Image de l'appareil photo de la vue du ciel, lancée sans geste (vidéo muette).
        s.setMediaPlaybackRequiresUserGesture(false);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                // Les liens geo: ouvrent la carte ; seuls les fichiers embarqués s'ouvrent dans l'app.
                if ("geo".equals(uri.getScheme())) { openMap(uri.toString()); return true; }
                // Les liens tel: ouvrent le composeur, numéro prérempli.
                if ("tel".equals(uri.getScheme())) {
                    try { startActivity(new Intent(Intent.ACTION_DIAL, uri)); } catch (ActivityNotFoundException ignored) { }
                    return true;
                }
                // Les liens sms: ouvrent la messagerie, message prérempli (Urgence : position, 114) ; rien ne part seul.
                if ("sms".equals(uri.getScheme())) {
                    try {
                        String u = uri.toString(), body = null;
                        int q = u.indexOf('?');
                        String to = q < 0 ? u.substring(4) : u.substring(4, q);
                        if (q >= 0) for (String kv : u.substring(q + 1).split("&")) if (kv.startsWith("body=")) body = Uri.decode(kv.substring(5));
                        Intent i = new Intent(Intent.ACTION_SENDTO, Uri.parse("smsto:" + to));
                        if (body != null) i.putExtra("sms_body", body);
                        startActivity(i);
                    } catch (Exception ignored) { }
                    return true;
                }
                return !"file".equals(uri.getScheme());
            }
            // Retour prédictif : l'historique de la page a changé (nouvelle page, fenêtre ouverte ou fermée).
            @Override
            public void doUpdateVisitedHistory(WebView view, String url, boolean reload) { syncBack(); }
            @Override
            public void onPageFinished(WebView view, String url) {
                if (insetsJs != null) web.evaluateJavascript(insetsJs, null);
                syncBack();
            }
        });
        // Vue du ciel : la page demande l'appareil photo (getUserMedia) ; seule la vidéo est accordée,
        // après l'autorisation d'Android si elle manque.
        web.setWebChromeClient(new android.webkit.WebChromeClient() {
            @Override
            public void onPermissionRequest(android.webkit.PermissionRequest r) {
                runOnUiThread(() -> {
                    boolean video = java.util.Arrays.asList(r.getResources()).contains(android.webkit.PermissionRequest.RESOURCE_VIDEO_CAPTURE);
                    if (!video) { r.deny(); return; }
                    if (checkSelfPermission(android.Manifest.permission.CAMERA) == android.content.pm.PackageManager.PERMISSION_GRANTED) {
                        r.grant(new String[] { android.webkit.PermissionRequest.RESOURCE_VIDEO_CAPTURE });
                    } else {
                        if (camRequest != null) camRequest.deny();
                        camRequest = r;
                        requestPermissions(new String[] { android.Manifest.permission.CAMERA }, CAMERA_REQUEST);
                    }
                });
            }
        });
        // Android 15, affichage bord à bord : la page reçoit les marges des barres système et de l'encoche (refonte, lot 10).
        web.setOnApplyWindowInsetsListener((v, in) -> { sendInsets(in); return v.onApplyWindowInsets(in); });
        // Barres système aux couleurs du thème choisi dans l'app : fond de la page, icônes foncées ou claires.
        web.addJavascriptInterface(new Object() {
            @JavascriptInterface
            public void barres(boolean clair, String couleur) { runOnUiThread(() -> setBars(clair, couleur)); }
            // Pré-production : version installée plus récente que la dernière publiée (lue par Updater dans version.json).
            // Inconnue (jamais en ligne) : non.
            @JavascriptInterface
            @SuppressWarnings("deprecation")
            public boolean preprod() {
                long publiee = getSharedPreferences("version", MODE_PRIVATE).getLong("publiee", 0);
                try {
                    android.content.pm.PackageInfo p = getPackageManager().getPackageInfo(getPackageName(), 0);
                    long installee = android.os.Build.VERSION.SDK_INT >= 28 ? p.getLongVersionCode() : p.versionCode;
                    return publiee > 0 && installee > publiee;
                } catch (Exception e) { return false; }
            }
            // Version F-Droid : pas de recherche de nouvelle version (Distribution.java).
            @JavascriptInterface
            public boolean fdroid() { return Distribution.FDROID; }
        }, "Systeme");
        sensors = new Sensors(this, web);
        web.addJavascriptInterface(sensors, "Offline");
        weather = new Weather(this, web, sensors);
        web.addJavascriptInterface(weather, "Meteo");
        web.addJavascriptInterface(new Barometer.Bridge(this), "Baro");
        apps = new AppInstaller(this, web);
        web.addJavascriptInterface(apps, "Apps");
        device = new Device(this, web);
        web.addJavascriptInterface(device, "Device");
        steps = new Steps(this, web);
        web.addJavascriptInterface(steps, "Steps");
        web.addJavascriptInterface(new Cells(this), "Cells");
        rates = new Rates(this, web);
        web.addJavascriptInterface(rates, "Rates");
        web.addJavascriptInterface(new Track(this), "Track");
        web.addJavascriptInterface(new FollowService.Bridge(this), "Follow");
        web.addJavascriptInterface(new Geo(this, web), "Geo");
        places = new Places(this, web, sensors);
        web.addJavascriptInterface(places, "Lieux");
        web.addJavascriptInterface(new Donnees(this, web), "Donnees");
        web.addJavascriptInterface(new ReminderReceiver.Bridge(this), "Rappels");
        // Les ponts doivent exister avant le chargement de la page.
        updater = new Updater(this);
        maint = new Maintenance(this, web, updater);
        web.addJavascriptInterface(maint, "Maint");
        maint.watchNetwork();
        Barometer.schedule(this);
        web.addJavascriptInterface(new ObsWatch.Bridge(this), "Veille");
        ObsWatch.schedule(this);
        // Réglages des notifications par thème et veille météo horaire (2.0.6).
        web.addJavascriptInterface(new Notifs.Bridge(this), "Notifs");
        MeteoWatch.schedule(this);
        StepLog.schedule(this);
        // Annonces d'Offline (2.0.42) : fichier public relu toutes les 15 minutes, notification des nouvelles.
        web.addJavascriptInterface(new Annonces.Bridge(this, web), "Annonces");
        web.addJavascriptInterface(new Historique.Bridge(this), "Historique");
        Annonces.schedule(this);
        backup = new Sauvegarde(this, web);
        web.addJavascriptInterface(backup, "Sauvegarde");
        impression = new Impression(this, web);
        web.addJavascriptInterface(impression, "Impression");
        dictee = new Dictee(this, web);
        web.addJavascriptInterface(dictee, "Dictee");
        voix = new Voix(this, web);
        web.addJavascriptInterface(voix, "Voix");
        ocr = new OCR(this, web);
        web.addJavascriptInterface(ocr, "OCR");
        web.addJavascriptInterface(new Produits(this, web), "Produits");
        mesures = new Mesures(this, web);
        web.addJavascriptInterface(mesures, "Mesures");
        web.addJavascriptInterface(new Cartes(this, web), "Cartes");
        documents = new Documents(this, web);
        web.addJavascriptInterface(documents, "Documents");
        // Racine : la caméra du viseur du stock se place sous la WebView (Viseur).
        android.widget.FrameLayout racine = new android.widget.FrameLayout(this);
        racine.addView(web);
        viseur = new Viseur(this, web, racine);
        web.addJavascriptInterface(viseur, "Viseur");
        setContentView(racine);
        applyFullscreen();
        // Notification de l'Observatoire : l'app s'ouvre sur sa page.
        String hash = getIntent().getStringExtra("hash");
        if (hash == null) hash = geoHash(getIntent());
        if (hash != null) web.loadUrl("file:///android_asset/www/index.html" + hash);
        else if (state == null || web.restoreState(state) == null) {
            web.loadUrl("file:///android_asset/www/index.html");
        }
        Updater.announce(this);
        // Premier téléchargement automatique de ce qui manque pour tout utiliser hors ligne.
        weather.prefetch();
        rates.prefetch();
    }

    // geo:0,0 ouvre la carte telle quelle ; dans les autres liens, 0,0 devient la dernière position connue.
    private void openMap(String link) {
        Location l = sensors.lastLocation();
        boolean plain = link.equals("geo:0,0") || (link.startsWith("geo:0,0?z=") && l == null);
        if (l != null && link.startsWith("geo:0,0?")) {
            link = String.format(Locale.US, "geo:%.6f,%.6f", l.getLatitude(), l.getLongitude()) + link.substring(7);
        }
        for (String pkg : MAPS) {
            try {
                if (plain) {
                    Intent launch = getPackageManager().getLaunchIntentForPackage(pkg);
                    if (launch == null) continue;
                    startActivity(launch);
                } else {
                    startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(link)).setPackage(pkg));
                }
                return;
            } catch (ActivityNotFoundException ignored) { }
        }
        new AlertDialog.Builder(this)
                .setTitle("CoMaps n'est pas installée")
                .setPositiveButton("Installer", (d, w) -> {
                    try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(COMAPS_FDROID))); }
                    catch (ActivityNotFoundException ignored) { }
                })
                .setNegativeButton("Annuler", null)
                .show();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        String hash = intent.getStringExtra("hash");
        if (hash != null && hash.matches("#/[a-z]+")) web.evaluateJavascript("location.hash='" + hash + "'", null);
        String geo = geoHash(intent);
        if (geo != null) web.evaluateJavascript("location.hash=" + org.json.JSONObject.quote(geo), null);
    }

    // Lien geo: reçu d'une autre application → page de la carte sur ce point.
    // Formes lues : geo:lat,lon ; geo:0,0?q=lat,lon(nom) ; sinon (adresse en texte, 0,0) la carte s'ouvre telle quelle.
    static String geoHash(Intent intent) {
        Uri u = intent == null || !Intent.ACTION_VIEW.equals(intent.getAction()) ? null : intent.getData();
        if (u == null || !"geo".equals(u.getScheme())) return null;
        String s = u.getEncodedSchemeSpecificPart(), q = null;
        int i = s.indexOf('?');
        if (i >= 0) {
            for (String kv : s.substring(i + 1).split("&")) if (kv.startsWith("q=")) q = Uri.decode(kv.substring(2).replace('+', ' '));
            s = s.substring(0, i);
        }
        String nom = "";
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("^\\s*(-?\\d+(?:\\.\\d+)?)\\s*,\\s*(-?\\d+(?:\\.\\d+)?)\\s*(?:\\((.*)\\))?").matcher(q != null ? q : "");
        double lat, lon;
        if (m.find()) {
            lat = Double.parseDouble(m.group(1)); lon = Double.parseDouble(m.group(2));
            if (m.group(3) != null) nom = m.group(3).trim();
        } else {
            m = java.util.regex.Pattern.compile("^(-?\\d+(?:\\.\\d+)?),(-?\\d+(?:\\.\\d+)?)").matcher(s);
            if (!m.find()) return "#/map";
            lat = Double.parseDouble(m.group(1)); lon = Double.parseDouble(m.group(2));
            if (q != null) nom = q.trim();
        }
        if ((lat == 0 && lon == 0) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return "#/map";
        return String.format(Locale.US, "#/map?lat=%.6f&lon=%.6f", lat, lon) + (nom.isEmpty() ? "" : "&n=" + Uri.encode(nom));
    }

    void setCartePleinEcran(boolean oui) { applyFullscreen(); }

    // Barres d'Android affichées en permanence (2.0.34, demande de Jim), téléphone debout comme couché.
    @SuppressWarnings("deprecation")
    private void applyFullscreen() {
        Window w = getWindow();
        // Encoche de l'appareil photo : la page passe derrière (barre orange), la marge vient de sendInsets.
        if (Build.VERSION.SDK_INT >= 28) {
            android.view.WindowManager.LayoutParams lp = w.getAttributes();
            if (lp.layoutInDisplayCutoutMode != android.view.WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES) {
                lp.layoutInDisplayCutoutMode = android.view.WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
                w.setAttributes(lp);
            }
        }
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController c = w.getInsetsController();
            if (c == null) return;
            c.show(WindowInsets.Type.systemBars());
        } else {
            w.getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    | (barsClair ? View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR : 0));
        }
    }

    // Marges en pixels CSS : --inset-top, --inset-right, --inset-bottom, --inset-left sur <html> (style.css, --sa-*).
    // Avant Android 15, la fenêtre garde ses barres hors de la page : les marges reçues valent 0.
    private String insetsJs;

    @SuppressWarnings("deprecation")
    private void sendInsets(WindowInsets in) {
        float d = getResources().getDisplayMetrics().density;
        int t, r, b, l;
        if (Build.VERSION.SDK_INT >= 30) {
            // En haut, pas de marge pour l'appareil photo (2.0.10, demande de Jim) : la barre orange monte jusqu'au bord,
            // l'appareil photo au centre tombe entre le logo et l'engrenage. Sur les côtés (téléphone couché), la marge reste.
            android.graphics.Insets i = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
            t = in.getInsets(WindowInsets.Type.systemBars()).top; r = i.right; b = i.bottom; l = i.left;
        } else {
            t = in.getSystemWindowInsetTop(); r = in.getSystemWindowInsetRight(); b = in.getSystemWindowInsetBottom(); l = in.getSystemWindowInsetLeft();
            if (Build.VERSION.SDK_INT >= 28 && in.getDisplayCutout() != null) {
                android.view.DisplayCutout dc = in.getDisplayCutout();
                r = Math.max(r, dc.getSafeInsetRight()); b = Math.max(b, dc.getSafeInsetBottom()); l = Math.max(l, dc.getSafeInsetLeft());
            }
        }
        insetsJs = String.format(Locale.US, "(function(s){s.setProperty('--inset-top','%.1fpx');s.setProperty('--inset-right','%.1fpx');"
                + "s.setProperty('--inset-bottom','%.1fpx');s.setProperty('--inset-left','%.1fpx')})(document.documentElement.style)", t / d, r / d, b / d, l / d);
        web.evaluateJavascript(insetsJs, null);
    }

    // Barre d'état et barre de navigation de la couleur des barres d'Offline (--surface), icônes foncées sur le thème
    // clair, claires sur le sombre et la nuit rouge. En bord à bord (Android 15), la page peint elle-même sous les barres :
    // seule la couleur des icônes compte, et le voile que le système pose sous les trois boutons est retiré.
    private boolean barsClair;

    @SuppressWarnings("deprecation")
    private void setBars(boolean clair, String couleur) {
        barsClair = clair;
        Window w = getWindow();
        if (Build.VERSION.SDK_INT >= 29) {
            w.setNavigationBarContrastEnforced(false);
            w.setStatusBarContrastEnforced(false);
        }
        if (Build.VERSION.SDK_INT < 35) {
            try {
                int c = android.graphics.Color.parseColor(couleur);
                w.setStatusBarColor(c);
                w.setNavigationBarColor(c);
                if (Build.VERSION.SDK_INT >= 28) w.setNavigationBarDividerColor(c);
            } catch (IllegalArgumentException | NullPointerException e) { /* couleur illisible : thème Android */ }
        }
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController c = w.getInsetsController();
            if (c == null) return;
            int m = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            c.setSystemBarsAppearance(clair ? m : 0, m);
        } else applyFullscreen();
    }

    // Retour prédictif (Android 13 et plus, sans dépendance) : l'app ne prend le geste que si la page peut revenir en
    // arrière ; sinon le système anime le retour vers l'accueil du téléphone.
    private Object backCallback;
    private boolean backOn;

    private void syncBack() {
        if (Build.VERSION.SDK_INT < 33 || web == null) return;
        boolean want = web.canGoBack();
        if (want == backOn) return;
        android.window.OnBackInvokedDispatcher d = getOnBackInvokedDispatcher();
        if (backCallback == null) backCallback = (android.window.OnBackInvokedCallback) this::goBackInPage;
        if (want) d.registerOnBackInvokedCallback(android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, (android.window.OnBackInvokedCallback) backCallback);
        else d.unregisterOnBackInvokedCallback((android.window.OnBackInvokedCallback) backCallback);
        backOn = want;
    }

    // Le retour du téléphone passe par markBack, comme la flèche, pour sauter les pages en double.
    private void goBackInPage() {
        web.evaluateJavascript("window.markBack&&markBack()", v -> { if (web.canGoBack()) web.goBack(); web.post(this::syncBack); });
    }

    @Override
    public void onConfigurationChanged(Configuration c) {
        super.onConfigurationChanged(c);
        applyFullscreen();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) applyFullscreen();
    }

    @Override
    protected void onResume() {
        super.onResume();
        updater.onResume();
        sensors.onResume();
        maint.notifyPage();
        // Retour dans l'app : lieux retéléchargés si l'on s'est éloigné de plus de 15 km.
        if (places != null) places.prefetch();
        steps.onResume();
        apps.onResume();
        Barometer.sample(this, () -> { });
        syncBack();
    }

    @Override
    protected void onPause() {
        super.onPause();
        sensors.onPause();
        steps.onPause();
        viseur.onPause();
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (backup != null) backup.onResult(code, result, data);
        if (impression != null) impression.onResult(code, result, data);
        if (dictee != null) dictee.onResult(code, result, data);
        if (ocr != null) ocr.onResult(code, result, data);
        if (documents != null) documents.onResult(code, result, data);
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        if (code == Sensors.PERMISSION_REQUEST) { sensors.onPermissionResult(); weather.prefetch(); places.prefetch(); }
        if (code == Steps.PERMISSION_REQUEST) steps.onPermissionResult();
        if (code == Mesures.PERMISSION_REQUEST) mesures.onPermissionResult();
        if (code == Dictee.PERMISSION_REQUEST) dictee.onPermissionResult();
        if (code == Track.PERMISSION_REQUEST) web.evaluateJavascript("window.onTrackPermission&&onTrackPermission()", null);
        boolean granted = results.length > 0 && results[0] == android.content.pm.PackageManager.PERMISSION_GRANTED;
        if (code == OCR.PERMISSION_REQUEST) ocr.onPermissionResult(granted);
        if (code == Viseur.PERMISSION_REQUEST) viseur.onPermissionResult(granted);
        if (code == CAMERA_REQUEST && camRequest != null) {
            if (granted) camRequest.grant(new String[] { android.webkit.PermissionRequest.RESOURCE_VIDEO_CAPTURE });
            else camRequest.deny();
            camRequest = null;
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    // Android 8 à 12 (Android 13 et plus : syncBack).
    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (web.canGoBack()) goBackInPage();
        else super.onBackPressed();
    }
}
