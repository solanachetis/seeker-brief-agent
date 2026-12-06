package app.seekerbrief.wallet;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Log;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.webkit.ConsoleMessage;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import java.util.Locale;

public class MainActivity extends Activity {
    private static final String TAG = "SeekerBriefWeb";
    private static final int REQ_CAMERA_PERMISSION = 1001;
    private static final String APP_URL = BuildConfig.APP_URL;
    private static final String APP_HOST = BuildConfig.APP_HOST;
    private WebView webView;
    private PermissionRequest pendingCameraRequest;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        if (!APP_URL.startsWith("https://")) {
            WebView.setWebContentsDebuggingEnabled(true);
        }

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.parseColor("#120D33"));

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#120D33"));
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        root.addView(
                webView,
                new FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT
                )
        );

        root.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
            @Override
            public WindowInsets onApplyWindowInsets(View v, WindowInsets insets) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    Insets bars = insets.getInsets(
                            WindowInsets.Type.systemBars()
                                    | WindowInsets.Type.displayCutout()
                                    | WindowInsets.Type.ime()
                    );
                    v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                } else {
                    v.setPadding(
                            insets.getSystemWindowInsetLeft(),
                            insets.getSystemWindowInsetTop(),
                            insets.getSystemWindowInsetRight(),
                            insets.getSystemWindowInsetBottom()
                    );
                }
                return insets;
            }
        });

        setContentView(root);
        root.requestApplyInsets();

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);

        // Identify cleanly as Solana Mobile Web Shell (without "; wv")
        String defaultUa = settings.getUserAgentString();
        if (defaultUa != null) {
            String cleanUa = defaultUa.replace("; wv)", ")").replace("; wv;", ";");
            if (!cleanUa.contains("Solana Mobile Web Shell")) {
                cleanUa = cleanUa + " Solana Mobile Web Shell";
            }
            settings.setUserAgentString(cleanUa);
        }

        // Enforce strict HTTPS in production builds; only allow mixed content on local dev HTTP
        if (APP_URL.startsWith("https://")) {
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        } else {
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        }

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                if (request == null || request.getOrigin() == null) return;
                String originHost = request.getOrigin().getHost();
                boolean isOwnOrigin = originHost != null
                        && (APP_HOST.equalsIgnoreCase(originHost)
                            || ("localhost".equalsIgnoreCase(APP_HOST)
                                && ("localhost".equalsIgnoreCase(originHost) || "127.0.0.1".equals(originHost))));
                boolean asksVideo = false;
                for (String res : request.getResources()) {
                    if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(res)) {
                        asksVideo = true;
                        break;
                    }
                }
                if (!isOwnOrigin || !asksVideo) {
                    request.deny();
                    return;
                }
                runOnUiThread(() -> {
                    if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                        request.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
                    } else {
                        if (pendingCameraRequest != null) {
                            pendingCameraRequest.deny();
                        }
                        pendingCameraRequest = request;
                        requestPermissions(new String[]{Manifest.permission.CAMERA}, REQ_CAMERA_PERMISSION);
                    }
                });
            }

            @Override
            public boolean onConsoleMessage(ConsoleMessage consoleMessage) {
                if (!APP_URL.startsWith("https://") && consoleMessage != null) {
                    Log.d(TAG, consoleMessage.messageLevel() + ": " + consoleMessage.message()
                            + " (" + consoleMessage.sourceId() + ":" + consoleMessage.lineNumber() + ")");
                }
                return true;
            }
        });

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri == null) return false;

                String scheme = uri.getScheme() != null
                        ? uri.getScheme().toLowerCase(Locale.US)
                        : "";
                String host = uri.getHost() != null
                        ? uri.getHost().toLowerCase(Locale.US)
                        : "";

                // 1. Hand off Seeker Connect App Link & MWA intents directly to Android
                boolean isSeekerConnectLink =
                        "https".equals(scheme) && "connect.solanamobile.com".equals(host);
                boolean isWalletIntent =
                        "solana-wallet".equals(scheme)
                        || "intent".equals(scheme)
                        || isSeekerConnectLink;

                if (isWalletIntent) {
                    Log.d(TAG, "Launching wallet intent: " + scheme + "://" + host + uri.getPath());
                    return launchExternalUri(uri, scheme, isSeekerConnectLink);
                }

                // 2. Keep the app's own origin inside the WebView
                boolean isOwnOrigin = ("http".equals(scheme) || "https".equals(scheme))
                        && (APP_HOST.equalsIgnoreCase(host)
                            || ("localhost".equalsIgnoreCase(APP_HOST)
                                && ("localhost".equals(host) || "127.0.0.1".equals(host))));

                if (isOwnOrigin) {
                    return false;
                }

                // 3. Open external links (explorer, news) in the system browser
                return launchExternalUri(uri, scheme, false);
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) {
                    String offlineHint = APP_URL.startsWith("https://")
                            ? "Check your internet connection and tap Retry."
                            : "Check your internet connection (or run <code>adb reverse tcp:3120 tcp:3120</code> in USB dev mode).";
                    String html = "<html><body style='background:#0D1333;color:#FFFFFF;font-family:sans-serif;padding:32px;text-align:center;'>"
                            + "<h2 style='margin-top:48px;margin-bottom:8px;'>Seeker <span style='color:#FFE27A;'>Weather</span></h2>"
                            + "<p style='color:rgba(255,255,255,0.8);font-size:14px;line-height:1.5;'>Unable to reach <b>" + APP_URL + "</b>.<br/>"
                            + offlineHint + "</p>"
                            + "<button onclick='window.location.href=\"" + APP_URL + "\"' "
                            + "style='margin-top:20px;padding:12px 28px;border:none;border-radius:999px;background:#FFFFFF;color:#1B2240;font-weight:700;font-size:14px;'>Retry</button>"
                            + "</body></html>";
                    view.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null);
                }
            }
        });

        String initialUrl = resolveStartUrl(getIntent());
        webView.loadUrl(initialUrl);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        String target = resolveStartUrl(intent);
        if (webView != null && target != null && !target.isEmpty()) {
            webView.loadUrl(target);
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (!hasFocus && webView != null) {
            webView.evaluateJavascript("window.dispatchEvent(new Event('blur'));", null);
        }
    }

    private String resolveStartUrl(Intent intent) {
        if (intent != null && Intent.ACTION_VIEW.equals(intent.getAction())) {
            Uri data = intent.getData();
            if (data != null && data.getHost() != null
                    && APP_HOST.equalsIgnoreCase(data.getHost())) {
                String scheme = data.getScheme() != null
                        ? data.getScheme().toLowerCase(Locale.US)
                        : "";
                boolean schemeAllowed = APP_URL.startsWith("https://")
                        ? "https".equals(scheme)
                        : ("http".equals(scheme) || "https".equals(scheme));
                if (schemeAllowed) {
                    return data.toString();
                }
            }
        }
        return APP_URL;
    }

    private boolean launchExternalUri(Uri uri, String scheme, boolean isSeekerConnectLink) {
        try {
            Intent intent;
            boolean isSolanaWallet = "solana-wallet".equals(scheme);
            if ("intent".equals(scheme)) {
                intent = Intent.parseUri(uri.toString(), Intent.URI_INTENT_SCHEME);
                intent.addCategory(Intent.CATEGORY_BROWSABLE);
                intent.setComponent(null);
                intent.setSelector(null);
            } else {
                intent = new Intent(Intent.ACTION_VIEW, uri);
                if (isSeekerConnectLink || isSolanaWallet) {
                    intent.addCategory(Intent.CATEGORY_BROWSABLE);
                }
            }
            // Keep Seeker Connect & MWA bottom sheets attached cleanly over MainActivity (same task)
            if (!isSolanaWallet && !isSeekerConnectLink) {
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            }
            startActivity(intent);
            if ((isSolanaWallet || isSeekerConnectLink) && webView != null) {
                webView.post(() -> webView.evaluateJavascript("window.dispatchEvent(new Event('blur'));", null));
            }
            return true;
        } catch (ActivityNotFoundException e) {
            Log.w(TAG, "No activity found for URI: " + uri, e);
            if ("intent".equals(scheme)) {
                try {
                    Intent parsed = Intent.parseUri(uri.toString(), Intent.URI_INTENT_SCHEME);
                    String fallback = parsed.getStringExtra("browser_fallback_url");
                    if (fallback != null && (fallback.startsWith("https://") || fallback.startsWith("http://"))) {
                        startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(fallback)));
                        return true;
                    }
                } catch (Exception ignoredAgain) {
                }
            }
            return true;
        } catch (Exception e) {
            Log.w(TAG, "Error launching URI: " + uri, e);
            return true;
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_CAMERA_PERMISSION && pendingCameraRequest != null) {
            boolean granted = grantResults != null
                    && grantResults.length > 0
                    && grantResults[0] == PackageManager.PERMISSION_GRANTED;
            if (granted) {
                pendingCameraRequest.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
            } else {
                pendingCameraRequest.deny();
            }
            pendingCameraRequest = null;
        }
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }
}
