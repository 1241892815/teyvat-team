# 提瓦特小助手

<img src="docs/icon.png" width="88" align="right" alt="应用图标" />

原神角色图鉴 + 配队工具，做成能装在手机上的 App（Android），**支持应用内直接更新**——不用每次去浏览器重新下载。

<p>
  <img src="docs/screenshot-dex.png" width="320" alt="角色图鉴" />
  <img src="docs/screenshot-team.png" width="320" alt="配队" />
</p>
<p>
  <img src="docs/screenshot-element.png" width="320" alt="切换旅行者元素" />
</p>

## 现在有什么

| 功能 | 说明 |
| --- | --- |
| 全角色图鉴 | 126 名角色（含旅行者与奇偶，截至 7.x），头像 + 星级 + 元素，按上线时间倒序 |
| 标记未拥有 | **点一下头像就变暗**，表示这个角色暂时没有；数据存在本机 |
| 立绘大图 | 长按头像看全身立绘 |
| 旅行者 / 奇偶 | 双击旅行者头像弹出元素选择，7 种元素随时切；空 / 荧 只能拥有一个（标了弟弟，妹妹自动变未拥有）；奇偶·男性 / 奇偶·女性的元素跟着一起变 |
| 配队 | 4 个位置，**按住角色拖进空位**，也可以在队伍里直接点角色快速放入 |
| 多队伍 | 新建 / 改名 / 删除 / 清空，队伍之间随时切换 |
| 元素共鸣 | 凑齐两名同元素自动提示共鸣名称 |
| 搜索筛选 | 按名字搜、按元素筛、按星级筛、只显示已拥有 / 只看未拥有 |
| 我的角色 | 绑定米游社账号（Cookie 只存在本机），读取账号上的角色：等级、命座、好感度、天赋、武器、圣遗物（含暴击价值评分）与属性面板 |
| 应用内更新 | 检测到新版本后直接下载 APK 并拉起系统安装，不用打开浏览器 |

## 技术栈

- **界面**：React 18 + TypeScript + Vite，纯前端，无后端
- **打包成 App**：Capacitor 7（Android）
- **自更新**：GitHub Releases API + 自己写的 Capacitor 原生插件（Java）
- **数据**：角色名单由脚本从 `gi.yatta.moe` 生成，头像与立绘走 Enka.Network 的公开资源 CDN

```
src/                前端源码
  data/roster.json  角色数据（脚本生成，可以手动改）
  components/       图鉴 / 配队 / 设置 / 立绘
  lib/              存储、拖拽、自更新桥接
android/            Capacitor 生成的 Android 工程（含自更新插件）
scripts/            角色数据、图标、签名密钥的生成脚本
.github/workflows/  自动打包 APK + 部署网页版
```

## 本地开发

```bash
pnpm install
pnpm dev          # 浏览器里调试，手机和电脑同一个 Wi-Fi 时可以扫码访问
pnpm build        # 产出 dist/
```

> 没有 Node 的话先装 Node 18+；包管理器用 pnpm（仓库带了 `pnpm-lock.yaml`）。

## 装到手机上

### 路线 A：让 GitHub 帮你打包（推荐，电脑不用装 Android 环境）

1. 新建一个 GitHub 仓库，把整个目录推上去
2. 仓库 **Settings → Actions → General → Workflow permissions** 选 **Read and write permissions**（发 Release 需要）
3. 改 `package.json` 里的 `version`（例如 `0.1.0`），提交
4. 打标签并推送：

   ```bash
   git tag v0.1.0
   git push origin v0.1.0
   ```

5. Actions 跑完后，**Releases** 里会多出一个带 `teyvat-team-v0.1.0.apk` 的版本
6. 手机下载安装（首次要允许「安装未知应用」）
7. 打开 App → **设置 → 应用内更新** → 填 `你的用户名/仓库名` → 勾上「启动时自动检查」

以后每次发版，只要改版本号 + 打新 tag，手机端会自动检测到新版本，在 App 里点一下就能更新。

### 路线 B：本地打包

需要 JDK 21 + Android SDK（`ANDROID_HOME`）：

```bash
pnpm build
pnpm exec cap sync android
cd android
./gradlew assembleRelease -PversionName=0.1.0 -PversionCode=100
# 产物：android/app/build/outputs/apk/release/app-release.apk
```

### 顺手部署网页版

推到 `main` 分支会自动把网页版发布到 GitHub Pages（`Settings → Pages → Source` 选 **GitHub Actions**）。网页版功能齐全，只是没有自更新。

## 应用内更新是怎么做的

1. App 用 GitHub 的 `releases/latest` 接口查最新版本号（未登录限流 60 次/小时，个人用足够）
2. 和本机 `versionName` 比大小，有新版就把 Release 里的 `.apk` 下载到应用缓存目录
3. 通过 `FileProvider` 把文件交给系统安装器（`Intent.ACTION_VIEW`）
4. 用户在系统弹窗里点「安装」，等同于覆盖安装，数据（拥有的角色、配队）都会保留

代码位置：`src/lib/updater.ts` + `android/app/src/main/java/com/teyvat/team/UpdaterPlugin.java`

**注意**：覆盖安装要求新旧 APK 的签名一致。所以每次发布必须用同一份 keystore——这也是仓库里直接放了一份签名文件的原因。

## 签名（重要，请读一下）

仓库自带 `android/keystore/teyvat-release.p12`（密码 `teyvatteam`，别名 `teyvat`），CI 直接用它签名，这样开箱就能自更新。

- 如果仓库是**公开**的：任何人都能拿到这份证书去签一个同样包名的 APK，理论上可以伪装成更新包。个人玩一般无所谓，但**只从你自己的 Release 页面下载安装包**。
- 想更稳妥，换成自己的签名：
  1. 生成新证书：`python scripts/make-keystore.py android/keystore/my.p12 你的密码`（或者用 keytool / Android Studio）
  2. 把 p12 用 base64 编码放进仓库 Secrets：`KEYSTORE_BASE64`、`KEYSTORE_PASSWORD`、`KEY_ALIAS`
  3. 删掉仓库里的 `teyvat-release.p12` 和对应 `keystore.properties`（或者保留作为本地调试）
  4. 换签名后**旧版本无法覆盖**，需要先卸载再装一次新包

## 角色数据怎么更新

新角色上线后，重新生成一次名单即可：

```bash
pnpm roster           # 拉 gi.yatta.moe 的最新角色表
pnpm roster --verify  # 顺便逐个校验头像/立绘资源是否存在（推荐）
```

数据源偶尔缺角色时，可以在 `scripts/roster.overlay.json` 里手写补一条（字段和 `roster.json` 一致），脚本会自动合并。

> `--verify` 会请求 enka.network，一百多次 HEAD 请求大概几十秒。

## 已知限制

- **iOS 做不了应用内更新**：自更新等于自己装 APK，iOS 不允许。要上 iOS 只能走 App Store / TestFlight（或企业签名），那是另一套流程。
- 头像和立绘都是在线加载的（122 张头像约 3～4 MB，立绘按需加载）。首次进图鉴会边下边显示，之后走缓存。
- 立绘大图走 `images.weserv.nl` 做了缩放，加载失败会自动回退原图。
- 角色美术版权归 HoYoverse，本项目仅为个人查看使用。

## 后面可以继续加

- [ ] 队伍导出/导入（分享配队给朋友）
- [ ] 角色详情页：命座、天赋、武器推荐
- [ ] 按「已拥有」自动推荐配队
- [ ] 深色/浅色主题切换
- [ ] 收藏常用角色置顶

有想法直接说，接着往上加就行。
