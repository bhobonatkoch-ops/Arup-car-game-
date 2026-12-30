# Android Build Guide (Offline Landscape APK)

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

The app also includes an **Auto Recommend** button under `Settings → Graphics` that detects device memory and CPU core count automatically.
