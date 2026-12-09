package com.teyvat.team;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.os.Bundle;
import android.view.Gravity;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * 内置浏览器登录米游社：
 * 用桌面版 UA 打开米游社，页面会给出完整的「扫码 / 手机号 / 账号密码」登录入口
 * （移动版页面会引导去下载 App，反而进不去登录）。
 * 登录完成后我们只读 Cookie，不碰账号密码。
 */
public class LoginActivity extends Activity {

    /** 米哈游通行证：登录后会给 cookie_token + account_id（原神战绩接口认这对） */
    private static final String LOGIN_URL = "https://user.mihoyo.com/";
    /** 米游社社区：登录后给 ltoken_v2 / ltuid_v2 */
    private static final String LOGIN_URL_BBS = "https://www.miyoushe.com/ys/";
    private static final String DESKTOP_UA =
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

    private WebView web;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.parseColor("#101219"));

        LinearLayout bar = new LinearLayout(this);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setPadding(28, 24, 20, 16);

        TextView title = new TextView(this);
        title.setText("登录米游社");
        title.setTextColor(Color.WHITE);
        title.setTextSize(16);
        bar.addView(title, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        Button reload = new Button(this);
        reload.setText("刷新");
        reload.setOnClickListener(v -> web.reload());
        bar.addView(reload);

        final boolean[] onBbs = {false};
        Button swap = new Button(this);
        swap.setText("换页面");
        swap.setOnClickListener(v -> {
            onBbs[0] = !onBbs[0];
            web.loadUrl(onBbs[0] ? LOGIN_URL_BBS : LOGIN_URL);
        });
        bar.addView(swap);

        Button done = new Button(this);
        done.setText("已完成登录");
        done.setOnClickListener(v -> finishWithCookie());
        bar.addView(done);
        root.addView(bar);

        web = new WebView(this);
        root.addView(web, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        setContentView(root);

        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setJavaScriptCanOpenWindowsAutomatically(true);
        settings.setUserAgentString(DESKTOP_UA);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setSupportZoom(true);
        settings.setBuiltInZoomControls(true);
        settings.setDisplayZoomControls(false);
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, true);
        web.setWebViewClient(new WebViewClient());
        web.loadUrl(LOGIN_URL);
    }

    @Override
    public void onBackPressed() {
        if (web != null && web.canGoBack()) {
            web.goBack();
        } else {
            setResult(RESULT_CANCELED);
            finish();
        }
    }

    private void finishWithCookie() {
        String[] hosts = {
                "https://www.miyoushe.com",
                "https://miyoushe.com",
                "https://api.miyoushe.com",
                "https://user.mihoyo.com",
                "https://webstatic.mihoyo.com",
                "https://api-takumi.mihoyo.com",
        };
        Map<String, String> pairs = new LinkedHashMap<>();
        for (String host : hosts) {
            String raw = CookieManager.getInstance().getCookie(host);
            if (raw == null) continue;
            for (String part : raw.split(";")) {
                String item = part.trim();
                int eq = item.indexOf('=');
                if (eq > 0) pairs.put(item.substring(0, eq), item.substring(eq + 1));
            }
        }

        boolean hasToken = pairs.containsKey("ltoken_v2")
                || pairs.containsKey("ltoken")
                || pairs.containsKey("cookie_token")
                || pairs.containsKey("cookie_token_v2")
                || pairs.containsKey("stoken");
        if (!hasToken) {
            Toast.makeText(this, "还没检测到登录状态，请先在页面里完成登录", Toast.LENGTH_LONG).show();
            return;
        }

        StringBuilder sb = new StringBuilder();
        for (Map.Entry<String, String> e : pairs.entrySet()) {
            if (sb.length() > 0) sb.append("; ");
            sb.append(e.getKey()).append('=').append(e.getValue());
        }

        Intent data = new Intent();
        data.putExtra("cookie", sb.toString());
        setResult(RESULT_OK, data);
        finish();
    }
}
