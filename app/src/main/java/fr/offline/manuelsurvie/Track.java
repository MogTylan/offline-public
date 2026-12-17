package fr.offline.manuelsurvie;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.webkit.JavascriptInterface;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileWriter;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;

// Pont entre la page Trace et le service d'enregistrement : démarrer, mettre en pause, terminer,
// historique des traces (fichiers tracks/<id>.csv, noms dans les préférences), export GPX.
final class Track {
    static final int PERMISSION_REQUEST = 10;
    private final Activity activity;
    private final SharedPreferences prefs;

    Track(Activity activity) {
        this.activity = activity;
        prefs = activity.getSharedPreferences("traces", Context.MODE_PRIVATE);
    }

    private void send(String action) {
        Intent i = new Intent(activity, TrackService.class).setAction(action);
        if (Build.VERSION.SDK_INT >= 26) activity.startForegroundService(i);
        else activity.startService(i);
    }

    private boolean allowed() {
        return activity.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    // « idle », « rec » ou « pause ». Si le système a arrêté le service pendant un enregistrement, on le relance.
    @JavascriptInterface
    public String state() {
        String s = prefs.getString("state", "idle");
        if (!s.equals("idle") && !TrackService.running && allowed()) {
            activity.runOnUiThread(() -> send(s.equals("rec") ? TrackService.RESUME : TrackService.PAUSE));
        }
        return s;
    }

    // Faux si l'autorisation de position manque : elle est alors demandée.
    @JavascriptInterface
    public boolean start() {
        java.util.List<String> perms = new java.util.ArrayList<>();
        if (!allowed()) { perms.add(Manifest.permission.ACCESS_FINE_LOCATION); perms.add(Manifest.permission.ACCESS_COARSE_LOCATION); }
        if (Build.VERSION.SDK_INT >= 33 && activity.checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED) perms.add("android.permission.POST_NOTIFICATIONS");
        // Les pas sont comptés si « activité physique » est autorisée ; sinon la trace se fait quand même.
        if (Build.VERSION.SDK_INT >= 29 && activity.checkSelfPermission("android.permission.ACTIVITY_RECOGNITION") != PackageManager.PERMISSION_GRANTED
                && !prefs.getBoolean("askedSteps", false)) {
            perms.add("android.permission.ACTIVITY_RECOGNITION");
            prefs.edit().putBoolean("askedSteps", true).apply();
        }
        if (!allowed()) {
            activity.requestPermissions(perms.toArray(new String[0]), PERMISSION_REQUEST);
            return false;
        }
        if (!perms.isEmpty()) activity.requestPermissions(perms.toArray(new String[0]), PERMISSION_REQUEST);
        prefs.edit().putString("state", "rec").putLong("start", System.currentTimeMillis()).apply();
        activity.runOnUiThread(() -> send(TrackService.START));
        return true;
    }

    @JavascriptInterface
    public void pause() {
        prefs.edit().putString("state", "pause").apply();
        activity.runOnUiThread(() -> send(TrackService.PAUSE));
    }

    @JavascriptInterface
    public void resume() {
        prefs.edit().putString("state", "rec").apply();
        activity.runOnUiThread(() -> send(TrackService.RESUME));
    }

    // Termine la trace et l'enregistre dans l'historique ; renvoie son identifiant.
    @JavascriptInterface
    public String stop(String name) {
        // Arrêt par startService : relancer en premier plan un service déjà arrêté ferait fermer l'app par Android.
        if (TrackService.running) activity.runOnUiThread(() -> activity.startService(new Intent(activity, TrackService.class).setAction(TrackService.STOP)));
        prefs.edit().putString("state", "idle").apply();
        String id = Long.toString(System.currentTimeMillis(), 36);
        File cur = TrackService.current(activity);
        if (!cur.exists() || cur.length() == 0) return "";
        cur.renameTo(new File(TrackService.dir(activity), id + ".csv"));
        try {
            JSONObject meta = new JSONObject(prefs.getString("meta", "{}"));
            meta.put(id, new JSONObject().put("name", name).put("start", prefs.getLong("start", 0)));
            prefs.edit().putString("meta", meta.toString()).apply();
        } catch (Exception ignored) { }
        return id;
    }

    // Points de la trace en cours, ou d'une trace enregistrée (format CSV).
    @JavascriptInterface
    public String points(String id) {
        File f = id.isEmpty() ? TrackService.current(activity) : new File(TrackService.dir(activity), id + ".csv");
        try {
            return f.exists() ? new String(Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8) : "";
        } catch (Exception e) {
            return "";
        }
    }

    @JavascriptInterface
    public String list() {
        try {
            JSONObject meta = new JSONObject(prefs.getString("meta", "{}"));
            JSONArray out = new JSONArray();
            for (java.util.Iterator<String> it = meta.keys(); it.hasNext(); ) {
                String id = it.next();
                out.put(meta.getJSONObject(id).put("id", id));
            }
            return out.toString();
        } catch (Exception e) {
            return "[]";
        }
    }

    @JavascriptInterface
    public void rename(String id, String name) {
        try {
            JSONObject meta = new JSONObject(prefs.getString("meta", "{}"));
            if (meta.has(id)) meta.getJSONObject(id).put("name", name);
            prefs.edit().putString("meta", meta.toString()).apply();
        } catch (Exception ignored) { }
    }

    @JavascriptInterface
    public void remove(String id) {
        new File(TrackService.dir(activity), id + ".csv").delete();
        try {
            JSONObject meta = new JSONObject(prefs.getString("meta", "{}"));
            meta.remove(id);
            prefs.edit().putString("meta", meta.toString()).apply();
        } catch (Exception ignored) { }
    }

    // Partage d'un fichier GPX préparé par la page (CoMaps, messagerie…).
    @JavascriptInterface
    public void share(String fileName, String gpx) {
        try {
            File d = new File(activity.getCacheDir(), "gpx");
            d.mkdirs();
            File f = new File(d, fileName.replaceAll("[^\\w\\- ]", "_") + ".gpx");
            try (FileWriter w = new FileWriter(f)) { w.write(gpx); }
            Uri uri = Uri.parse("content://" + activity.getPackageName() + ".gpx/" + Uri.encode(f.getName()));
            Intent send = new Intent(Intent.ACTION_SEND).setType("application/gpx+xml")
                    .putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            send.setClipData(android.content.ClipData.newRawUri(f.getName(), uri));
            activity.runOnUiThread(() -> activity.startActivity(Intent.createChooser(send, "Exporter la trace")));
        } catch (Exception ignored) { }
    }
}
