package app.seekerbrief.wallet;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.util.Log;
import android.webkit.JavascriptInterface;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;

/**
 * window.SeekerNative: lets the web app turn the phone's weather alerts on or
 * off. Every value is checked here; nothing works outside the app's own site.
 */
final class AlertsBridge {
    static final int REQ_NOTIFICATIONS = 1002;

    private static final Pattern BASE58 = Pattern.compile("^[1-9A-HJ-NP-Za-km-z]{32,44}$");
    private static final String[] KEYS = {"sol", "tok", "whale", "news", "rx"};
    private static final int[][] CHOICES = {
            {0, 3, 5, 10},
            {0, 5, 10, 20},
            {0, 25000, 50000, 100000},
            {0, 1, 2},
            {0, 1},
    };
    private static final int[] DEFAULTS = {5, 10, 50000, 1, 1};

    private final MainActivity activity;

    AlertsBridge(MainActivity activity) {
        this.activity = activity;
    }

    @JavascriptInterface
    public void setAlertConfig(String json) {
        if (!activity.isOnOwnOrigin() || json == null || json.length() > 20000) return;
        try {
            JSONObject o = new JSONObject(json);
            String owner = o.isNull("owner") ? "" : o.optString("owner", "");
            if (!BASE58.matcher(owner).matches()) owner = "";

            JSONObject p = o.optJSONObject("prefs");
            StringBuilder q = new StringBuilder();
            for (int i = 0; i < KEYS.length; i++) {
                int v = DEFAULTS[i];
                if (p != null && p.has(KEYS[i])) {
                    int want = p.optInt(KEYS[i], -1);
                    for (int choice : CHOICES[i]) {
                        if (choice == want) {
                            v = want;
                            break;
                        }
                    }
                }
                if (q.length() > 0) q.append('&');
                q.append(KEYS[i]).append('=').append(v);
            }

            boolean enabled = o.optBoolean("enabled", false);
            List<String> ids = new ArrayList<>();
            JSONArray seen = o.optJSONArray("seen");
            if (seen != null) {
                for (int i = 0; i < seen.length() && i < 50; i++) {
                    String id = seen.optString(i, "");
                    if (!id.isEmpty() && id.length() <= 300) ids.add(id);
                }
            }

            Context c = activity.getApplicationContext();
            SharedPreferences sp = AlertsStore.prefs(c);
            SharedPreferences.Editor ed = sp.edit()
                    .putString("owner", owner)
                    .putString("query", q.toString())
                    .putBoolean("enabled", enabled);
            // Just turned on, or another wallet: the first check shows one alert, not a backlog.
            if (enabled && (!sp.getBoolean("enabled", false) || !owner.equals(sp.getString("owner", "")))) {
                ed.putBoolean("primed", false);
            }
            ed.apply();
            if (!ids.isEmpty()) AlertsStore.addSeen(c, ids);
            AlertsStore.schedule(c, enabled);
        } catch (Exception e) {
            Log.w("SeekerWeatherAlerts", "Could not save the alert settings", e);
        }
    }

    @JavascriptInterface
    public boolean notificationsAllowed() {
        return activity.isOnOwnOrigin() && AlertsStore.notificationsAllowed(activity);
    }

    @JavascriptInterface
    public void requestNotifications() {
        if (!activity.isOnOwnOrigin()) return;
        activity.runOnUiThread(() -> {
            if (Build.VERSION.SDK_INT >= 33
                    && activity.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
                    != PackageManager.PERMISSION_GRANTED) {
                activity.requestPermissions(
                        new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQ_NOTIFICATIONS);
            } else if (!AlertsStore.notificationsAllowed(activity)) {
                openSettings();
            } else {
                activity.reportNotificationState();
            }
        });
    }

    @JavascriptInterface
    public void openNotificationSettings() {
        if (!activity.isOnOwnOrigin()) return;
        activity.runOnUiThread(this::openSettings);
    }

    private void openSettings() {
        try {
            Intent i = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                    .putExtra(Settings.EXTRA_APP_PACKAGE, activity.getPackageName());
            activity.startActivity(i);
        } catch (Exception e) {
            try {
                activity.startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                        Uri.parse("package:" + activity.getPackageName())));
            } catch (Exception ignored) {
            }
        }
    }
}
