package com.teyvat.team;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // 自更新插件要在 super.onCreate 之前注册
        registerPlugin(UpdaterPlugin.class);
        registerPlugin(MiyousheLoginPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
