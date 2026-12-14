# 从源码构建安装包

本项目前端为 Vue 3 + Vite，后端为 Spring Boot，安卓安装包由 Capacitor 将前端打包为 WebView 应用。

## 一、环境要求

- Node.js ≥ 20，npm
- JDK 17 或更高（推荐 21）
- Android SDK：platform `android-35`、build-tools `35.0.0`、platform-tools
- Gradle 8.11.1（项目用 wrapper，首次会自动下载；国内可配置镜像加速）

## 二、构建前端

```bash
npm install
npm run build       # 生成 dist/
```

## 三、构建安卓 APK

```bash
npx cap sync android
cd android
gradle assembleRelease      # 或 ./gradlew assembleRelease
```

产物：`android/app/build/outputs/apk/release/app-release.apk`

### SDK 路径配置

源码包不含 `android/local.properties`（含本机绝对路径）。Gradle 会按以下顺序定位 SDK：

1. 环境变量 `ANDROID_HOME` / `ANDROID_SDK_ROOT`
2. 手动创建 `android/local.properties`，内容为 `sdk.dir=/你的/Android/Sdk 路径`

### 签名说明

源码包**不含签名私钥**（安全考虑）。`build.gradle` 的逻辑是：

- 未检测到 keystore 时：release 走**未签名**构建，产物可直接安装（用于测试）
- 需要正式签名时，把你的 keystore 放到 `android/app/` 下并配置环境变量：

```bash
export XD_KEYSTORE_FILE=你的keystore.jks
export XD_STORE_PASSWORD=存储密码
export XD_KEY_ALIAS=别名
export XD_KEY_PASSWORD=密钥密码
```

生成新 keystore 示例：

```bash
keytool -genkeypair -v -keystore my-release.jks -alias mykey \
  -keyalg RSA -keysize 2048 -validity 10000
```

> 注意：更换签名证书后，已安装旧版的用户需要先卸载才能覆盖安装（签名不一致）。

## 四、自动更新机制

APK 内置了版本更新检测（见 `MainActivity.java`）：启动时请求 GitHub Releases API，
发现新版本弹窗提示下载安装。发布新版时需：

1. 递增 `android/app/build.gradle` 的 `versionCode` 和 `versionName`
2. 编译 APK
3. 创建同名 tag 的 Release（如 `v1.2.0`）并上传新 APK

## 五、后端（可选）

账号、天榜等联网功能需启动后端：

```bash
# 按 README 初始化数据库后
start-backend.bat     # Windows，H2 兜底
```
