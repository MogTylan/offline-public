package fr.offline.manuelsurvie;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.content.res.ColorStateList;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;

// Navigateur interne : ouvre la page officielle d'une alerte (VigiEau, Vigicrues, Météo-France, RappelConso…)
// sans quitter Offline. Internet nécessaire. Un fichier PDF (arrêté préfectoral) est confié à l'application
// du téléphone qui sait l'afficher.
public class Navigateur extends Activity {
    private WebView web;
    private TextView title;
    private ProgressBar bar;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        String url = getIntent().getStringExtra("url");
        boolean dark = (getResources().getConfiguration().uiMode & android.content.res.Configuration.UI_MODE_NIGHT_MASK)
                == android.content.res.Configuration.UI_MODE_NIGHT_YES;
        // Couleurs de la refonte (lot 7) : papier, encre et vert en clair ; noir, blanc et orange en sombre.
        int bg = dark ? 0xFF0F0F0F : 0xFFFFFFFF, fg = dark ? 0xFFF2F2F2 : 0xFF1A1A1A, accent = dark ? 0xFFFF8A1F : 0xFFB5420F;
        float dp = getResources().getDisplayMetrics().density;

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(bg);
        root.setFitsSystemWindows(true);

        LinearLayout top = new LinearLayout(this);
        top.setGravity(Gravity.CENTER_VERTICAL);
        top.setBackgroundColor(bg);
        // Icônes vectorielles (lot 10) au lieu des caractères ✕ et ↗, dont le rendu dépendait de la police du téléphone.
        ImageView close = new ImageView(this);
        close.setImageResource(R.drawable.ic_fermer);
        close.setImageTintList(ColorStateList.valueOf(fg));
        close.setPadding((int) (16 * dp), (int) (16 * dp), (int) (12 * dp), (int) (16 * dp));
        close.setContentDescription("Fermer");
        close.setOnClickListener(v -> finish());
        title = new TextView(this);
        title.setTextSize(17);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        title.setTextColor(fg);
        title.setSingleLine(true);
        title.setEllipsize(android.text.TextUtils.TruncateAt.END);
        title.setText(Uri.parse(url == null ? "" : url).getHost());
        top.addView(close);
        top.addView(title, new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1));
        ImageView ext = new ImageView(this);
        ext.setImageResource(R.drawable.ic_ouvrir);
        ext.setImageTintList(ColorStateList.valueOf(accent));
        ext.setPadding((int) (12 * dp), (int) (16 * dp), (int) (16 * dp), (int) (16 * dp));
        ext.setContentDescription("Ouvrir dans le navigateur");
        ext.setOnClickListener(v -> openOutside(web.getUrl() != null ? web.getUrl() : url));
        top.addView(ext);
        root.addView(top, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, (int) (56 * dp)));

        bar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        bar.setMax(100);
        root.addView(bar, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, (int) (3 * dp)));

        web = new WebView(this);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setBuiltInZoomControls(true);
        web.getSettings().setDisplayZoomControls(false);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                String u = r.getUrl().toString();
                if (u.startsWith("http")) return isPdf(u) && openOutside(u);
                return openOutside(u);
            }
            @Override
            public void doUpdateVisitedHistory(WebView v, String u, boolean reload) { syncBack(); }
            @Override
            public void onPageFinished(WebView v, String u) {
                if (v.getTitle() != null && !v.getTitle().isEmpty() && !v.getTitle().startsWith("http")) title.setText(v.getTitle());
            }
            @Override
            public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if (!r.isForMainFrame()) return;
                v.loadDataWithBaseURL(null, "<html><body style=\"font-family:sans-serif;padding:32px;color:#6b665d;text-align:center\">"
                        + "<p style=\"font-size:18px\">Pas de connexion</p></body></html>", "text/html", "UTF-8", null);
            }
        });
        web.setWebChromeClient(new android.webkit.WebChromeClient() {
            @Override
            public void onProgressChanged(WebView v, int p) {
                bar.setProgress(p);
                bar.setVisibility(p >= 100 ? View.INVISIBLE : View.VISIBLE);
            }
        });
        web.setDownloadListener((u, ua, cd, mime, len) -> openOutside(u));
        root.addView(web, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1));
        setContentView(root);
        getWindow().setStatusBarColor(bg);
        // Android 15, bord à bord : barre transparente sur le fond de la page, icônes foncées en clair (lot 10).
        if (android.os.Build.VERSION.SDK_INT >= 35 && getWindow().getInsetsController() != null) {
            int m = android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            getWindow().getInsetsController().setSystemBarsAppearance(dark ? 0 : m, m);
        }

        if (url == null) { finish(); return; }
        if (isPdf(url)) { openOutside(url); finish(); return; }
        web.loadUrl(url);
    }

    private static boolean isPdf(String u) {
        return u.toLowerCase(java.util.Locale.ROOT).split("[?#]")[0].endsWith(".pdf");
    }

    private boolean openOutside(String u) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(u)));
        } catch (Exception ignored) { }
        return true;
    }

    // Retour prédictif (Android 13 et plus, lot 10) : le geste revient dans la page tant qu'elle a un historique ;
    // sinon le système anime le retour vers Offline. Android 8 à 12 : onBackPressed.
    private android.window.OnBackInvokedCallback backCallback;
    private boolean backOn;

    private void syncBack() {
        if (android.os.Build.VERSION.SDK_INT < 33 || web == null) return;
        boolean want = web.canGoBack();
        if (want == backOn) return;
        if (backCallback == null) backCallback = () -> { web.goBack(); web.post(this::syncBack); };
        if (want) getOnBackInvokedDispatcher().registerOnBackInvokedCallback(android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, backCallback);
        else getOnBackInvokedDispatcher().unregisterOnBackInvokedCallback(backCallback);
        backOn = want;
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        if (web != null) web.destroy();
        super.onDestroy();
    }
}
