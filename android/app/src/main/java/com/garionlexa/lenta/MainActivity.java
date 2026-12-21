package com.garionlexa.lenta;

import android.Manifest;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.webkit.ConsoleMessage;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.ArrayList;

public class MainActivity extends BridgeActivity {
    private SpeechRecognizer speechRecognizer;
    private static final int REQ_AUDIO_PERM = 1001;
    private static final int REQ_SPEECH_ACTIVITY = 1002;
    private static final int REQ_GEO_PERM = 1003;
    private static final int REQ_GEOFENCE_PERM = 1004;
    private boolean pendingStart = false;

    private String pendingGeoOrigin;
    private GeolocationPermissions.Callback pendingGeoCallback;

    private SharedPreferences geoPrefs;
    private String pendingGeoTargets = null;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        WebView webView = getBridge().getWebView();

        // Мост для микрофона
        webView.addJavascriptInterface(new AndroidVoiceBridge(), "AndroidVoice");

        // Мост для геоуведомлений у гипермаркетов
        geoPrefs = getSharedPreferences(GeofenceService.PREFS, MODE_PRIVATE);
        webView.addJavascriptInterface(new AndroidGeofenceBridge(), "AndroidGeofence");

        // Если приложение открыли из уведомления (кнопка «Отметить визит» или нажатие на уведомление)
        handleGeoIntent(getIntent());

        // Включаем геолокацию в WebView
        webView.getSettings().setGeolocationEnabled(true);

        // Запоминаем оригинальный WebChromeClient (Capacitor)
        final WebChromeClient original = webView.getWebChromeClient();

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
                if (Build.VERSION.SDK_INT >= 23 &&
                        checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED &&
                        checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
                    pendingGeoOrigin = origin;
                    pendingGeoCallback = callback;
                    requestPermissions(new String[]{
                            Manifest.permission.ACCESS_FINE_LOCATION,
                            Manifest.permission.ACCESS_COARSE_LOCATION
                    }, REQ_GEO_PERM);
                    return;
                }
                callback.invoke(origin, true, false);
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> filePathCallback, FileChooserParams fileChooserParams) {
                if (original != null) {
                    return original.onShowFileChooser(view, filePathCallback, fileChooserParams);
                }
                return super.onShowFileChooser(view, filePathCallback, fileChooserParams);
            }

            @Override
            public void onPermissionRequest(PermissionRequest request) {
                if (original != null) {
                    original.onPermissionRequest(request);
                } else {
                    super.onPermissionRequest(request);
                }
            }

            @Override
            public boolean onConsoleMessage(ConsoleMessage consoleMessage) {
                if (original != null) {
                    return original.onConsoleMessage(consoleMessage);
                }
                return super.onConsoleMessage(consoleMessage);
            }
        });
    }

    // ---------- Голосовой ввод ----------
    private class AndroidVoiceBridge {
        @JavascriptInterface
        public void startListening() {
            runOnUiThread(() -> startVoiceRecognition());
        }
    }

    private void startVoiceRecognition() {
        if (Build.VERSION.SDK_INT >= 23 &&
                checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            pendingStart = true;
            requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQ_AUDIO_PERM);
            return;
        }

        if (!SpeechRecognizer.isRecognitionAvailable(this)) {
            try {
                Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
                intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
                intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "ru-RU");
                intent.putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true);
                startActivityForResult(intent, REQ_SPEECH_ACTIVITY);
            } catch (Exception e) {
                sendErrorToJs("no_recognizer");
            }
            return;
        }

        if (speechRecognizer != null) {
            speechRecognizer.destroy();
            speechRecognizer = null;
        }

        if (Build.VERSION.SDK_INT >= 31 && SpeechRecognizer.isOnDeviceRecognitionAvailable(this)) {
            speechRecognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(this);
        } else {
            speechRecognizer = SpeechRecognizer.createSpeechRecognizer(this);
        }

        speechRecognizer.setRecognitionListener(new RecognitionListener() {
            @Override public void onReadyForSpeech(Bundle params) { sendStartToJs(); }
            @Override public void onBeginningOfSpeech() {}
            @Override public void onRmsChanged(float rmsdB) {}
            @Override public void onBufferReceived(byte[] buffer) {}
            @Override public void onEndOfSpeech() {}
            @Override public void onError(int error) {
                sendErrorToJs(String.valueOf(error));
                cleanupRecognizer();
            }
            @Override public void onResults(Bundle results) {
                ArrayList<String> matches = results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                String text = (matches != null && !matches.isEmpty()) ? matches.get(0) : "";
                sendResultToJs(text);
                cleanupRecognizer();
            }
            @Override public void onPartialResults(Bundle partialResults) {}
            @Override public void onEvent(int eventType, Bundle params) {}
        });

        Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "ru-RU");
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, "ru-RU");
        intent.putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true);
        intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
        speechRecognizer.startListening(intent);
    }

    private void cleanupRecognizer() {
        if (speechRecognizer != null) {
            speechRecognizer.destroy();
            speechRecognizer = null;
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);

        if (requestCode == REQ_AUDIO_PERM) {
            if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED && pendingStart) {
                pendingStart = false;
                startVoiceRecognition();
            } else {
                pendingStart = false;
                sendErrorToJs("permission_denied");
            }
        }

        if (requestCode == REQ_GEO_PERM) {
            boolean granted = false;
            for (int r : grantResults) {
                if (r == PackageManager.PERMISSION_GRANTED) { granted = true; break; }
            }
            if (pendingGeoCallback != null) {
                pendingGeoCallback.invoke(pendingGeoOrigin, granted, false);
            }
            pendingGeoOrigin = null;
            pendingGeoCallback = null;
        }

        if (requestCode == REQ_GEOFENCE_PERM) {
            boolean location = GeofenceService.hasLocationPermission(this);
            boolean notifications = GeofenceService.hasNotificationPermission(this);
            if (location && notifications && pendingGeoTargets != null) {
                beginGeofenceService(pendingGeoTargets);
            } else {
                pendingGeoTargets = null;
                if (!location || !notifications) {
                    String err = !location ? "location_denied" : "notifications_denied";
                    geoPrefs.edit()
                            .putBoolean(GeofenceService.KEY_ENABLED, false)
                            .putString(GeofenceService.KEY_ERROR, err)
                            .apply();
                }
                sendGeofenceStatus();
            }
        }
    }

    @Override
    public void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleGeoIntent(intent);
    }

    @Override
    public void onResume() {
        super.onResume();
        if (geoPrefs != null) {
            // После возврата из настроек/диалогов или из уведомления сообщаем вебу актуальный статус и события
            new Handler(Looper.getMainLooper()).postDelayed(() -> {
                sendGeofenceStatus();
                sendGeofenceEventsToJs();
            }, 500);
            new Handler(Looper.getMainLooper()).postDelayed(() -> {
                sendGeofenceStatus();
                sendGeofenceEventsToJs();
            }, 1800);
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_SPEECH_ACTIVITY) {
            if (resultCode == RESULT_OK && data != null) {
                ArrayList<String> matches = data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
                String text = (matches != null && !matches.isEmpty()) ? matches.get(0) : "";
                sendResultToJs(text);
            } else {
                sendErrorToJs("activity_cancelled");
            }
        }
    }

    // ---------- Геоуведомления у гипермаркетов ----------
    private class AndroidGeofenceBridge {
        @JavascriptInterface
        public void start(String targetsJson) {
            runOnUiThread(() -> startGeofence(targetsJson));
        }

        @JavascriptInterface
        public void stop() {
            runOnUiThread(() -> stopGeofence());
        }

        @JavascriptInterface
        public String getStatus() {
            return buildGeofenceStatus();
        }

        @JavascriptInterface
        public boolean notifyTest() {
            return GeofenceService.showTestNotification(MainActivity.this);
        }

        @JavascriptInterface
        public void openSettings() {
            runOnUiThread(() -> openAppSettings());
        }

        @JavascriptInterface
        public String takePendingVisits() {
            return GeofenceService.takePendingVisits(MainActivity.this);
        }

        @JavascriptInterface
        public String takePendingPrompt() {
            return GeofenceService.takePendingPrompt(MainActivity.this);
        }
    }

    private void handleGeoIntent(Intent intent) {
        if (intent == null) return;
        try {
            String mode = intent.getStringExtra(GeofenceService.EXTRA_GEO_MODE);
            String store = intent.getStringExtra(GeofenceService.EXTRA_GEO_STORE);
            if (mode == null || store == null || store.isEmpty()) return;
            intent.removeExtra(GeofenceService.EXTRA_GEO_MODE);
            intent.removeExtra(GeofenceService.EXTRA_GEO_STORE);
            GeofenceService.enqueueStoreEvent(this, mode, store);
            new Handler(Looper.getMainLooper()).postDelayed(this::sendGeofenceEventsToJs, 300);
        } catch (Exception ignored) {}
    }

    private void sendGeofenceEventsToJs() {
        try {
            evaluateJs("window.onNativeGeofenceEvent && window.onNativeGeofenceEvent()");
        } catch (Exception ignored) {}
    }

    private boolean isValidGeoTargets(String json) {
        if (json == null) return false;
        try {
            JSONArray arr = new JSONArray(json);
            return arr.length() > 0;
        } catch (Exception e) {
            return false;
        }
    }

    private String[] getMissingGeofencePermissions() {
        ArrayList<String> list = new ArrayList<>();
        if (!GeofenceService.hasLocationPermission(this)) {
            list.add(Manifest.permission.ACCESS_FINE_LOCATION);
            list.add(Manifest.permission.ACCESS_COARSE_LOCATION);
        }
        if (!GeofenceService.hasNotificationPermission(this)) {
            list.add(Manifest.permission.POST_NOTIFICATIONS);
        }
        return list.toArray(new String[0]);
    }

    private void startGeofence(String targetsJson) {
        if (geoPrefs == null) geoPrefs = getSharedPreferences(GeofenceService.PREFS, MODE_PRIVATE);
        if (!isValidGeoTargets(targetsJson)) {
            geoPrefs.edit()
                    .putBoolean(GeofenceService.KEY_ENABLED, false)
                    .putString(GeofenceService.KEY_ERROR, "no_targets")
                    .apply();
            sendGeofenceStatus();
            return;
        }
        String[] missing = getMissingGeofencePermissions();
        if (missing.length > 0) {
            pendingGeoTargets = targetsJson;
            requestPermissions(missing, REQ_GEOFENCE_PERM);
            return;
        }
        beginGeofenceService(targetsJson);
    }

    private void beginGeofenceService(String targetsJson) {
        if (geoPrefs == null) geoPrefs = getSharedPreferences(GeofenceService.PREFS, MODE_PRIVATE);
        geoPrefs.edit()
                .putBoolean(GeofenceService.KEY_ENABLED, true)
                .putString(GeofenceService.KEY_TARGETS, targetsJson)
                .remove(GeofenceService.KEY_ERROR)
                .apply();
        pendingGeoTargets = null;
        try {
            GeofenceService.start(this);
            sendGeofenceStatus();
            new Handler(Looper.getMainLooper()).postDelayed(this::sendGeofenceStatus, 700);
        } catch (Exception e) {
            geoPrefs.edit()
                    .putBoolean(GeofenceService.KEY_ENABLED, false)
                    .putString(GeofenceService.KEY_ERROR, "start_failed")
                    .apply();
            sendGeofenceStatus();
        }
    }

    private void stopGeofence() {
        if (geoPrefs == null) geoPrefs = getSharedPreferences(GeofenceService.PREFS, MODE_PRIVATE);
        pendingGeoTargets = null;
        geoPrefs.edit()
                .putBoolean(GeofenceService.KEY_ENABLED, false)
                .remove(GeofenceService.KEY_ERROR)
                .remove(GeofenceService.KEY_INSIDE)
                .apply();
        try {
            GeofenceService.stop(this);
        } catch (Exception ignored) {}
        sendGeofenceStatus();
    }

    private String buildGeofenceStatus() {
        if (geoPrefs == null) geoPrefs = getSharedPreferences(GeofenceService.PREFS, MODE_PRIVATE);
        boolean location = GeofenceService.hasLocationPermission(this);
        boolean notifications = GeofenceService.hasNotificationPermission(this);
        boolean precise = checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
        boolean enabled = geoPrefs.getBoolean(GeofenceService.KEY_ENABLED, false);
        String error = geoPrefs.getString(GeofenceService.KEY_ERROR, null);
        if (enabled && (!location || !notifications)) {
            error = !location ? "location_denied" : "notifications_denied";
            geoPrefs.edit()
                    .putBoolean(GeofenceService.KEY_ENABLED, false)
                    .putString(GeofenceService.KEY_ERROR, error)
                    .apply();
            enabled = false;
            runOnUiThread(() -> {
                try {
                    GeofenceService.stop(MainActivity.this);
                } catch (Exception ignored) {}
            });
        }
        boolean running = GeofenceService.isRunning() && enabled;
        try {
            JSONObject o = new JSONObject();
            o.put("enabled", enabled);
            o.put("running", running);
            o.put("location", location);
            o.put("notifications", notifications);
            o.put("precise", precise);
            if (error != null) o.put("error", error);
            else o.put("error", JSONObject.NULL);
            return o.toString();
        } catch (Exception e) {
            return "{}";
        }
    }

    private void sendGeofenceStatus() {
        String status = buildGeofenceStatus();
        try {
            evaluateJs("window.onNativeGeofenceStatus && window.onNativeGeofenceStatus(" + JSONObject.quote(status) + ")");
        } catch (Exception ignored) {}
    }

    private void openAppSettings() {
        try {
            Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
            intent.setData(Uri.parse("package:" + getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
        } catch (Exception ignored) {
            try {
                Intent intent = new Intent(android.provider.Settings.ACTION_SETTINGS);
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(intent);
            } catch (Exception ignored2) {}
        }
    }

    private void sendStartToJs() {
        evaluateJs("window.onNativeVoiceStart && window.onNativeVoiceStart()");
    }

    private void sendResultToJs(String text) {
        try {
            String quoted = JSONObject.quote(text);
            evaluateJs("window.onNativeVoiceResult && window.onNativeVoiceResult(" + quoted + ")");
        } catch (Exception e) {
            evaluateJs("window.onNativeVoiceError && window.onNativeVoiceError('result_error')");
        }
    }

    private void sendErrorToJs(String code) {
        try {
            evaluateJs("window.onNativeVoiceError && window.onNativeVoiceError(" + JSONObject.quote(code) + ")");
        } catch (Exception ignored) {}
    }

    private void evaluateJs(String js) {
        WebView webView = getBridge().getWebView();
        if (webView != null) {
            webView.post(() -> webView.evaluateJavascript(js, null));
        }
    }
}
