package fr.offline.manuelsurvie;

import android.Manifest;
import android.app.Activity;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.ImageFormat;
import android.graphics.Matrix;
import android.graphics.Rect;
import android.graphics.YuvImage;
import android.util.Base64;
import android.util.Size;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.widget.FrameLayout;

import androidx.annotation.NonNull;
import androidx.camera.core.Camera;
import androidx.camera.core.CameraSelector;
import androidx.camera.core.FocusMeteringAction;
import androidx.camera.core.ImageAnalysis;
import androidx.camera.core.ImageCapture;
import androidx.camera.core.ImageCaptureException;
import androidx.camera.core.ImageProxy;
import androidx.camera.core.MeteringPoint;
import androidx.camera.core.Preview;
import androidx.camera.core.UseCaseGroup;
import androidx.camera.core.resolutionselector.AspectRatioStrategy;
import androidx.camera.core.resolutionselector.ResolutionSelector;
import androidx.camera.core.resolutionselector.ResolutionStrategy;
import androidx.camera.lifecycle.ProcessCameraProvider;
import androidx.camera.view.PreviewView;
import androidx.lifecycle.Lifecycle;
import androidx.lifecycle.LifecycleOwner;
import androidx.lifecycle.LifecycleRegistry;

import com.google.common.util.concurrent.ListenableFuture;
import com.google.zxing.BarcodeFormat;
import com.google.zxing.BinaryBitmap;
import com.google.zxing.DecodeHintType;
import com.google.zxing.LuminanceSource;
import com.google.zxing.MultiFormatReader;
import com.google.zxing.PlanarYUVLuminanceSource;
import com.google.zxing.Result;
import com.google.zxing.common.GlobalHistogramBinarizer;
import com.google.zxing.common.HybridBinarizer;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;
import java.util.Arrays;
import java.util.EnumMap;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

// Viseur du stock par la caméra d'Android (CameraX), sous la page : l'image passée par la WebView (getUserMedia) était
// de mauvaise qualité et sans mise au point sur beaucoup de téléphones, si bien que les codes-barres n'étaient pas lus.
// La page garde son interface (cadre, déclencheur, lampe) et devient transparente au-dessus de l'image de la caméra.
// Code-barres : chaque image est lue par ZXing dans la zone du cadre, en pleine résolution. Date et chiffres du code :
// la page demande la zone du cadre (image()) et la lit avec Tesseract. Photo : capteur entier (photo()).
final class Viseur implements LifecycleOwner {
    static final int PERMISSION_REQUEST = 64;
    private static final int MAX = 2000;
    private final Activity activity;
    private final WebView web;
    private final FrameLayout racine;
    private final ExecutorService analyse = Executors.newSingleThreadExecutor();
    private LifecycleRegistry cycle = new LifecycleRegistry(this);
    private PreviewView vue;
    private Camera camera;
    private ImageCapture capture;
    private ProcessCameraProvider fournisseur;
    private String mode = "code", resultat;
    private boolean ouvert, enAttente;
    // Zone du cadre dans l'écran (0 à 1).
    private volatile float cx = .12f, cy = .3f, cw = .76f, ch = .4f;
    // Dernière image analysée (NV21), à l'endroit après une rotation de `rot` degrés.
    private final Object verrou = new Object();
    private byte[] nv21;
    private int iw, ih, rot;
    private long derniere;
    private int tour;

    Viseur(Activity activity, WebView web, FrameLayout racine) {
        this.activity = activity;
        this.web = web;
        this.racine = racine;
    }

    @NonNull @Override
    public Lifecycle getLifecycle() { return cycle; }

    // false : pas de caméra (la page garde alors son ancien viseur).
    @JavascriptInterface
    public boolean ouvrir(String m) {
        if (!activity.getPackageManager().hasSystemFeature(PackageManager.FEATURE_CAMERA_ANY)) return false;
        mode = "date".equals(m) ? "date" : "code";
        activity.runOnUiThread(this::demarrer);
        return true;
    }

    @JavascriptInterface
    public void cadre(double x, double y, double w, double h) {
        cx = (float) x; cy = (float) y; cw = (float) w; ch = (float) h;
    }

    @JavascriptInterface
    public void fermer() {
        activity.runOnUiThread(this::arreter);
    }

    @JavascriptInterface
    public void torche(boolean on) {
        Camera c = camera;
        if (c != null && c.getCameraInfo().hasFlashUnit()) c.getCameraControl().enableTorch(on);
    }

    // Mise au point (et exposition) à cet endroit de l'écran (0 à 1), puis de nouveau en continu.
    @JavascriptInterface
    public void focus(double x, double y) {
        activity.runOnUiThread(() -> pointer((float) x, (float) y));
    }

    // Zone du cadre agrandie de `marge` (ou toute l'image si marge < 0), en JPEG base64, `large` pixels de large.
    @JavascriptInterface
    public String image(double marge, int large, boolean agrandir) {
        Bitmap b = vueImage();
        if (b == null) return "";
        if (marge >= 0) b = recadrer(b, zone((float) marge, b.getWidth(), b.getHeight()));
        return jpeg(echelle(b, large, agrandir));
    }

    // Photo du capteur entier ; la page est prévenue (onViseur photo), puis lit resultat().
    @JavascriptInterface
    public void photo(double marge, int large) {
        activity.runOnUiThread(() -> prendre((float) marge, large));
    }

    // { b64 : photo entière, zone : zone du cadre agrandie } ; rendu une seule fois.
    @JavascriptInterface
    public String resultat() {
        String r = resultat;
        resultat = null;
        return r == null ? "" : r;
    }

    void onPermissionResult(boolean ok) {
        if (!enAttente) return;
        enAttente = false;
        if (ok) demarrer();
        else envoyer("{type:'erreur'}");
    }

    void onPause() {
        if (ouvert) arreter();
    }

    private void demarrer() {
        if (activity.checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            enAttente = true;
            activity.requestPermissions(new String[] { Manifest.permission.CAMERA }, PERMISSION_REQUEST);
            return;
        }
        if (ouvert) arreter();
        ouvert = true;
        cycle = new LifecycleRegistry(this);
        cycle.setCurrentState(Lifecycle.State.RESUMED);
        vue = new PreviewView(activity);
        // TextureView : l'image se compose sous la WebView transparente, comme une vue ordinaire.
        vue.setImplementationMode(PreviewView.ImplementationMode.COMPATIBLE);
        vue.setScaleType(PreviewView.ScaleType.FILL_CENTER);
        racine.addView(vue, 0, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        web.setBackgroundColor(Color.TRANSPARENT);
        ListenableFuture<ProcessCameraProvider> f = ProcessCameraProvider.getInstance(activity);
        f.addListener(() -> {
            try {
                if (!ouvert) return;
                fournisseur = f.get();
                lier();
            } catch (Exception e) {
                arreter();
                envoyer("{type:'erreur'}");
            }
        }, androidx.core.content.ContextCompat.getMainExecutor(activity));
    }

    private void lier() {
        // Même format (16:9) pour l'aperçu et l'analyse : la zone du cadre se calcule de la même façon dans les deux.
        ResolutionSelector analyseRes = new ResolutionSelector.Builder()
                .setAspectRatioStrategy(AspectRatioStrategy.RATIO_16_9_FALLBACK_AUTO_STRATEGY)
                .setResolutionStrategy(new ResolutionStrategy(new Size(1920, 1080), ResolutionStrategy.FALLBACK_RULE_CLOSEST_HIGHER_THEN_LOWER))
                .build();
        ResolutionSelector seize = new ResolutionSelector.Builder()
                .setAspectRatioStrategy(AspectRatioStrategy.RATIO_16_9_FALLBACK_AUTO_STRATEGY).build();
        Preview apercu = new Preview.Builder().setResolutionSelector(seize).build();
        apercu.setSurfaceProvider(vue.getSurfaceProvider());
        ImageAnalysis a = new ImageAnalysis.Builder().setResolutionSelector(analyseRes)
                .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST).build();
        a.setAnalyzer(analyse, this::analyser);
        capture = new ImageCapture.Builder().setResolutionSelector(seize).setCaptureMode(ImageCapture.CAPTURE_MODE_MAXIMIZE_QUALITY)
                .setFlashMode(ImageCapture.FLASH_MODE_OFF).build();
        // Sans « viewport » : images entières, au même format 16:9, la zone du cadre se calculant comme pour l'aperçu.
        UseCaseGroup g = new UseCaseGroup.Builder().addUseCase(apercu).addUseCase(a).addUseCase(capture).build();
        fournisseur.unbindAll();
        camera = fournisseur.bindToLifecycle(this, CameraSelector.DEFAULT_BACK_CAMERA, g);
        // Léger zoom : le téléphone se tient plus loin, là où il fait la mise au point ; sous ×2 pour rester sur l'objectif
        // principal (au-delà, certains téléphones passent au téléobjectif, qui fait mal la mise au point de près).
        Float max = camera.getCameraInfo().getZoomState().getValue() != null ? camera.getCameraInfo().getZoomState().getValue().getMaxZoomRatio() : null;
        if (max != null && max >= 1.5f) camera.getCameraControl().setZoomRatio(Math.min(1.8f, max));
        vue.post(() -> pointer(cx + cw / 2, cy + ch / 2));
        envoyer("{type:'pret',torche:" + camera.getCameraInfo().hasFlashUnit() + "}");
    }

    private void pointer(float x, float y) {
        if (camera == null || vue == null || vue.getWidth() == 0) return;
        MeteringPoint p = vue.getMeteringPointFactory().createPoint(x * vue.getWidth(), y * vue.getHeight());
        camera.getCameraControl().startFocusAndMetering(new FocusMeteringAction.Builder(p,
                FocusMeteringAction.FLAG_AF | FocusMeteringAction.FLAG_AE)
                .setAutoCancelDuration(3, java.util.concurrent.TimeUnit.SECONDS).build());
    }

    private void arreter() {
        ouvert = false;
        if (camera != null) try { camera.getCameraControl().enableTorch(false); } catch (Exception ignored) { }
        if (fournisseur != null) fournisseur.unbindAll();
        if (cycle.getCurrentState().isAtLeast(Lifecycle.State.CREATED)) cycle.setCurrentState(Lifecycle.State.DESTROYED);
        camera = null;
        capture = null;
        if (vue != null) racine.removeView(vue);
        vue = null;
        web.setBackgroundColor(Color.WHITE);
        synchronized (verrou) { nv21 = null; }
    }

    // ---------- Analyse des images ----------
    private void analyser(ImageProxy img) {
        try {
            int w = img.getWidth(), h = img.getHeight();
            byte[] d = nv21(img);
            synchronized (verrou) { nv21 = d; iw = w; ih = h; rot = img.getImageInfo().getRotationDegrees(); }
            long t = System.currentTimeMillis();
            if (!"code".equals(mode) || t - derniere < 120) return;
            derniere = t;
            String code = lire(d, w, h, rot);
            if (!code.isEmpty()) envoyer("{type:'code',code:" + JSONObject.quote(code) + "}");
        } catch (Exception ignored) {
        } finally {
            img.close();
        }
    }

    // Zone du cadre (agrandie de 15 %) dans l'image du capteur, lue droite puis tournée (code vertical), puis avec l'autre
    // binarisation une fois sur deux.
    private String lire(byte[] d, int w, int h, int r) {
        boolean droit = r == 0 || r == 180;
        Rect z = zone(.15f, droit ? w : h, droit ? h : w);
        // Rectangle à l'endroit → rectangle dans le capteur.
        Rect s;
        int uw = droit ? w : h, uh = droit ? h : w;
        switch (r) {
            case 90: s = new Rect(z.top, uw - z.right, z.bottom, uw - z.left); break;
            case 180: s = new Rect(uw - z.right, uh - z.bottom, uw - z.left, uh - z.top); break;
            case 270: s = new Rect(uh - z.bottom, z.left, uh - z.top, z.right); break;
            default: s = z;
        }
        s.intersect(0, 0, w, h);
        if (s.width() < 40 || s.height() < 40) return "";
        tour++;
        LuminanceSource src = new PlanarYUVLuminanceSource(d, w, h, s.left, s.top, s.width(), s.height(), false);
        if ((tour & 1) == 1) src = tourner(src);
        Map<DecodeHintType, Object> hints = new EnumMap<>(DecodeHintType.class);
        hints.put(DecodeHintType.TRY_HARDER, Boolean.TRUE);
        hints.put(DecodeHintType.POSSIBLE_FORMATS, Arrays.asList(BarcodeFormat.EAN_13, BarcodeFormat.EAN_8,
                BarcodeFormat.UPC_A, BarcodeFormat.UPC_E, BarcodeFormat.DATA_MATRIX, BarcodeFormat.QR_CODE));
        MultiFormatReader reader = new MultiFormatReader();
        reader.setHints(hints);
        try {
            Result res = reader.decodeWithState(new BinaryBitmap((tour & 2) == 0 ? new HybridBinarizer(src) : new GlobalHistogramBinarizer(src)));
            return res != null && res.getText() != null ? res.getText() : "";
        } catch (Exception e) {
            return "";
        }
    }

    // Quart de tour d'une zone en niveaux de gris.
    private static LuminanceSource tourner(LuminanceSource s) {
        int w = s.getWidth(), h = s.getHeight();
        byte[] m = s.getMatrix(), o = new byte[w * h];
        for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) o[x * h + (h - 1 - y)] = m[y * w + x];
        return new PlanarYUVLuminanceSource(o, h, w, 0, 0, h, w, false);
    }

    // Zone du cadre (marge comprise) dans une image à l'endroit de taille w × h, l'image remplissant l'écran (FILL_CENTER).
    private Rect zone(float marge, int w, int h) {
        int vw = racine.getWidth(), vh = racine.getHeight();
        if (vw == 0 || vh == 0) { vw = w; vh = h; }
        float k = Math.max((float) vw / w, (float) vh / h), dx = (vw - w * k) / 2, dy = (vh - h * k) / 2;
        float x = (cx * vw - dx) / k, y = (cy * vh - dy) / k, zw = cw * vw / k, zh = ch * vh / k;
        float mx = zw * marge / 2, my = zh * marge / 2;
        Rect r = new Rect(Math.round(x - mx), Math.round(y - my), Math.round(x + zw + mx), Math.round(y + zh + my));
        r.intersect(0, 0, w, h);
        return r;
    }

    private static byte[] nv21(ImageProxy img) {
        int w = img.getWidth(), h = img.getHeight();
        ImageProxy.PlaneProxy[] p = img.getPlanes();
        byte[] o = new byte[w * h * 3 / 2];
        ByteBuffer yb = p[0].getBuffer();
        int ys = p[0].getRowStride();
        for (int r = 0; r < h; r++) { yb.position(r * ys); yb.get(o, r * w, w); }
        ByteBuffer ub = p[1].getBuffer(), vb = p[2].getBuffer();
        int us = p[1].getRowStride(), up = p[1].getPixelStride(), vs = p[2].getRowStride(), vp = p[2].getPixelStride();
        int i = w * h;
        for (int r = 0; r < h / 2; r++) for (int c = 0; c < w / 2; c++) {
            o[i++] = vb.get(r * vs + c * vp);
            o[i++] = ub.get(r * us + c * up);
        }
        return o;
    }

    // Dernière image, à l'endroit.
    private Bitmap vueImage() {
        byte[] d;
        int w, h, r;
        synchronized (verrou) { d = nv21; w = iw; h = ih; r = rot; }
        if (d == null) return null;
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        new YuvImage(d, ImageFormat.NV21, w, h, null).compressToJpeg(new Rect(0, 0, w, h), 92, out);
        byte[] j = out.toByteArray();
        Bitmap b = BitmapFactory.decodeByteArray(j, 0, j.length);
        return tourner(b, r);
    }

    private static Bitmap tourner(Bitmap b, int r) {
        if (b == null || r == 0) return b;
        Matrix m = new Matrix();
        m.postRotate(r);
        return Bitmap.createBitmap(b, 0, 0, b.getWidth(), b.getHeight(), m, true);
    }

    private static Bitmap recadrer(Bitmap b, Rect z) {
        if (z.width() <= 0 || z.height() <= 0) return b;
        return Bitmap.createBitmap(b, z.left, z.top, z.width(), z.height());
    }

    private static Bitmap echelle(Bitmap b, int large, boolean agrandir) {
        float k = (float) large / b.getWidth();
        if (!agrandir) k = Math.min(1f, k);
        if (k == 1f) return b;
        return Bitmap.createScaledBitmap(b, Math.max(1, Math.round(b.getWidth() * k)), Math.max(1, Math.round(b.getHeight() * k)), true);
    }

    private static String jpeg(Bitmap b) {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        b.compress(Bitmap.CompressFormat.JPEG, 92, out);
        return Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
    }

    // ---------- Photo ----------
    private void prendre(float marge, int large) {
        ImageCapture c = capture;
        if (c == null) { photoVue(marge, large); return; }
        c.takePicture(analyse, new ImageCapture.OnImageCapturedCallback() {
            @Override public void onCaptureSuccess(@NonNull ImageProxy img) {
                Bitmap b = null;
                try {
                    ByteBuffer buf = img.getPlanes()[0].getBuffer();
                    byte[] j = new byte[buf.remaining()];
                    buf.get(j);
                    b = tourner(BitmapFactory.decodeByteArray(j, 0, j.length), img.getImageInfo().getRotationDegrees());
                } catch (Exception ignored) {
                } finally {
                    img.close();
                }
                if (b == null) photoVue(marge, large);
                else livrer(b, marge, large);
            }
            @Override public void onError(@NonNull ImageCaptureException e) { photoVue(marge, large); }
        });
    }

    private void photoVue(float marge, int large) {
        analyse.execute(() -> {
            Bitmap b = vueImage();
            if (b == null) { envoyer("{type:'photo',ok:false}"); return; }
            livrer(b, marge, large);
        });
    }

    // Photo entière (2000 px au plus) et zone du cadre ; la photo devient aussi la dernière image du pont OCR.
    private void livrer(Bitmap b, float marge, int large) {
        try {
            JSONObject o = new JSONObject();
            Bitmap entiere = echelle(b, MAX, false);
            OCR.garder(entiere);
            o.put("b64", jpeg(entiere));
            if (marge >= 0) o.put("zone", jpeg(echelle(recadrer(b, zone(marge, b.getWidth(), b.getHeight())), large, true)));
            resultat = o.toString();
            envoyer("{type:'photo',ok:true}");
        } catch (Exception e) {
            envoyer("{type:'photo',ok:false}");
        }
    }

    private void envoyer(String js) {
        activity.runOnUiThread(() -> web.evaluateJavascript("window.onViseur&&onViseur(" + js + ")", null));
    }
}
