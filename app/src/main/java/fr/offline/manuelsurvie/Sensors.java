package fr.offline.manuelsurvie;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.pm.PackageManager;
import android.hardware.GeomagneticField;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.location.Location;
import android.location.LocationListener;
import android.location.GnssStatus;
import android.location.LocationManager;
import android.os.Bundle;
import android.os.Looper;
import android.view.Surface;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import org.json.JSONArray;
import org.json.JSONObject;

// Boussole et position pour la page « Boussole » : le cap vient du capteur d'orientation,
// la position du GPS, la déclinaison du modèle magnétique intégré à Android. Rien ne passe
// par le réseau et la position ne quitte jamais le téléphone.
final class Sensors implements SensorEventListener, LocationListener {
    static final int PERMISSION_REQUEST = 7;
    private static final String[] PROVIDERS = { LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER };

    private final Activity activity;
    private final WebView web;
    private final SensorManager sm;
    private final LocationManager lm;
    private final float[] rot = new float[9], remapped = new float[9], ori = new float[3];
    private boolean active, asked, hasHeading, motionOnly;
    private double sx, sy;
    private int accuracy = -1;
    // Précision du cap estimée par Android (vecteur de rotation, en degrés) ; -1 : non fournie.
    private float capPrecision = -1;
    private float pressure = Float.NaN;
    private long lastPush;
    private Location loc;

    Sensors(Activity activity, WebView web) {
        this.activity = activity;
        this.web = web;
        sm = (SensorManager) activity.getSystemService(Context.SENSOR_SERVICE);
        lm = (LocationManager) activity.getSystemService(Context.LOCATION_SERVICE);
    }

    // ---------- Appelé depuis la page ----------
    @JavascriptInterface
    public void start() {
        activity.runOnUiThread(() -> { active = true; motionOnly = false; listen(); });
    }

    // Orientation seule (niveau à bulle) : pas de GPS ni de demande de position.
    @JavascriptInterface
    public void startMotion() {
        activity.runOnUiThread(() -> { active = true; motionOnly = true; listen(); });
    }

    @JavascriptInterface
    public void stop() {
        activity.runOnUiThread(() -> { active = false; mute(); });
    }

    // Localisation du téléphone activée (interrupteur « Localisation ») et autorisée pour Offline.
    @JavascriptInterface
    public boolean locationOn() {
        if (!hasPermission()) return false;
        try {
            if (android.os.Build.VERSION.SDK_INT >= 28) return lm.isLocationEnabled();
            for (String p : PROVIDERS) if (lm.isProviderEnabled(p)) return true;
        } catch (Exception ignored) { }
        return false;
    }

    // Position autorisée pour Offline (même si l'interrupteur « Localisation » est coupé).
    @JavascriptInterface
    public boolean allowed() { return hasPermission(); }

    // Ouvre le réglage Android de la localisation (ou demande l'autorisation si elle manque).
    @JavascriptInterface
    public void openLocationSettings() {
        activity.runOnUiThread(() -> {
            if (!hasPermission()) { askPermission(); return; }
            try {
                activity.startActivity(new android.content.Intent(android.provider.Settings.ACTION_LOCATION_SOURCE_SETTINGS));
            } catch (Exception ignored) { }
        });
    }

    @JavascriptInterface
    public void copy(String text) {
        ClipboardManager cb = (ClipboardManager) activity.getSystemService(Context.CLIPBOARD_SERVICE);
        cb.setPrimaryClip(ClipData.newPlainText("Coordonnées", text));
    }

    // ---------- Cycle de vie ----------
    void onResume() { if (active) listen(); }
    void onPause() { mute(); }

    void onPermissionResult() {
        if (active && hasPermission()) startLocation();
        push(true);
    }

    // Dernière position connue, pour centrer la carte.
    @SuppressLint("MissingPermission")
    Location lastLocation() {
        if (loc != null || !hasPermission()) return loc;
        Location best = null;
        for (String p : PROVIDERS) {
            try {
                Location l = lm.getLastKnownLocation(p);
                if (l != null && (best == null || l.getTime() > best.getTime())) best = l;
            } catch (Exception ignored) { }
        }
        return best;
    }

    // « latitude,longitude » de la dernière position connue, ou chaîne vide.
    @JavascriptInterface
    public String derniere() {
        Location l = lastLocation();
        return l == null ? "" : l.getLatitude() + "," + l.getLongitude();
    }

    interface Fix { void on(Location l); }

    // Donne une position : la dernière connue, sinon la première reçue dans les 30 secondes.
    @SuppressLint("MissingPermission")
    void withLocation(Fix done) {
        activity.runOnUiThread(() -> {
            Location l = lastLocation();
            if (l != null || !hasPermission()) {
                if (!hasPermission()) askPermission();
                done.on(l);
                return;
            }
            android.os.Handler h = new android.os.Handler(Looper.getMainLooper());
            LocationListener once = new LocationListener() {
                boolean fired;
                @Override public void onLocationChanged(Location x) { finish(x); }
                @Override public void onStatusChanged(String p, int s, Bundle e) { }
                @Override public void onProviderEnabled(String p) { }
                @Override public void onProviderDisabled(String p) { }
                void finish(Location x) {
                    if (fired) return;
                    fired = true;
                    lm.removeUpdates(this);
                    h.removeCallbacksAndMessages(null);
                    if (x != null) loc = x;
                    done.on(x);
                }
            };
            for (String p : PROVIDERS) {
                try {
                    if (lm.isProviderEnabled(p)) lm.requestLocationUpdates(p, 0, 0, once, Looper.getMainLooper());
                } catch (Exception ignored) { }
            }
            h.postDelayed(() -> once.onLocationChanged((Location) null), 30000);
        });
    }

    private void askPermission() {
        activity.requestPermissions(new String[] {
                Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION },
                PERMISSION_REQUEST);
    }

    private void listen() {
        Sensor r = sm.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR);
        if (r != null) sm.registerListener(this, r, SensorManager.SENSOR_DELAY_UI);
        Sensor pr = sm.getDefaultSensor(Sensor.TYPE_PRESSURE);
        if (pr != null && !motionOnly) sm.registerListener(this, pr, SensorManager.SENSOR_DELAY_NORMAL);
        Sensor m = sm.getDefaultSensor(Sensor.TYPE_MAGNETIC_FIELD);
        if (m != null) sm.registerListener(this, m, SensorManager.SENSOR_DELAY_NORMAL);
        if (motionOnly) { push(true); return; }
        if (hasPermission()) startLocation();
        else if (!asked) {
            asked = true;
            askPermission();
        }
        push(true);
    }

    private void mute() {
        sm.unregisterListener(this);
        lm.removeUpdates(this);
        lm.unregisterGnssStatusCallback(gnss);
    }

    // ---------- Satellites ----------
    // Pour chaque constellation : satellites captés, satellites utilisés pour la position, signal moyen (dB-Hz).
    private JSONObject sats = new JSONObject();
    private final GnssStatus.Callback gnss = new GnssStatus.Callback() {
        @Override
        public void onSatelliteStatusChanged(GnssStatus s) {
            try {
                JSONObject out = new JSONObject();
                for (int i = 0; i < s.getSatelliteCount(); i++) {
                    String name = constellation(s.getConstellationType(i));
                    JSONArray c = out.optJSONArray(name);
                    if (c == null) { c = new JSONArray().put(0).put(0).put(0.0); out.put(name, c); }
                    c.put(0, c.getInt(0) + 1);
                    if (s.usedInFix(i)) c.put(1, c.getInt(1) + 1);
                    c.put(2, c.getDouble(2) + s.getCn0DbHz(i));
                }
                sats = out;
                push(false);
            } catch (Exception ignored) { }
        }
    };

    private static String constellation(int t) {
        switch (t) {
            case GnssStatus.CONSTELLATION_GPS: return "GPS";
            case GnssStatus.CONSTELLATION_GALILEO: return "Galileo";
            case GnssStatus.CONSTELLATION_GLONASS: return "GLONASS";
            case GnssStatus.CONSTELLATION_BEIDOU: return "BeiDou";
            case GnssStatus.CONSTELLATION_QZSS: return "QZSS";
            case GnssStatus.CONSTELLATION_SBAS: return "SBAS";
            case GnssStatus.CONSTELLATION_IRNSS: return "NavIC";
            default: return "Autre";
        }
    }

    private boolean hasPermission() {
        return activity.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
                || activity.checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    @SuppressLint("MissingPermission")
    private void startLocation() {
        loc = lastLocation();
        for (String p : PROVIDERS) {
            try {
                if (lm.isProviderEnabled(p)) lm.requestLocationUpdates(p, 1000, 0, this, Looper.getMainLooper());
            } catch (Exception ignored) { }
        }
        try {
            lm.registerGnssStatusCallback(gnss, new android.os.Handler(Looper.getMainLooper()));
        } catch (Exception ignored) { }
    }

    // ---------- Capteurs ----------
    @Override
    @SuppressWarnings("deprecation")
    public void onSensorChanged(SensorEvent e) {
        if (e.sensor.getType() == Sensor.TYPE_PRESSURE) {
            pressure = Float.isNaN(pressure) ? e.values[0] : pressure * 0.8f + e.values[0] * 0.2f;
            return;
        }
        // État du calibrage lu à chaque mesure du champ magnétique : beaucoup de téléphones ne rappellent pas
        // onAccuracyChanged une fois la boussole calibrée (le « Boussole à calibrer » restait affiché).
        if (e.sensor.getType() == Sensor.TYPE_MAGNETIC_FIELD) {
            if (e.accuracy != accuracy) { accuracy = e.accuracy; push(true); }
            return;
        }
        if (e.sensor.getType() != Sensor.TYPE_ROTATION_VECTOR) return;
        if (e.values.length > 4 && e.values[4] > 0) capPrecision = (float) Math.toDegrees(e.values[4]);
        SensorManager.getRotationMatrixFromVector(rot, e.values);
        // Le cap suit l'écran, même téléphone tourné à l'horizontale.
        int x = SensorManager.AXIS_X, y = SensorManager.AXIS_Y;
        switch (activity.getWindowManager().getDefaultDisplay().getRotation()) {
            case Surface.ROTATION_90: x = SensorManager.AXIS_Y; y = SensorManager.AXIS_MINUS_X; break;
            case Surface.ROTATION_180: x = SensorManager.AXIS_MINUS_X; y = SensorManager.AXIS_MINUS_Y; break;
            case Surface.ROTATION_270: x = SensorManager.AXIS_MINUS_Y; y = SensorManager.AXIS_X; break;
        }
        SensorManager.remapCoordinateSystem(rot, x, y, remapped);
        SensorManager.getOrientation(remapped, ori);
        // Lissage sur le cercle, pour que l'aiguille ne tremble pas et passe 359° → 0° sans sauter.
        // Cap = direction « devant soi », perpendiculaire au bord droit de l'écran (axe X), qui reste à peu près
        // horizontal quelle que soit la tenue : à plat, incliné, redressé en marchant, passé la verticale ou penché
        // sur le côté. Le cap d'Android (haut de l'écran) part dans tous les sens téléphone redressé, et se
        // retourne de 180° dès qu'il passe la verticale. Bord droit presque vertical : cap d'Android.
        // On y ajoute la direction du dos du téléphone (−Z) : elle prend le relais quand le bord droit devient
        // vertical (téléphone posé ou tenu sur sa tranche longue), où le premier repère n'a plus de sens (1.67).
        // Les deux repères s'accordent téléphone redressé ; à plat, le dos regarde le sol et ne compte presque pas.
        double ex = -remapped[3] - remapped[2], ny = remapped[0] - remapped[5];
        double a = ex * ex + ny * ny > 0.04 ? Math.atan2(ex, ny) : ori[0];
        if (!hasHeading) { sx = Math.cos(a); sy = Math.sin(a); hasHeading = true; }
        else { sx = sx * 0.85 + Math.cos(a) * 0.15; sy = sy * 0.85 + Math.sin(a) * 0.15; }
        push(false);
    }

    @Override
    public void onAccuracyChanged(Sensor s, int acc) {
        if (s.getType() == Sensor.TYPE_MAGNETIC_FIELD) { accuracy = acc; push(true); }
    }

    @Override
    public void onLocationChanged(Location l) {
        // Chaque point GPS est pris (cap de déplacement à jour) ; un point réseau seulement s'il est plus précis ou si le GPS se tait.
        boolean better = loc == null || android.location.LocationManager.GPS_PROVIDER.equals(l.getProvider())
                || l.getTime() - loc.getTime() > 10000 || l.getAccuracy() <= loc.getAccuracy();
        if (better) { loc = l; push(true); }
    }

    // Sur Android 10 et avant, ces méthodes ne sont pas fournies par défaut.
    @Override public void onStatusChanged(String p, int status, Bundle extras) { }
    @Override public void onProviderEnabled(String p) { }
    @Override public void onProviderDisabled(String p) { }

    // ---------- Envoi à la page ----------
    private void push(boolean now) {
        long t = System.currentTimeMillis();
        if (!now && t - lastPush < 80) return;
        lastPush = t;
        try {
            JSONObject o = new JSONObject();
            o.put("perm", hasPermission());
            if (hasHeading) {
                o.put("h", (Math.toDegrees(Math.atan2(sy, sx)) + 360) % 360);
                // Inclinaisons avant-arrière et gauche-droite, pour le niveau à bulle.
                o.put("p", Math.toDegrees(ori[1]));
                o.put("r", Math.toDegrees(ori[2]));
                // Verticale exprimée dans les axes de l'écran (x droite, y haut, z vers soi) : niveau sur la tranche.
                o.put("u", new org.json.JSONArray().put(remapped[6]).put(remapped[7]).put(remapped[8]));
                // Matrice de rotation complète (axes de l'écran → est, nord, haut) : vue du ciel par l'appareil photo.
                org.json.JSONArray m = new org.json.JSONArray();
                for (float v : remapped) m.put(v);
                o.put("m", m);
            }
            // À calibrer : magnétomètre peu fiable (0) ou faible (1), et cap estimé par Android à plus de 25° près
            // (quand il le fournit) ; un seul bon signal suffit à retirer l'avertissement.
            boolean magFaible = accuracy >= 0 && accuracy <= SensorManager.SENSOR_STATUS_ACCURACY_LOW;
            o.put("cal", magFaible && (capPrecision < 0 || capPrecision > 25));
            if (sats.length() > 0) o.put("sat", sats);
            if (!Float.isNaN(pressure)) o.put("pr", pressure);
            if (loc != null) o.put("prov", loc.getProvider());
            if (loc != null) {
                o.put("lat", loc.getLatitude());
                o.put("lon", loc.getLongitude());
                if (loc.hasAltitude()) o.put("alt", loc.getAltitude());
                if (loc.hasAccuracy()) o.put("acc", loc.getAccuracy());
                // Vitesse (m/s), pour Aller vers ; seulement pour un point récent.
                if (loc.hasSpeed() && t - loc.getTime() < 5000) o.put("v", loc.getSpeed());
                o.put("t", loc.getTime());
                // Cap de déplacement GPS (nord géographique), fiable dès 1 m/s : insensible aux aimants (supports de
                // voiture), au métal et à la tenue du téléphone, contrairement à la boussole (1.67).
                if (loc.hasBearing() && loc.hasSpeed() && loc.getSpeed() >= 1f && t - loc.getTime() < 5000
                        && (android.os.Build.VERSION.SDK_INT < 26 || !loc.hasBearingAccuracy() || loc.getBearingAccuracyDegrees() <= 30f))
                    o.put("c", loc.getBearing());
                o.put("d", new GeomagneticField((float) loc.getLatitude(), (float) loc.getLongitude(),
                        (float) loc.getAltitude(), t).getDeclination());
            }
            web.evaluateJavascript("window.onSensors&&onSensors(" + o + ")", null);
        } catch (Exception ignored) { }
    }
}
