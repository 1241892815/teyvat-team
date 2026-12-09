package com.teyvat.team;

import android.content.Intent;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

/** 打开内置登录页，回来后把 Cookie 交给前端 */
@CapacitorPlugin(name = "MiyousheLogin")
public class MiyousheLoginPlugin extends Plugin {

    @PluginMethod
    public void login(PluginCall call) {
        Intent intent = new Intent(getContext(), LoginActivity.class);
        startActivityForResult(call, intent, "loginResult");
    }

    @ActivityCallback
    private void loginResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != android.app.Activity.RESULT_OK || result.getData() == null) {
            call.reject("登录已取消");
            return;
        }
        String cookie = result.getData().getStringExtra("cookie");
        if (cookie == null || cookie.isEmpty()) {
            call.reject("没有读到登录信息");
            return;
        }
        JSObject ret = new JSObject();
        ret.put("cookie", cookie);
        call.resolve(ret);
    }
}
