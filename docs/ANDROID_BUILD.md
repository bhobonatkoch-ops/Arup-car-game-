# Android Build, Google Auth & LAN Multiplayer Guide

This project is architected as an offline-first WebGL/Three.js application with zero external texture or audio dependencies, making it straightforward to wrap into a landscape-locked Android APK via Capacitor.

## 1. Install Capacitor

```bash
npm install @capacitor/core @capacitor/cli @capacitor/android
npx cap init "Extreme Horizon Racing" "com.extremehorizon.racing" --web-dir dist
```

## 2. Build & Sync Web Assets

```bash
npm run build
npx cap add android
npx cap sync android
```

## 3. Lock Landscape Orientation

In `android/app/src/main/AndroidManifest.xml`, add `android:screenOrientation="sensorLandscape"` to the main `<activity>`:

```xml
<activity
    android:name=".MainActivity"
    android:screenOrientation="sensorLandscape"
    android:configChanges="orientation|keyboardHidden|screenSize"
    ... />
```

## 4. Recommended Low-End Device Preset (Realme C11)

- Graphics Preset: **Super Smooth**
- Frame Rate Limit: **30 FPS**
- Motion Blur: **Off**
- HDR Tone Mapping: **Off** (defaults off automatically on low-end devices)

The app also includes an **Auto Recommend** button under `Settings → Graphics` and a hardware-aware **HDR & Reflections** section.

## 5. Optional Google Sign-In Setup (`VITE_GOOGLE_CLIENT_ID`)

Offline racing works permanently without signing in. To enable real Google Account Sign-In:

1. Open [Google Cloud Console → APIs & Services → Credentials](https://console.cloud.google.com/apis/credentials).
2. Create an **OAuth 2.0 Client ID** of type **Web application**.
3. Add your web app origin (e.g. `http://localhost:3000` and your deployed URL) under **Authorized JavaScript origins**.
4. Copy the Client ID into `.env` (or AI Studio Secrets):
   ```env
   VITE_GOOGLE_CLIENT_ID="YOUR_CLIENT_ID.apps.googleusercontent.com"
   ```
5. For **Android APK** builds, also create an **Android OAuth 2.0 Client ID** using your package name (`com.extremehorizon.racing`) and release/debug **SHA-1 certificate fingerprint**:
   ```bash
   keytool -list -v -keystore ~/.android/debug.keystore -alias androiddebugkey -storepass android -keypass android
   ```

## 6. Local Wi-Fi / Hotspot LAN Multiplayer

Run the included Node.js server (`server.ts`):

```bash
npm run build
npm start
```

Open `http://<HOST_LOCAL_IP>:3000` on every device connected to the same Wi-Fi network or mobile hotspot. The **Local Room** screen shows the exact host URL and lets players create/join real 4-character room codes synchronized over WebSockets (`/ws/lan`), with automatic `BroadcastChannel` fallback for offline same-device tabs.
