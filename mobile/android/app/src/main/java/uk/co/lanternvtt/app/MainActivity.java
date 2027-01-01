package uk.co.lanternvtt.app;

import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.JSExport;
import com.getcapacitor.Logger;
import com.getcapacitor.PluginHandle;
import java.util.ArrayList;
import java.util.Collections;

public class MainActivity extends BridgeActivity {

    /**
     * Games with logins open from the site itself (see accountUrl in app-shell.js), not from the copy of Lantern
     * inside the app. Capacitor only sets up its plugins on the app's own pages, so GoDice need setting up here
     * too. Only this site gets them: it's also the only one in server.allowNavigation (capacitor.config.json).
     */
    static final String ACCOUNT_SITE = "https://lanternrpg.party";

    @Override
    protected void load() {
        super.load();
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) return; // no GoDice there; the rest works
        try {
            PluginHandle ble = bridge.getPlugin("BluetoothLe");
            if (ble == null) return;
            String script = String.join(
                "\n\n",
                JSExport.getGlobalJS(this, false, false),
                JSExport.getBridgeJS(this),
                JSExport.getPluginJS(Collections.singletonList(ble)),
                JSExport.getMiscFileJS(new ArrayList<>(Collections.singletonList("native-ble.js")), this)
            );
            WebViewCompat.addDocumentStartJavaScript(
                bridge.getWebView(),
                "if (window.top === window) {\n" + script + "\n}",
                Collections.singleton(ACCOUNT_SITE)
            );
        } catch (Exception e) {
            Logger.error("GoDice can't be set up on " + ACCOUNT_SITE, e);
        }
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Back goes to the previous page (from the site to the app's first screen), and leaves the app from there
        getOnBackPressedDispatcher().addCallback(
            this,
            new OnBackPressedCallback(true) {
                @Override
                public void handleOnBackPressed() {
                    WebView web = bridge == null ? null : bridge.getWebView();
                    String url = web == null ? null : web.getUrl();
                    if (web != null && web.canGoBack()) {
                        web.goBack();
                    } else if (url != null && url.startsWith(ACCOUNT_SITE)) {
                        web.loadUrl(bridge.getLocalUrl()); // the site with no page before it: the app's first screen
                    } else {
                        moveTaskToBack(true);
                    }
                }
            }
        );
    }
}
