package com.teyvat.team;

import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * 应用内自更新：下载 GitHub Release 里的 APK，然后拉起系统安装界面。
 *
 * 注意：覆盖安装要求新 APK 与已安装版本的签名一致，所以每次发布必须用同一份 keystore。
 */
@CapacitorPlugin(name = "Updater")
public class UpdaterPlugin extends Plugin {

    private static final String AUTHORITY_SUFFIX = ".updater.fileprovider";

    private final ExecutorService pool = Executors.newSingleThreadExecutor();
    private final Handler main = new Handler(Looper.getMainLooper());

    @PluginMethod
    public void getInfo(PluginCall call) {
        try {
            Context ctx = getContext();
            PackageInfo info = ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), 0);
            long code = Build.VERSION.SDK_INT >= 28 ? info.getLongVersionCode() : info.versionCode;
            JSObject ret = new JSObject();
            ret.put("version", info.versionName == null ? "0" : info.versionName);
            ret.put("versionCode", code);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("读取版本信息失败: " + e.getMessage());
        }
    }

    @PluginMethod
    public void canInstall(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("granted", canInstallPackages(getContext()));
        call.resolve(ret);
    }

    @PluginMethod
    public void openInstallSettings(PluginCall call) {
        openUnknownSourcesSettings(getContext());
        call.resolve();
    }

    @PluginMethod
    public void downloadAndInstall(final PluginCall call) {
        final String url = call.getString("url");
        if (url == null || url.isEmpty()) {
            call.reject("缺少下载地址");
            return;
        }
        final String fileName = call.getString("fileName", "update.apk");
        final Context ctx = getContext();
        final Context appCtx = ctx.getApplicationContext();

        pool.execute(() -> {
            File dir = new File(appCtx.getCacheDir(), "updates");
            if (!dir.exists() && !dir.mkdirs()) {
                call.reject("无法创建缓存目录");
                return;
            }
            File out = new File(dir, fileName);
            HttpURLConnection conn = null;
            InputStream in = null;
            FileOutputStream fos = null;
            try {
                conn = (HttpURLConnection) new URL(url).openConnection();
                conn.setRequestProperty("User-Agent", "TeyvatTeam-Updater");
                conn.setInstanceFollowRedirects(true);
                conn.setConnectTimeout(20000);
                conn.setReadTimeout(40000);
                conn.connect();
                int status = conn.getResponseCode();
                if (status != HttpURLConnection.HTTP_OK) {
                    throw new Exception("下载失败，HTTP " + status);
                }
                // getContentLengthLong 需要 API 24，这里用 int 版本以照顾 minSdk 23
                long total = conn.getContentLength();
                in = conn.getInputStream();
                fos = new FileOutputStream(out);
                byte[] buf = new byte[16 * 1024];
                long done = 0;
                int n;
                long lastEmit = 0;
                while ((n = in.read(buf)) != -1) {
                    fos.write(buf, 0, n);
                    done += n;
                    long now = System.currentTimeMillis();
                    if (now - lastEmit > 120) {
                        lastEmit = now;
                        JSObject p = new JSObject();
                        p.put("downloaded", done);
                        p.put("total", total);
                        p.put("percent", total > 0 ? (int) (done * 100f / total) : -1);
                        notifyListeners("progress", p);
                    }
                }
                fos.flush();
                fos.close();
                fos = null;
                in.close();
                in = null;

                boolean granted = canInstallPackages(ctx);
                JSObject ret = new JSObject();
                ret.put("path", out.getAbsolutePath());
                ret.put("needsPermission", !granted);
                call.resolve(ret);

                if (granted) {
                    final File apk = out;
                    final Context installCtx = ctx;
                    main.post(() -> installApk(installCtx, apk));
                }
            } catch (final Exception e) {
                if (out.exists()) out.delete();
                call.reject(e.getMessage() == null ? "下载失败" : e.getMessage());
            } finally {
                try {
                    if (fos != null) fos.close();
                } catch (Exception ignored) {
                }
                try {
                    if (in != null) in.close();
                } catch (Exception ignored) {
                }
                if (conn != null) conn.disconnect();
            }
        });
    }

    private boolean canInstallPackages(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return true;
        return ctx.getPackageManager().canRequestPackageInstalls();
    }

    private void openUnknownSourcesSettings(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        try {
            Intent intent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES);
            intent.setData(Uri.parse("package:" + ctx.getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(intent);
        } catch (Exception ignored) {
        }
    }

    private void installApk(Context ctx, File apk) {
        try {
            Uri uri = FileProvider.getUriForFile(ctx, ctx.getPackageName() + AUTHORITY_SUFFIX, apk);
            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(uri, "application/vnd.android.package-archive");
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            // 部分 ROM（尤其 MIUI）的安装器会在另一个进程里读这个文件，
            // 只靠 intent 上的一次性授权会被拒（Permission Denial: ... not exported），
            // 所以显式给所有能处理该 intent 的包授权，并带上 ClipData。
            intent.setClipData(ClipData.newRawUri("", uri));
            PackageManager pm = ctx.getPackageManager();
            List<ResolveInfo> handlers = pm.queryIntentActivities(intent, PackageManager.MATCH_DEFAULT_ONLY);
            for (ResolveInfo info : handlers) {
                try {
                    ctx.grantUriPermission(info.activityInfo.packageName, uri, Intent.FLAG_GRANT_READ_URI_PERMISSION);
                } catch (Exception ignored) {
                }
            }
            for (String pkg : new String[] {
                    "com.miui.packageinstaller",
                    "com.android.packageinstaller",
                    "com.google.android.packageinstaller" }) {
                try {
                    ctx.grantUriPermission(pkg, uri, Intent.FLAG_GRANT_READ_URI_PERMISSION);
                } catch (Exception ignored) {
                }
            }
            ctx.startActivity(intent);
        } catch (Exception e) {
            openUnknownSourcesSettings(ctx);
        }
    }
}
