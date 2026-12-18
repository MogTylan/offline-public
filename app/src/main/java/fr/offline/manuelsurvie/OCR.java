package fr.offline.manuelsurvie;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Matrix;
import android.media.ExifInterface;
import android.net.Uri;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.core.content.FileProvider;
import com.google.zxing.BarcodeFormat;
import com.google.zxing.BinaryBitmap;
import com.google.zxing.DecodeHintType;
import com.google.zxing.LuminanceSource;
import com.google.zxing.MultiFormatReader;
import com.google.zxing.RGBLuminanceSource;
import com.google.zxing.Result;
import com.google.zxing.common.GlobalHistogramBinarizer;
import com.google.zxing.common.HybridBinarizer;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.util.Arrays;
import java.util.EnumMap;
import java.util.Map;

// OCR : prendre une photo ou choisir une image de la galerie pour la reconnaissance de texte.
// L'image est réduite (2000 px au plus), redressée selon son EXIF et réencodée en JPEG ; la page est prévenue par
// window.onOCRImage(true) puis la lit avec OCR.image() (base64), ou reçoit onOCRImage(false) si rien n'a été choisi.
// Android ferme souvent l'app pendant la prise de vue : la photo a un chemin fixe, et l'image prête est gardée (static)
// jusqu'à ce que la page, rechargée entre-temps, la réclame (OCR.prete() à l'affichage de la Traduction).
// La page tourne en file:// : elle ne peut pas lire elle-même une adresse content://.
// Stock : OCR.barcode() cherche un code-barres (EAN, UPC) ou un code 2D (DataMatrix, QR) dans la même image (ZXing).
final class OCR {
    static final int REQ_CAMERA = 41, REQ_GALLERY = 42, PERMISSION_REQUEST = 63;
    private static final int MAX = 2000;
    private final Activity activity;
    private final WebView web;
    private static volatile Bitmap last;
    private static volatile String image;

    OCR(Activity activity, WebView web) {
        this.activity = activity;
        this.web = web;
    }

    // Photo du viseur natif (Viseur) : dernière image, pour barcode().
    static void garder(Bitmap b) { last = b; }

    @JavascriptInterface
    public void photo() {
        activity.runOnUiThread(this::openCamera);
    }

    @JavascriptInterface
    public void gallery() {
        activity.runOnUiThread(this::openGallery);
    }

    @JavascriptInterface
    public boolean prete() {
        return image != null;
    }

    // Code lu dans la dernière image (texte brut, séparateur GS1 compris), ou "" ; l'image est essayée droite puis tournée d'un quart de tour.
    @JavascriptInterface
    public String barcode() {
        Bitmap b = last;
        return b == null ? "" : decode(b, 2);
    }

    // Viseur du stock (caméra dans la page, sans quitter Offline) : zone du cadre (carrée), prise dans la vidéo en pleine
    // résolution et analysée plusieurs fois par seconde ; droite puis tournée, le code-barres pouvant être vertical.
    @JavascriptInterface
    public String lireCode(String b64) {
        Bitmap b = bitmap(b64);
        return b == null ? "" : decode(b, 2);
    }

    // Texte imprimé en points (date limite, lot) dans une image (base64 JPEG), une ligne par ligne ; "" sinon.
    @JavascriptInterface
    public String matrice(String b64) {
        Bitmap b = bitmap(b64);
        if (b == null) return "";
        int w = 900, h = Math.max(1, Math.round(b.getHeight() * 900f / b.getWidth()));
        Bitmap r = Bitmap.createScaledBitmap(b, w, h, true);
        int[] px = new int[w * h];
        r.getPixels(px, 0, w, 0, 0, w, h);
        for (int i = 0; i < px.length; i++) { int c = px[i]; px[i] = ((c >> 16 & 255) * 299 + (c >> 8 & 255) * 587 + (c & 255) * 114) / 1000; }
        return Matrice.lire(px, w, h);
    }

    // Photo prise dans le viseur (base64 JPEG) : devient la dernière image, pour barcode().
    @JavascriptInterface
    public boolean charger(String b64) {
        Bitmap b = bitmap(b64);
        last = b;
        return b != null;
    }

    private static Bitmap bitmap(String b64) {
        try {
            byte[] d = Base64.decode(b64, Base64.DEFAULT);
            return BitmapFactory.decodeByteArray(d, 0, d.length);
        } catch (Exception e) { return null; }
    }

    // tours : 1 (image droite) ou 2 (puis tournée d'un quart de tour).
    private static String decode(Bitmap b, int tours) {
        Map<DecodeHintType, Object> hints = new EnumMap<>(DecodeHintType.class);
        hints.put(DecodeHintType.TRY_HARDER, Boolean.TRUE);
        hints.put(DecodeHintType.POSSIBLE_FORMATS, Arrays.asList(BarcodeFormat.EAN_13, BarcodeFormat.EAN_8,
                BarcodeFormat.UPC_A, BarcodeFormat.UPC_E, BarcodeFormat.DATA_MATRIX, BarcodeFormat.QR_CODE));
        MultiFormatReader reader = new MultiFormatReader();
        reader.setHints(hints);
        for (int turn = 0; turn < tours; turn++) {
            Bitmap r = b;
            if (turn == 1) {
                Matrix m = new Matrix();
                m.postRotate(90);
                r = Bitmap.createBitmap(b, 0, 0, b.getWidth(), b.getHeight(), m, true);
            }
            int w = r.getWidth(), h = r.getHeight();
            int[] px = new int[w * h];
            r.getPixels(px, 0, w, 0, 0, w, h);
            LuminanceSource src = new RGBLuminanceSource(w, h, px);
            for (int k = 0; k < 2; k++) {
                try {
                    Result res = reader.decodeWithState(new BinaryBitmap(k == 0 ? new HybridBinarizer(src) : new GlobalHistogramBinarizer(src)));
                    if (res != null && res.getText() != null) return res.getText();
                } catch (Exception ignored) {
                } finally {
                    reader.reset();
                }
            }
        }
        return "";
    }

    // Image prête (base64 JPEG), rendue une seule fois.
    @JavascriptInterface
    public String image() {
        String s = image;
        image = null;
        return s;
    }

    // L'app déclare CAMERA (vue du ciel) : tant qu'elle n'est pas accordée, Android refuse ACTION_IMAGE_CAPTURE.
    private void openCamera() {
        if (activity.checkSelfPermission(android.Manifest.permission.CAMERA) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
            activity.requestPermissions(new String[] { android.Manifest.permission.CAMERA }, PERMISSION_REQUEST);
            return;
        }
        try {
            File photo = photoFile();
            photo.delete();
            Uri photoUri = FileProvider.getUriForFile(activity, activity.getPackageName() + ".provider", photo);
            Intent intent = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
            intent.putExtra(MediaStore.EXTRA_OUTPUT, photoUri);
            intent.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            activity.startActivityForResult(intent, REQ_CAMERA);
        } catch (Exception e) {
            done(false);
        }
    }

    private void openGallery() {
        try {
            Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
            intent.setType("image/*");
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            activity.startActivityForResult(intent, REQ_GALLERY);
        } catch (Exception e) {
            done(false);
        }
    }

    void onPermissionResult(boolean ok) {
        if (ok) openCamera();
        else done(false);
    }

    void onResult(int code, int result, Intent data) {
        if (code != REQ_CAMERA && code != REQ_GALLERY) return;
        Uri uri = result != Activity.RESULT_OK ? null
                : code == REQ_CAMERA ? (photoFile().length() > 0 ? Uri.fromFile(photoFile()) : null)
                : data != null ? data.getData() : null;
        last = null;
        if (uri == null) { done(false); return; }
        new Thread(() -> {
            try {
                image = read(uri);
                done(true);
            } catch (Exception e) {
                done(false);
            }
        }).start();
    }

    private File photoFile() {
        return new File(activity.getCacheDir(), "ocr_photo.jpg");
    }

    private String read(Uri uri) throws IOException {
        ContentResolver cr = activity.getContentResolver();
        BitmapFactory.Options o = new BitmapFactory.Options();
        o.inJustDecodeBounds = true;
        try (InputStream in = cr.openInputStream(uri)) { BitmapFactory.decodeStream(in, null, o); }
        int s = 1;
        while (Math.max(o.outWidth, o.outHeight) / (s * 2) >= MAX) s *= 2;
        BitmapFactory.Options d = new BitmapFactory.Options();
        d.inSampleSize = s;
        Bitmap b;
        try (InputStream in = cr.openInputStream(uri)) { b = BitmapFactory.decodeStream(in, null, d); }
        if (b == null) throw new IOException("image illisible");
        float k = Math.min(1f, (float) MAX / Math.max(b.getWidth(), b.getHeight()));
        int rot = 0;
        try (InputStream in = cr.openInputStream(uri)) {
            int or = new ExifInterface(in).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL);
            rot = or == ExifInterface.ORIENTATION_ROTATE_90 ? 90 : or == ExifInterface.ORIENTATION_ROTATE_180 ? 180
                    : or == ExifInterface.ORIENTATION_ROTATE_270 ? 270 : 0;
        } catch (Exception ignored) { }
        if (rot != 0 || k < 1f) {
            Matrix m = new Matrix();
            m.postScale(k, k);
            m.postRotate(rot);
            b = Bitmap.createBitmap(b, 0, 0, b.getWidth(), b.getHeight(), m, true);
        }
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        last = b;
        b.compress(Bitmap.CompressFormat.JPEG, 90, out);
        return Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
    }

    private void done(boolean ok) {
        activity.runOnUiThread(() ->
            web.evaluateJavascript("window.onOCRImage&&onOCRImage(" + ok + ")", null)
        );
    }
}
