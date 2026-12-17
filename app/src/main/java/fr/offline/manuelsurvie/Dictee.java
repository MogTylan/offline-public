package fr.offline.manuelsurvie;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognitionSupport;
import android.speech.RecognitionSupportCallback;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

// Dictée des notes : reconnaissance vocale sur l'appareil (Android 12 et plus), qui marche sans réseau une fois le
// français installé ; sinon la fenêtre de reconnaissance vocale d'Android, qui peut demander du réseau.
// Réponses à la page : window.onDictee(texte, erreur) et window.onDicteeState(écoute en cours).
// Erreurs : none (pas de reconnaissance vocale), perm (micro refusé), download (français à installer), nomodel, empty.
final class Dictee {
    static final int REQ = 35, PERMISSION_REQUEST = 79;
    private final Activity activity;
    private final WebView web;
    private SpeechRecognizer rec;

    Dictee(Activity activity, WebView web) {
        this.activity = activity;
        this.web = web;
    }

    @JavascriptInterface
    public void listen() {
        activity.runOnUiThread(this::begin);
    }

    @JavascriptInterface
    public void stop() {
        activity.runOnUiThread(() -> { if (rec != null) rec.stopListening(); });
    }

    private Intent intent() {
        return new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE, "fr-FR")
                .putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true);
    }

    private void begin() {
        if (Build.VERSION.SDK_INT < 31 || !SpeechRecognizer.isOnDeviceRecognitionAvailable(activity)) { dialog(); return; }
        if (activity.checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            activity.requestPermissions(new String[] { Manifest.permission.RECORD_AUDIO }, PERMISSION_REQUEST);
            return;
        }
        release();
        rec = SpeechRecognizer.createOnDeviceSpeechRecognizer(activity);
        if (Build.VERSION.SDK_INT < 33) { start(); return; }
        // Android 13 et plus : on vérifie que le français est installé, et on lance son téléchargement sinon.
        rec.checkRecognitionSupport(intent(), activity.getMainExecutor(), new RecognitionSupportCallback() {
            @Override
            public void onSupportResult(RecognitionSupport s) {
                if (rec == null) return;
                if (hasFrench(s.getInstalledOnDeviceLanguages())) { start(); return; }
                if (hasFrench(s.getSupportedOnDeviceLanguages()) || hasFrench(s.getPendingOnDeviceLanguages())) {
                    rec.triggerModelDownload(intent());
                    release();
                    js("''", "'download'");
                    return;
                }
                release();
                js("''", "'nomodel'");
            }

            @Override
            public void onError(int error) {
                // Vérification impossible : on tente quand même la reconnaissance.
                if (rec != null) start();
            }
        });
    }

    private static boolean hasFrench(List<String> langs) {
        if (langs != null) for (String l : langs) if (l.toLowerCase().startsWith("fr")) return true;
        return false;
    }

    private void start() {
        rec.setRecognitionListener(new RecognitionListener() {
            @Override public void onReadyForSpeech(Bundle b) { state(true); }
            @Override public void onBeginningOfSpeech() { }
            @Override public void onRmsChanged(float v) { }
            @Override public void onBufferReceived(byte[] b) { }
            @Override public void onEndOfSpeech() { }
            @Override public void onPartialResults(Bundle b) { }
            @Override public void onEvent(int t, Bundle b) { }

            @Override
            public void onResults(Bundle b) {
                ArrayList<String> r = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                release();
                state(false);
                if (r == null || r.isEmpty() || r.get(0).trim().isEmpty()) js("''", "'empty'");
                else js(JSONObject.quote(r.get(0)), "null");
            }

            @Override
            public void onError(int e) {
                release();
                state(false);
                boolean silence = e == SpeechRecognizer.ERROR_NO_MATCH || e == SpeechRecognizer.ERROR_SPEECH_TIMEOUT;
                js("''", silence ? "'empty'" : "'nomodel'");
            }
        });
        rec.startListening(intent());
    }

    // Fenêtre de reconnaissance vocale d'Android : téléphones sans reconnaissance sur l'appareil.
    private void dialog() {
        try { activity.startActivityForResult(intent(), REQ); } catch (Exception e) { js("''", "'none'"); }
    }

    private void release() {
        if (rec != null) { rec.destroy(); rec = null; }
    }

    void onPermissionResult() {
        if (activity.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) begin();
        else js("''", "'perm'");
    }

    void onResult(int code, int result, Intent data) {
        if (code != REQ) return;
        ArrayList<String> r = result == Activity.RESULT_OK && data != null ? data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS) : null;
        if (r == null || r.isEmpty() || r.get(0).trim().isEmpty()) { js("''", "'empty'"); return; }
        js(JSONObject.quote(r.get(0)), "null");
    }

    private void state(boolean on) {
        web.evaluateJavascript("window.onDicteeState&&onDicteeState(" + on + ")", null);
    }

    private void js(String text, String err) {
        activity.runOnUiThread(() -> web.evaluateJavascript("window.onDictee&&onDictee(" + text + "," + err + ")", null));
    }
}
