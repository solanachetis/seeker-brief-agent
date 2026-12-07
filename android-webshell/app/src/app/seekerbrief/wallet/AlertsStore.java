package app.seekerbrief.wallet;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import org.json.JSONArray;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/** Stored alert choices, the list of alerts already shown, and the 15-minute check. */
final class AlertsStore {
    static final String PREFS = "weather_alerts";
    static final String CHANNEL_ID = "weather_alerts";
    static final int JOB_ID = 4201;
    private static final int SEEN_LIMIT = 200;

    private AlertsStore() {
    }

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static boolean notificationsAllowed(Context c) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm == null || !nm.areNotificationsEnabled()) return false;
        if (Build.VERSION.SDK_INT >= 33) {
            return c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
        }
        return true;
    }

    static void ensureChannel(Context c) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm == null) return;
        NotificationChannel ch = new NotificationChannel(
                CHANNEL_ID, "Solana weather alerts", NotificationManager.IMPORTANCE_DEFAULT);
        ch.setDescription("Big SOL moves, your tokens, whale trades, Solana news and funds received.");
        nm.createNotificationChannel(ch);
    }

    static synchronized Set<String> seen(Context c) {
        Set<String> out = new LinkedHashSet<>();
        try {
            JSONArray a = new JSONArray(prefs(c).getString("seen", "[]"));
            for (int i = 0; i < a.length(); i++) out.add(a.getString(i));
        } catch (Exception ignored) {
        }
        return out;
    }

    /** Adds ids at the end (newest last) and keeps the last 200. */
    static synchronized void addSeen(Context c, List<String> ids) {
        Set<String> s = seen(c);
        for (String id : ids) {
            s.remove(id);
            s.add(id);
        }
        List<String> list = new ArrayList<>(s);
        JSONArray a = new JSONArray();
        for (int i = Math.max(0, list.size() - SEEN_LIMIT); i < list.size(); i++) a.put(list.get(i));
        prefs(c).edit().putString("seen", a.toString()).apply();
    }

    /** Turns the background check on (kept across reboots) or off. */
    static void schedule(Context c, boolean on) {
        JobScheduler js = c.getSystemService(JobScheduler.class);
        if (js == null) return;
        if (!on) {
            js.cancel(JOB_ID);
            return;
        }
        // Rescheduling would restart the 15-minute clock on every app launch.
        if (js.getPendingJob(JOB_ID) != null) return;
        JobInfo job = new JobInfo.Builder(JOB_ID, new ComponentName(c, AlertsJobService.class))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPeriodic(15 * 60 * 1000L)
                .setPersisted(true)
                .build();
        js.schedule(job);
    }
}
