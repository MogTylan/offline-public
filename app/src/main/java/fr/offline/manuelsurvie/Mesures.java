package fr.offline.manuelsurvie;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Context;
import android.content.pm.PackageManager;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.media.ToneGenerator;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import java.util.Locale;

// Capteurs (1.75) : luxmètre (capteur de luminosité) et sonomètre (micro), pour les outils Sonomètre, Luxmètre
// et Veille sonore. Le son est seulement mesuré : rien n'est enregistré ni envoyé.
// Le niveau sonore est indicatif : dB = niveau numérique du micro (dBFS) + 90, sans étalonnage.
final class Mesures implements SensorEventListener {
    static final int PERMISSION_REQUEST = 78;
    private final Activity activity;
    private final WebView web;
    private final SensorManager sm;
    private volatile boolean listening;
    private Thread thread;
    private long lastLux;

    Mesures(Activity activity, WebView web) {
        this.activity = activity;
        this.web = web;
        sm = (SensorManager) activity.getSystemService(Context.SENSOR_SERVICE);
    }

    // Luxmètre : false si le téléphone n'a pas de capteur de luminosité.
    @JavascriptInterface
    public boolean light(boolean on) {
        sm.unregisterListener(this);
        if (!on) return true;
        Sensor s = sm.getDefaultSensor(Sensor.TYPE_LIGHT);
        return s != null && sm.registerListener(this, s, SensorManager.SENSOR_DELAY_UI);
    }

    // Sonomètre : « ok » (la mesure démarre), « ask » (autorisation du micro demandée : window.onMicPermission
    // est appelé après la réponse) ou « none » (micro indisponible).
    @JavascriptInterface
    public String sound(boolean on) {
        listening = false;
        if (!on) return "ok";
        if (activity.checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            activity.runOnUiThread(() -> activity.requestPermissions(new String[] { Manifest.permission.RECORD_AUDIO }, PERMISSION_REQUEST));
            return "ask";
        }
        Thread old = thread;
        if (old != null) try { old.join(600); } catch (InterruptedException ignored) { }
        listening = true;
        thread = new Thread(this::measure);
        thread.start();
        return "ok";
    }

    @SuppressLint("MissingPermission")
    private void measure() {
        int rate = 44100, min = AudioRecord.getMinBufferSize(rate, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
        AudioRecord rec = null;
        try {
            // Source « reconnaissance vocale » : sans réglage automatique du volume, qui fausserait la mesure.
            rec = new AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, rate, AudioFormat.CHANNEL_IN_MONO,
                    AudioFormat.ENCODING_PCM_16BIT, Math.max(min, rate));
            rec.startRecording();
            short[] buf = new short[rate / 5];
            while (listening) {
                int n = rec.read(buf, 0, buf.length);
                if (n <= 0) break;
                double sum = 0;
                for (int i = 0; i < n; i++) sum += (double) buf[i] * buf[i];
                double rms = Math.sqrt(sum / n);
                double db = Math.max(0, 20 * Math.log10(Math.max(rms, 1) / 32768.0) + 90);
                String js = String.format(Locale.US, "window.onSound&&onSound(%.1f)", db);
                activity.runOnUiThread(() -> web.evaluateJavascript(js, null));
            }
        } catch (Exception e) {
            activity.runOnUiThread(() -> web.evaluateJavascript("window.onSound&&onSound(null)", null));
        } finally {
            if (rec != null) try { rec.stop(); rec.release(); } catch (Exception ignored) { }
        }
    }

    // Veille sonore : vibration et bip d'alarme.
    @JavascriptInterface
    @SuppressWarnings("deprecation")
    public void alarm() {
        try {
            Vibrator v = (Vibrator) activity.getSystemService(Context.VIBRATOR_SERVICE);
            if (v != null) v.vibrate(VibrationEffect.createWaveform(new long[] { 0, 400, 150, 400, 150, 400 }, -1));
        } catch (Exception ignored) { }
        try {
            ToneGenerator t = new ToneGenerator(AudioManager.STREAM_ALARM, 100);
            t.startTone(ToneGenerator.TONE_CDMA_ALERT_CALL_GUARD, 1500);
            web.postDelayed(t::release, 2000);
        } catch (Exception ignored) { }
    }

    void stop() {
        listening = false;
        sm.unregisterListener(this);
    }

    void onPermissionResult() {
        boolean ok = activity.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED;
        web.evaluateJavascript("window.onMicPermission&&onMicPermission(" + ok + ")", null);
    }

    @Override
    public void onSensorChanged(SensorEvent e) {
        long t = System.currentTimeMillis();
        if (t - lastLux < 200) return;
        lastLux = t;
        web.evaluateJavascript(String.format(Locale.US, "window.onLux&&onLux(%.1f)", e.values[0]), null);
    }

    @Override public void onAccuracyChanged(Sensor s, int a) { }
}
