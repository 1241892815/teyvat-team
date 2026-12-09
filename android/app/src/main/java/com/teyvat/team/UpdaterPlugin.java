package com.teyvat.team;

import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.app.PendingIntent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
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
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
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
    private static final int MAX_ATTEMPTS = 3;
    private static final int CONNECT_TIMEOUT = 30000;
    private static final int READ_TIMEOUT = 60000;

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

    /** 用系统浏览器打开链接（下载失败时的兜底） */
    @PluginMethod
    public void openUrl(PluginCall call) {
        String url = call.getString("url");
        if (url == null || url.isEmpty()) {
            call.reject("缺少地址");
            return;
        }
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception e) {
            call.reject("打开链接失败: " + e.getMessage());
        }
    }

    /** 重新安装上一次下载好的包（用来单独验证安装通道，不用再下一遍） */
    @PluginMethod
    public void installCached(final PluginCall call) {
        final Context ctx = getContext();
        File dir = new File(ctx.getCacheDir(), "updates");
        File[] files = dir.listFiles((d, name) -> name.toLowerCase().endsWith(".apk"));
        if (files == null || files.length == 0) {
            call.reject("没有找到已下载的安装包，请先点一次「更新」下载");
            return;
        }
        File newest = files[0];
        for (File f : files) {
            if (f.lastModified() > newest.lastModified()) newest = f;
        }
        JSObject ret = new JSObject();
        try {
            installViaSession(ctx, newest);
            ret.put("method", "session");
        } catch (Exception e) {
            installWithIntent(ctx, newest);
            ret.put("method", "intent-fallback|" + e.getClass().getSimpleName() + ": " + e.getMessage());
        }
        call.resolve(ret);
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
            final File out = new File(dir, fileName);
            if (out.exists() && !out.delete()) {
                call.reject("无法清理旧的安装包");
                return;
            }

            String lastError = "未知错误";
            for (int attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
                try {
                    downloadOnce(url, out);
                    lastError = null;
                    break;
                } catch (Exception e) {
                    lastError = e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage();
                    // 断点续传：下一轮会带 Range 头接着下
                    if (attempt < MAX_ATTEMPTS) {
                        try {
                            Thread.sleep(1500L * attempt);
                        } catch (InterruptedException ignored) {
                        }
                    }
                }
            }

            if (lastError != null) {
                call.reject("下载失败（已重试 " + MAX_ATTEMPTS + " 次）：" + lastError);
                return;
            }
            if (out.length() < 1024 * 100) {
                call.reject("下载的安装包不完整（" + out.length() + " 字节）");
                return;
            }

            boolean granted = canInstallPackages(ctx);
            JSObject ret = new JSObject();
            ret.put("path", out.getAbsolutePath());
            ret.put("needsPermission", !granted);
            ret.put("size", out.length());
            String method = "";
            if (granted) {
                method = installApk(ctx, out);
            }
            ret.put("method", method);
            call.resolve(ret);
        });
    }

    /** 下载一次，能续传就续传 */
    private void downloadOnce(String url, File out) throws Exception {
        long have = out.exists() ? out.length() : 0;
        HttpURLConnection conn = null;
        InputStream in = null;
        FileOutputStream fos = null;
        try {
            conn = (HttpURLConnection) new URL(url).openConnection();
            conn.setRequestProperty("User-Agent", "TeyvatTeam-Updater");
            conn.setInstanceFollowRedirects(true);
            conn.setConnectTimeout(CONNECT_TIMEOUT);
            conn.setReadTimeout(READ_TIMEOUT);
            if (have > 0) {
                conn.setRequestProperty("Range", "bytes=" + have + "-");
            }
            conn.connect();
            int status = conn.getResponseCode();
            if (status == HttpURLConnection.HTTP_MOVED_TEMP
                    || status == HttpURLConnection.HTTP_MOVED_PERM
                    || status == 307
                    || status == 308) {
                String location = conn.getHeaderField("Location");
                if (location != null) {
                    conn.disconnect();
                    // 手动跟一次跨域重定向（GitHub 的下载地址会跳到 release-assets 域名）
                    URL next = new URL(location);
                    conn = (HttpURLConnection) next.openConnection();
                    conn.setRequestProperty("User-Agent", "TeyvatTeam-Updater");
                    conn.setConnectTimeout(CONNECT_TIMEOUT);
                    conn.setReadTimeout(READ_TIMEOUT);
                    if (have > 0) conn.setRequestProperty("Range", "bytes=" + have + "-");
                    conn.connect();
                    status = conn.getResponseCode();
                }
            }
            if (status == 416) {
                // 续传请求超出文件长度，说明文件其实已经完整
                out.delete();
                throw new Exception("服务器返回 416，重新下载");
            }
            if (status != HttpURLConnection.HTTP_OK && status != 206) {
                throw new Exception("HTTP " + status);
            }

            boolean append = status == 206 && have > 0;
            if (!append) have = 0;
            long total = have + conn.getContentLength();

            in = conn.getInputStream();
            fos = new FileOutputStream(out, append);
            byte[] buf = new byte[32 * 1024];
            long done = have;
            int n;
            long lastEmit = 0;
            while ((n = in.read(buf)) != -1) {
                fos.write(buf, 0, n);
                done += n;
                long now = System.currentTimeMillis();
                if (now - lastEmit > 150) {
                    lastEmit = now;
                    JSObject p = new JSObject();
                    p.put("downloaded", done);
                    p.put("total", total);
                    p.put("percent", total > 0 ? (int) (done * 100L / total) : -1);
                    notifyListeners("progress", p);
                }
            }
            fos.flush();
            long size = out.length();
            if (total > 0 && size < total) {
                throw new Exception("连接中断（" + size + "/" + total + "）");
            }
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

    /**
     * 首选 PackageInstaller 会话安装：APK 由我们自己的进程写进安装会话，
     * 不经过 FileProvider，因此不会有 MIUI 那个 "provider not exported" 的权限问题。
     * 失败时退回 ACTION_VIEW + FileProvider 的老路子。
     */
    private String installApk(Context ctx, File apk) {
        try {
            installViaSession(ctx, apk);
            return "session";
        } catch (Exception e) {
            // 会话安装失败：把原因带回去，方便排查
            String reason = e.getClass().getSimpleName() + ": " + e.getMessage();
            installWithIntent(ctx, apk);
            return "intent-fallback|" + reason;
        }
    }

    private void installViaSession(Context ctx, File apk) throws Exception {
        PackageInstaller installer = ctx.getPackageManager().getPackageInstaller();
        PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(
                PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        params.setAppPackageName(ctx.getPackageName());
        int sessionId = installer.createSession(params);
        PackageInstaller.Session session = null;
        try {
            session = installer.openSession(sessionId);
            try (InputStream in = new FileInputStream(apk);
                    OutputStream out = session.openWrite("base.apk", 0, apk.length())) {
                byte[] buf = new byte[64 * 1024];
                int n;
                while ((n = in.read(buf)) != -1) {
                    out.write(buf, 0, n);
                }
                session.fsync(out);
            }
            Intent result = new Intent(ctx, InstallResultReceiver.class);
            result.setAction("com.teyvat.team.INSTALL_RESULT");
            // commit() 要求状态接收方是「可变」的 PendingIntent，
            // 系统要往里面塞安装结果，用 IMMUTABLE 会直接抛 IllegalArgumentException
            int flags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                flags |= PendingIntent.FLAG_MUTABLE;
            }
            PendingIntent pending = PendingIntent.getBroadcast(ctx, sessionId, result, flags);
            session.commit(pending.getIntentSender());
        } catch (Exception e) {
            try {
                installer.abandonSession(sessionId);
            } catch (Exception ignored) {
            }
            throw e;
        } finally {
            if (session != null) {
                try {
                    session.close();
                } catch (Exception ignored) {
                }
            }
        }
    }

    private void installWithIntent(Context ctx, File apk) {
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
