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
 * 用户在真实的米游社登录页里登录（可以扫码、短信、密码，验证码由页面自己处理），
 * 登录完成后我们只把 Cookie 读出来，不碰账号密码。
 */
public class LoginActivity extends Activity {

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
        bar.setPadding(28, 28, 28, 20);

        TextView title = new TextView(this);
        title.setText("登录米游社");
        title.setTextColor(Color.WHITE);
        title.setTextSize(16);
        bar.addView(title, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        Button done = new Button(this);
        done.setText("我已完成登录");
        done.setOnClickListener(v -> finishWithCookie());
        bar.addView(done);
        root.addView(bar);

        web = new WebView(this);
        root.addView(web, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        setContentView(root);

        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setSupportMultipleWindows(false);
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, true);
        web.setWebViewClient(new WebViewClient());
        web.loadUrl("https://www.miyoushe.com/");
    }

    private void finishWithCookie() {
        String[] hosts = {
                "https://www.miyoushe.com",
                "https://passport.miyoushe.com",
                "https://api.miyoushe.com",
                "https://user.mihoyo.com",
                "https://webstatic.mihoyo.com",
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
                || pairs.containsKey("cookie_token_v2")
                || pairs.containsKey("stoken");
        if (!hasToken) {
            Toast.makeText(this, "还没检测到登录状态，请先在页面里登录", Toast.LENGTH_SHORT).show();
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
