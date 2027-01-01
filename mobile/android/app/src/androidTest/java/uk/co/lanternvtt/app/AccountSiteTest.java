package uk.co.lanternvtt.app;

import static org.junit.Assert.assertTrue;

import android.webkit.WebView;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.Test;
import org.junit.runner.RunWith;

/** On a device or emulator with internet: the log-in button opens lanternrpg.party inside the app, with Bluetooth. */
@RunWith(AndroidJUnit4.class)
public class AccountSiteTest {

    private static String js(ActivityScenario<MainActivity> app, String code) throws Exception {
        AtomicReference<String> out = new AtomicReference<>("");
        CountDownLatch done = new CountDownLatch(1);
        app.onActivity((a) -> {
            WebView w = a.getBridge().getWebView();
            w.evaluateJavascript(code, (v) -> { out.set(v); done.countDown(); });
        });
        done.await(10, TimeUnit.SECONDS);
        return out.get();
    }

    private static void waitFor(ActivityScenario<MainActivity> app, String code) throws Exception {
        String last = "";
        for (int i = 0; i < 60; i++) {
            last = js(app, code);
            if ("true".equals(last)) return;
            Thread.sleep(1000);
        }
        assertTrue(code + " → " + last + " at " + js(app, "location.href + ' ' + document.title"), false);
    }

    @Test
    public void logInOpensTheSiteWithBluetooth() throws Exception {
        try (ActivityScenario<MainActivity> app = ActivityScenario.launch(MainActivity.class)) {
            waitFor(app, "location.hostname === 'localhost' && !!document.querySelector('#app-login:not([hidden]) button')");
            js(app, "document.querySelector('#app-login button').click()");
            waitFor(app, "location.hostname === 'lanternrpg.party' && !!document.querySelector('#login-form')");
            waitFor(app, "!!(window.Capacitor && Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('BluetoothLe'))");
            // a real call to Android and back from the site's page (an answer or an error both prove it got there)
            js(app, "Capacitor.nativePromise('BluetoothLe', 'isEnabled', {}).then(() => { window.bleAnswered = true; }, () => { window.bleAnswered = true; })");
            waitFor(app, "window.bleAnswered === true");
            app.onActivity((a) -> a.getOnBackPressedDispatcher().onBackPressed());
            waitFor(app, "location.hostname === 'localhost'");
        }
    }
}
