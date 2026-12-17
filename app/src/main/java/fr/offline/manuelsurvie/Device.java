package fr.offline.manuelsurvie;

import android.app.Activity;
import android.content.Context;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraManager;
import android.media.AudioManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

// Lampe torche (flash de l'appareil photo, sans autorisation), écran maintenu allumé et volume
// au maximum pour les outils de signalisation. Les rythmes (SOS, montagne) sont joués par la page.
final class Device {
    private final Activity activity;
    private final WebView web;
    private final CameraManager cm;
    private String flash;

    Device(Activity activity, WebView web) {
        this.activity = activity;
        this.web = web;
        cm = (CameraManager) activity.getSystemService(Context.CAMERA_SERVICE);
        try {
            for (String id : cm.getCameraIdList()) {
                Boolean has = cm.getCameraCharacteristics(id).get(CameraCharacteristics.FLASH_INFO_AVAILABLE);
                if (Boolean.TRUE.equals(has)) { flash = id; break; }
            }
        } catch (Exception ignored) { }
    }

    // Champ de vision de l'appareil photo arrière, en degrés, sur le grand côté du capteur ; 0 si inconnu.
    @JavascriptInterface
    public double cameraFov() {
        try {
            for (String id : cm.getCameraIdList()) {
                CameraCharacteristics c = cm.getCameraCharacteristics(id);
                Integer facing = c.get(CameraCharacteristics.LENS_FACING);
                if (facing == null || facing != CameraCharacteristics.LENS_FACING_BACK) continue;
                android.util.SizeF size = c.get(CameraCharacteristics.SENSOR_INFO_PHYSICAL_SIZE);
                float[] focal = c.get(CameraCharacteristics.LENS_INFO_AVAILABLE_FOCAL_LENGTHS);
                if (size == null || focal == null || focal.length == 0 || focal[0] <= 0) return 0;
                double side = Math.max(size.getWidth(), size.getHeight());
                return Math.toDegrees(2 * Math.atan(side / (2 * focal[0])));
            }
        } catch (Exception ignored) { }
        return 0;
    }

    @JavascriptInterface
    public boolean hasTorch() {
        return flash != null;
    }

    // Batterie : pourcentage, négatif si le téléphone charge (-62 = 62 % en charge), 0 si inconnu.
    @JavascriptInterface
    public int battery() {
        // Compteur de la batterie d'abord : certains Xiaomi (Redmi Note 13) gardent un ACTION_BATTERY_CHANGED périmé.
        try {
            android.os.BatteryManager bm = (android.os.BatteryManager) activity.getSystemService(android.content.Context.BATTERY_SERVICE);
            int pct = bm == null ? -1 : bm.getIntProperty(android.os.BatteryManager.BATTERY_PROPERTY_CAPACITY);
            if (pct > 0 && pct <= 100) {
                boolean charging = bm.isCharging();
                if (!charging) {
                    int st = bm.getIntProperty(android.os.BatteryManager.BATTERY_PROPERTY_STATUS);
                    charging = st == android.os.BatteryManager.BATTERY_STATUS_CHARGING || st == android.os.BatteryManager.BATTERY_STATUS_FULL;
                }
                return charging ? -pct : pct;
            }
        } catch (Exception ignored) {}
        try {
            android.content.Intent b = activity.registerReceiver(null, new android.content.IntentFilter(android.content.Intent.ACTION_BATTERY_CHANGED));
            if (b == null) return 0;
            int level = b.getIntExtra(android.os.BatteryManager.EXTRA_LEVEL, -1), scale = b.getIntExtra(android.os.BatteryManager.EXTRA_SCALE, 100);
            int status = b.getIntExtra(android.os.BatteryManager.EXTRA_STATUS, -1);
            if (level < 0 || scale <= 0) return 0;
            int pct = Math.max(1, Math.round(level * 100f / scale));
            boolean charging = status == android.os.BatteryManager.BATTERY_STATUS_CHARGING || status == android.os.BatteryManager.BATTERY_STATUS_FULL;
            return charging ? -pct : pct;
        } catch (Exception e) {
            return 0;
        }
    }

    @JavascriptInterface
    public void torch(boolean on) {
        if (flash == null) return;
        try { cm.setTorchMode(flash, on); } catch (Exception ignored) { }
    }

    @JavascriptInterface
    public void keepAwake(boolean on) {
        activity.runOnUiThread(() -> web.setKeepScreenOn(on));
    }

    // Applications radio FM fournies par les fabricants (la FM n'a pas d'interface Android standard).
    private static final String[] FM_APPS = {
            "com.sec.android.app.fm", "com.samsung.android.app.fm", "com.android.fmradio", "com.caf.fmradio",
            "com.miui.fm", "com.miui.fmradio", "com.motorola.fmplayer", "com.huawei.android.FMRadio",
            "com.mediatek.FMRadio", "com.oppo.fmradio", "com.coloros.fmradio", "com.lge.fmradio",
            "com.sonyericsson.fmradio", "com.sonymobile.fmradio", "com.asus.fmradio", "com.zte.fmradio" };

    @JavascriptInterface
    public boolean openFm() {
        for (String p : FM_APPS) {
            android.content.Intent i = activity.getPackageManager().getLaunchIntentForPackage(p);
            if (i != null) { activity.startActivity(i); return true; }
        }
        return false;
    }

    // Lien vers un site : ouvert dans le navigateur du téléphone (la WebView d'Offline reste hors ligne).
    @JavascriptInterface
    public void openUrl(String url) {
        if (!url.startsWith("https://")) return;
        try {
            activity.startActivity(new android.content.Intent(android.content.Intent.ACTION_VIEW, android.net.Uri.parse(url)));
        } catch (Exception ignored) { }
    }

    // Page officielle d'une alerte, dans le navigateur interne d'Offline (Navigateur.java).
    @JavascriptInterface
    public void openInternal(String url) {
        if (!url.startsWith("https://")) return;
        try {
            activity.startActivity(new android.content.Intent(activity, Navigateur.class).putExtra("url", url));
        } catch (Exception ignored) { }
    }

    // Partager l'application : le lien de téléchargement, ou le fichier APK lui-même (Quick Share,
    // Bluetooth… sans internet). L'APK est copié dans cache/gpx, servi par GpxProvider.
    @JavascriptInterface
    public void shareText(String text) {
        android.content.Intent send = new android.content.Intent(android.content.Intent.ACTION_SEND)
                .setType("text/plain").putExtra(android.content.Intent.EXTRA_TEXT, text);
        activity.runOnUiThread(() -> activity.startActivity(android.content.Intent.createChooser(send, "Partager Offline")));
    }

    @JavascriptInterface
    public void shareApk() {
        new Thread(() -> {
            try {
                java.io.File d = new java.io.File(activity.getCacheDir(), "gpx");
                d.mkdirs();
                java.io.File out = new java.io.File(d, "Offline.apk");
                java.nio.file.Files.copy(new java.io.File(activity.getApplicationInfo().sourceDir).toPath(), out.toPath(),
                        java.nio.file.StandardCopyOption.REPLACE_EXISTING);
                android.net.Uri uri = android.net.Uri.parse("content://" + activity.getPackageName() + ".gpx/Offline.apk");
                android.content.Intent send = new android.content.Intent(android.content.Intent.ACTION_SEND)
                        .setType("application/vnd.android.package-archive")
                        .putExtra(android.content.Intent.EXTRA_STREAM, uri)
                        .addFlags(android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION);
                send.setClipData(android.content.ClipData.newRawUri("Offline.apk", uri));
                activity.runOnUiThread(() -> activity.startActivity(android.content.Intent.createChooser(send, "Envoyer Offline")));
            } catch (Exception ignored) { }
        }).start();
    }

    @JavascriptInterface
    public void maxVolume() {
        AudioManager am = (AudioManager) activity.getSystemService(Context.AUDIO_SERVICE);
        am.setStreamVolume(AudioManager.STREAM_MUSIC, am.getStreamMaxVolume(AudioManager.STREAM_MUSIC), 0);
    }
}
