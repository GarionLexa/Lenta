package com.garionlexa.lenta;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.media.AudioAttributes;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.provider.Settings;
import android.text.TextUtils;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * Фоновая служба геоуведомлений: следит за геолокацией и присылает уведомление,
 * когда пользователь оказывается ближе 200 м к гипермаркету ЛЕНТА, О'КЕЙ или РЦ Монетка.
 * В уведомлении есть действие «Отметить визит» — оно кладёт точку в очередь для календаря.
 */
public class GeofenceService extends Service {
    static final String PREFS = "lenta_geofence";
    static final String KEY_ENABLED = "enabled";
    static final String KEY_TARGETS = "targets";
    static final String KEY_INSIDE = "inside";
    static final String KEY_ERROR = "error";

    static final String KEY_PENDING_VISITS = "pending_visits";
    static final String KEY_PENDING_PROMPT = "pending_prompt";

    static final String ACTION_STOP = "com.garionlexa.lenta.action.GEOFENCE_STOP";
    static final String EXTRA_GEO_MODE = "geo_mode";
    static final String EXTRA_GEO_STORE = "geo_store";
    static final String MODE_VISIT = "visit";
    static final String MODE_PROMPT = "prompt";

    private static final String CHANNEL_SERVICE = "lenta_geofence_service";
    private static final String CHANNEL_ALERTS = "lenta_geofence_alerts";
    private static final int NOTIF_SERVICE_ID = 4201;
    private static final int NOTIF_ALERT_ID = 4300;

    private static final double RADIUS_ENTER_M = 200.0;
    private static final double RADIUS_EXIT_M = 300.0;
    private static final float MAX_ACCURACY_M = 100f;
    private static final float SKIP_ACCURACY_M = 150f;
    private static final long MIN_NOTIFY_GAP_MS = 10L * 60L * 1000L;
    private static final long LOCATION_INTERVAL_MS = 10_000L;
    private static final float LOCATION_MIN_DISTANCE_M = 20f;

    private static volatile boolean running = false;

    private LocationManager locationManager;
    private LocationListener locationListener;
    private SharedPreferences prefs;
    private List<Target> targets = new ArrayList<>();

    private static class Target {
        String tk;
        String brand;
        String city;
        String address;
        double lat;
        double lon;
    }

    static boolean isRunning() {
        return running;
    }

    static void start(Context context) {
        Intent intent = new Intent(context, GeofenceService.class);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            context.startForegroundService(intent);
        } else {
            context.startService(intent);
        }
    }

    static void stop(Context context) {
        context.stopService(new Intent(context, GeofenceService.class));
    }

    static boolean hasLocationPermission(Context context) {
        return context.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
                || context.checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    static boolean hasNotificationPermission(Context context) {
        if (Build.VERSION.SDK_INT < 33) return true;
        return context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        ensureChannels(this);
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_STOP.equals(intent.getAction())) {
            prefs.edit().putBoolean(KEY_ENABLED, false).apply();
            running = false;
            stopUpdates();
            stopForeground(STOP_FOREGROUND_REMOVE);
            stopSelf();
            return START_NOT_STICKY;
        }
        if (!prefs.getBoolean(KEY_ENABLED, false)) {
            running = false;
            stopUpdates();
            stopSelf();
            return START_NOT_STICKY;
        }
        if (!enterForeground()) {
            prefs.edit().putBoolean(KEY_ENABLED, false).putString(KEY_ERROR, "start_failed").apply();
            running = false;
            stopSelf();
            return START_NOT_STICKY;
        }
        running = true;
        prefs.edit().remove(KEY_ERROR).apply();
        loadTargets();
        startUpdates();
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        running = false;
        stopUpdates();
        super.onDestroy();
    }

    private boolean enterForeground() {
        try {
            Notification n = buildServiceNotification(this);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(NOTIF_SERVICE_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);
            } else {
                startForeground(NOTIF_SERVICE_ID, n);
            }
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private void stopUpdates() {
        if (locationManager != null && locationListener != null) {
            try {
                locationManager.removeUpdates(locationListener);
            } catch (Exception ignored) {}
        }
        locationListener = null;
    }

    private void loadTargets() {
        List<Target> list = new ArrayList<>();
        String raw = prefs.getString(KEY_TARGETS, "");
        if (!TextUtils.isEmpty(raw)) {
            try {
                JSONArray arr = new JSONArray(raw);
                for (int i = 0; i < arr.length(); i++) {
                    JSONObject o = arr.optJSONObject(i);
                    if (o == null) continue;
                    double lat = o.optDouble("lat", Double.NaN);
                    double lon = o.optDouble("lon", Double.NaN);
                    if (Double.isNaN(lat) || Double.isNaN(lon)) continue;
                    Target t = new Target();
                    t.tk = o.optString("tk", "");
                    t.brand = o.optString("brand", "ЛЕНТА");
                    t.city = o.optString("city", "");
                    t.address = o.optString("address", "");
                    t.lat = lat;
                    t.lon = lon;
                    list.add(t);
                }
            } catch (Exception ignored) {}
        }
        targets = list;
    }

    @SuppressWarnings("deprecation")
    private void startUpdates() {
        if (locationManager == null) {
            locationManager = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
        }
        if (locationManager == null || !hasLocationPermission(this)) return;
        if (locationListener == null) {
            locationListener = new LocationListener() {
                @Override
                public void onLocationChanged(Location location) {
                    handleLocation(location);
                }

                @Override
                public void onStatusChanged(String provider, int status, Bundle extras) {}

                @Override
                public void onProviderEnabled(String provider) {}

                @Override
                public void onProviderDisabled(String provider) {}
            };
        }
        String[] providers = new String[]{LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER};
        for (String provider : providers) {
            try {
                if (locationManager.getAllProviders() != null && locationManager.getAllProviders().contains(provider)) {
                    locationManager.requestLocationUpdates(provider, LOCATION_INTERVAL_MS, LOCATION_MIN_DISTANCE_M,
                            locationListener, Looper.getMainLooper());
                }
            } catch (Exception ignored) {}
        }
        // Сразу проверяем последнюю известную позицию — вдруг мы уже рядом с гипермаркетом
        for (String provider : providers) {
            try {
                Location last = locationManager.getLastKnownLocation(provider);
                if (last != null) handleLocation(last);
            } catch (Exception ignored) {}
        }
    }

    private void handleLocation(Location location) {
        if (location == null || targets == null || targets.isEmpty()) return;
        float accuracy = location.hasAccuracy() ? location.getAccuracy() : 9999f;
        if (accuracy > SKIP_ACCURACY_M) return;
        double lat = location.getLatitude();
        double lon = location.getLongitude();
        if (lat == 0.0 && lon == 0.0) return;

        Set<String> inside = new HashSet<>(prefs.getStringSet(KEY_INSIDE, new HashSet<>()));
        boolean changed = false;
        Target nearest = null;
        double nearestDist = Double.MAX_VALUE;
        List<Target> entered = new ArrayList<>();

        for (Target t : targets) {
            double d = distanceMeters(lat, lon, t.lat, t.lon);
            if (inside.contains(t.tk)) {
                if (d > RADIUS_EXIT_M) {
                    inside.remove(t.tk);
                    changed = true;
                }
            } else if (d <= RADIUS_ENTER_M) {
                entered.add(t);
                if (d < nearestDist) {
                    nearestDist = d;
                    nearest = t;
                }
            }
        }

        if (nearest != null && !entered.isEmpty() && accuracy <= MAX_ACCURACY_M) {
            for (Target t : entered) {
                inside.add(t.tk);
                changed = true;
            }
            long now = System.currentTimeMillis();
            long last = prefs.getLong("last_" + nearest.tk, 0L);
            if (now - last >= MIN_NOTIFY_GAP_MS) {
                prefs.edit().putLong("last_" + nearest.tk, now).apply();
                showStoreNotification(nearest, nearestDist);
            }
        }

        if (changed) {
            prefs.edit().putStringSet(KEY_INSIDE, inside).apply();
        }
    }

    private static double distanceMeters(double lat1, double lon1, double lat2, double lon2) {
        double r = 6371000.0;
        double dLat = Math.toRadians(lat2 - lat1);
        double dLon = Math.toRadians(lon2 - lon1);
        double a = Math.sin(dLat / 2) * Math.sin(dLat / 2)
                + Math.cos(Math.toRadians(lat1)) * Math.cos(Math.toRadians(lat2))
                * Math.sin(dLon / 2) * Math.sin(dLon / 2);
        return r * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    }

    static void ensureChannels(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        NotificationChannel service = new NotificationChannel(
                CHANNEL_SERVICE, "Слежение за гипермаркетами и РЦ", NotificationManager.IMPORTANCE_LOW);
        service.setDescription("Фоновая служба уведомлений о приближении к гипермаркету или РЦ");
        service.setShowBadge(false);
        nm.createNotificationChannel(service);

        NotificationChannel alerts = new NotificationChannel(
                CHANNEL_ALERTS, "Уведомления у гипермаркетов и РЦ", NotificationManager.IMPORTANCE_HIGH);
        alerts.setDescription("Уведомления «вы в 200 м от гипермаркета или РЦ»");
        alerts.enableVibration(true);
        alerts.setVibrationPattern(new long[]{0, 300, 150, 300});
        AudioAttributes attrs = new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build();
        alerts.setSound(Settings.System.DEFAULT_NOTIFICATION_URI, attrs);
        alerts.enableLights(true);
        alerts.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        nm.createNotificationChannel(alerts);
    }

    private static int pendingFlags() {
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags |= PendingIntent.FLAG_IMMUTABLE;
        return flags;
    }

    private static PendingIntent contentIntent(Context context) {
        Intent launch = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
        if (launch == null) launch = new Intent(context, MainActivity.class);
        launch.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(context, 100, launch, pendingFlags());
    }

    private static PendingIntent storeIntent(Context context, JSONObject storeJson, String mode) {
        String key = (storeJson != null ? storeJson.optString("tk", "") : "") + ":" + mode;
        Intent intent = new Intent(context, MainActivity.class);
        intent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        intent.putExtra(EXTRA_GEO_MODE, mode);
        intent.putExtra(EXTRA_GEO_STORE, storeJson != null ? storeJson.toString() : "");
        return PendingIntent.getActivity(context, key.hashCode(), intent, pendingFlags());
    }

    private static JSONObject storeToJson(Target t) {
        try {
            JSONObject o = new JSONObject();
            o.put("tk", t.tk);
            o.put("brand", t.brand);
            o.put("city", t.city);
            o.put("address", t.address);
            o.put("lat", t.lat);
            o.put("lon", t.lon);
            return o;
        } catch (Exception e) {
            return null;
        }
    }

    private static void cancelStoreNotification(Context context, String tk) {
        try {
            NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) nm.cancel("geo-store-" + tk, NOTIF_ALERT_ID);
        } catch (Exception ignored) {}
    }

    // ---------- Очередь событий «отметить визит» / «показать предложение отметить» ----------
    private static synchronized void addPendingVisit(Context context, JSONObject store) {
        SharedPreferences sp = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        JSONArray arr;
        try {
            arr = new JSONArray(sp.getString(KEY_PENDING_VISITS, "[]"));
        } catch (Exception e) {
            arr = new JSONArray();
        }
        arr.put(store);
        sp.edit().putString(KEY_PENDING_VISITS, arr.toString()).apply();
    }

    private static synchronized void setPendingPrompt(Context context, JSONObject store) {
        SharedPreferences sp = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        sp.edit().putString(KEY_PENDING_PROMPT, store.toString()).apply();
    }

    static synchronized String takePendingVisits(Context context) {
        SharedPreferences sp = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String raw = sp.getString(KEY_PENDING_VISITS, "[]");
        if (raw == null) raw = "[]";
        sp.edit().putString(KEY_PENDING_VISITS, "[]").apply();
        return raw;
    }

    static synchronized String takePendingPrompt(Context context) {
        SharedPreferences sp = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String raw = sp.getString(KEY_PENDING_PROMPT, "");
        if (raw == null) raw = "";
        sp.edit().remove(KEY_PENDING_PROMPT).apply();
        return raw;
    }

    // Вызывается из MainActivity, когда пользователь нажал на уведомление или его действие.
    static void enqueueStoreEvent(Context context, String mode, String storeJson) {
        if (storeJson == null || storeJson.isEmpty()) return;
        try {
            JSONObject store = new JSONObject(storeJson);
            String tk = store.optString("tk", "");
            if (MODE_VISIT.equals(mode)) {
                try { store.put("timestamp", System.currentTimeMillis()); } catch (Exception ignored) {}
                addPendingVisit(context, store);
            } else {
                setPendingPrompt(context, store);
            }
            if (!tk.isEmpty()) cancelStoreNotification(context, tk);
        } catch (Exception ignored) {}
    }

    @SuppressWarnings("deprecation")
    private static Notification buildServiceNotification(Context context) {
        ensureChannels(context);
        Intent stopIntent = new Intent(context, GeofenceService.class).setAction(ACTION_STOP);
        PendingIntent stopPi = PendingIntent.getService(context, 101, stopIntent, pendingFlags());
        Notification.Builder b = new Notification.Builder(context, CHANNEL_SERVICE)
                .setSmallIcon(R.drawable.ic_stat_geo)
                .setContentTitle("Лента Навигатор")
                .setContentText("Следим за гипермаркетами и РЦ · уведомим за 200 м")
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setShowWhen(false)
                .setContentIntent(contentIntent(context))
                .setCategory(Notification.CATEGORY_SERVICE);
        b.addAction(0, "Выключить", stopPi);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            b.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);
        }
        return b.build();
    }

    private void showStoreNotification(Target t, double dist) {
        if (!hasNotificationPermission(this)) return;
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        ensureChannels(this);

        String title;
        if ("О'КЕЙ".equals(t.brand)) {
            title = "🚚 Рядом гипермаркет О'КЕЙ";
        } else if ("МОНЕТКА".equals(t.brand)) {
            title = "🚚 Рядом РЦ Монетка" + (!t.tk.isEmpty() && !"-".equals(t.tk) ? " " + t.tk : "");
        } else {
            title = "🚚 Рядом гипермаркет " + t.brand + (!t.tk.isEmpty() && !"-".equals(t.tk) ? " ТК " + t.tk : "");
        }
        StringBuilder sb = new StringBuilder();
        if (!t.city.isEmpty()) sb.append(t.city).append(", ");
        sb.append(t.address).append(" · ").append(Math.round(dist)).append(" м");
        String body = sb.toString();
        String bigText = body + "\nНажмите «Отметить визит» — точка попадёт в календарь на сегодня.";

        JSONObject storeJson = storeToJson(t);
        PendingIntent openPi = storeJson != null ? storeIntent(this, storeJson, MODE_PROMPT) : contentIntent(this);
        Notification.Builder b = new Notification.Builder(this, CHANNEL_ALERTS)
                .setSmallIcon(R.drawable.ic_stat_geo)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new Notification.BigTextStyle().bigText(bigText))
                .setAutoCancel(true)
                .setContentIntent(openPi)
                .setCategory(Notification.CATEGORY_NAVIGATION)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setWhen(System.currentTimeMillis())
                .setShowWhen(true)
                .setColor(0xFF004182);
        if (storeJson != null) {
            PendingIntent markPi = storeIntent(this, storeJson, MODE_VISIT);
            b.addAction(R.drawable.ic_stat_geo, "✅ Отметить визит", markPi);
        }
        Notification n = b.build();
        n.flags |= Notification.FLAG_HIGH_PRIORITY;
        try {
            nm.notify("geo-store-" + t.tk, NOTIF_ALERT_ID, n);
        } catch (SecurityException ignored) {}
    }

    static boolean showTestNotification(Context context) {
        if (!hasNotificationPermission(context)) return false;
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return false;
        ensureChannels(context);
        String body = "Тестовое уведомление: всё работает! Пришлём, когда будете в 200 м от гипермаркета или РЦ. В уведомлении можно отметить визит в календаре.";
        Notification.Builder b = new Notification.Builder(context, CHANNEL_ALERTS)
                .setSmallIcon(R.drawable.ic_stat_geo)
                .setContentTitle("🔔 Лента Навигатор")
                .setContentText(body)
                .setStyle(new Notification.BigTextStyle().bigText(body))
                .setAutoCancel(true)
                .setContentIntent(contentIntent(context))
                .setCategory(Notification.CATEGORY_NAVIGATION);
        try {
            nm.notify("geo-test", NOTIF_ALERT_ID, b.build());
            return true;
        } catch (SecurityException e) {
            return false;
        }
    }
}
