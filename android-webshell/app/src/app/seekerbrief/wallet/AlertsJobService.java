package app.seekerbrief.wallet;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobParameters;
import android.app.job.JobService;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.util.Log;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Every 15 minutes: asks the app's server for this wallet's weather alerts
 * and shows the new ones as phone notifications (3 at most per check).
 */
public class AlertsJobService extends JobService {
    private static final String TAG = "SeekerWeatherAlerts";
    private static final int MAX_BODY = 256 * 1024;
    private static final String GROUP = "weather_alerts";
    private static final int SUMMARY_ID = 4201;
    private volatile Thread worker;

    @Override
    public boolean onStartJob(final JobParameters params) {
        Thread t = new Thread(() -> {
            try {
                check(getApplicationContext());
            } catch (Exception e) {
                Log.w(TAG, "Alert check failed: " + e.getClass().getSimpleName());
            }
            jobFinished(params, false);
        }, "weather-alerts");
        worker = t;
        t.start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        Thread t = worker;
        if (t != null) t.interrupt();
        return true;
    }

    static void check(Context c) throws Exception {
        SharedPreferences p = AlertsStore.prefs(c);
        if (!p.getBoolean("enabled", false) || !AlertsStore.notificationsAllowed(c)) return;

        String owner = p.getString("owner", "");
        String query = p.getString("query", "sol=5&tok=10&whale=50000&news=1&rx=1");
        String url = BuildConfig.APP_URL + "/api/alerts?"
                + (owner.isEmpty() ? "" : "owner=" + owner + "&") + query;

        HttpURLConnection con = (HttpURLConnection) new URL(url).openConnection();
        con.setConnectTimeout(15000);
        con.setReadTimeout(30000);
        con.setRequestProperty("Accept", "application/json");
        con.setRequestProperty("User-Agent", "SeekerWeather-Android");
        try {
            if (con.getResponseCode() != 200) return;
            JSONArray alerts = new JSONObject(read(con.getInputStream())).optJSONArray("alerts");
            if (alerts == null) return;

            Set<String> seen = AlertsStore.seen(c);
            List<JSONObject> fresh = new ArrayList<>();
            List<String> ids = new ArrayList<>();
            for (int i = 0; i < alerts.length(); i++) {
                JSONObject a = alerts.optJSONObject(i);
                String id = a == null ? "" : a.optString("id", "");
                if (id.isEmpty()) continue;
                ids.add(id);
                if (!seen.contains(id)) fresh.add(a);
            }

            boolean primed = p.getBoolean("primed", false);
            int max = primed ? 3 : 1;
            if (!fresh.isEmpty()) {
                AlertsStore.ensureChannel(c);
                NotificationManager nm = c.getSystemService(NotificationManager.class);
                // The server lists the newest first.
                int shown = 0;
                for (int i = 0; i < fresh.size() && i < max && nm != null; i++, shown++) notifyOne(c, nm, fresh.get(i));
                // Our own group summary, so a tap on the stack also opens the alerts list.
                if (nm != null && shown > 0) {
                    nm.notify(SUMMARY_ID, new Notification.Builder(c, AlertsStore.CHANNEL_ID)
                            .setSmallIcon(R.drawable.ic_stat_weather)
                            .setContentTitle("Solana weather")
                            .setContentText("New weather alerts")
                            .setColor(0xFFFFE27A)
                            .setGroup(GROUP)
                            .setGroupSummary(true)
                            .setAutoCancel(true)
                            .setContentIntent(openAlerts(c))
                            .build());
                }
            }
            AlertsStore.addSeen(c, ids);
            if (!primed) p.edit().putBoolean("primed", true).apply();
        } finally {
            con.disconnect();
        }
    }

    private static void notifyOne(Context c, NotificationManager nm, JSONObject a) {
        String id = a.optString("id", "");
        String title = clip(a.optString("title", "Solana weather"), 120);
        String body = clip(a.optString("body", ""), 300);

        Notification n = new Notification.Builder(c, AlertsStore.CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_stat_weather)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new Notification.BigTextStyle().bigText(body))
                .setColor(0xFFFFE27A)
                .setAutoCancel(true)
                .setGroup(GROUP)
                .setContentIntent(openAlerts(c))
                .build();
        nm.notify(id.hashCode(), n);
    }

    /** A tap opens the app on its alerts list. */
    private static PendingIntent openAlerts(Context c) {
        Intent open = new Intent(c, MainActivity.class)
                .setAction(MainActivity.ACTION_OPEN_ALERTS)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(c, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private static String clip(String s, int max) {
        return s.length() <= max ? s : s.substring(0, max - 1) + "…";
    }

    private static String read(InputStream in) throws Exception {
        try (InputStream is = in) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = is.read(buf)) != -1) {
                out.write(buf, 0, n);
                if (out.size() > MAX_BODY) throw new IllegalStateException("Response too large");
            }
            return new String(out.toByteArray(), StandardCharsets.UTF_8);
        }
    }
}
