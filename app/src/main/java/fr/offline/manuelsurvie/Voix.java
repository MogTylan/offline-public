package fr.offline.manuelsurvie;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Locale;

// Lecture à voix haute des fiches : synthèse vocale d'Android, hors ligne avec la voix française installée.
// La page envoie des morceaux [{id, t}] ; réponses par window.onVoix(id, état) : start, done, stop, error, nolang.
final class Voix {
    private final Activity activity;
    private final WebView web;
    private TextToSpeech tts;
    private boolean pret;
    private String attente;

    Voix(Activity activity, WebView web) {
        this.activity = activity;
        this.web = web;
    }

    @JavascriptInterface
    public void lire(String json) {
        activity.runOnUiThread(() -> {
            if (tts == null) { attente = json; creer(); return; }
            if (!pret) { attente = json; return; }
            parler(json);
        });
    }

    @JavascriptInterface
    public void stop() {
        activity.runOnUiThread(() -> { attente = null; if (tts != null) tts.stop(); });
    }

    private void creer() {
        tts = new TextToSpeech(activity, status -> activity.runOnUiThread(() -> {
            if (status != TextToSpeech.SUCCESS || tts == null) { js("", "error"); tts = null; return; }
            int r = tts.setLanguage(Locale.FRANCE);
            if (r == TextToSpeech.LANG_MISSING_DATA || r == TextToSpeech.LANG_NOT_SUPPORTED) {
                js("", "nolang");
                try {
                    activity.startActivity(new Intent(TextToSpeech.Engine.ACTION_INSTALL_TTS_DATA));
                } catch (Exception ignored) { }
                tts.shutdown();
                tts = null;
                return;
            }
            tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                @Override public void onStart(String id) { js(id, "start"); }
                @Override public void onDone(String id) { js(id, "done"); }
                @Override public void onStop(String id, boolean interrupted) { js(id, "stop"); }
                @Override public void onError(String id) { js(id, "error"); }
            });
            pret = true;
            if (attente != null) { String j = attente; attente = null; parler(j); }
        }));
    }

    private void parler(String json) {
        try {
            JSONArray a = new JSONArray(json);
            for (int i = 0; i < a.length(); i++) {
                JSONObject o = a.getJSONObject(i);
                tts.speak(o.getString("t"), i == 0 ? TextToSpeech.QUEUE_FLUSH : TextToSpeech.QUEUE_ADD, new Bundle(), o.getString("id"));
            }
        } catch (Exception e) {
            js("", "error");
        }
    }

    void shutdown() {
        if (tts != null) { tts.stop(); tts.shutdown(); tts = null; pret = false; }
    }

    private void js(String id, String etat) {
        String q = JSONObject.quote(id);
        activity.runOnUiThread(() -> web.evaluateJavascript("window.onVoix&&onVoix(" + q + ",'" + etat + "')", null));
    }
}
